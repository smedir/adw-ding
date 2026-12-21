"""Exercise the optional helper without contacting the user's desktop."""
import importlib.util
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest
from unittest.mock import patch

HELPER = Path(__file__).resolve().parents[1] / 'skills/adw-ding/helpers/omarchy-theme-sync.py'
spec = importlib.util.spec_from_file_location('sync', HELPER)
sync = importlib.util.module_from_spec(spec)
spec.loader.exec_module(sync)


class ThemeSyncTest(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory(prefix='ding test ')
        self.addCleanup(temp.cleanup)
        home = Path(temp.name)
        env = patch.dict(os.environ, HOME=str(home), XDG_CONFIG_HOME=str(home / 'config'),
                         XDG_STATE_HOME=str(home / 'state'), DBUS_SESSION_BUS_ADDRESS='unix:path=/nonexistent/ding-test')
        env.start()
        self.addCleanup(env.stop)
        self.app = sync.Integration()
        self.app.theme.mkdir(parents=True)
        self.colors = self.app.theme / 'colors.toml'
        self.palette('#112233')
        self.app.config.mkdir(parents=True)
        self.files = self.app.files
        self.original = b'label {color: white;}\r\n'
        self.files['override'].write_bytes(self.original)

    def palette(self, accent):
        self.colors.write_text(f'accent="{accent}"\nforeground="#ffffff"\nbackground="#101010"\n')

    def run_helper(self, *args, hook=False, success=True):
        cmd = ['bash', self.files['hook']] if hook else [sys.executable, HELPER]
        result = subprocess.run([*cmd, *args], text=True, capture_output=True, timeout=10)
        self.assertEqual(result.returncode == 0, success, result.stderr + result.stdout)
        return result.stdout

    def test_lifecycle(self):
        self.assertIn('#112233', self.run_helper('preview'))
        self.assertFalse(self.app.state.exists())
        self.run_helper('install', '--surfaces', *sync.SURFACES)
        self.run_helper('install')
        self.assertEqual(self.files['override'].read_bytes(), sync.IMPORT + self.original)
        self.assertIn('Following', self.run_helper('status'))
        self.assertEqual(len(list(self.app.history.iterdir())), 1)
        self.assertTrue(os.access(self.files['hook'], os.X_OK))
        self.palette('#aa3344')
        self.run_helper('unused-slug', hook=True)
        self.assertIn('#aa3344', self.files['palette'].read_text())
        self.assertIn('#112233', (self.app.state / 'previous.css').read_text())
        self.assertEqual(len(list(self.app.history.iterdir())), 1)
        with self.files['override'].open('ab') as stream:
            stream.write(b'/* later */')
        self.run_helper('freeze')
        self.assertFalse(self.files['hook'].exists())
        self.palette('#bbccaa')
        self.run_helper('refresh')
        self.assertIn('#aa3344', self.files['palette'].read_text())
        self.run_helper('uninstall')
        self.run_helper('uninstall')
        self.assertEqual(self.files['override'].read_bytes(), self.original + b'/* later */')
        self.assertFalse(self.files['palette'].exists())
        first = sorted(self.app.history.glob('*/manifest.json'))
        self.assertEqual({json.loads(p.read_text())['operation'] for p in first},
                         {'install', 'freeze', 'uninstall'})

    def test_apply_absent_override(self):
        self.files['override'].unlink()
        self.run_helper('apply', '--surfaces', 'labels')
        self.assertFalse(self.files['hook'].exists())
        self.assertNotIn('popover', self.files['palette'].read_text())
        self.run_helper('uninstall')
        self.assertFalse(self.files['override'].exists())

    def test_menu_migration_and_recolor(self):
        static = (b'/* BEGIN ADW-DING MANAGED: menu */\n'
                  b'popover.menu > contents { color: red; }\n'
                  b'/* END ADW-DING MANAGED: menu */\n')
        override = self.files['override']
        override.write_bytes(static + self.original)
        self.run_helper('install', '--surfaces', 'menus', '--migrate-menu', success=False)
        self.assertEqual(override.read_bytes(), static + self.original)
        override.write_bytes(static)
        self.run_helper('install', '--surfaces', 'menus', '--migrate-menu')
        self.assertEqual(override.read_bytes(), sync.IMPORT)
        first = self.files['palette'].read_text()
        self.assertIn('JetBrainsMono Nerd Font', first)
        self.assertIn('min-height: 28px', first)
        self.assertIn('border-color: #112233', first)
        self.assertIn('alpha(#ffffff, 0.25)', first)
        self.colors.write_text('accent="#445566"\nforeground="#222222"\nbackground="#eeeeee"\n')
        self.run_helper('light', hook=True)
        second = self.files['palette'].read_text()
        self.assertEqual(second, first.replace('#112233', '#445566')
                         .replace('#ffffff', '#222222').replace('#101010', '#eeeeee'))
        override.write_bytes(sync.IMPORT + self.original)
        self.run_helper('uninstall')
        self.assertEqual(override.read_bytes(), static + self.original)

    def test_validation(self):
        self.files['override'].write_text('label { color: ; }')
        self.run_helper('install', success=False)
        self.assertFalse(self.files['palette'].exists())
        self.files['override'].write_bytes(self.original)
        self.run_helper('install')
        before = self.files['palette'].read_bytes()
        self.palette('invalid')
        self.run_helper('refresh', success=False)
        self.assertEqual(self.files['palette'].read_bytes(), before)
        self.files['palette'].write_text('/* manual */')
        self.run_helper('refresh', success=False)
        self.run_helper('uninstall', success=False)
        self.assertEqual(self.files['palette'].read_text(), '/* manual */')

    def test_conflicts(self):
        hook = self.files['hook']
        hook.parent.mkdir(parents=True)
        hook.write_text('echo user')
        self.run_helper('install', success=False)
        self.assertEqual(hook.read_text(), 'echo user')
        hook.unlink()
        self.files['override'].unlink()
        self.files['override'].symlink_to('missing')
        self.run_helper('install', success=False)
        self.assertTrue(self.files['override'].is_symlink())

    def test_reload_only_for_running_enabled_action(self):
        from gi.repository import Gio, GLib
        with patch.object(Gio, 'bus_get_sync') as connect:
            call = connect.return_value.call_sync
            absent = GLib.Variant('(b)', (False,))
            present = GLib.Variant('(b)', (True,))
            call.side_effect = [absent]
            self.assertIn('stopped', sync.reload_css())
            self.assertEqual(call.call_count, 1)
            for enabled, signature in [(False, ''), (True, 's'), (True, '')]:
                call.reset_mock()
                action = GLib.Variant('((bgav))', ((enabled, signature, []),))
                call.side_effect = [present, action, GLib.Variant('()', ())]
                message = sync.reload_css()
                self.assertEqual(call.call_args_list[1].args[4].unpack(), ('reloadCSS',))
                if enabled and not signature:
                    self.assertIn('Requested', message)
                    args = call.call_args.args
                    self.assertEqual(args[3], 'Activate')
                    self.assertEqual(args[4].unpack(), ('reloadCSS', [], {}))
                    self.assertEqual(args[6], Gio.DBusCallFlags.NO_AUTO_START)
                else:
                    self.assertEqual(call.call_count, 2)

    def test_popup_tokens_and_generated_validation(self):
        (self.app.theme / 'shell.toml').write_text(
            '[hyprland]\nactive-border="#ef0123"\n[popups]\nborder="hyprland.active-border"\n'
            '[font]\nbase-size=16\n[menu]\nselected-background-alpha=0.17\n')
        self.run_helper('apply', '--surfaces', 'menus')
        generated = self.files['palette'].read_text()
        self.assertIn('#ef0123', generated)
        self.assertIn('16px', generated)
        self.assertIn('0.17', generated)
        with self.assertRaises(ValueError):
            sync.validate(self.app.config, sync.IMPORT, b'label {color: ;}')

    def test_write_failure(self):
        self.app.history.mkdir(parents=True)
        real = sync.replace

        def fail_hook(path, data, mode):
            if path == self.files['hook']:
                raise OSError('write failed')
            real(path, data, mode)

        with patch.object(sync, 'replace', fail_hook), self.assertRaises(OSError):
            self.app.run('install', None)
        self.assertFalse(self.files['palette'].exists())
        self.assertEqual(self.files['override'].read_bytes(), self.original)
        manifest, = self.app.history.glob('*/manifest.json')
        self.assertEqual(json.loads(manifest.read_text())['status'], 'rolled-back')


if __name__ == '__main__':
    unittest.main()
