# Match Adw-DING to Omarchy

Use this guide with the Omarchy skill and [reversible edits](customization.md#reversible-edits). Keep changes scoped to the requested Adw-DING surfaces.

## Choose the duration

- “Make it look like my current theme” calls for a one-time palette read, scoped override and reload.
- “Follow my theme whenever I switch” calls for a persistent user hook. Explain what it writes and install it only when ongoing synchronization is requested. The install command applies the first palette immediately.
- “Use square corners but keep my colors” needs only geometry rules. Leave palette and hooks untouched.

Adw-DING follows libadwaita light/dark changes. Omarchy's GNOME settings alone do not supply the complete palette. A dark-to-dark switch may leave both the mode and accent unchanged. Read the generated theme files directly.

## Use the bundled helper

Use [omarchy-theme-sync.py](helpers/omarchy-theme-sync.py) for palette changes. Run as the desktop user with Python 3.11+, GTK4 and PyGObject (Arch package `python-gobject`). Use the helper shipped with the active Adw-DING installation. If both a user
installation and a system installation exist, check which launcher is active
with `command -v adw-ding` and inspect its installed data path. Start in that
installation’s `skills/adw-ding` directory:

```sh
helper="$PWD/helpers/omarchy-theme-sync.py"
/usr/bin/python3 "$helper" status
/usr/bin/python3 "$helper" preview
```

Preview prints CSS without writing files. By default the helper previews and installs every supported surface. An explicit list selects only those surfaces and replaces the saved selection on install/apply. `refresh` keeps the current selection. To extend an existing integration without dropping its current surfaces, pass `--add-surfaces` with the new surface names.

| Surface | Scope |
| --- | --- |
| `icons` | Pointer hover, icon selection, keyboard focus and drag-selection rectangle. |
| `labels` | Retained for existing configurations. Filename labels use the app’s transparent background and black/white text preference. |
| `menus` | All GTK popovers in Adw-DING, including right-click menus, folder and file name hover previews, rename popovers and the archive format picker. Applies Omarchy popup colors, square corners, the system monospace font, theme font size and matching arrows. Rows follow the shell popup row height and hover fill. |
| `widgets` | Native widget selection, pin and add controls. HTML content stays separate. |
| `preferences` | Adw preferences windows: window and headerbar palette, font, square control corners, suggested actions and focus outlines. WebView preferences content remains HTML and uses the local web widget CSS workflow. |
| `windows` | Native dialogs and app controls across the process, including shortcut/preferences windows, entries, buttons, selectors and selected rows. Native tooltips follow the shell tooltip colors. Title-bar close controls have square, transparent backing and distinct hover, focus and pressed states. It avoids painting the transparent desktop host. |

Before changing icon selection, hover or keyboard-focus styling, inspect the bundled `data/stylesheet.css` and the widget state classes in `app/desktopIconItem.js`. Preserve combined-state rules: keyboard focus belongs to the outer `.desktop-icon-container`, selection belongs to `#file-item` children, and focused children suppress their own hover/selection fill and outline. When both states apply, give the outer container the selection fill and keep the stronger keyboard ring; this avoids stacked bands. Theme overrides should adapt the bundled state behavior to Omarchy colors, not replace it with isolated selectors.

The `icons` surface sets the GTK named color `desktop_icons_rubberband_color` from the shell selection color, with the accent as fallback. To customize the rectangle independently, put a definition such as `@define-color desktop_icons_rubberband_color #8bcbb1;` in `stylesheet-override.css` and reload CSS. The drawing overlay looks up the color each time it draws, using its RGB for the opaque outline and 15% fill. If the name is undefined, the renderer uses the app’s existing selection color.

For one-time styling run, for example, `/usr/bin/python3 "$helper" apply --surfaces icons menus`. It writes the desktop theme CSS without installing a hook. If following already, use `refresh` to update the current selection or `freeze` before switching to one-time styling. Keep custom rules in `stylesheet-override.css`. Check conflicts with existing selectors and verify the requested surface visually.

For “match only this widget”, use [the local widget workflow](customization.md#edit-a-specific-webwidget). The helper's `widgets` option styles shared native controls. It cannot recolor a widget's HTML or restart its WebView.

## Read the current design

Use `~/.local/state/omarchy/current/theme/colors.toml` and the adjacent `shell.toml`. Parse TOML as data, for example with Python's `tomllib` where available. Reopen the paths on each update because Omarchy replaces the directory. Inspect the active files instead of assuming a named theme's defaults.

| Input | Suggested use |
| --- | --- |
| `colors.toml` keys `accent` and `selection` | Selection outline and fill. Verify contrast against the actual wallpaper. |
| `foreground` and `background` | Text and surface fallback. Add a contrasting label backing when needed. |
| `shell.toml` section `[font]` | Base and body pixel sizes. Check the actual shell font family before substituting a local font. |
| `[popups]` | Context menu background, text, border and opacity. |
| `[controls]` | Normal, hover, focus, pressed and selected states. GTK context menus follow the shell popup row. |
| `[tooltip]` | Native tooltip background, text, opacity and border. |
| `[spacing]` | Popup padding, row height, control padding and font-relative scaling. |
| `[hyprland]` | Resolve references such as `hyprland.active-border` from other sections. |

Validate colors before inserting them into CSS. For a simple generator accept `#RRGGBB` only, numeric alpha from 0 to 1, and bounded positive font sizes. Resolve recognized references and use validated palette fallbacks for missing optional tokens or unsupported gradients. Never interpolate raw theme text into a shell command. On missing or invalid required data, keep the last working CSS. Test light and dark contrast, including disabled and focused rows. Menu styling can approximate Quickshell's appearance while GTK owns layout and navigation.

## Native menu example

Adw-DING uses `Gtk.PopoverMenu` for context menus and `Gtk.Popover` for hover previews, rename controls and archive options. The generated `menus` surface styles all GTK popovers in the app. The `windows` surface styles native dialogs and controls throughout the app, while preserving the transparent desktop host. GTK CSS cannot reach WebView HTML or UI owned by another process, such as external portal dialogs. Inspect actual GTK nodes before adding other selectors; these rules can affect every matching popover or control. Removing a popover arrow or adding a missing class may require an application change.

Illustrative Matte Black values for a one-time override follow. Substitute the live palette. Keep the font family inherited unless a verified font is requested.

```css
/* BEGIN ADW-DING MANAGED: menu */
popover.menu > contents {
    background-color: #121212;
    color: #bebebe;
    border: 2px solid #e68e0d;
    border-radius: 0;
    box-shadow: none;
    padding: 6px;
}
popover.menu modelbutton {
    font-size: 12px;
    min-height: 28px;
    padding: 0 10px;
    border-radius: 0;
}
popover.menu modelbutton:hover,
popover.menu modelbutton:focus-visible {
    background-color: rgba(190, 190, 190, 0.08);
    color: #e68e0d;
}
popover.menu modelbutton:disabled {
    opacity: 0.5;
}
popover.menu separator {
    background-color: rgba(190, 190, 190, 0.25);
    margin: 4px 8px;
}
/* END ADW-DING MANAGED: menu */
```

Verify desktop and file menus separately, including submenu arrows, keyboard focus, icons and disabled items. Also check the folder hover preview, rename popover and archive format picker. Verify preferences and shortcut windows, dialogs, focus indicators and widget controls. WebKit content remains separate as described in [customization](customization.md#menus-and-preferences).

## Follow future theme switches

Only when ongoing synchronization is requested, inspect existing theme hooks for duplicate integrations. Use the helper from a stable installed path. The default synchronizes every supported surface, including native Adw preferences windows:

```sh
/usr/bin/python3 "$helper" install
/usr/bin/python3 "$helper" status
```

If an integration already exists and should gain preferences styling while preserving its selected surfaces, run `/usr/bin/python3 "$helper" install --surfaces preferences --add-surfaces`. Use plain `install --surfaces ...` when intentionally replacing the saved selection.

The helper manages one Bash hook at `~/.config/omarchy/hooks/theme-set.d/50-adw-ding` directly so it can back up and roll back the hook and styles together. Do not install a second hook. Omarchy invokes the hook after a theme switch. The hook runs `refresh` using the packaged helper and original XDG paths. It rereads the active files after each switch, ignoring the slug. No watcher, startup task or daemon runs between changes. Re-run install after relocating the helper.

The helper writes `themes/omarchy.css` under
`${XDG_CONFIG_HOME:-$HOME/.config}/com.desktop.ding`. It checks ownership, serializes
requests and validates the generated GTK CSS before replacement. A failed write triggers rollback. If the app owns its session bus name, the helper requests the enabled parameterless `reloadCSS` action. A stopped app loads the stylesheet at next launch. Check stderr for reported failures and use `refresh` to retry. A successful request does not verify rendering.

For user operations the helper prints the [recovery snapshot](recovery.md) path under `$XDG_STATE_HOME/adw-ding/appearance-history` (default state root `~/.local/state`). The manifest records before/after SHA-256 values or null for absence. Corresponding copies live under `before/` and `after/` by role. During automatic refresh, `adw-ding/omarchy-sync/sync.json` tracks the managed files and `previous.css` retains one prior palette. No per-switch history accumulates. Do not edit generated CSS directly. If a file conflict is reported, compare with the snapshot and reconcile the user's changes before retrying.

## When the desktop still shows the previous style

1. Read the hook’s `exec` line and compare its absolute helper path with the
   active installation. Run that installation’s helper with `status` and check
   the requested surface is enabled. For a relocated helper using the current
   file layout, `install` reconnects the hook and retains the saved surfaces.
2. Inspect the generated `themes/omarchy.css` in the desktop application’s
   config directory. For a round close button, look for the rules targeting
   `windowcontrols > button.close` and its child image. Check personal overrides
   for a higher-priority rule or an import of the old `adw-ding-omarchy.css`.
3. A legacy managed import and a missing `themes/omarchy.css` indicate an older
   integration. Follow the [recovery procedure](recovery.md) before replacing
   managed files. Verify the hook and palette against their receipt and preserve
   all personal CSS outside the exact helper-owned import block.
4. Verify the result in the running Preferences window after reload. A
   successful preview, status check, or reload request alone cannot establish
   what that window is displaying.

## Stop following the theme

- To keep the current colors, run `/usr/bin/python3 "$helper" freeze`. This removes the managed hook and retains the palette.
- To undo integration, run `/usr/bin/python3 "$helper" uninstall` before removing the package. This removes the managed hook, palette and receipt. It preserves other rules, unrelated hooks and recovery history.
- For stock GNOME/libadwaita styling, uninstall integration first, then remove the active `stylesheet-override.css` (or move it to a backup) and reload CSS. See [appearance recovery](recovery.md) for remaining personal overrides. If normal removal is blocked by manual changes, preserve them and consult the snapshot. Never delete the entire hook directory.
