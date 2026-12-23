

## Internal architecture

Adw-DING is a GJS application built with GTK4 and libadwaita. The entry point is [`app/adw-ding.js`](app/adw-ding.js); [`app/adw-ding`](app/adw-ding) is the launcher that preloads GTK4 Layer Shell when available. The application owns desktop files, icons, layout profiles, input handling and widgets. On GNOME, a separate Shell extension supplies privileged Mutter integration and supervises the application process. Other supported Wayland compositors use layer shell directly.

### Backends and window composition

[`desktopBackend.js`](app/desktopBackend.js) selects a backend from the desktop environment and command-line options, then supplies the monitor manager, window host and grid content classes to `DesktopManager`.

| Backend | Monitor source | Window host | Grid content |
| --- | --- | --- | --- |
| `gnome-desktop` | `GnomeMonitorManager`: Shell geometry and physical monitor membership | `GnomeDesktopHost`: desktop windows managed by the extension | `ExplicitGridContent`: sizes supplied by Shell |
| `layer-shell-desktop` | `GtkWindowMonitorManager`: GDK monitor inventory | `LayerShellWindowHost`: one background surface per output | `AllocatedGridContent`: sizes reported by GTK allocation |
| `standalone-window` | `GtkWindowMonitorManager`: GDK monitor inventory | `TestWindowHost`: ordinary application windows | `AllocatedGridContent`: sizes reported by GTK allocation |

GNOME selects the GNOME backend by default; other environments select layer shell. `-W` / `--windowed` explicitly selects standalone mode, with application ID `com.desktop.dingtest` instead of `com.desktop.ding`. Desktop mode requires Wayland. The layer-shell backend checks for GTK4 Layer Shell, a Wayland display and compositor protocol support before proceeding. Desktop windows anchor to all four output edges with keyboard focus on demand. Hyprland, Sway and COSMIC use the bottom layer. Other layer-shell desktops default to the background layer.

The window host owns the native window and its mapping, resizing and destruction. `GridContent` owns the icon, drawing and widget layers inside that window. `DisplayGrid` owns placement geometry, while the `DrawGrid` → `ControlGrid` → `WidgetGrid` → `DesktopGrid` inheritance chain adds drawing, input/drop controllers, widgets and animated transitions. This keeps platform-specific window behavior separate from shared desktop content.

For allocated content, GTK's actual allocation is authoritative. `AllocatedGridContent` defers geometry notifications to an idle callback so icon placement does not run inside GTK allocation. `WindowManager` distinguishes external resize requests from allocation reports, and ignores reports from grids that were replaced while the update was waiting. Layer-shell monitor changes reconcile one surface per output; standalone mode keeps its explicitly configured desktops independent of the physical output count.

### GNOME Shell integration

[`extension.js`](extension.js) delegates to `DingManager` in [`dingManager.js`](dingManager.js). The extension:

* Waits for Shell startup, launches the application, and schedules a restart if it exits. It prefers an installed `adw-ding` launcher, then `~/.local/bin/adw-ding`, then the bundled `app/adw-ding.js`.
* Uses `LaunchSubprocess` and the Wayland client association with `WindowTypeManager` to identify its own windows and apply Mutter desktop-window behavior. `GnomeDesktopHost` encodes position and window flags in the window title for the extension to read.
* Tracks monitor geometry, layout mode, work areas and cooperative margins through `VisibleArea`, and sends updates to the application.
* Provides Shell-specific drag/drop target lookup, pointer coordinates, cursor control, background menus and widget-layer integration.

The extension stays enabled in the lock screen's `unlock-dialog` session mode so the desktop process survives locking. Actual extension disable tears down its integration and stops the application.

Communication uses session D-Bus interfaces and exported application actions. `GnomeMonitorManager.requestRefresh()` emits `updategeometry`; the extension sends the current geometry and monitor membership through the application's `updateGridWindows` action. Subsequent monitor and margin changes use the same path, with margin notifications coalesced before sending. Application-to-Shell requests use the extension's `com.desktop.dingextension` interface.

When launched directly on GNOME without the extension's UUID argument, the application checks extension state. It can enable the installed extension and exit so the extension launches the desktop, or exit if that extension is already enabled. If the extension is missing or user extensions are globally disabled, it falls back to windowed mode.

### Hyprland integration

Adw-DING uses Hyprland’s monitor layout and the space reserved for panels to keep selection and drag-and-drop aligned across displays. It applies temporary rules to place the desktop above the wallpaper and keep preferences and shortcuts windows floating. These rules leave your Hyprland configuration files unchanged. This is done with a dedicated helper that talks to hyprland over the unix hyprland socket and reads hyprland config changes as well.

### Omarchy integration

On Omarchy, Adw-DING forwards double-clicks on empty desktop space to Omarchy Shell. A left double-click opens the background picker and a right double-click opens the theme picker by forwarding those event to the omarchy shell by executing a dedicated Gio.Subproceess command. A single right-click still opens the Adw-DING menu once GTK finishes counting clicks.

### Startup and update flow

1. The launcher starts `adw-ding.js`, which selects the backend and initializes the `Adw.Application`, resources, command-line options, D-Bus utilities, preferences and thumbnail support.
2. Activation constructs `DesktopManager` and its layout, monitor, window, file-monitor, input, menu and widget managers. The selected backend components are injected into the monitor/window setup.
3. `_syncStartupDesktop()` requests monitor geometry and creates the initial grids. It waits for window creation and layout-profile loading before reading the desktop file list for initial display.
4. Initial placement enters `runSerializedDesktopMutation()`. The layout manager selects adaptations and a shared monitor correspondence for icons and widgets; icon drawing and widget startup then run together. GTK icon actors are initialized lazily when usable placement geometry exists.
5. The settled arrangement is remembered, the windows are drawn, and startup fades run when animations are enabled.

```mermaid
flowchart TD
    S["GNOME Shell geometry and margins"] --> M["WindowManager: coalesce geometry updates"]
    G["GDK monitor inventory / GTK allocation"] --> M
    F["DesktopMonitor: files, metadata, volumes"] --> C["Coalesce file updates"]
    M --> Q["DesktopManager: serialized mutation queue"]
    C --> Q
    P["Layout and preference changes"] --> Q
    Q --> L["LayoutManager: select profile and adaptations"]
    L --> D["Place icons and widgets in desktop grids"]
    D --> R["Remember settled layout and display transitions"]
```

File and geometry updates coalesce separately before entering the shared FIFO asynchronous mutation queue. A failed operation does not poison the queue. `WindowManager` compares geometry and monitor membership, updates the active profile, and chooses whether to resize, rebuild or redisplay grids. Identity-only changes can update layout profiles without resizing windows. `DesktopManager` coordinates placement and snapshot/glide/fade transitions around those changes.

Desktop-state mutations share this queue, including preferences, drag and drop, sorting and other user actions as well as file and geometry updates. Serializing these operations prevents concurrent state changes from leaving stale icon positions.

Desktop icon GTK initialization is lazy: the icon widget tree is created only once placement geometry exists. This reduces teardown churn and avoids building actors before they can be shown.

### Layout Manager

The Layout Manager is intended to preserve a recognizable desktop when monitors disconnect or return, resolutions change, or usable areas and margins are adjusted. It is not just a matter of scaling every coordinate: a desktop also has groups of files, edge positions and spaces that the user expects to find again.

Profiles are stored in the application-owned `layouts.json` file. They contain the monitor configuration and monitor-local icon and widget placements. Monitor correspondence uses the available hardware identity information, rather than treating GNOME's current monitor indices as permanent identifiers. A familiar configuration can restore its saved positions; an unfamiliar configuration can use the selected adaptation stages.

The pipeline can restore positions, apply affine coordinate mapping, refine spatial relationships with the bundled WebCoLa library, and assign icons to distinct grid cells using Hungarian assignment. The existing sequential placement is still the final step for bounds, conflicts and snapping. These stages are selected for the particular transition; they are not all unconditional. Free placement and grid snapping have different needs.

For the rationale, profile format, stage selection and current limitations, see [Layout_Manager_Design.md](Layout_Manager_Design.md).

### Desktop widgets and processes

The desktop widget layer uses WebKit WebViews for HTML widgets. Each widget has its own view, while the widget host shares a WebKit context and network session. Bundled resources are served through the confined `ding-widget://` scheme. Widgets can have a native backend described in `widget.json`, communicating with the host using JSON messages; such backends run with the user's privileges and must be treated as trusted programs.

Widget hosts reload the WebView when needed after moving between desktop containers and floating windows. Widget authors should persist meaningful state outside transient page memory. Preferences are configured through `widget.json` `prefs` paths, with per-instance configuration overwritten on save. Native helpers are launched directly from the widget bundle by `HtmlWidgetHostWithBackend` and exchange newline-delimited JSON.

The widget runtime initializes only when widgets are used; it does not start WebKit processes when no widgets are instantiated. Media widgets use signal-driven refreshes, and the Today calendar backend preserves event timezones for local display.

When a systemd user manager is available, dedicated slices group the desktop and native widget backends for CPU, memory and task accounting.

In desktop mode, DING selects `app-graphical-com.desktop.ding.slice` when `app-graphical.slice` is active. Otherwise it uses `app-com.desktop.ding.slice` under `app.slice`. The fallback also applies if the systemd query fails or times out. The main scope is `com.desktop.ding-main-<pid>.scope`. Each native backend gets a separate `com.desktop.ding-backend-<widgetId>-<instance8>.scope`, where `<instance8>` is the first eight characters of the instance ID.

Inspect the effective placement in the current user session.

```sh
systemctl --user list-units --type=slice 'app-*com.desktop.ding.slice'
systemctl --user show 'com.desktop.ding-*.scope' -p Id -p Slice -p ControlGroup -p DropInPaths
```

Compare each scope’s `Slice` and `ControlGroup` with the selected slice. If they differ, check `DropInPaths` for local policy. DING omits the `app-` prefix from scope names because an `app-.scope.d/` drop-in can redirect matching scopes to a different slice. Parent slice limits still apply.

WebKit helpers normally inherit the main scope. Include them when investigating memory use. Native backend scopes appear only after a widget starts its helper. If the user systemd manager is unavailable, DING can run without dedicated scopes.

For widget installation, the bridge and security model, see [Desktop_Widgets.md](Desktop_Widgets.md), [Widget_API.md](Widget_API.md), and [Widget_CSP_Profiles.md](Widget_CSP_Profiles.md).

### Application classes

The main application classes divide responsibilities as follows:

* `DesktopManager` initializes the application components and coordinates
  desktop updates, icon placement and selection.
* `WindowManager` reconciles desktop windows, geometry and profile changes;
  backend-specific `MonitorManager` implementations provide monitor updates.
* Window hosts manage native windows; `GridContent`, its explicit/allocated
  variants and `gridActorLayers.js` manage the content and GTK allocation.
* `DesktopMonitor` watches desktop files, metadata and mounted volumes,
  maintaining the current icon list.
* `DisplayGrid` handles grid geometry and placement; `DrawGrid` adds drawing;
  `ControlGrid` adds drag-and-drop controllers; `WidgetGrid` adds widget
  placement; `DesktopGrid` adds animated desktop transitions.
* `DragManager` coordinates dragging, while `DesktopDropOperations` handles
  drop actions, `DropSession` tracks an individual drop, and `ContentReader`
  reads offered data. `GnomeShellDrag` bridges dragging to Shell actors.
* `ClipboardManager` handles clipboard transfers, and `ShortcutManager`
  manages keyboard shortcuts.
* `DesktopBackgroundMenu` builds the desktop context menu, and
  `DesktopActions` implements desktop actions.
* `FileItemMenu` builds file context menus, and `FileItemActions` implements
  their actions. `TemplatesScriptsManager` supplies template and script menus.
* `DesktopIconItem` provides the shared icon UI; `FileItemIcon` adds file
  metadata and behavior. `IconCreator` selects the appropriate icon class.
* `SymLinkIcon`, `SpecialFolderIcon`, `AppImageFileIcon`, `DesktopFileIcon`
  and `VolumeIcon` handle symlinks, home/trash folders, AppImages, desktop
  launchers and mounted volumes, respectively.
* `Preferences` manages settings and reacts to preference changes.
* `WidgetRegistry` discovers widget definitions; `WidgetManager` manages
  widget instances, saved state and placement.
* `HtmlWidgetHost` displays HTML widgets; `HtmlWidgetHostWithBackend` adds
  native backend communication. `WebWidgetContext` manages shared WebKit
  resources and widget content loading.
* `PinnedWindowManager` manages pinned widget windows, represented by
  `WidgetWindow` or the backend-specific `LayerShellPinnedWidgetWindow`.

## AI agent development skills

The repository includes `SKILL.md` guides that AI coding agents can read for project-specific development and debugging context. Point the agent to the relevant file at the start of a task; keep each skill's adjacent references, helpers and examples available when loading or copying it into an agent's skill directory.

| Skill file | Use it for |
| --- | --- |
| [Adw-DING development](skills/adw-ding-developer/SKILL.md) | Application and extension development, architecture investigation, backend boundaries, geometry and layout persistence, icons, drag and drop, widget hosting, testing and packaging. Start here for source changes. |
| [WebWidget development](skills/adw-ding-developer/adw-ding-webwidgets/SKILL.md) | Creating, modifying and debugging HTML/CSS/JavaScript widgets and optional native GJS backends. Includes API and CSP references, frontend patterns, reusable communication helpers and backend examples. |
| [Adw-DING operational control](skills/adw-ding/SKILL.md) | Inspecting and controlling a running desktop through application actions and GSettings, managing widgets, and customizing appearance. Its [appearance guide](skills/adw-ding/appearance.md) covers live CSS customization; its [reference](skills/adw-ding/reference.md) provides an action and settings inventory. |

Agents investigating a problem should follow the diagnostic procedures in this guide, including the [diagnostics branch instructions](#using-the-diagnostics-branch) when additional tracing is needed. Require reproducible evidence: record the revision, desktop backend and relevant environment, exact reproduction steps, expected and observed behavior, and the commands and relevant logs or test results supporting the finding. Distinguish a suspected cause from a reproduced failure, and state which runtime checks remain untested.

For example, ask an agent: “Read `skills/adw-ding-developer/SKILL.md` and `DEBUGGING.md`, reproduce the monitor resize issue using the documented diagnostics, then propose a fix with before-and-after evidence and focused regression coverage.” For widget issues, also use the WebWidget skill and reproduce the behavior in Adw-DING; a browser preview alone does not verify host integration.

These guides provide navigation and workflow advice; agents should verify exact APIs, ownership and behavior against the current source and inspect runtime actions before invoking them. The skill names are `adw-ding` for operational control, `adw-ding-developer` for application development, and `adw-ding-webwidgets` for widget development. See [installed skill locations](Install.md#installed-ai-agent-skills) for copies available without a repository checkout.

## Integrating with other extensions

<b>Margins</b>

Other extensions can set margins with Gnome shell calls. gtk4-DING will track and set margins accordingly from the shell.

The issue however comes with 'intellihide' mode. No margin is set, the dock, and dock like margin extensions can slide over the icons on the desktop. Although this is OK with other windows, as at this point you are interacting with the 'intellihide' object, not with the underlying window. With gtk4-DING however, when you interact with any icon under the intellihide object, the object slides over the icons preventing interaction with the icons.

There is no central tracking for margins of intellihide objects in the Gnome Shell. A co-operative approach between extensions has so far been established to inform gtk4-ding to not put icons in an 'invisible' margin area. The file desktopIconsIntegration.js is extension independent and can be incorporated by any extension. Initializing the class in the file allows any extension to set 'invisible' margin areas that will be respected by gtk4-ding in addition to margins set by the gnome shell and prevent gtk4-ding from putting icons in that margin/area. This works currently with dash-to-dock, dash-to-panel and probably other extensions that incorporate this class.

<b>Transparency & 'Intellihide'</b>

Other extensions set transparency, and possibly intellihide behavior based on the window they are covering. gtk4-ding window extends across the entire monitor, edge to edge (yes, under the dock, dock-to-panel, and the top-bar as well). So any object on the margin above the desktop will always cover the gtk4-ding window.

To identify and exclude the gtk4-ding window from other overlapping windows for your object, and to set transparency and intellihide correctly, the following properties can be used on the Meta.Window
returned to see if it is the gtk4-desktop window-
* property Meta.WindowType.DESKTOP is true - with all the latest iterations of gtk4-ding with any language call. Same with get_window_type() on all latest versions of the extension and app.
* Older releases used JavaScript overrides to emulate desktop window types. Current releases use Mutter desktop-window integration.
* In javascript shell code, the window has a javascript over-ride object, 'customJS_ding', ie window.customJS_ding will always return true.
* Will also have property skip_taskbar TRUE. Same for get_skip_taskbar() in any language.
* get_application_id() will return the app-id 'com.desktop.ding'.

Of all these methods, the first is the most important and should work with all newer versions of gtk4-ding, however is more generic as other windows can also be of type 'DESKTOP', and the last is the most specific.

## Launching the Desktop Icons application stand-alone

It is possible to launch the desktop icons application in stand-alone mode to do debugging and testing, but, of course, it will behave as a classic Gtk program: there will be a window with its title bar, and the background won't be transparent (it could be, but since the idea is to do debug, it is better this way). To do so, just launch 'app/ding.js' from the base repository directory. If it can't find the schemas file, just enter the 'schemas' folder and type 'glib-compile-schemas .', and retry.

It accepts the following command line parameters:

* -P: specifies the working path. If not set, it will default to './', which means that all the other
files must be in the current path.
* -D: specifies a monitor. It is followed by another parameter in the form: X:Y:W:H:Z being each letter
      a number with, respectively:
  * X: the X coordinate of this monitor
  * Y: the Y coordinate of this monitor
  * W: the width in pixels of this monitor
  * H: the height in pixels of this monitor
  * Z: the zoom value for this monitor
  you can set several -D parameters in the same command line, one for each monitor. A single window
  will be created for each monitor. If no -D parameter is specified, it will create a single monitor
  with a size of 1280x720 pixels.
  * -M: specifies which monitor is the primary index, Any new file icons are added there first.
  * -V: pass the gnome shell version to the program, used internally in the program for older versions of gnome to tailor behavior.
  * -v: Pass the program version shown in preferences, independent of the version on extensions.gnome.org.
  * -U: Pass the uuid to use as the gtk app-id.

See `app/ding.js` for the available command line parameters.

The current regression tests also use Node.js; see the repository test scripts and CI configuration for the supported test commands.

## Using the diagnostics branch

For more detailed startup, desktop, widget, clipboard and drag-and-drop diagnostics, use the separate `debug/startup-branch` branch. This branch is rebased onto `main` frequently, so it contains the current application with additional tracing that is not included in `main`. Save or commit any local changes before switching branches.

```sh
git fetch origin
git switch debug/startup-branch
```

If the branch is not checked out locally, use `git switch --track origin/debug/startup-branch` instead. Check `metadata.json` for the version under test; the debug branch is not tied to a particular release. Install and run the extension using the normal project installation procedure, then reboot and log in if you need to capture startup behavior.

**Read the detailed “Startup debug branch” documentation on that branch before collecting logs.** It explains the `trace.json` selectors, runtime changes without restarting, journal capture commands and how to interpret the `DING-STARTUP` records. By default, tracing is fully enabled when `~/.config/com.desktop.ding/trace.json` is absent; a valid file selects specific operations, while `{"operations": []}` disables diagnostic tracing. Logs are written to the systemd journal, not to `trace.json`. The separate `dingtest` application uses `~/.config/com.desktop.dingtest/trace.json`.

When finished, switch back to `main` with `git switch main`. The diagnostics branch is maintained separately; its tracing code and documentation are not part of the normal `main` build.
