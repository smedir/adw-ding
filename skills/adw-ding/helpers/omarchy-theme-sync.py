#!/usr/bin/env python3
"""Opt-in, per-user GTK palette bridge for Adw-DING. No resident process."""

import argparse
from datetime import datetime, timezone
import fcntl
import hashlib
import json
import os
from pathlib import Path
import re
import shlex
import stat
import sys
import tempfile
import tomllib

APP = 'com.desktop.ding'
SURFACES = ('icons', 'labels', 'menus', 'widgets', 'preferences', 'windows')


def color(value, fallback=None):
    if isinstance(value, str) and re.fullmatch('#[0-9a-fA-F]{6}', value):
        return value
    if fallback is None:
        raise ValueError('Expected a #RRGGBB theme color')
    return fallback


def number(value, default, low=0, high=1):
    return value if type(value) in (int, float) and low <= value <= high else default


def surface_border(section, hyprland, fallback, default_width):
    """Translate the shell's solid/gradient border and CSS-style widths."""
    value = section.get('border', fallback)
    if isinstance(value, str) and value.startswith('hyprland.'):
        value = hyprland.get(value.split('.', 1)[1], fallback)

    alpha = number(section.get('border-alpha'), 1)
    stops = []
    angle = '0deg'
    for part in str(value).split():
        match = re.fullmatch(r'rgba?\(([0-9a-fA-F]{6}(?:[0-9a-fA-F]{2})?)\)', part)
        if match:
            part = '#' + match[1]
        if re.fullmatch(r'#[0-9a-fA-F]{6}(?:[0-9a-fA-F]{2})?', part):
            stops.append(f'alpha({part}, {alpha})')
        elif re.fullmatch(r'-?\d{1,3}(?:\.\d+)?deg', part):
            angle = part
        else:
            stops.clear()
            break

    solid = stops[0] if stops else f'alpha({fallback}, {alpha})'
    widths = str(section.get('border-width', default_width)).split()
    if not (1 <= len(widths) <= 4 and
            all(re.fullmatch(r'\d{1,2}', width) for width in widths)):
        widths = [str(default_width)]
    top = widths[0]
    right = widths[1] if len(widths) > 1 else top
    bottom = widths[2] if len(widths) > 2 else top
    left = widths[3] if len(widths) > 3 else right
    sides = zip(('top', 'right', 'bottom', 'left'), (top, right, bottom, left))
    widths = [number(section.get(f'border-width-{side}'), int(width), 0, 99)
              for side, width in sides]
    css = f'border: solid {solid};\n    border-width: '
    css += ' '.join(f'{width}px' for width in widths) + ';'
    if len(stops) > 1:
        gradient = ', '.join([angle, *stops])
        css += f'\n    border-image: linear-gradient({gradient}) 1;'
    return solid, css


def render(theme, surfaces):
    """Read both files from the same Omarchy theme generation."""
    generation = theme.parent / 'theme.generation'
    token = generation.read_bytes() if generation.exists() else None
    palette = tomllib.loads((theme / 'colors.toml').read_text())
    shell = theme / 'shell.toml'
    style = tomllib.loads(shell.read_text()) if shell.exists() else {}
    if token is not None and generation.read_bytes() != token:
        raise ValueError('Theme changed while reading it. Retry refresh.')
    accent, fg, bg = (color(palette[k]) for k in ('accent', 'foreground', 'background'))
    selected = color(palette.get('selection'), accent)
    controls = style.get('controls', {})
    font = style.get('font', {})
    spacing = style.get('spacing', {})
    base_size = number(font.get('base-size'), 12, 1, 256)
    scale = number(spacing.get('scale'), 1, 0, 16)
    if spacing.get('scale-with-font', True):
        scale *= base_size / 12

    def pixels(key, default):
        return round(number(spacing.get(key), default * scale, 0, 4096))

    def font_size(key, default):
        return round(number(font.get(key), base_size * default / 12, 1, 256))

    roles = dict(foreground=fg, text=fg, background=bg, accent=accent,
                 urgent=color(palette.get('red'), accent))

    def theme_color(value, fallback):
        if not isinstance(value, str):
            return fallback
        if value.startswith('hyprland.'):
            value = style.get('hyprland', {}).get(value.split('.', 1)[1])
            return color(value, fallback)
        return color(roles.get(value, value), fallback)

    def control_fill(state, default_alpha, fallback):
        tint = theme_color(controls.get(f'{state}-color'), fallback)
        alpha = number(controls.get(f'{state}-fill-alpha'), default_alpha)
        return f'alpha({tint}, {alpha})'

    hover_color = theme_color(controls.get('hover-cursor-color'), fg)
    hover_alpha = number(controls.get('hover-cursor-fill-alpha'), 0.08)
    hover_fill = f'alpha({hover_color}, {hover_alpha})'
    focus_fill = control_fill('focus', hover_alpha, hover_color)
    pressed_fill = control_fill('pressed', 0.22, hover_color)
    selected_fill = control_fill('selected', 0.18, fg)
    selection_fill = control_fill('selection', 0.35, fg)
    focus_color = theme_color(controls.get('focus-border'), accent)
    focus_alpha = number(controls.get('focus-border-alpha'), 1)
    if not focus_alpha:
        focus_color, focus_alpha = accent, 1
    focus_width = max(1, number(controls.get('focus-border-width'), 1, 0, 8))
    focus_ring = f'inset 0 0 0 {focus_width}px alpha({focus_color}, {focus_alpha})'
    selection_color = theme_color(controls.get('selection-color'), accent)
    rules = [f'''/* Generated by Adw-DING. Keep personal rules in stylesheet-override.css. */
@define-color adw_ding_omarchy_accent {accent};
@define-color adw_ding_omarchy_hover {fg};
@define-color accent_color {accent};
@define-color accent_bg_color {accent};
@define-color accent_fg_color {bg};
@define-color theme_selected_bg_color {selected};
@define-color theme_selected_fg_color {fg};''']
    if 'icons' in surfaces:
        rules.append(f'''@define-color desktop_icons_rubberband_color {selection_color};

box > #file-item:hover, box > #file-item.mimic-hovered {{
    background-color: {hover_fill};
}}
box > #file-item.desktop-icons-selected {{
    background-color: {selected_fill};
    box-shadow: inset 0 0 0 2px {accent};
    border-radius: 0;
}}
box.desktop-icon-container.keyboard-selected {{
    box-shadow: {focus_ring};
    border-radius: 0;
}}
box.desktop-icon-container.keyboard-selected.desktop-icons-selected {{
    background-color: {selected_fill};
}}
box.desktop-icon-container.keyboard-selected > #file-item:hover,
box.desktop-icon-container.keyboard-selected > #file-item.mimic-hovered,
box.desktop-icon-container.keyboard-selected > #file-item.desktop-icons-selected {{
    background-color: transparent;
}}
box.desktop-icon-container.keyboard-selected > #file-item.desktop-icons-selected {{
    box-shadow: none;
}}''')
    if 'menus' in surfaces:
        popup = style.get('popups', {})
        popup_bg = color(popup.get('background'), bg)
        popup_fg = color(popup.get('text'), fg)
        border, popup_border = surface_border(
            popup, style.get('hyprland', {}), accent, 2
        )
        rules.append(f'''popover {{
    color: {popup_fg};
    font-family: monospace;
    font-size: {font_size('body', 12)}px;
}}
popover > arrow, popover > contents {{
    background-color: alpha({popup_bg}, {number(popup.get('background-alpha'), 1)});
    box-shadow: none;
}}
popover > contents {{
    {popup_border}
    border-radius: 0;
    padding: {pixels('popup-padding', 14)}px;
    background-image: none;
}}
popover > arrow {{
    border-color: {border};
}}
popover label, popover entry, popover button, popover.menu modelbutton {{
    color: inherit;
    font-family: inherit;
    font-size: inherit;
    border-radius: 0;
}}
popover.menu modelbutton {{
    font-weight: 400;
    min-height: {pixels('popup-row-height', 28)}px;
    padding: 0 {pixels('control-padding-x', 10)}px;
}}
popover.menu modelbutton:disabled {{
    opacity: 0.5;
}}
popover.menu separator {{
    background-color: alpha({popup_fg}, 0.25);
    min-height: 1px;
    margin: 4px 8px;
}}
popover.menu modelbutton:hover, popover.menu modelbutton:focus-visible {{
    background-color: {hover_fill};
}}''')
    # GTK tooltips have their own window, separate from the originating widget.
    if 'windows' in surfaces:
        tooltip = style.get('tooltip', {})
        tip_bg = color(tooltip.get('background'), bg)
        tip_fg = color(tooltip.get('text'), fg)
        _, tip_border = surface_border(
            tooltip, style.get('hyprland', {}), fg, 1
        )
        tip_alpha = number(tooltip.get('background-alpha'), 0.97)
        rules.append(f'''tooltip {{
    background: alpha({tip_bg}, {tip_alpha});
    color: {tip_fg};
    font-family: monospace;
    font-size: {font_size('body', 12)}px;
    {tip_border}
    border-radius: 0;
    padding: {pixels('control-padding-y', 6)}px {pixels('control-padding-x', 10)}px;
}}
tooltip label {{
    color: inherit;
    font-family: inherit;
    font-size: inherit;
}}''')
    if 'preferences' in surfaces:
        # Adw.PreferencesWindow has the GTK CSS class `preferences`. Keep the
        # app-wide provider from repainting unrelated windows or popovers.
        rules.append(f'''window.preferences {{
    background-color: {bg};
    color: {fg};
    border-radius: 0;
    font-family: monospace;
}}
window.preferences headerbar {{
    background-color: {bg};
    color: {fg};
    border-radius: 0;
    box-shadow: none;
}}
window.preferences button, window.preferences entry, window.preferences dropdown, window.preferences spinbutton {{
    border-radius: 0;
}}
window.preferences button.suggested-action {{
    background-color: {accent};
    color: {bg};
}}
window.preferences preferencesgroup .heading {{
    font-size: {font_size('heading', 16)}px;
}}
window.preferences row .title {{
    font-size: {font_size('body', 12)}px;
}}
window.preferences row .subtitle {{
    font-size: {font_size('body-small', 11)}px;
}}
window.preferences preferencesgroup row.activatable {{
    padding-left: {pixels('row-padding-x', 12)}px;
    padding-right: {pixels('row-padding-x', 12)}px;
}}''')
    if 'windows' in surfaces:
        # Avoid painting the transparent desktop host. Style app dialog surfaces
        # and native controls across windows, including shortcut/preferences UI.
        rules.append(f'''window.dialog, window.alert, window.appchooser, dialog.alert sheet {{
    background-color: {bg};
    color: {fg};
    font-family: monospace;
    font-size: {font_size('body', 12)}px;
}}
row.widget-picker-row label.title, window.dialog windowtitle .title {{
    font-size: {font_size('title', 14)}px;
}}
row.widget-picker-row label.subtitle {{
    font-size: {font_size('body-small', 11)}px;
}}
window.dialog headerbar, window.alert headerbar, window.appchooser headerbar, window.preferences headerbar {{
    background-color: {bg};
    color: {fg};
    border-radius: 0;
    box-shadow: none;
}}
window.preferences preferencesgroup .boxed-list {{
    border-radius: 0;
    box-shadow: none;
}}
window.preferences preferencesgroup .boxed-list > row {{
    border-radius: 0;
}}
window.preferences viewswitcher button {{
    border: 0;
    border-radius: 0;
    box-shadow: none;
}}
button, entry, dropdown, spinbutton, checkbutton, radiobutton, switch, textview {{
    color: {fg};
    border-radius: 0;
}}
button:hover, entry:focus-within, dropdown:focus, spinbutton:focus {{
    outline: 2px solid {accent};
    outline-offset: 1px;
}}
button.suggested-action, button:checked {{
    background-color: {accent};
    color: {bg};
}}
listview row:selected, gridview child:selected, modelbutton:selected {{
    background-color: alpha({selected}, 0.8);
    color: {fg};
}}''')
    if 'windows' in surfaces or 'preferences' in surfaces:
        scope = '' if 'windows' in surfaces else 'window.preferences '
        close = scope + 'windowcontrols > button.close'
        entry = scope + 'entry'
        switch = scope + 'switch'
        toggle = scope + 'button.toggle'
        tab = scope + 'viewswitcher button'
        toolbar = scope + 'headerbar button.flat:not(.close):not(.suggested-action):not(.destructive-action)'
        row = scope + 'row.activatable'
        normal_fill = control_fill('normal', 0.04, fg)

        def state_ring(state, default_width, default_alpha):
            width = number(controls.get(f'{state}-border-width'),
                           default_width, 0, 8)
            tint = theme_color(controls.get(f'{state}-border'), fg)
            alpha = number(controls.get(f'{state}-border-alpha'), default_alpha)
            return f'inset 0 0 0 {width}px alpha({tint}, {alpha})'

        normal_ring = state_ring('normal', 1, 0.4)
        hover_ring = state_ring('hover-cursor', 1, 0.25)
        selected_ring = state_ring('selected', 0, 1)
        rules.append(f'''{entry}, {switch}, {tab}, {toggle} {{
    background-color: {normal_fill};
    box-shadow: {normal_ring};
    border-radius: 0;
}}
{scope}row entry, {scope}popover entry {{
    padding-top: {pixels('input-padding-y', 7)}px;
    padding-bottom: {pixels('input-padding-y', 7)}px;
}}
{entry} selection {{
    background-color: {selection_fill};
}}
{switch}:checked, {tab}:checked, {toggle}:checked, {row}:selected {{
    background-color: {selected_fill};
    box-shadow: {selected_ring};
    color: {fg};
}}
{switch}:checked slider {{
    background-color: {theme_color(controls.get('selected-color'), fg)};
}}
{switch} slider {{
    border-radius: 0;
    background-color: {fg};
}}
{row}:hover, {tab}:hover, {toggle}:hover, {switch}:hover, {toolbar}:hover {{
    box-shadow: {hover_ring};
    outline: none;
    background-color: {hover_fill};
}}
{entry}:focus-within, {row}:focus-visible,
{tab}:focus-visible, {toggle}:focus-visible, {switch}:focus-visible, {toolbar}:focus-visible {{
    background-color: {focus_fill};
    box-shadow: {focus_ring};
    outline: none;
}}
{tab}:active, {toggle}:active, {switch}:active, {toolbar}:active {{
    background-color: {pressed_fill};
}}
{close}, {close} > image {{
    background: transparent;
    border-radius: 0;
    border-color: transparent;
    box-shadow: none;
    outline: none;
}}
{close}:hover > image {{
    background-color: {hover_fill};
}}
{close}:focus-visible > image {{
    background-color: {focus_fill};
    box-shadow: {focus_ring};
}}
{close}:active > image {{
    background-color: {pressed_fill};
}}''')
    if 'widgets' in surfaces:
        rules.append(f'''#ding-widget.ding-widget-selected {{
    box-shadow: 0 0 0 2px {accent};
    background-color: {selected_fill};
}}
#ding-widget-pin-button:hover, #ding-widget-add-button:hover {{
    background-color: {hover_fill};
}}
#ding-widget-pin-button:focus-visible, #ding-widget-add-button:focus-visible {{
    box-shadow: {focus_ring};
}}
#ding-widget-pin-button:active, #ding-widget-add-button:active {{
    background-color: {pressed_fill};
}}
#ding-widget-pin-button.pinned image, #ding-widget-add-button image {{
    color: {accent};
}}''')
    return ('\n\n'.join(rules) + '\n').encode()


def read(path):
    if path.is_symlink() or (path.exists() and not path.is_file()):
        raise ValueError(f'Refusing non-regular file: {path}')
    return path.read_bytes() if path.exists() else None


def digest(data):
    return hashlib.sha256(data).hexdigest() if data is not None else None


def encoded(obj):
    return (json.dumps(obj, indent=2, sort_keys=True) + '\n').encode()


def replace(path, data, mode):
    if data is None:
        path.unlink(missing_ok=True)
        return
    path.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.NamedTemporaryFile(dir=path.parent, delete=False) as temp:
        name = Path(temp.name)
        try:
            temp.write(data)
            temp.flush()
            os.fchmod(temp.fileno(), mode)
            os.replace(name, path)
        finally:
            name.unlink(missing_ok=True)


def validate(generated):
    import gi
    gi.require_version('Gtk', '4.0')
    from gi.repository import Gtk

    errors = []
    provider = Gtk.CssProvider()
    provider.connect(
        'parsing-error', lambda _, section, error: errors.append(str(error))
    )

    provider.load_from_data(generated)
    if errors:
        raise ValueError('GTK CSS validation failed: ' + '; '.join(errors))


def reload_css():
    """Never start an inactive desktop or toggle any other action."""
    from gi.repository import Gio, GLib
    try:
        bus = Gio.bus_get_sync(Gio.BusType.SESSION, None)
        flags = Gio.DBusCallFlags.NO_AUTO_START
        owner, = bus.call_sync('org.freedesktop.DBus', '/org/freedesktop/DBus',
                               'org.freedesktop.DBus', 'NameHasOwner',
                               GLib.Variant('(s)', (APP,)), None, flags, 2000, None).unpack()
        if not owner:
            return 'App stopped. CSS will load on startup.'

        def call(method, args):
            return bus.call_sync(APP, '/com/desktop/ding', 'org.gtk.Actions',
                                 method, args, None, flags, 2000, None).unpack()

        (enabled, signature, _), = call('Describe', GLib.Variant('(s)', ('reloadCSS',)))
        if not enabled or signature:
            return 'CSS saved. No enabled parameterless reloadCSS action.'
        call('Activate', GLib.Variant('(sava{sv})', ('reloadCSS', [], {})))
        return 'Requested live CSS reload.'
    except GLib.Error as exc:
        return f'CSS saved. Live reload unverified: {exc}'


class Integration:
    def __init__(self):
        home = Path.home()
        self.theme = home / '.local/state/omarchy/current/theme'
        config_home = Path(os.getenv('XDG_CONFIG_HOME') or home / '.config')
        self.config = config_home / APP
        self.history = Path(os.getenv('XDG_STATE_HOME') or home / '.local/state') / 'adw-ding/appearance-history'
        if not self.config.is_absolute() or not self.history.is_absolute():
            raise ValueError('XDG config and state directories must be absolute')
        self.state = self.history.parent / 'omarchy-sync'
        self.files = {
            'palette': self.config / 'themes' / 'omarchy.css',
            'hook': home / '.config/omarchy/hooks/theme-set.d/50-adw-ding',
            'receipt': self.state / 'sync.json',
        }

    def hook(self):
        helper = shlex.quote(str(Path(__file__).resolve()))
        config = shlex.quote(str(self.config.parent))
        state = shlex.quote(str(self.history.parent.parent))
        return ('#!/bin/bash\n# Adw-DING theme sync\n'
                f'export XDG_CONFIG_HOME={config} XDG_STATE_HOME={state}\n'
                f'exec /usr/bin/python3 {helper} refresh\n').encode()

    def run(self, command, surfaces, add_surfaces=False):
        before = {key: read(path) for key, path in self.files.items()}
        receipt = json.loads(before['receipt']) if before['receipt'] else None
        if not receipt:
            if command in ('refresh', 'freeze', 'uninstall', 'status'):
                print('No managed Adw-DING theme integration.')
                return
            if before['hook'] is not None or before['palette'] is not None:
                raise ValueError('Unmanaged hook or palette exists. Inspect before installing.')
            receipt = {}
        else:
            if command == 'refresh' and not receipt['hook']:
                return  # A queued hook must not undo a freeze.
            if command == 'apply' and receipt['hook']:
                raise ValueError('Already following Omarchy. Use refresh, or freeze before apply.')
            for key in ('hook', 'palette'):
                if digest(before[key]) != receipt[key]:
                    raise ValueError(f'Missing or modified {key}. Preserving local changes.')
        if command == 'status':
            print('Following' if receipt['hook'] else 'Frozen', ', '.join(receipt['surfaces']))
            return
        after = before.copy()
        if command == 'uninstall':
            after.update(hook=None, palette=None, receipt=None)
        else:
            chosen = surfaces or receipt.get('surfaces', list(SURFACES))
            if add_surfaces and receipt:
                chosen = list(dict.fromkeys([*receipt.get('surfaces', []), *(surfaces or [])]))
            if command != 'freeze':
                after['palette'] = render(self.theme, chosen)
            if command == 'install':
                after['hook'] = self.hook()
            elif command in ('apply', 'freeze'):
                after['hook'] = None
            receipt.update(surfaces=chosen, hook=digest(after['hook']),
                           palette=digest(after['palette']))
            after['receipt'] = encoded(receipt)

        if command not in ('freeze', 'uninstall'):
            validate(after['palette'])
        self.commit(command, before, after)
        if command != 'freeze':
            print(reload_css())

    def commit(self, command, before, after):
        order = self.files
        if command == 'uninstall':
            order = ('hook', 'palette', 'receipt')

        changes = [key for key in order if before[key] != after[key]]
        if not changes:
            return
        modes = {key: stat.S_IMODE(path.stat().st_mode) if before[key] is not None
                 else (0o700 if key == 'hook' else 0o600)
                 for key, path in self.files.items()}
        manifest = None
        if command == 'refresh':
            # Retain one previous palette, not a new snapshot on every switch.
            replace(self.state / 'previous.css', before['palette'], 0o600)
        else:
            now = datetime.now(timezone.utc)
            folder = Path(tempfile.mkdtemp(prefix=now.strftime('%Y%m%dT%H%M%SZ-'),
                                           dir=self.history))
            manifest = folder / 'manifest.json'
            record = {'time': now.isoformat(), 'app': APP, 'operation': command,
                      'status': 'pending', 'files': {}}
            for key, path in self.files.items():
                record['files'][key] = {'path': str(path), 'mode': modes[key],
                                        'before': digest(before[key]), 'after': digest(after[key])}
                for phase, data in [('before', before[key]), ('after', after[key])]:
                    if data is not None:
                        replace(folder / phase / key, data, 0o600)
            replace(manifest, encoded(record), 0o600)
            print(f'Recovery snapshot: {folder}')

        written = []
        try:
            for key in self.files:
                if read(self.files[key]) != before[key]:
                    raise ValueError(f'Concurrent change to {key}')
            for key in changes:
                if read(self.files[key]) != before[key]:
                    raise ValueError(f'Concurrent change to {key}')
                replace(self.files[key], after[key], modes[key])
                written.append(key)
            if manifest:
                record['status'] = 'applied'
                replace(manifest, encoded(record), 0o600)
        except BaseException:
            restored = True
            for key in reversed(written):
                if read(self.files[key]) == after[key]:
                    replace(self.files[key], before[key], modes[key])
                else:
                    restored = False
            if manifest:
                record['status'] = 'rolled-back' if restored else 'partially-applied'
                replace(manifest, encoded(record), 0o600)
            raise


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('command', choices=('preview', 'apply', 'install', 'status',
                                             'refresh', 'freeze', 'uninstall'))
    parser.add_argument('--surfaces', nargs='+', choices=SURFACES)
    parser.add_argument('--add-surfaces', action='store_true',
                        help='Add selected surfaces to an existing integration')
    args = parser.parse_args()
    if args.surfaces and args.command not in ('preview', 'apply', 'install'):
        parser.error('--surfaces requires preview, apply or install')
    if os.geteuid() == 0:
        parser.error('Run as the desktop user')
    app = Integration()
    if args.command == 'preview':
        sys.stdout.buffer.write(render(app.theme, args.surfaces or list(SURFACES)))
        return
    if args.command == 'status' and not app.state.exists():
        app.run('status', None)
        return
    os.umask(0o077)
    app.state.mkdir(parents=True, exist_ok=True)
    app.history.mkdir(parents=True, exist_ok=True)
    with (app.state / 'lock').open('a') as lock:
        fcntl.flock(lock, fcntl.LOCK_EX)
        app.run(args.command, args.surfaces, args.add_surfaces)


if __name__ == '__main__':
    try:
        main()
    except (OSError, ValueError, KeyError, ImportError, AttributeError, TypeError) as error:
        sys.exit(f'Adw-DING sync: {error}')
