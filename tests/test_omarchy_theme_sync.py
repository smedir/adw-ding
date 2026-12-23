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
        desktop_config = home / 'config' / 'com.desktop.ding'
        self.assertEqual(self.files['palette'],
                         desktop_config / 'themes' / 'omarchy.css')
        self.custom_css = desktop_config / 'stylesheet-override.css'
        self.original = b'label {color: white;}\r\n'
        self.custom_css.write_bytes(self.original)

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
        self.assertEqual(self.custom_css.read_bytes(), self.original)
        self.assertIn('Following', self.run_helper('status'))
        self.assertEqual(len(list(self.app.history.iterdir())), 1)
        self.assertTrue(os.access(self.files['hook'], os.X_OK))
        self.palette('#aa3344')
        self.run_helper('unused-slug', hook=True)
        self.assertIn('#aa3344', self.files['palette'].read_text())
        self.assertIn('#112233', (self.app.state / 'previous.css').read_text())
        self.assertEqual(len(list(self.app.history.iterdir())), 1)
        with self.custom_css.open('ab') as stream:
            stream.write(b'/* later */')
        self.run_helper('freeze')
        self.assertFalse(self.files['hook'].exists())
        self.palette('#bbccaa')
        self.run_helper('refresh')
        self.assertIn('#aa3344', self.files['palette'].read_text())
        self.run_helper('uninstall')
        self.run_helper('uninstall')
        self.assertEqual(
            self.custom_css.read_bytes(), self.original + b'/* later */'
        )

        self.assertFalse(self.files['palette'].exists())
        first = sorted(self.app.history.glob('*/manifest.json'))
        self.assertEqual({json.loads(p.read_text())['operation'] for p in first},
                         {'install', 'freeze', 'uninstall'})

    def test_apply_absent_override(self):
        self.custom_css.unlink()
        self.run_helper('apply', '--surfaces', 'labels')
        self.assertFalse(self.files['hook'].exists())
        self.assertNotIn('popover', self.files['palette'].read_text())
        self.run_helper('uninstall')
        self.assertFalse(self.custom_css.exists())

    def test_menu_recolor(self):
        self.run_helper('install', '--surfaces', 'menus')
        first = self.files['palette'].read_text()
        self.assertIn('font-family: monospace', first)
        self.assertIn('min-height: 28px', first)
        self.assertIn('border-color: alpha(#112233, 1)', first)
        self.assertIn('alpha(#ffffff, 0.25)', first)
        self.colors.write_text('accent="#445566"\nforeground="#222222"\nbackground="#eeeeee"\n')
        self.run_helper('light', hook=True)
        second = self.files['palette'].read_text()
        self.assertEqual(second, first.replace('#112233', '#445566')
                         .replace('#ffffff', '#222222').replace('#101010', '#eeeeee'))

    def test_validation(self):
        self.custom_css.write_text('label { color: ; }')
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
        palette = self.files['palette']
        palette.parent.mkdir()
        palette.symlink_to('missing')
        self.run_helper('install', success=False)
        self.assertTrue(palette.is_symlink())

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
            '[font]\nbase-size=16\n[controls]\nhover-cursor-fill-alpha=0.17\n')
        self.run_helper('apply', '--surfaces', 'menus')
        generated = self.files['palette'].read_text()
        self.assertIn('#ef0123', generated)
        self.assertIn('16px', generated)
        self.assertIn('0.17', generated)
        with self.assertRaises(ValueError):
            sync.validate(b'label {color: ;}')

    def test_theme_scopes_and_close_states(self):
        (self.app.theme / 'shell.toml').write_text(
            '[controls]\nhover-cursor-color="#010203"\n'
            'pressed-color="accent"\npressed-fill-alpha=0.37\n'
            '[tooltip]\ntext="#abcdef"\n'
            '[popups]\nborder="rgba(123456ff) rgba(654321ff) 45deg"\n'
            'border-width="1 2"\nborder-width-left=3\n'
            '[menu]\nselected-text="#deadbe"\n'
        )
        css = sync.render(self.app.theme, ['menus']).decode()
        self.assertIn('linear-gradient(45deg', css)
        self.assertIn('border-width: 1px 2px 1px 3px', css)
        self.assertNotIn('#abcdef', css)
        windows_css = sync.render(self.app.theme, ['windows']).decode()
        self.assertIn('#abcdef', windows_css)
        self.assertNotIn('#deadbe', css)
        self.assertNotIn('button.close', css)
        sync.validate(css.encode())
        self.run_helper('install', '--surfaces', 'preferences')
        first = self.files['palette'].read_text()
        self.assertIn('window.preferences windowcontrols > button.close', first)
        self.assertIn('alpha(#010203, 0.08)', first)
        self.assertIn('alpha(#112233, 0.37)', first)
        self.palette('#445566')
        self.run_helper('new-theme', hook=True)
        self.assertIn('alpha(#445566, 0.37)', self.files['palette'].read_text())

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
        self.assertEqual(self.custom_css.read_bytes(), self.original)
        manifest, = self.app.history.glob('*/manifest.json')
        self.assertEqual(json.loads(manifest.read_text())['status'], 'rolled-back')


if __name__ == '__main__':
    unittest.main()
