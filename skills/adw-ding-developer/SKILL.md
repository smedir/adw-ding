---
name: adw-ding-developer
description: Develop, investigate, debug, refactor, test and package Adw-DING (desktop-icons-ng), a GJS/GTK4/libadwaita desktop icons and widgets application supporting GNOME Shell, standalone windows and Wayland layer-shell desktops. Use for changes involving desktop geometry, layout persistence, icons, drag and drop, widgets, compositor integration or distribution.
---

# Adw-DING development

## Investigation workflow

- Inspect the current Git revision, working-tree status and relevant source before proposing changes. Preserve unrelated user changes.
- Use Git, literal searches and syntax-aware inspection as primary evidence. Codebase Memory is optional discovery only; verify every consequential graph claim against source. Missing graph entries do not establish absence.
- Trace ownership, callers, lifecycle and coordinate transformations before changing behavior. Prefer a small coherent fix at the owning abstraction over duplicated workarounds.
- Preserve behavior across all supported backends. Identify which modes are affected and which require runtime testing.
- Run focused regression tests, then relevant broader checks. Report untested behavior and assumptions. Do not install, publish, commit or rewrite history without authorization.

## Architecture and entry points

Adw-DING is a GJS ES-module application using GTK4 and libadwaita. GNOME Shell integration is a companion to the application, not a requirement for every backend.

| Area | Start here | Responsibility |
|---|---|---|
| Application startup | `app/adw-ding.js` | Application lifecycle and backend selection |
| Shell integration | `extension.js`, `dingManager.js`, `gnomeShellOverride.js` | GNOME Shell lifecycle, desktop geometry, shell-specific window behavior and D-Bus integration |
| Preferences | `prefs.js`, `schemas/` | Preferences UI and persistent settings |
| Coordination | `app/desktopManager.js` | DesktopManager coordinates desktop subsystems |
| Backend selection | `app/desktopBackend.js` | GNOME desktop, standalone window and layer-shell desktop modes |
| Window lifecycle | `app/windowManager.js`, `app/windowHost.js`, `app/gnomeDesktopHost.js` | Per-monitor windows and host behavior |
| Monitor geometry | `app/monitorManager.js` | Monitor and geometry management |
| Layout | `app/layoutManager.js` | Persistent layout profiles, adaptation and placement algorithms |
| Grid | `app/displayGrid.js`, `app/desktopGrid.js` | Grid geometry, icons, selection and interaction |
| Content and rendering | `app/gridContent.js`, `app/gridContentModes.js`, `app/gridActorLayers.js` | Explicit versus allocated geometry, actor containers and overlays |

Inspect `dependencies/localFiles.js` for the central module export map and `dependencies/gi.js` for GI imports. Follow existing import conventions and avoid introducing circular dependencies. Do not assume a module is available in both the Shell and application processes.

## Action and keybinding changes

Trace `Gio.SimpleAction`, GSettings `create_action` and `add_action` across `app/`, including conditional registrations and selection-dependent handlers. Compare names, activation signatures and state with `org.gtk.Actions.DescribeAll` on the running application. Desktop-file action labels from `gapplication list-actions` are a separate inventory. Keep [the operational action reference](../adw-ding/reference.md#3-registered-gapplication-actions) synchronized with changes.

Keep global registration in the desktop portal. Leave direct compositor shortcuts to the user. Check `GlobalShortcutsPortal.canConfigure` (ready session, version 2 or newer) before expecting a configuration UI. Test registration without a configuration UI on Hyprland and the configure flow on supported GNOME sessions. With the portal unavailable, verify that both enabled actions still work through `gapplication` on the session bus.

Test visibility and pinning together outside edit mode. Start with visible icons and a floating pinned widget. Invoke `toggleVisibility` and confirm that only the grids disappear. Invoke `togglePinnedWidgetsBelowApps` twice, confirming the widget disappears and returns while icons stay hidden. Restore the grids and the user's original stacking preference. Repeat with widgets initially below apps to catch accidental promotion when hiding everything.

Check `app/shortcuts.js` for local accelerators and global candidates, `app/shortcutManager.js` for portal assignments and overrides, and `app/utils/dbusUtils.js` for portal transport. Verify local focus versus global activation with a different app focused. Check compositor bindings for duplicate handling. Trace widget editing through `windowManager.js` and `desktopGrid.js`, and pinned-window policy through `widgetManager.js` and `widgetWindow.js`.

## XDG integration

Trace folder launching through `app/desktopMenu.js` and the `inode/directory` monitor in `app/preferences.js`. Test with another file manager selected while keeping Nautilus available for FileOperations2. Check FileManager1 reveal behavior separately in `app/utils/dbusUtils.js`. For terminal working directories and mail attachments see `app/fileItemMenu.js` and `app/enums.js`. For XDG desktop folder selection and persistence see `app/utils/desktopFolderUtils.js`. See [operational checks](../adw-ding/reference.md#xdg-integration).

## Backend boundaries

The three modes are GNOME desktop, standalone window and Wayland layer-shell desktop. Preserve the separation between backend policy, window host, grid content and shared desktop behavior.

- GNOME desktop: the extension supplies Shell-specific integration and geometry. Preserve the extension/application D-Bus contract and desktop-window identification conventions.
- Standalone window: respect ordinary GTK window allocation and lifecycle.
- Layer-shell desktop: use the layer-shell host and supported protocol capabilities. Do not assume GNOME Shell APIs exist. Preserve the launcher/preload contract for GTK4 layer-shell and avoid leaking its preload into unrelated child processes.
- Keep compositor-specific workarounds isolated. In particular, do not generalize Hyprland-specific geometry queries into a universal Wayland solution.
- Preserve the GNOME desktop host's initial maximize/map/unmaximize workaround unless a replacement has been tested.
- Check global shortcuts, focus, input routing, window stacking and multi-monitor lifecycle independently on each backend.

## Hyprland integration

- Keep the conditional loaders in `dependencies/localFiles.js`. The layer-shell backend selects them for Hyprland with `HYPRLAND_INSTANCE_SIGNATURE`. The application owns one generic `HyprlandIPC` instance. Each event subscription owns its socket and returns an unsubscribe callback.
- Keep runtime Lua rules in `app/integrations/hyprland/hyprlandIntegration.js`. Match layers by backend namespace and windows by the escaped application ID. Associate GTK preferences with the application so the class matches. Guard Hyprbars effects when the plugin is absent.
- Wait for `hyprlandIntegration.ready` before creating grids. Reapply rules on `configreloaded`. On termination the application holds itself while awaiting `stop()`, then releases in `finally`.
- Keep separate `AsyncQueue` instances for desktop mutations and Hyprland commands. A desktop mutation can wait for compositor readiness. Sharing a queue can deadlock. Pass deferred callbacks to `runSerializedDesktopMutation` or `runSerializedHyprlandCommand`. Await the returned promise for task errors. The queue’s `ready` promise settles after pending work recovers.
- `HyprlandMonitorManager` inherits GDK inventory and matches connectors to Hyprland output names. Publish optional absolute logical `offsetX` and `offsetY` in the existing monitor member dictionary. In `WindowManager` use the queued snapshot for both inventory and allocation updates. Keep GTK dimensions and the GDK fallback. Subtracting reserved margins again shrinks the grid twice. Test asymmetric panels and negative output origins.

### Hyprland runtime checks

Run these read-only checks in the session where Adw-DING is running.

```sh
hyprctl -j monitors
hyprctl -j layers
hyprctl -j clients
```

- Expect one `adw-ding-desktop` surface per output on the bottom layer. Pinned widgets and their drag previews share `adw-ding-pinned-widget` on the top layer. The desktop rule’s `order = -1` sets reservation priority.
- Compare the desktop surface origin with the monitor’s logical X/Y plus its left/top reserved space. Test a selection across outputs with a panel on only one screen. Identical panels can hide an offset error.
- Open both application and widget preferences on a tiled workspace. Check for class `com.desktop.ding`, floating placement and one native title bar. `adw-ding-windows` identifies the rule. If the class is `gjs`, check the window’s GTK application association.

The drag-selection rectangle reads the optional GTK named color `desktop_icons_rubberband_color` from the drawing overlay in `DrawGrid._doDrawRubberBand()`. Keep the base stylesheet free of this definition so `Prefs.selectColor` remains the default. Verify a CSS reload changes the next drag rectangle and removing the definition restores the fallback.

## Desktop gestures and Omarchy

- Keep click recognition in `ControlGrid` in `app/desktopGrid.js`. GTK supplies the count and timing. Press handles local interactions, release validates `_desktopClick` after hit testing and drag handling, and `stopped` dispatches only released clicks. Clear pending state on cancellation, unpaired release, long press and teardown. GTK can emit `stopped` before release.
- Route a single right-click through `DesktopManager.onReleaseButton()` and double-clicks through the application’s `handleDesktopGesture()`. Keep icon, widget and rubber-band interactions local. Guard the GNOME Shell menu action with `RemoteExtensionControl.isAvailable`.
- The layer-shell backend loads `OmarchyIntegration` through `dependencies/localFiles.js` when `environment.isOmarchy` is true. The app constructs it independently of `HyprlandIntegration`. Keep executable discovery and picker mappings in `app/integrations/omarchyIntegration.js`. Pass argument arrays to `Gio.Subprocess` and await completion asynchronously.

### Omarchy gesture checks

Check the launch environment for a nonempty `OMARCHY_PATH` and run `command -v omarchy-shell` in the same session. The startup log should report `omarchy-hyprland` and `layer-shell-desktop`. If the app starts at login, its environment can differ from your terminal’s.

Test on empty desktop space without Shift or Ctrl. Release both clicks and let GTK finish the sequence before starting the next test.

- Right-click once, dismiss the menu with a left-click, then right-click again. The menu should reopen.
- Double-click with the right button. Only the theme picker should appear. Double-click with the left button to open the background picker.
- Drag a selection rectangle and release. No picker should open.

A missing executable leaves the gestures inactive. If the command starts but fails, check the application log for `Omarchy image picker failed`. Run `node --test tests/desktop-gestures.test.cjs tests/desktop-backend.test.cjs` to check gesture dispatch and backend selection without opening the pickers.

## Geometry, layout and persistence

Start with `LayoutManager`, `WindowManager`, `DisplayGrid`, the monitor manager and the content-mode classes. `DesktopGrid` has intermediate classes in `app/desktopGrid.js`: `DrawGrid`, `ControlGrid`, `WidgetGrid`, then `DesktopGrid`. Read the current declarations rather than assuming direct inheritance from `DisplayGrid`.

- Distinguish monitor-global logical coordinates, monitor-local coordinates, window/content-local coordinates, usable geometry, margins and scale. Never mix coordinate spaces implicitly.
- Explicit content geometry and GTK-allocated content geometry have different authorities. Preserve the selected backend's contract.
- GDK monitor geometry does not necessarily reveal a Wayland window's global origin. Treat unknown offsets as unknown, particularly for cross-monitor drag and rubber-band selection.
- Layout profiles and saved positions are application-owned (`layouts.json`). Inspect profile identity and monitor correspondence before changing persistence. Monitor movement, primary designation, temporary geometry and monitor identity are distinct concerns.
- Preserve exact restoration when returning to known geometry, monitor-local placement, intentional user moves, grouping and existing grid/free-placement semantics. Do not let transient geometry changes overwrite canonical user intent.
- Preserve existing WebCoLa continuous constraint refinement and Hungarian discrete assignment responsibilities. Do not substitute a new placement algorithm without understanding its invariants and regression tests.
- Exercise monitor disconnect/reconnect, resolution changes, margins, multiple monitors, negative origins and layout transitions. Include widgets when testing layout changes.

## New Document templates

See [the template workflow](../adw-ding/templates.md). Trace GLib special directory lookup in `getTemplatesDir()`, the shared recursive monitor in `app/templatesScriptsManager.js`, and filtering, menu construction and `_newDocument()` in `app/desktopMenu.js`. Check unset and home roots, localized paths, empty and nested menus, hidden entries, extension stripping, live refresh and collision-safe copying. Keep the original file untouched.

## Nearby file sharing

Trace [Send to Mobile Device](../adw-ding/sharing.md) through `app/fileItemMenu.js`, `app/utils/gsConnect.js` and `app/utils/dbusUtils.js`. Check menu-time selection capture, device name collisions, disabled `shareFile`, service loss and mixed selections. Mock device actions for tests. LocalSend integration uses selection scripts outside the native GSConnect path.

## Right-click scripts

See [selection semantics and GNOME references](../adw-ding/scripts.md). Trace the script directory through `getScriptsDir()`, the live directory and submenu monitors in `app/templatesScriptsManager.js`, and the filter and launch path in `app/fileItemMenu.js`. Test file and folder selections, special icons, arguments with whitespace, environment delimiters and menu refresh after renaming or changing permissions. The monitor implementation also serves templates.

## Icons and file operations

Start at `app/desktopIconFactory.js` and follow the selected icon implementation. `DesktopIconItem` is a foundational icon class; inspect the current inheritance and wrappers for regular files, desktop launchers, AppImages, special folders, volumes, stacks and symlinks.

Preserve file identity, metadata, selection, sorting and launch trust semantics. Do not bypass executable trust or user confirmation checks. Handle broken symlinks and asynchronous file metadata changes explicitly. Keep thumbnail generation in the thumbnail subsystem (`app/thumbnails.js`).

## Drag, drop and clipboard

| File | Responsibility |
|---|---|
| `app/dragManager.js` | Local drag state, drag visuals and selection interaction |
| `app/gnomeShellDragDrop.js` | GNOME-specific drag integration |
| `app/dropSession.js` | Format routing, destination policy, action negotiation and accepted context |
| `app/contentReader.js` | Reading and classifying transfer representations |
| `app/clipboardManager.js` | Clipboard state and paste routing |

Keep negotiation separate from reading content and performing filesystem operations. Preserve the stable accepted-drop context across asynchronous reads. Read only the representations needed for the selected route. Preserve distinctions among file references, web links, text, file bytes and unsupported content. Verify cancellation, shutdown, action negotiation, copy/move semantics and cross-monitor coordinates. Do not assume Shell drag facilities are present on other compositors.

## Desktop process placement

DING selects `app-graphical-com.desktop.ding.slice` when `app-graphical.slice` is active. Otherwise it uses `app-com.desktop.ding.slice` under `app.slice`. The main scope is `com.desktop.ding-main-<pid>.scope`. Each native backend gets a separate `com.desktop.ding-backend-<widgetId>-<instance8>.scope`, where `<instance8>` is the first eight characters of the instance ID.

Keep slice discovery lazy in `DBusUtils.movePidToScope()`. The application starts `moveDingToSlice()` asynchronously and owns `dingScopePromise`, which resolves immediately in non-desktop mode. Await it in `newViewForInstance()` before initializing WebKit. The promise tracks the scope request, so verify actual placement with `systemctl --user show 'com.desktop.ding-*.scope' -p Id -p Slice -p ControlGroup`. Keep the `app-` prefix off scope names to avoid matching `app-.scope.d/` overrides.

## Widgets

- `app/widgetManager.js`: canonical widget lifecycle, configuration, placement and pinning state.
- `app/widgetRegistry.js`: widget descriptor discovery; inspect `widgets/*/widget.json` for actual descriptor conventions.
- `app/pinnedWindowManager.js`, `app/widgetWindow.js`: runtime pinned-window ownership and adapters.
- `app/htmlWidgetHost.js`, `app/htmlWidgetHostWithBackend.js`: HTML hosting and optional subprocess backend communication.
- `app/widgetWebContext.js`, `app/widgetApi.js`: shared WebKit runtime, messaging, widget API and content security policy.

Keep persistent widget state separate from transient host windows. Preserve instance identity, lifecycle cleanup, pin/unpin transitions, stacking and drag behavior. Do not treat widgets as ordinary automatically sorted icons. Verify floating and below-apps behavior in the affected backend. Preserve CSP boundaries and message validation; do not weaken security policy merely to make a widget load.

## GTK CSS provider precedence

`Preferences` in `app/preferences.js` assigns fixed priorities on the display.
From lowest to highest:

1. **600** — bundled `stylesheet.css` and generated selection colors.
2. **610** — optional `themes/<filename>` selected by `environment.themeFile`
   in `app/desktopBackend.js`.
3. **620** — optional personal overrides in `stylesheet-override.css`.

Keep each disk stylesheet in its own provider. The `reloadCSS` action refreshes
both independently. Removing a file clears its layer, while a parse error keeps
its last valid provider. See the [appearance guide](../adw-ding/appearance.md)
for configuration paths and supported filenames.

## GJS and GTK conventions

- Use existing ES-module and GI import patterns. Preserve GObject registration, properties, signals, virtual methods and lifecycle contracts.
- Distinguish getters and setters, static and instance methods, lexical ownership and anonymous callbacks during refactors. A graph symbol name alone is not a unique declaration identity.
- Follow existing Gio promisification, cancellable and asynchronous enumeration patterns. Handle cancellation and disposal races; clean up signals, sources, subprocesses and asynchronous operations with the owning component.
- Preserve compatibility checks and established GTK/Wayland workarounds until their removal is demonstrated safe.
- Follow repository ESLint configuration, existing four-space indentation, JSDoc conventions and Adwaita-aware CSS. Inspect neighboring code rather than imposing unrelated style changes.
- Maintain existing copyright notices, licensing and attribution; use Git history when moving or substantially rewriting inherited code.

## Build, tests and distribution

Inspect `meson.build`, `.gitlab-ci.yml`, `scripts/`, `tests/`, `data/com.desktop.ding.data.gresource.xml` and the GSettings schemas before modifying build or packaging behavior.

Typical checks (verify current CI commands and installed dependencies):

```sh
node --test tests/*.test.cjs
meson setup build
meson compile -C build
```

Use the repository's ESLint configuration and CI lint invocation. For an existing build directory, use the appropriate Meson reconfiguration rather than wiping it unnecessarily.

### Source installation

Meson defaults to extension mode. From the repository root, choose the shortcut for the requested layout.

| Layout | User (`~/.local`) | System (`/usr/local` by default) |
| --- | --- | --- |
| Standalone app (`-Dinstall_mode=app`) | `./scripts/local_app_install.sh` | `./scripts/system_app_install.sh` |
| Bundled GNOME extension | `./scripts/local_install.sh` | `./scripts/system_install.sh` |

Both app scripts use temporary builds. Run them as the regular user. The system app script uses `sudo` for the live install, which installs `/etc/apparmor.d/adw-desktop-icons` and restarts AppArmor if active. The local app script skips AppArmor. For packaging checks, set `DESTDIR` to an absolute staging directory to avoid privilege escalation and live post-install hooks.

Check `<prefix>/bin/adw-ding` and `<prefix>/share/com.desktop.ding/extension.zip`. The app scripts leave the GNOME companion ZIP packed. See `Install.md` for GNOME setup and dependencies.

The application ID is `com.desktop.ding`. The project supports extension-bundled and standalone application packaging; inspect current UUIDs and staging rules rather than hardcoding assumptions. Preserve resource paths, schema installation, launcher behavior, companion extension integration and AppArmor policy. Distribution scripts cover Arch, Debian, RPM and extension bundles. Do not publish packages as part of a routine code change.

Node tests use mocks and cannot establish real GTK/GJS or compositor behavior. Add focused regression tests for the owning subsystem, and explicitly identify necessary runtime checks. Layout, geometry, storage, clipboard, drop shutdown, icon metadata and symlink behavior have existing test areas worth consulting.

### Omarchy skill registration

In standalone mode (`-Dinstall_mode=app`), Meson installs `scripts/omarchy-skills.sh` beside `skills/` in the configured data directory under `adw-ding/`. The default paths are `/usr/share/adw-ding/omarchy-skills.sh` for Arch packages, `/usr/local/share/adw-ding/omarchy-skills.sh` for system source installs and `~/.local/share/adw-ding/omarchy-skills.sh` for user installs. Keep the entire skills tree and agent helpers out of extension-mode installs, the companion ZIP and the extensions.gnome.org ZIP. Run `bash tests/extension-packaging.sh` to verify the boundary.

Keep `adw-ding skill install`, `status` and `uninstall` in the early dispatch in `scripts/adw-ding.in`. The launcher invokes the helper through `/bin/bash` before layer-shell preloading or GJS startup. Run `node --test tests/omarchy-skills.test.cjs` as a regular user to check registration in a temporary home and the Arch installation notice.

## WebWidget Development

For creating, modifying, debugging, or reviewing
Adw-DING HTML WebWidgets, read
[WebWidget Development Skill](adw-ding-webwidgets/SKILL.md)
before proceeding.

This specialized skill includes the Widget API, CSP
profiles, canonical frontend and backend helpers,
CSS conventions, and implementation examples.

Use the supplied helpers rather than reimplementing
host communication, configuration, or backend IPC.
Load the referenced documentation as needed.


## Evidence limitations

This guide was prepared from an architectural investigation of commit `36c49165f6b64717d31d5e9426b4167028bf4269` and prior verified structural findings. It is a navigation and development guide, not a complete API specification. Recheck current source for exact signatures, inheritance, backend selection, profile identity, package configuration and line numbers. Dependencies such as the LibreTranslate submodule have their own pinned revisions; do not mistake working-tree dependency content for parent-repository Git content.
