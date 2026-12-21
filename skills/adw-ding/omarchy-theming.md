# Match Adw-DING to Omarchy

Use this guide with the Omarchy skill and [reversible edits](customization.md#reversible-edits). Keep changes scoped to the requested Adw-DING surfaces.

## Choose the duration

- “Make it look like my current theme” calls for a one-time palette read, scoped override and reload.
- “Follow my theme whenever I switch” calls for a persistent user hook. Explain what it writes and install it only when ongoing synchronization is requested. The install command applies the first palette immediately.
- “Use square corners but keep my colors” needs only geometry rules. Leave palette and hooks untouched.

Adw-DING follows libadwaita light/dark changes. Omarchy's GNOME settings alone do not supply the complete palette. A dark-to-dark switch may leave both the mode and accent unchanged. Read the generated theme files directly.

## Use the bundled helper

Use [omarchy-theme-sync.py](helpers/omarchy-theme-sync.py) for palette changes. Run as the desktop user with Python 3.11+, GTK4 and PyGObject (Arch package `python-gobject`). Resolve the helper relative to this skill. Prefer the installed package path for ongoing sync because the generated hook references it by absolute path. From the installed skill directory:

```sh
helper="$PWD/helpers/omarchy-theme-sync.py"
/usr/bin/python3 "$helper" status
/usr/bin/python3 "$helper" preview --surfaces icons labels menus widgets
```

Preview prints CSS without writing files. Select only requested surfaces. With no selection, initial installation uses `icons` and later install/apply operations keep the saved selection. Preview defaults to icons. An explicit list replaces the selection.

| Surface | Scope |
| --- | --- |
| `icons` | Pointer hover, selection and keyboard focus |
| `labels` | Filename text and translucent backing, overriding the black/white text preference |
| `menus` | All matching GTK menu popovers in the process, including squared corners and row font size |
| `widgets` | Native widget selection, pin and add controls. HTML and preferences documents stay separate. |

For one-time styling run, for example, `/usr/bin/python3 "$helper" apply --surfaces icons menus`. It writes an imported palette without installing a hook. If following already, use `refresh` to update the current selection or `freeze` before switching to one-time styling. Keep custom rules in the main override after the import. Check conflicts with existing selectors and verify the requested surface visually.

For “match only this widget”, use [the local widget workflow](customization.md#edit-a-specific-webwidget). The helper's `widgets` option styles shared native controls. It cannot recolor a widget's HTML or restart its WebView.

## Read the current design

Use `~/.local/state/omarchy/current/theme/colors.toml` and the adjacent `shell.toml`. Parse TOML as data, for example with Python's `tomllib` where available. Reopen the paths on each update because Omarchy replaces the directory. Inspect the active files instead of assuming a named theme's defaults.

| Input | Suggested use |
| --- | --- |
| `colors.toml` keys `accent` and `selection` | Selection outline and fill. Verify contrast against the actual wallpaper. |
| `foreground` and `background` | Text and surface fallback. Add a contrasting label backing when needed. |
| `shell.toml` section `[font]` | Base and body pixel sizes. Check the actual shell font family before substituting a local font. |
| `[popups]` | Context menu background, text, border and opacity. |
| `[menu]` | Launcher-like row selection, text and border treatment when requested. |
| `[hyprland]` | Resolve references such as `hyprland.active-border` from other sections. |

Validate colors before inserting them into CSS. For a simple generator accept `#RRGGBB` only, numeric alpha from 0 to 1, and bounded positive font sizes. Resolve recognized references and use validated palette fallbacks for missing optional tokens or unsupported gradients. Never interpolate raw theme text into a shell command. On missing or invalid required data, keep the last working CSS. Test light and dark contrast, including disabled and focused rows. Menu styling can approximate Quickshell's appearance while GTK owns layout and navigation.

## Native menu example

Adw-DING uses `Gtk.PopoverMenu` in `app/desktopMenu.js` and `app/fileItemMenu.js`. Inspect actual GTK nodes before applying these candidate selectors. They can affect **all matching menus in the process**. To target only one menu, look for an existing distinguishing ancestor or class. Do not assume a class such as `.omarchy-menu` exists. Removing a popover arrow or adding a missing class may require an application change.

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

Verify desktop and file menus separately, including submenu arrows, keyboard focus, icons and disabled items. Keep preferences and WebKit content separate as described in [customization](customization.md#menus-and-preferences).

## Follow future theme switches

Only when ongoing synchronization is requested, inspect existing theme hooks for duplicate integrations. Use the helper from a stable installed path. For example, to synchronize selection, filename labels and menus:

```sh
/usr/bin/python3 "$helper" install --surfaces icons labels menus
/usr/bin/python3 "$helper" status
```

The helper manages one Bash hook at `~/.config/omarchy/hooks/theme-set.d/50-adw-ding` directly so it can back up and roll back the hook and styles together. Do not install a second hook. The hook runs `refresh` using the packaged helper and original XDG paths. It rereads the active files after each switch, ignoring the slug. No watcher, startup task or daemon runs between changes. Re-run install after relocating the helper.

The helper prepends one marked import of `adw-ding-omarchy.css` to the app's `stylesheet-override.css`. It preserves the remaining bytes and does not rewrite the main file on each theme switch. It checks ownership, serializes requests and validates the combined GTK CSS before replacement. A failed write triggers rollback. If the app owns its session bus name, the helper requests the enabled parameterless `reloadCSS` action. A stopped app loads the stylesheet at next launch. Check stderr for reported failures and use `refresh` to retry. A successful request does not verify rendering.

For user operations the helper prints the [recovery snapshot](recovery.md) path under `$XDG_STATE_HOME/adw-ding/appearance-history` (default state root `~/.local/state`). The manifest records before/after SHA-256 values or null for absence. Corresponding copies live under `before/` and `after/` by role. During automatic refresh, `adw-ding/omarchy-sync/sync.json` tracks the managed files and `previous.css` retains one prior palette. No per-switch history accumulates. Do not edit generated CSS directly. If a file conflict is reported, compare with the snapshot and reconcile the user's changes before retrying.

## Stop following the theme

- To keep the current colors, run `/usr/bin/python3 "$helper" freeze`. This removes the managed hook and retains the palette and import.
- To undo integration, run `/usr/bin/python3 "$helper" uninstall` before removing the package. This removes the managed hook, palette, import and receipt. It preserves other rules, unrelated hooks and recovery history. An initially absent override is removed only if no other content remains.
- For a full reset, uninstall integration first, then follow [appearance recovery](recovery.md) for remaining personal overrides. If normal removal is blocked by manual changes, preserve them and consult the snapshot. Never delete the entire hook directory.
