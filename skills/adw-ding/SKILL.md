---
name: adw-ding
description: Manage desktop icons, files and widgets with Adw-DING on Omarchy, Hyprland, Sway and GNOME, even when users omit the app name. Use for “I want desktop icons”, “hide everything”, global shortcuts, floating widgets, layout, desktop preferences, “add a right-click New Document option”, “make a reusable meeting notes template”, XDG Templates folders, Nautilus scripts on selected files, file operations, default apps, email attachments, “send these photos to my phone”, GSConnect, KDE Connect, nearby file sharing and “add LocalSend to right-click”, “make filenames easier to read”, menu styling, widget CSS, Omarchy theme sync and undoing appearance changes. Use the developer skill for source changes.
---

# Adw-DING operational control

Operate as the logged-in graphical user, on the existing session bus. Never use sudo for application actions or settings. Prefer the installed `adw-ding` launcher; do not bypass its layer-shell preload wrapper.

## Find a feature by what the user wants

Use this map before choosing a command. For “what can I do with my desktop?”, offer relevant examples from these groups. Distinguish features available on this machine from optional ones. Discovery alone never requires changing settings or invoking an action.

| What the user says | Where to start |
| --- | --- |
| “I want desktop icons” or “start at login” | [Startup and desktop detection](#discover-before-acting) |
| “Hide everything” or “float widgets over my apps” | [Global shortcuts, portal and fallback](#global-shortcuts-and-desktop-visibility) |
| “Let me right-click to create a text file” or “reuse this invoice” | [New Document and XDG Templates](templates.md) on empty desktop space |
| “Send these files to my phone” or “add LocalSend to right-click” | [GSConnect and installed sharing tools](sharing.md) |
| “Run this on selected icons” or “add a batch action” | [Scripts menu](scripts.md) on a selected item |
| “Sort icons”, “show Trash” or “change icon size” | [Preferences](#persistent-preferences) and [settings inventory](reference.md#5-user-controllable-gsettings-keys) |
| “Add a clock” or “move my widgets” | [Widgets and layout](#widgets-and-layout). Use the WebWidget skill for creating a new widget. |
| “Open folders in another app”, “change terminal” or “mail these files” | [File manager, terminal, mail and desktop directory](reference.md#xdg-integration) |
| “Make labels readable”, “square the menus” or “restyle one widget” | [Customization recipes](customization.md) and [live GTK CSS](appearance.md) |
| “Use GNOME styling on Omarchy” or “use Omarchy styling on GNOME” | [Use another desktop’s stylesheet](appearance.md#use-another-desktops-theme) |
| “Match Omarchy”, “follow theme changes” or “restore defaults” | [Theme helper](omarchy-theming.md) and [recovery](recovery.md) |
| “Change wallpaper” or “pick a theme” on Omarchy | [Desktop gestures](#omarchy-desktop-gestures) |
| “Which actions are available?” or “why is a control disabled?” | [Live discovery](#application-actions) and [action reference](reference.md#3-registered-gapplication-actions) |
| “Why is this widget using memory?” | [Process diagnostics](#desktop-process-diagnostics) |

## Appearance recovery

Before changing appearance, follow [backup and recovery](recovery.md). Create a private timestamped snapshot and manifest for every styling operation, including settings and hooks. Use this history across conversations. Validate CSS before activation and roll back failed changes automatically. For “undo”, preserve personal styling. For an explicit default GTK reset, back up personal CSS and the active desktop stylesheet, deactivate both, stop any managed theme hook and reload. Never reset unrelated desktop data.

## Global shortcuts and desktop visibility

When helping someone enable desktop icons or widgets, explain how to hide and restore them from another app. Give their confirmed shortcuts if known. Label these as preferred keys until verified.

| Preferred global shortcut | Application action | Effect |
| --- | --- | --- |
| **Super+Shift+D** | `toggleVisibility` | Hide or restore the desktop grids, including icons and widgets on those grids. Floating pinned widgets stay visible. |
| **Super+Shift+W** | `togglePinnedWidgetsBelowApps` | Switch all pinned widgets between floating above apps and sitting on the desktop below apps. Works even while the grids are hidden. |

**Hide everything in Adw-DING.** From a visible desktop, hide the grids with Super+Shift+D. If pinned widgets are still floating, press Super+Shift+W to lower them onto the hidden desktop. Skip this second step if they are already below apps. From that state, Super+Shift+W brings just the floating widgets back over the current app. Super+Shift+D restores the desktop grids independently. Neither action closes apps or deletes widgets.

For a requested fixed state, check current visibility and stacking before toggling. The shared GSetting `keep-pinned-widgets-below-apps` is true for below and false to allow floating. Verify pinning, backend support and widget enablement outside edit mode. The setting affects all pinned widgets. For editing widgets relative to desktop icons, use `raiseWidgetLayer`, `lowerWidgetLayer` or `toggleWidgetLayer` instead. If “show desktop” means moving app windows out of the way, that is a compositor operation. `showDesktopInFiles` opens a folder.

### Portal registration and fallback

Adw-DING registers both global actions centrally through `org.freedesktop.portal.GlobalShortcuts`. Leave direct Hyprland keybindings to the user. Do not add compositor bindings during setup or assume that the portal's preferred keys are active.

1. Check the running app's **Global Shortcuts** section in the shortcut viewer. To open it on request, use `gapplication action com.desktop.ding showShortcutViewer` after [verifying the action](#application-actions). Check registration and the reported trigger for each action. A running portal alone does not confirm a bound key. “No keybinding reported” leaves the key unknown. Verify with another app focused when possible.
2. On GNOME, **Configure Global Shortcuts** opens the desktop UI when supported. On Omarchy/Hyprland, registration can succeed without a configuration dialog. Use **Configuration Information** for the application and action IDs when shown. Let the portal's capabilities guide the advice. Avoid duplicate bindings.
3. If the portal is down, lacks GlobalShortcuts support or registration failed, the app's portal shortcuts are unavailable. Use **Retry Setup** if offered after the service recovers. A blocked session bus prevents diagnosis. `globalshortcutoverrides` records assignments and `shortcutoverrides` concerns app-local accelerators. Editing those settings cannot replace portal registration.

The running app also accepts direct commands over the session bus without the portal. Offer them for manual use or user-managed keybindings. Each line is an independent toggle. Choose only the requested action after checking its availability.

```sh
# Hide or restore desktop grids
gapplication action com.desktop.ding toggleVisibility
# Float or lower all pinned widgets
gapplication action com.desktop.ding togglePinnedWidgetsBelowApps
```

## Discover before acting

If `adw-ding` is missing from PATH, check `~/.local/bin/adw-ding` and `/usr/local/bin/adw-ding`. These are the launchers installed by `scripts/local_app_install.sh` and `scripts/system_app_install.sh` in the source repository. On GNOME, check for the companion extension separately. Both scripts leave it packaged as `share/com.desktop.ding/extension.zip` under the install prefix.

```sh
command -v adw-ding
gdbus call --session --dest org.freedesktop.DBus --object-path /org/freedesktop/DBus --method org.freedesktop.DBus.NameHasOwner com.desktop.ding
gsettings list-schemas | grep -F org.gnome.shell.extensions.gtk4-ding
```

If not running, ask or start it only when requested, using the installed launcher's verified help (`adw-ding --help`). On Omarchy/Hyprland and Sway, desktop mode needs layer-shell support; GNOME uses its companion extension. Do not enable GNOME extensions on other compositors. Do not start a second desktop instance to change modes blindly.

For “I want desktop icons”, check the bus owner and desktop surfaces first. A denied bus connection leaves the running state unknown. If absent and activation is requested, launch `adw-ding` in the graphical session on Omarchy (the launcher detects layer shell). Check for `adw-ding-desktop` in `hyprctl -j layers`. The `--windowed` test instance uses `com.desktop.dingtest`. For login persistence on request, check existing startup entries before adding the launcher once to `~/.config/hypr/autostart.lua` using the Omarchy skill. The standalone install alone does not enable autostart.

## New Document templates

For reusable starter files, check [XDG Templates](templates.md) before writing anything. A home-directory result means templates are disabled. Files in an active Templates directory populate **right-click empty desktop → New Document** automatically. The menu creates a copy each time. Use a script for operations on existing selections.

## Send files to a phone or nearby device

For [phone and nearby sharing](sharing.md), check **Send to Mobile Device** through GSConnect on GNOME. For LocalSend or another installed application, use a verified file launcher or offer a **Scripts** menu entry. Adw-DING has no native LocalSend action. Confirm selection and recipient before sending. The GSConnect `sendfiles` action uses menu-captured files, while `sendto` composes email.

## Right-click scripts

Use the [Nautilus scripts guide and online references](scripts.md) to add, troubleshoot or invoke actions on selected desktop icons. Executables in `~/.local/share/nautilus/scripts/` appear under **Scripts** when right-clicking eligible icons. The menu updates automatically. Reopen it after changes. Pass filenames safely and verify the current selection before any invocation.

## Desktop integration and default applications

For “open folders in my file manager”, “use another terminal”, “where are my desktop files?” or “email this file”, follow [XDG integration](reference.md#xdg-integration). Inspect current choices first. Keep Nautilus installed for D-Bus file operations even when another application handles `inode/directory`. Changing an XDG default affects other applications too. Do not change a default for a one-time launch.

## Optional Omarchy skill registration

The standalone launcher can manage agent skills without a graphical session. Run `adw-ding skill status` as the regular user to inspect links. Only on request, run `adw-ding skill install` to link all three skills in existing agent skill directories. Run `adw-ding skill uninstall` before removing the application or changing its installation prefix.

The launcher calls `omarchy-skills.sh` beside the packaged `skills/` directory. If the helper is missing, check the path for the launcher in use.

| Installation | Helper |
| --- | --- |
| Arch package | `/usr/share/adw-ding/omarchy-skills.sh` |
| System source install | `/usr/local/share/adw-ding/omarchy-skills.sh` |
| User source install | `~/.local/share/adw-ding/omarchy-skills.sh` |

Extension-only installations and both extension ZIPs omit the skills and helpers.

## Hyprland desktop checks

Adw-DING manages its own runtime rules. Avoid global Hyprbars changes for an issue confined to this app. Check `hyprctl -j clients` for floating `com.desktop.ding` preferences and `hyprctl -j layers` for the desktop (`adw-ding-desktop`) and pinned widgets (`adw-ding-pinned-widget`). For selection drift, compare the reserved edges in `hyprctl -j monitors` on outputs with different panel positions. Use these checks in desktop mode.

## Omarchy desktop gestures

For wallpaper or theme selection on Omarchy, direct the user to double-click empty desktop space. The left button opens backgrounds and the right button opens themes. A single right-click opens the Adw-DING menu after GTK finishes counting clicks. Adw-DING delegates the pickers to Omarchy Shell. Its own CSS overrides are separate.

If neither picker opens, check desktop mode, Hyprland detection, `OMARCHY_PATH` and `command -v omarchy-shell` in the launch environment. Windowed mode skips this integration. On GNOME, holding the right button requests the Shell background menu when the companion extension is available.

## Application actions

After confirming a desktop bus owner, query the live action group. `gapplication list-actions` reads desktop-file shortcuts (e.g. `togglevisibility`). It omits most live actions and may use different spelling. Plain D-Bus introspection lists interface methods. Use `List` for all registered names, `DescribeAll` for their metadata and `Describe` for one action.

```sh
adw_ding_actions() (
    method=$1
    shift
    gdbus call --session --dest com.desktop.ding --object-path /com/desktop/ding --method "org.gtk.Actions.$method" "$@"
)
adw_ding_actions List
adw_ding_actions DescribeAll
adw_ding_actions Describe toggleVisibility
```

Read each description as (enabled, activation parameter signature, state array). An empty signature takes no argument. An empty array means stateless. A boolean state does not imply a boolean activation argument. Recheck after changing features or selection. Use the exact case-sensitive name without GTK's `app.` prefix. For example, when a toggle was requested and enabled:

```sh
gapplication action com.desktop.ding toggleVisibility
```

Consult the [action inventory](reference.md#3-registered-gapplication-actions) for intent and prerequisites. Supply a single correctly typed GVariant for parameterized actions. Prefer verified GSettings for persistent absolute states. Never activate actions just to enumerate or test them.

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

Start with [natural-language recipes and undo](customization.md). Prefer an existing setting for icon size or label contrast. For GTK styling, follow the [live override workflow](appearance.md#live-workflow). Identify the window owner before styling native preferences. For [one WebWidget or its HTML preferences](customization.md#edit-a-specific-webwidget), match the manifest ID. A valid local widget takes precedence over a system widget with that ID. Edit the CSS loaded by the local widget, then use **Show desktop widgets** off and back on to reload all active widgets. Save pending edits first and preserve an initially disabled state. GTK `reloadCSS` cannot refresh web content. Never use `closeWidget` to restart an instance. Use the [bundled Omarchy helper](omarchy-theming.md#use-the-bundled-helper) for palette matching. Use `apply` for a one-time request and `install` only for ongoing sync. Use `freeze` to stop updates or `uninstall` to undo integration.

When users want to edit CSS manually, explain the [graphical CSS editor Easter egg](appearance.md#graphical-css-editor-easter-egg). Hold **Alt** while clicking **More** in Preferences to reveal **CSS Override**, then edit, save and click **Reload**.

Preserve user edits and use separate marked sections for reversible changes. Verify `reloadCSS` and reload after each GTK edit or restoration. Check parsing errors and visual results independently. Do not restart the app just to apply CSS.

## Desktop process diagnostics

For resource or process questions, inspect the running scopes with `systemctl --user show 'com.desktop.ding-*.scope' -p Id -p Slice -p ControlGroup`. DING selects `app-graphical-com.desktop.ding.slice` when `app-graphical.slice` is active. Otherwise it uses `app-com.desktop.ding.slice` under `app.slice`. The main scope is `com.desktop.ding-main-<pid>.scope`. Each native backend gets a separate `com.desktop.ding-backend-<widgetId>-<instance8>.scope`, where `<instance8>` is the first eight characters of the instance ID. Backend scopes appear on demand. WebKit helpers normally share the main scope.

## Safety and verification

File creation, paste, link creation, undo/redo, shortcut creation and widget removal can change user data. Perform only the requested operation with known target and prerequisites; ask before ambiguous or destructive changes. Clipboard and selection-dependent actions require verified context. Avoid debug/test actions in normal operation. Do not invoke internal GNOME extension geometry or drag methods as user controls. Do not kill processes or modify compositor configuration as a workaround without approval.

Report what was invoked, whether it succeeded, and what could not be verified. For the broader candidate inventory see [reference.md](reference.md). Runtime introspection overrides that report; it is not a guaranteed API contract.
