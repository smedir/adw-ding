---
name: adw-ding
description: Control Adw-DING desktop icons, widgets, visibility, layout, appearance, live CSS theming and preferences on Omarchy, Hyprland, Sway and GNOME using application actions and GSettings. Use when the user requests desktop icon or widget management or Adw-DING appearance customization, not wallpaper management or source development.
---

# Adw-DING operational control

Operate as the logged-in graphical user, on the existing session bus. Never use sudo for application actions or settings. Prefer the installed `adw-ding` launcher; do not bypass its layer-shell preload wrapper.

## Discover before acting

If `adw-ding` is missing from PATH, check `~/.local/bin/adw-ding` and `/usr/local/bin/adw-ding`. These are the launchers installed by `scripts/local_app_install.sh` and `scripts/system_app_install.sh` in the source repository. On GNOME, check for the companion extension separately. Both scripts leave it packaged as `share/com.desktop.ding/extension.zip` under the install prefix.

```sh
command -v adw-ding
gapplication list-apps
gapplication list-actions com.desktop.ding
gdbus introspect --session --dest com.desktop.ding --object-path /com/desktop/ding
gsettings list-schemas | grep -F org.gnome.shell.extensions.gtk4-ding
```

If not running, ask or start it only when requested, using the installed launcher's verified help (`adw-ding --help`). On Omarchy/Hyprland and Sway, desktop mode needs layer-shell support; GNOME uses its companion extension. Do not enable GNOME extensions on other compositors. Do not start a second desktop instance to change modes blindly.

## Optional Omarchy skill registration

The standalone launcher can manage agent skills without a graphical session. Run `adw-ding skill status` as the regular user to inspect links. Only on request, run `adw-ding skill install` to link all three skills in existing agent skill directories. Run `adw-ding skill uninstall` before removing the application or changing its installation prefix.

The launcher calls `omarchy-skills.sh` beside the packaged `skills/` directory. If the helper is missing, check the path for the launcher in use.

| Installation | Helper |
| --- | --- |
| Arch package | `/usr/share/adw-ding/omarchy-skills.sh` |
| System source install | `/usr/local/share/adw-ding/omarchy-skills.sh` |
| User source install | `~/.local/share/adw-ding/omarchy-skills.sh` |

Extension-only installations omit the helper.

## Hyprland desktop checks

Adw-DING manages its own runtime rules. Avoid global Hyprbars changes for an issue confined to this app. Check `hyprctl -j clients` for floating `com.desktop.ding` preferences and `hyprctl -j layers` for the desktop (`adw-ding-desktop`) and pinned widgets (`adw-ding-pinned-widget`). For selection drift, compare the reserved edges in `hyprctl -j monitors` on outputs with different panel positions. Use these checks in desktop mode.

## Omarchy desktop gestures

For wallpaper or theme selection on Omarchy, direct the user to double-click empty desktop space. The left button opens backgrounds and the right button opens themes. A single right-click opens the Adw-DING menu after GTK finishes counting clicks. Adw-DING delegates the pickers to Omarchy Shell. Its own CSS overrides are separate.

If neither picker opens, check desktop mode, Hyprland detection, `OMARCHY_PATH` and `command -v omarchy-shell` in the launch environment. Windowed mode skips this integration. On GNOME, holding the right button requests the Shell background menu when the companion extension is available.

## Application actions

Use the exact case-sensitive name returned by runtime discovery. Inspect parameter type, enabled status and state before acting:

```sh
gdbus call --session --dest com.desktop.ding --object-path /com/desktop/ding --method org.gtk.Actions.Describe toggleVisibility
```

For a verified enabled parameterless action:

```sh
gapplication action com.desktop.ding toggleVisibility
```

Other candidate parameterless actions include `changeDesktopIconSettings`, `showShortcutViewer`, `updateDesktop`, `cleanUpIcons`, `addWidget`, `toggleWidgetGrid`, `toggleWidgetLayer`, `raiseWidgetLayer`, `lowerWidgetLayer`, `showDesktopInFiles`, `openDesktopInTerminal`. Verify each exists before use. For parameterized actions pass a single correctly typed GVariant argument; e.g. a string is `"'NAME'"` and a tuple is `"('instance-id', 100, 200)"` only when the discovered signature and semantics match. Stateful actions may require ChangeState rather than Activate; prefer verified settings for persistent preferences. Never infer a parameter type from the action name.

Do not toggle when the user requests an absolute state unless current state is known. If no reliable state query exists, report the limitation or ask the user. A successful D-Bus reply does not prove the visual result.

## Persistent preferences

```sh
schema=org.gnome.shell.extensions.gtk4-ding
gsettings list-keys "$schema"
gsettings get "$schema" icon-size
gsettings range "$schema" icon-size
gsettings writable "$schema" icon-size
```

After confirming the key, value range and writability, use `gsettings set "$schema" icon-size "'large'"` for a requested large icon size, or `gsettings set "$schema" keep-stacked true` for requested stacking. Read back the value. Candidate settings include icon size, home/trash/volume visibility, start corner, arrangement, stacking, free placement, widget visibility and pinned widget layering. Discover exact keys and valid values; never guess. Do not reset the whole schema or edit layout JSON directly.

## Widgets and layout

Use verified `addWidget` to open the picker; do not claim a widget was created merely because the picker opened. Use verified layer actions for requested z-order changes. Do not invent widget IDs or coordinates; distinguish monitor-local and global geometry. Preserve existing icon positions unless the user requests rearrangement. Compositor-specific shortcuts and window placement may differ; use application actions rather than assumed keybindings.

## Appearance and live CSS theming

When users want to edit CSS manually, explain the [graphical CSS editor Easter egg](appearance.md#graphical-css-editor-easter-egg). Hold **Alt** while clicking **More** in Preferences to reveal **CSS Override**, then edit, save, and click **Reload**.

Read [appearance.md](appearance.md) for stylesheet locations, native GTK selectors, HTML widget state classes, provider precedence, and customization examples. The bundled CSS is `data/stylesheet.css` (GResource `/com/desktop/ding/stylesheet.css`); the reported user override is `~/.config/com.desktop.ding/stylesheet-override.css`. Inspect current overrides and preserve unrelated rules. Back up before editing; check symlinks and actual configuration location. Use scoped GTK CSS rather than changing global GTK settings or packaged resources. For command-line edits, discover and verify the parameterless `reloadCSS` action, then run:

```sh
gapplication action com.desktop.ding reloadCSS
```

Explicitly reload after each edit or restoration; no automatic watcher is reported. Do not restart the application merely to apply CSS. Verify visible results and parsing errors where possible. GTK CSS cannot style HTML inside WebKit; use the separate widget styling reference. For Omarchy theme integration, use the active palette and reload after theme changes; ask before installing persistent theme hooks. Never claim a selector inventory is exhaustive without checking current source or GTK Inspector.

## Desktop process diagnostics

For resource or process questions, inspect the running scopes with `systemctl --user show 'com.desktop.ding-*.scope' -p Id -p Slice -p ControlGroup`. DING selects `app-graphical-com.desktop.ding.slice` when `app-graphical.slice` is active. Otherwise it uses `app-com.desktop.ding.slice` under `app.slice`. The main scope is `com.desktop.ding-main-<pid>.scope`. Each native backend gets a separate `com.desktop.ding-backend-<widgetId>-<instance8>.scope`, where `<instance8>` is the first eight characters of the instance ID. Backend scopes appear on demand. WebKit helpers normally share the main scope.

## Safety and verification

File creation, paste, link creation, undo/redo, shortcut creation and widget removal can change user data. Perform only the requested operation with known target and prerequisites; ask before ambiguous or destructive changes. Clipboard and selection-dependent actions require verified context. Avoid debug/test actions in normal operation. Do not invoke internal GNOME extension geometry or drag methods as user controls. Do not kill processes or modify compositor configuration as a workaround without approval.

Report what was invoked, whether it succeeded, and what could not be verified. For the broader candidate inventory see [reference.md](reference.md). Runtime introspection overrides that report; it is not a guaranteed API contract.
