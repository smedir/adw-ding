# Candidate control inventory — verify at runtime

Source: local agent report for commit `36c49165f6b64717d31d5e9426b4167028bf4269`. Names, signatures, defaults, prerequisites and effects below are candidates, not independently tested. The accompanying SKILL.md takes precedence. Do not use internal extension interfaces for ordinary control.

# Adw-DING Operational Control Reference

This document provides a complete operational control reference for **Adw-DING** (Gtk4 Desktop Icons NG), an application that renders icons on the GNOME desktop using GTK4 and Layer Shell. It is designed to be used by an AI agent or system administrator for remote control, debugging, and configuration.

## 1. Application Identity & Entry Points

*   **Application ID**: `com.desktop.ding`
*   **D-Bus Service Name**: `com.desktop.dingextension` (Extension side) / `com.desktop.ding` (App side)
*   **Executable**: `app/adw-ding` (Shell script wrapper that preloads GTK4 Layer Shell if available) or `gjs app/adw-ding.js` directly.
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

Adw-DING exposes numerous actions via its GApplication interface. These can be triggered remotely via D-Bus or `gapplication`.

### 3.1 Visibility & Core Control
| Action Name | Parameter Type | Description | State/Effects |
| :--- | :--- | :--- | :--- |
| `toggleVisibility` | `null` | Toggles the visibility of all desktop icons and widgets. | Reversible UI toggle. Global shortcut: `<Super><Shift>D`. |
| `changeDesktopIconSettings` | `null` | Opens the Adw-DING Preferences window. | Opens GUI. |
| `showShortcutViewer` | `null` | Displays the keyboard shortcuts reference dialog. | Opens GUI. |

### 3.2 Layout & Arrangement
| Action Name | Parameter Type | Description | State/Effects |
| :--- | :--- | :--- | :--- |
| `cleanUpIcons` | `null` | Sorts all icons on the desktop according to the current arrange order. | Changes icon arrangement; filesystem effects not established. Requires `keep-arranged` to be false or overridden. |
| `keep-arranged` | `boolean` | Enables/disables automatic icon arrangement. | Stateful: Synced with GSettings key `keep-arranged`. |
| `keep-stacked` | `boolean` | Enables/disables stacking of identical file types. | Stateful: Synced with GSettings key `keep-stacked`. |
| `sort-special-folders` | `boolean` | Enables/disables sorting of Home/Trash/Drives. | Stateful: Synced with GSettings key `sort-special-folders`. |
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
| `showDesktopInFiles` | `null` | Opens the desktop directory in the default file manager (Nautilus). | Launches external app. |
| `openDesktopInTerminal` | `null` | Opens a terminal at the desktop directory. | Launches external app. |
| `changeBackGround` | `null` | Opens the GNOME Background settings panel. | Launches external app. |
| `changeDisplaySettings` | `null` | Opens the GNOME Display settings panel. | Launches external app. |
| `displayShellBackgroundMenu` | `null` | Triggers the GNOME Shell background context menu at the cursor. | Requires extension D-Bus service. |
| `createDesktopShortcut` | `a{sv}` | Creates a desktop shortcut for an application. | **Parameterized**: Takes a dictionary of app info (e.g., `{'filename': 's'}`). |
| `newDocument` | `string` | Creates a new document from a template. | **Parameterized**: Takes template name string. |

### 3.5 Widget Controls (Requires `show-desktop-widgets` enabled)
| Action Name | Parameter Type | Description | State/Effects |
| :--- | :--- | :--- | :--- |
| `addWidget` | `null` | Opens the widget picker dialog to add a new desktop widget. | Opens GUI. Shortcut: `<Shift><Control>plus`. |
| `toggleWidgetGrid` | `null` | Toggles the visibility of the widget placement grid. | Visual toggle. |
| `closeWidget` | `null` | Removes the currently selected widget instance. | **Destructive**: Deletes widget state. |
| `updatePinnedWindowPosition` | `(sii)` | Updates the position of a pinned widget window. | **Parameterized**: Takes `(instanceId, x, y)`. |
| `toggleWidgetLayer` | `null` | Toggles the widget layer visibility (above/below icons). | Visual toggle. Shortcut: `<Control><Shift>L`. |
| `lowerWidgetLayer` | `null` | Moves the widget layer below application windows. | Z-order change. |
| `raiseWidgetLayer` | `null` | Moves the widget layer above application windows. | Z-order change. |
| `togglePinnedWidgetsBelowApps` | `null` | Toggles whether pinned widgets stay below app windows. | Stateful: Synced with GSettings `keep-pinned-widgets-below-apps`. Shortcut: `<Control><Shift>W`. |

### 3.6 Debug & Test Actions
| Action Name | Parameter Type | Description | State/Effects |
| :--- | :--- | :--- | :--- |
| `forceGC` | `null` | Forces the GJS garbage collector to run. | Debugging aid. Shortcut: `<Control><Shift>G`. |
| `testRememberLayout` | `null` | Saves the current desktop layout to memory for testing. | Debug/Test only. |
| `testRestoreLayout` | `null` | Restores a previously remembered test layout. | Debug/Test only. |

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

Use `gapplication list-actions com.desktop.ding` and `gapplication action com.desktop.ding ACTION [PARAMETER]`. For D-Bus, introspect the actual object first. Standard `org.gtk.Actions.Activate` takes `s`, `av`, `a{sv}`; for a verified parameterless action use:

```sh
gdbus call --session --dest com.desktop.ding --object-path /com/desktop/ding --method org.gtk.Actions.Activate toggleVisibility '[]' '{}'
```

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
| `globalshortcutoverrides` | Dict of Strings (`a{ss}`) | `{}` | User-defined global shortcut overrides by action name. |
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
*   **Toggle**: `toggleVisibility` action or `<Super><Shift>D`.
*   **State**: Managed by `windowManager._hidden`. When hidden, all desktop grids are hidden.

## 7. Compositor-Specific Restrictions

1.  **Wayland Requirement**: Adw-DING's desktop mode **requires** a Wayland session. It explicitly checks for `GdkWayland.WaylandDisplay` and fails if running on X11 without layer shell support.
2.  **Layer Shell Support**: The compositor must support the `zwp_linux_layer_shell_v1` protocol. If unsupported, it falls back to windowed mode or GNOME Shell extension integration (if available).
3.  **GNOME Shell Extension**: Full functionality (geometry updates, D-Bus control) depends on the `gtk4-ding@smedius.gitlab.com` GNOME Shell extension being active. Without it, the app runs in a limited standalone mode.

## 8. Widget Controls & Layout

*   **Widget Layer**: Managed by `widgetManager.js`. Widgets are rendered in a separate layer below icons (or above apps if configured).
*   **Pinned Widgets**: Can be pinned to specific locations. Their positions can be updated via the `updatePinnedWindowPosition` action.
*   **Layout Memory**: Debug actions `testRememberLayout` and `testRestoreLayout` allow saving and restoring the current icon layout state for testing purposes.

## 9. Destructive Actions & Prerequisites

| Action | Risk | Prerequisites |
| :--- | :--- | :--- |
| `cleanUpIcons` | Changes icon arrangement; filesystem effects not established. | `keep-arranged` must be false or overridden. |
| `doNewFolder` | **Medium**: Creates file system changes. | Clipboard/permissions to write to desktop directory. |
| `closeWidget` | **Medium**: Deletes widget state. | Widget must be selected. |
| `doUndo` / `doRedo` | **High**: Reverts/applies file operations. | Undo/Redo history available via Nautilus FileOperations2. |
| `toggleVisibility` | **Low**: Hides UI. | None. |

This reference covers all operational controls, interfaces, and configuration options for Adw-DING as of commit `36c49165f6b64717d31d5e9426b4167028bf4269`.
## Appearance control

Candidate parameterless action `reloadCSS` reloads the user stylesheet. Verify runtime availability before invoking. See [appearance.md](appearance.md) for paths, selectors, live reload and rollback.
