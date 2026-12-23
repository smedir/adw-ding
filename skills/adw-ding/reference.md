# Adw-DING operational control reference

The application action inventory was checked against source revision `db056773`. Registration and enablement vary with the build, features, backend and selection. Verify against the running instance using [live discovery](SKILL.md#application-actions). Other defaults and interfaces are candidates to verify against the installed version.

## 1. Application Identity & Entry Points

*   **Application ID**: `com.desktop.ding` (desktop) or `com.desktop.dingtest` (windowed)
*   **D-Bus Service Name**: `com.desktop.dingextension` (Extension side) / `com.desktop.ding` (App side)
*   **Executable**: Use the installed `adw-ding` launcher to preserve layer-shell preloading.
*   **D-Bus Object Path**: `/com/desktop/ding` (for GApplication actions), `/org/desktop/ding/extension` (for extension control).

## 2. Command-Line Options

Adw-DING accepts the following command-line arguments to control its startup behavior:

| Option | Short | Description |
| :--- | :--- | :--- |
| `--asdesktop` | `-E` | Run in desktop mode (default). Requires GNOME Shell extension or Wayland layer shell support. |
| `--windowed` | `-W` | Open a resizable test window instead of full-screen desktop mode. |
| `--help` | `-h` | Show help message and exit. |
| `--shellversion` | `-V` | **GNOME only.** Set the GNOME Shell version number (e.g., `50`, `51`). |
| `--extensionversion` | `-v` | Set the version string displayed in the DING preferences window. |
| `--monitor` | `-M` | **GNOME/Test only.** Select the primary monitor by its geometry list index (integer). |
| `--uuid` | `-U` | **GNOME only.** Set the Shell extension UUID to use for identification. |
| `--desktop` | `-D` | **Repeatable.** Set initial desktop geometry: `x:y:w:h:z:t:b:l:r:i`.   *x, y*: coordinates; *w, h*: size; *z*: zoom (>=1); *t,b,l,r*: margins; *i*: monitor index. |

**Executable Examples:**
```bash
# Start in windowed test mode on monitor 1
adw-ding --windowed --monitor 1

# Start with a specific GNOME Shell version override
adw-ding --shellversion 50

# Start with custom geometry for a secondary monitor
adw-ding --desktop "0:0:1920:1080:1:0:0:0:0:1"
```

## 3. Registered GApplication Actions

The tables cover application action registrations in `app/`. GTK widget actions and desktop-file launch shortcuts have separate namespaces. `null` means no activation parameter. Signatures `s` and `as` mean string and array of strings. Treat shortcut labels as defaults. See [global shortcut setup](SKILL.md#global-shortcuts-and-desktop-visibility).

### 3.1 Visibility & Core Control
| Action Name | Parameter Type | Description | State/Effects |
| :--- | :--- | :--- | :--- |
| `toggleVisibility` | `null` | Hide or restore desktop grids. Floating pinned widgets stay visible. | Reversible UI toggle. Preferred portal shortcut: `<Super><Shift>D`. |
| `changeDesktopIconSettings` | `null` | Opens the Adw-DING Preferences window. | Opens GUI. |
| `showShortcutViewer` | `null` | Displays the keyboard shortcuts reference dialog. | Opens GUI. |
| `reloadCSS` | `null` | Reload the GTK override stylesheet. | Does not reload WebKit HTML. |
| `changeDesktop` | `null` | Choose a desktop folder. | Changes the displayed directory. |
| `restoreDefaultDesktop` | `null` | Restore the default desktop folder. | Check enabled state first. |

### 3.2 Layout & Arrangement
| Action Name | Parameter Type | Description | State/Effects |
| :--- | :--- | :--- | :--- |
| `cleanUpIcons` | `null` | Sorts all icons on the desktop according to the current arrange order. | Changes icon arrangement; filesystem effects not established. Requires `keep-arranged` to be false or overridden. |
| `keep-arranged` | `null` | Enables/disables automatic icon arrangement. | Stateful: Synced with GSettings key `keep-arranged`. |
| `keep-stacked` | `null` | Enables/disables stacking of identical file types. | Stateful: Synced with GSettings key `keep-stacked`. |
| `sort-special-folders` | `null` | Enables/disables sorting of Home/Trash/Drives. | Stateful: Synced with GSettings key `sort-special-folders`. |
| `arrangeaction` | `string` | Sets the icon arrangement order. | **Stateful**: Values: `"NAME"`, `"DESCENDINGNAME"`, `"MODIFIEDTIME"`, `"KIND"`, `"SIZE"`. |
| `arrangeByName` | `null` | Triggers `arrangeaction` with value `"NAME"`. | Convenience wrapper. |
| `arrangeByDescendingName` | `null` | Triggers `arrangeaction` with value `"DESCENDINGNAME"`. | Convenience wrapper. |
| `arrangeByModifiedTime` | `null` | Triggers `arrangeaction` with value `"MODIFIEDTIME"`. | Convenience wrapper. |
| `arrangeByKind` | `null` | Triggers `arrangeaction` with value `"KIND"`. | Convenience wrapper. |
| `arrangeBySize` | `null` | Triggers `arrangeaction` with value `"SIZE"`. | Convenience wrapper. |

### 3.3 File Operations & Navigation
| Action Name | Parameter Type | Description | State/Effects |
| :--- | :--- | :--- | :--- |
| `doNewFolder` | `null` | Creates a new folder on the desktop. | **Destructive**: Creates file. |
| `doPaste` | `null` | Pastes clipboard contents to the desktop. | Requires clipboard data. |
| `doPasteAsLink` | `null` | Pastes clipboard contents as symbolic links. | Requires clipboard data. |
| `doUndo` | `null` | Undoes the last desktop operation. | **Destructive**: Reverts changes. |
| `doRedo` | `null` | Redoes the last undone operation. | **Destructive**: Re-applies changes. |
| `selectAll` | `null` | Selects all icons on the active desktop grid. | Visual state change. |
| `unselectAll` | `null` | Deselects all icons. | Visual state change. |
| `showHideHiddenFiles` | `null` | Toggles visibility of hidden files (dotfiles). | Reversible visibility toggle. |
| `findFiles` | `null` | Opens the file search/finder dialog. | Opens GUI. |
| `updateDesktop` | `null` | Reloads the desktop grid and refreshes icons. | Refreshes UI. Shortcut: `F5`. |
| `previewAction` | `null` | Previews the currently selected file (e.g., in Sushi). | Visual preview. Shortcut: `space`. |

### 3.4 System Integration
| Action Name | Parameter Type | Description | State/Effects |
| :--- | :--- | :--- | :--- |
| `showDesktopInFiles` | `null` | Opens the desktop directory through the default URI handler. | Launches external app. |
| `openDesktopInTerminal` | `null` | Opens a terminal at the desktop directory. | Launches external app. |
| `changeBackGround` | `null` | Opens the GNOME Background settings panel. | Launches external app. |
| `changeDisplaySettings` | `null` | Opens the GNOME Display settings panel. | Launches external app. |
| `displayShellBackgroundMenu` | `null` | Triggers the GNOME Shell background context menu at the cursor. | Requires extension D-Bus service. |
| `createDesktopShortcut` | `a{sv}` | Creates a desktop shortcut for an application. | **Parameterized**: Handler reads `uri`, `X` and `Y`. Verify source and placement. |
| `newDocument` | `string` | Copies a [New Document template](templates.md) into the desktop folder. | **Parameterized**: Takes a template file path. |

### 3.5 Widget Controls (Requires `show-desktop-widgets` enabled)
| Action Name | Parameter Type | Description | State/Effects |
| :--- | :--- | :--- | :--- |
| `addWidget` | `null` | Opens the widget picker dialog to add a new desktop widget. | Opens GUI. Shortcut: `<Shift><Control>plus`. |
| `toggleWidgetGrid` | `null` | Toggles the visibility of the widget placement grid. | Visual toggle. |
| `closeWidget` | `null` | Removes the currently selected widget instance. | **Destructive**: Deletes widget state. |
| `updatePinnedWindowPosition` | `(sii)` | Updates the position of a pinned widget window. | **Parameterized**: Takes `(instanceId, x, y)`. |
| `toggleWidgetLayer` | `null` | Toggles the widget layer visibility (above/below icons). | Visual toggle. Shortcut: `<Control><Shift>L`. |
| `lowerWidgetLayer` | `null` | Return to desktop icon interaction on all grids. | Z-order change. |
| `raiseWidgetLayer` | `null` | Raise widgets above icons for editing on all grids. | Z-order change. |
| `togglePinnedWidgetsBelowApps` | `null` | Float or lower all pinned widgets, including while desktop grids are hidden. | Flips GSettings `keep-pinned-widgets-below-apps`. Preferred global Super+Shift+W. Local shortcut: `<Control><Shift>W`. |

### 3.6 Keyboard navigation and file context

These actions depend on the focused grid, active item, selection, or menu state. An enabled action can still have no target. Verify the target before any requested operation. Never invoke these as probes or bind a destructive action to a global shortcut.

| Actions | Parameter | Purpose |
| --- | --- | --- |
| `toggleKeyboardSelection`, `chooseIconLeft`, `chooseIconRight`, `chooseIconUp`, `chooseIconDown`, `menuKeyPressed` | `null` | Desktop keyboard navigation and context menu |
| `openOneFileAction`, `openMultipleFileAction`, `openInNewWindow`, `doopenwith` | `null` | Open active or selected items |
| `stackunstack` | `s` | Toggle a stack by content type |
| `properties`, `showinfiles`, `openinterminal` | `null` | Inspect or navigate from an item |
| `docut`, `docopy`, `dorename`, `bulkCopy`, `bulkMove`, `makeLinks`, `newfolderfromselection` | `null` | Clipboard and file operations |
| `movetotrash`, `deletepermanantly`, `emptytrash` | `null` | Destructive operations. Preserve the exact spelling of `deletepermanantly`. |
| `eject`, `unmount` | `null` | Disconnect volumes |
| `extractautoar`, `extracthere`, `extractto`, `compressfiles` | `null` | Archive operations |
| `sendto` | `null` | Compose mail with selected files via `xdg-email` |
| `sendfiles` | `s` | [GSConnect](sharing.md) device name. Sends the files captured when building the device menu. |
| `graphicslaunch`, `runasaprogram`, `allowdisallowlaunching` | `null` | Launch or change trust. Respect executable trust checks. |
| `onScriptClicked` | `s` | [Run a trusted script](scripts.md) on the current selection. The argument is the script path. |
| `desktopAction` | `as` | Desktop entry action with path, action name and action |

### 3.7 Internal coordination

Inventory only. Leave these to the application and its companion.

| Actions | Parameter | Owner |
| --- | --- | --- |
| `updateGridWindows` | `av` | Monitor geometry synchronization |
| `textEntryAccelsTurnOn`, `textEntryAccelsTurnOff` | `null` | Text entry accelerator management |

## 4. Public D-Bus Interfaces

### 4.1 Extension Control Interface
*   **Service**: `com.desktop.dingextension`
*   **Path**: `/org/desktop/ding/extension`
*   **Interface**: `com.desktop.dingextension`

| Method | Arguments (In) | Return (Out) | Description |
| :--- | :--- | :--- | :--- |
| `updateDesktopGeometry` | *(none)* | *(none)* | Instructs the extension to recalculate and send geometry updates to the app. |
| `getDropTargetAppInfoDesktopFile` | `ai` (Global Drop Coordinates) | `s` (.desktop file path or `'null'`) | Returns the `.desktop` file of the application under the drop coordinates. |
| `getShellGlobalCoordinates` | *(none)* | `ai` (Global pointer Coordinates) | Returns the current global mouse coordinates. |
| `setDragCursor` | `s` (Cursor type: `'default'`, `'dndMoveCursor'`, etc.) | *(none)* | Sets the cursor for drag-and-drop operations. |
| `showShellBackgroundMenu` | *(none)* | *(none)* | Triggers the GNOME Shell background context menu at the current pointer location. |

### 4.2 Remote Action Control
*   **Service**: `com.desktop.ding`
*   **Path**: `/com/desktop/ding`
*   **Interface**: `org.gtk.Actions` (Standard GApplication D-Bus interface)
*   **Usage**: Actions can be activated remotely using the standard GDBus action group mechanism.

Discover with `org.gtk.Actions.List` or `org.gtk.Actions.DescribeAll`. Invoke with `gapplication action com.desktop.ding ACTION [PARAMETER]`. For D-Bus, introspect the actual object first. Standard `org.gtk.Actions.Activate` takes `s`, `av`, `a{sv}`; for a verified parameterless action use:

```sh
gdbus call --session --dest com.desktop.ding --object-path /com/desktop/ding --method org.gtk.Actions.Activate toggleVisibility '[]' '{}'
```

## XDG integration

Run as the graphical user. Capture existing values before requested changes, preserve unrelated configuration and verify afterward. Desktop IDs identify installed launchers and can differ from executable names.

```sh
xdg-mime query default inode/directory
gio mime inode/directory
xdg-user-dir DESKTOP
xdg-terminal-exec --print-id
xdg-mime query default x-scheme-handler/mailto
command -v xdg-email
```

### Folder opening and Nautilus services

- **Open a directory.** Ordinary folder opens and `showDesktopInFiles` follow the default handler for local directories. To make another installed file manager the default, use `xdg-mime default "$desktop_id" inode/directory` with its verified desktop ID. Check both XDG and GIO afterward. A compositor shortcut that explicitly launches a particular file manager is independent.
- **Reveal a selection.** `showinfiles` uses `org.freedesktop.FileManager1.ShowItems`. The service owner can differ from the MIME default. The separate `openInNewWindow` action depends on GNOME Files being the default. Check runtime enablement.
- **Move, copy, trash, undo or redo.** Keep Nautilus installed and available for session-bus activation. Adw-DING uses `org.gnome.Nautilus.FileOperations2` on `org.gnome.Nautilus` at `/org/gnome/Nautilus/FileOperations2`. A visible Nautilus window is unnecessary. If folders open but moves fail, check the service independently. Do not switch the MIME handler back as a repair or move files as a probe.

### Default terminal

`openDesktopInTerminal` uses the current desktop directory. `openinterminal` uses the active directory item. Both route through `launchTerminal()`, which prefers `xdg-terminal-exec` and falls back to discovered terminal desktop entries if unavailable or spawning fails. Verify the working directory as well as which terminal opens.

On Omarchy use `omarchy default terminal` to inspect and, for example, `omarchy default terminal kitty` when requested and installed. Back up a customized `~/.config/xdg-terminals.list` first because the setter rewrites it. Elsewhere inspect `${XDG_CONFIG_HOME:-$HOME/.config}/xdg-terminals.list` and desktop-specific overrides. Prefer the chosen terminal's installed desktop ID in the applicable list and preserve fallback entries. Check `xdg-terminal-exec --print-id` where supported. Changing a shell's `$TERMINAL` alone does not establish the app's choice.

### Desktop folder

Check `xdg-user-dir DESKTOP` and the `XDG_DESKTOP_DIR` entry in `${XDG_CONFIG_HOME:-$HOME/.config}/user-dirs.dirs`. Adw-DING reads this entry with a GLib special-directory fallback. Check that the path exists and is the intended folder, especially when it resolves to the home directory. Never assume an English folder name.

Use `changeDesktop` for the chooser or `restoreDefaultDesktop` for the localized default. For an explicitly requested existing directory, back up the config and use `xdg-user-dirs-update --set DESKTOP "$absolute_path"` if available. Recheck the path and displayed contents. Changing the XDG location affects other applications and does not move the old files. Keep file migration a separate decision.

### Templates folder

Resolve `xdg-user-dir TEMPLATES` separately from `DESKTOP`. Use the [template guide](templates.md) for menu discovery, disabled roots, reusable documents and one-time copies.

### Email attachments

The utility is `xdg-email` from `xdg-utils`. For a requested default mail app, use `xdg-mime default "$desktop_id" x-scheme-handler/mailto` with the verified launcher ID. A working mail link does not establish attachment support, particularly with webmail.

The `sendto` action uses `xdg-email` with repeated `--attach` arguments. Confirm the selection first. A directory prompts for ZIP creation and needs `zip`. Opening a composer neither sends mail nor confirms that the attachments arrived. Check the draft before reporting success.

## 5. User-Controllable GSettings Keys

**Schema**: `org.gnome.shell.extensions.gtk4-ding`
**Path**: `/org/gnome/shell/extensions/gtk4-ding/`

| Key | Type | Default | Valid Values / Description |
| :--- | :--- | :--- | :--- |
| `icon-size` | Enum (`ZoomLevel`) | `'standard'` | `'tiny'`, `'small'`, `'standard'`, `'large'` |
| `show-home` | Boolean | `true` | Show the Home folder icon. |
| `show-trash` | Boolean | `true` | Show the Trash icon. |
| `start-corner` | Enum (`StartCorner`) | `'top-left'` | `'top-left'`, `'top-right'`, `'bottom-left'`, `'bottom-right'` |
| `show-volumes` | Boolean | `true` | Show external drives on desktop. |
| `show-network-volumes` | Boolean | `false` | Show mounted network volumes. |
| `add-volumes-opposite` | Boolean | `true` | Place new drives on the opposite side of the screen from the start corner. |
| `show-drop-place` | Boolean | `true` | Show a rectangle indicating drop target during Drag-and-Drop. |
| `sort-special-folders` | Boolean | `false` | Sort Home/Trash/Drives according to arrange order. |
| `keep-arranged` | Boolean | `false` | Automatically keep icons arranged after moves. |
| `arrangeorder` | Enum (`ArrangeOrder`) | `'NAME'` | `'NAME'`, `'DESCENDINGNAME'`, `'MODIFIEDTIME'`, `'KIND'`, `'SIZE'` |
| `keep-stacked` | Boolean | `false` | Stack identical file types together. |
| `unstackedtypes` | Array of Strings (`as`) | `[]` | List of MIME types or extensions to exclude from stacking (e.g., `['text/plain']`). |
| `show-link-emblem` | Boolean | `true` | Show emblem on symbolic links. |
| `dark-text-in-labels` | Boolean | `false` | Use black text for labels (useful for light backgrounds). |
| `show-second-monitor` | Boolean | `false` | Place new icons on the non-primary monitor if connected. |
| `free-position-icons` | Boolean | `false` | Allow free positioning of icons outside the grid. |
| `keep-pinned-widgets-below-apps` | Boolean | `false` | Keep pinned widgets below application windows. |
| `show-desktop-widgets` | Boolean | `false` | Enable desktop widgets layer. |
| `globalshortcutoverrides` | Dict of Strings (`a{ss}`) | `{}` | Portal assignments by action name. Verify current registration in the shortcut viewer. |
| `togglevisibility` | Array of Strings (`as`) | `[]` | **Legacy**. Keyboard shortcuts for toggle visibility. |
| `shortcutoverrides` | Dict of Strings (`a{ss}`) | `{}` | User-defined application shortcut overrides. |

**Executable Examples:**
```bash
# Set icon size to 'large'
gsettings set org.gnome.shell.extensions.gtk4-ding icon-size 'large'

# Enable stacking and disable auto-arrange
gsettings set org.gnome.shell.extensions.gtk4-ding keep-stacked true
gsettings set org.gnome.shell.extensions.gtk4-ding keep-arranged false

# Show hidden files (via GTK setting, often managed by DING)
gsettings set org.gnome.desktop.interface show-hidden-files true
```

## 6. Application Lifecycle & Visibility

### Startup
1.  **Preload Check**: The `app/adw-ding` script checks for `libgtk4-layer-shell.so.0`. If found, it sets `LD_PRELOAD` to ensure layer shell support.
2.  **Backend Detection**: `getDesktopBackend()` determines the mode:
    *   **GNOME Desktop Mode**: Requires GNOME Shell extension (`gtk4-ding@smedius.gitlab.com`) to be enabled. If not, it attempts to enable it or falls back to windowed mode.
    *   **Layer Shell Desktop Mode**: Requires a Wayland session and compositor support for `zwp_linux_layer_shell_v1`.
    *   **Windowed Mode** (`--windowed`): Runs in a standard resizable GTK4 window for testing.
3.  **Extension Initialization**: The GNOME Shell extension (`dingManager.js`) acquires the D-Bus name `com.desktop.dingextension`, exports the interface, and monitors geometry changes (monitors, workareas).

### Shutdown
1.  **Extension Disable**: The extension kills any lingering DING processes, unexports the D-Bus service, and disconnects signals.
2.  **App Cleanup**: If installed locally (not in `/usr`), the app removes its temporary `.desktop` file and icon cache updates during shutdown (`_onShutdown`).

### Visibility Control
*   **Toggle**: `toggleVisibility` action or the confirmed portal shortcut (preferred `<Super><Shift>D`).
*   **State**: Managed by `windowManager._hidden`. Floating pinned windows are independent of grid visibility. Lowering them while grids are hidden hides them too. Toggle their stacking again to bring them back without restoring icons. See [portal setup and direct commands](SKILL.md#portal-registration-and-fallback).

## 7. Compositor-Specific Restrictions

1.  **Wayland Requirement**: Adw-DING's desktop mode **requires** a Wayland session. It explicitly checks for `GdkWayland.WaylandDisplay` and fails if running on X11 without layer shell support.
2.  **Layer Shell Support**: The compositor must support the `zwp_linux_layer_shell_v1` protocol. If unsupported, it falls back to windowed mode or GNOME Shell extension integration (if available).
3.  **GNOME Shell Extension**: The companion provides Shell-specific integration. The layer-shell backend can export application actions independently.

## 8. Widget Controls & Layout

*   **Widget Layer**: Managed by `widgetManager.js`. Raising the edit layer changes desktop stacking relative to icons. GNOME can also synchronize with its Shell companion. Use the pinned-widget preference for app-window stacking.
*   **Pinned Widgets**: Can be pinned to specific locations. Their positions can be updated via the `updatePinnedWindowPosition` action.

## 9. Destructive Actions & Prerequisites

| Action | Risk | Prerequisites |
| :--- | :--- | :--- |
| `cleanUpIcons` | Changes icon arrangement; filesystem effects not established. | `keep-arranged` must be false or overridden. |
| `doNewFolder` | **Medium**: Creates file system changes. | Clipboard/permissions to write to desktop directory. |
| `closeWidget` | **Medium**: Deletes widget state. | Widget must be selected. |
| `doUndo` / `doRedo` | **High**: Reverts/applies file operations. | Undo/Redo history available via Nautilus FileOperations2. |
| `toggleVisibility` | **Low**: Hides UI. | None. |

## Appearance control

Candidate parameterless action `reloadCSS` reloads the detected desktop stylesheet and personal CSS independently. Verify runtime availability before invoking. See [appearance.md](appearance.md) for paths, selectors, live reload and rollback.
