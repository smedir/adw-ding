---
name: adw-ding-webwidgets
description: Create, modify, debug and package Adw-DING desktop web widgets using HTML, CSS, JavaScript, the injected Ding API and optional native GJS backends. Use for widget UI, preferences, persistence, pinning, drag handles, theme integration and system data.
---
# Adw-DING WebWidget development

## Workflow
1. Determine the widget purpose, data source, interaction, size and configuration. Prefer a frontend-only widget unless native access is necessary.
2. Inspect an installed or shipped widget's `widget.json` and registry conventions before constructing a manifest. The supplied references establish optional fields but not the complete required manifest schema or backend launch declaration. Never guess those fields. Locate examples with `find "${XDG_DATA_HOME:-$HOME/.local/share}/com.desktop.ding" /usr/share /usr/local/share -name widget.json -print 2>/dev/null`; also inspect the application's actual installation directory. If unavailable, request a working manifest.
3. Build in a staging directory; include all local assets, helper modules, optional preferences and backend. Use a unique widget ID following the verified registry conventions. Do not overwrite existing widgets or instance state.
4. Validate JSON, JavaScript syntax, relative paths, dependencies and backend protocol. Install into the verified user widget registry directory, following the existing widget layout. Use the widget picker to instantiate it; do not invent a CLI installation action. If discovery requires refresh, verify the supported refresh/restart procedure first.
5. Test in Adw-DING, not merely a browser. Report actual test results and untested behavior separately. Deliver a complete widget directory or archive with installation instructions and dependencies.

## Included resources
- `references/Widget_API.md`: full host API, preferences, IPC, rendering and lifecycle contract. Read relevant sections before implementing.
- `references/Widget_CSP_Profiles.md`: security model. Strict is active; the API reference specifies HTTPS for remote connections, so prefer HTTPS.
- `helpers/widgetHelper.js`: actual ES module exporting `DingClient` and `dingClient`. Copy into the widget (may rename to `ding-client.js`, matching imports).
- `helpers/ding-widget.css`: optional host-state styling.
- `helpers/backEndApp.js`: actual GJS backend base class and runner.
- `examples/calendarBackend.js` and `examples/metricsBackend.js`: native backend implementations; adjacent `backEndApp.js` satisfies their imports. These are backend examples, not complete installable widgets.
- `examples/frontend.md`: frontend and preferences patterns.

### Finding this skill on Omarchy

The standalone application's `omarchy-skills.sh` helper sits beside `skills/` under `/usr/share/adw-ding/` (Arch), `/usr/local/share/adw-ding/` (system source install) or `~/.local/share/adw-ding/` (user install). The packaged skill lives at `skills/adw-ding-developer/adw-ding-webwidgets/` relative to that directory.

Run `adw-ding skill status` to check discovery. On request, `adw-ding skill install` links all three skills for the regular user and exposes this one directly as `adw-ding-webwidgets`. These commands manage agent documentation only. Use the widget workflow above to install a widget.

## Restyle an existing widget

Match the manifest ID, including the size variant. `app/widgetRegistry.js` scans `$XDG_DATA_HOME/<app-id>/widgets` (normally `~/.local/share/com.desktop.ding/widgets`) before system roots in `XDG_DATA_DIRS` order. A valid local definition overrides the whole system definition with the same ID. Edit its linked CSS in place after backup. If only the system version exists, copy its complete trusted directory to the user root, keeping the ID. Reserve a unique ID for new widgets. Never edit packaged files for a personal customization.

Trace actual stylesheet links from the main page and separate preferences page. Shared CSS changes affect every instance of that definition. Refresh registry discovery for new or removed overrides. After editing or rolling back widget content, save pending edits and prefer cycling **Show desktop widgets** off, waiting for teardown, then back on. This restarts all widget hosts. Leave an initially disabled display disabled. For preferences-only changes, reopen the preferences window. GTK `reloadCSS` does not refresh WebKit and `closeWidget` deletes the instance. See [the operational workflow](../../adw-ding/customization.md#edit-a-specific-webwidget) for restart scope and recovery.

## Widget layout
Use `widget.json`, a verified HTML entry point (normally `index.html`), local JS/CSS/assets, optional `prefs.html`, and optional backend files. The manifest may declare `prefs`, `pinnable` (default false), and `chrome` with `showPrefsButton`, `showCloseButton`, `showMoveButton`, `showPinButton` (each defaults true). Preserve the exact required fields and backend declaration from a working manifest. Use relative paths within the widget root. No symlinks or traversal. The host serves resources via `ding-widget://` and owns outer rounding/clipping. Keep the outer background radius zero.

## Frontend contract
The WebKit host injects `window.ding` at document start. Wait for a valid instance ID and host/config initialization. Use `DingClient` unless the widget is purely visual. Do not call internal host hooks or invent bridge methods. The helper has a 10-second default timeout for promise requests.

| Helper | Contract |
|---|---|
| `dingClient({mode, timeoutMs})` | Construct client; mode optionally `widget` or `prefs` |
| `getHostState()` | Latest snapshot or null |
| `onHostState(cb)` | Subscribe; returns unsubscribe; replays cached state |
| `isPinned()`, `isPinnable()`, `isSelected()`, `isEditMode()`, `isWidgetEditMode()` | Host-derived booleans; editMode means raised layer, not local editor |
| `getConfig(opts)` | Async instance config or null |
| `setConfig(config, opts)` | Replace entire config; fire-and-forget, not durable acknowledgement |
| `patchConfig(patch, opts)` | Read/merge/write; objects recursively merge, arrays replace, null replaces, undefined preserves; not atomic |
| `onConfigChanged(cb)` | Config and metadata subscription, cached replay |
| `onVisibilityChange(cb)` | DOM visibility subscription; not a guaranteed compositor visibility signal |
| `setPinned(bool)` | Request host pin transition; requires pinnable |
| `beginPinnedEdit(editing=true)` | Host pinned edit transition, not local editor |
| `beginPinnedWindowMove(event)` | Translate pointer event into native move request |
| `setDraggable(target,{exclude})` | Replace widget-local drag regions from elements, selectors, collections or rectangles |
| `clearDraggable()` | Clear all regions |
| `attachPinnedMoveHandle(element,opts)` | Native move handler; options allowWhen, ignoreSelector, eventName; returns cleanup |
| `bindPinnedHoverChrome(element,opts)` | Hover class helper; hoverClass, hideDelayMs, onlyWhen; returns cleanup |
| `createWidget(widgetId,opts)` | Request compatible/same-type instance; inheritPinned defaults true; initialPinned override; host validates |
| `removeWidget()` | Request removal of current instance; destructive; user-driven only |
| `backendRequest(name,payload,opts)` | Promise RPC |
| `backendSend(name,payload)` | Fire-and-forget backend event |
| `onBackendEvent(cb)` | Subscribe to (name,payload) |
| `log`, `warn`, `error` | Host logging with console fallback |
| `destroy()` | Unsubscribe and clear draggable regions; separately clean up own timers and handlers |

Raw bridge additionally provides `getInstanceId`, `getConfigCached`, `saveConfig`, `onHostStateChanged`, `onConfigChanged`, `onBackendEvent`, `post`, `log`, and pin/drag/backend methods. See full API for exact message shapes. Prefer host-confirmed external HTTP(S) link handling; no arbitrary navigation/downloads. Do not depend on low-level openPreferences support: use the host gear.

## State, preferences and appearance
- Host state is authoritative. Pinning, unpinning, pinned edit and reparenting can recreate the WebView. Persist meaningful state before transitions and rebuild from config and host state on every load. Do not assume initial false values are final.
- Config is per instance. Preserve unrelated keys, serialize writes from a single view, avoid concurrent read-modify-write from widget and preferences. Subscribe to config pushes in both views. Do not write on every render or echo incoming config back to host.
- Preferences run in a separate WebView with `ding.mode === 'prefs'`; the host manages the gear, lifecycle and selection. Declare the relative prefs path. Do not assume shared JS memory.
- Use host-owned `body[data-theme]`, `.ding-edit-mode`, `.ding-selected`, `.ding-pinned`, `.ding-reduced-motion`, and `html[dir]`. Never toggle these yourself. Use logical CSS properties, accessible controls, keyboard focus, reduced-motion rules and responsive layout.
- Raised-layer dragging uses widget-local rectangles; pinned-window movement uses native move requests. Recompute regions after actual layout changes, not every frame; exclude buttons and inputs. If suppressing host move chrome, supply your own pinned move handle. Prefer host chrome by default.
- Prefer transform/opacity animation, bounded timers and event-driven updates. Stop unnecessary work when hidden where appropriate; clean up on teardown. Avoid retry storms during reload; bundled fetches may temporarily fail or return synthetic responses.

## Native backend
Use only for OS APIs, local data or other justified native work. A backend is executable user-session code, not a security sandbox. Declare dependencies and capabilities. Verify the actual backend manifest syntax against a shipped backend widget. The host exchanges newline-delimited JSON over stdin/stdout. Reserve stdout for the protocol and send diagnostics through helper logging or stderr.

For desktop resource diagnostics, trigger a backend request first. DING selects `app-graphical-com.desktop.ding.slice` when `app-graphical.slice` is active. Otherwise it uses `app-com.desktop.ding.slice` under `app.slice`. The main scope is `com.desktop.ding-main-<pid>.scope`. Each native backend gets a separate `com.desktop.ding-backend-<widgetId>-<instance8>.scope`, where `<instance8>` is the first eight characters of the instance ID.

Host messages: `hello` with instanceId/widgetId/mode/config; `request` with id/method/params; `event` with name/payload; `shutdown`. Backend messages: `response` with id/ok/result or error; `event` with name/payload; `log` with level/message. JSON only; no GObjects or circular data. Use `BackendApp.registerMethod(method, handler)` where handler receives `(params, ctx)` and may be async. Override `onHello(ctx)`, `onHostEvent(name,payload)`, `onShutdown()` as needed. Use `sendEvent`, `sendLog`, `log/warn/error/debug`, `context`, and `runBackend(Class)`. GJS subclasses use `GObject.registerClass`. Backend work starts on hello; frontend helper sends a readiness event to trigger lazy startup. Register frontend event listeners early and request a snapshot to recover missed initial events. Clean up GLib sources and connections on shutdown; base handles EOF and signals. Validate method inputs and return bounded JSON results. Never expose arbitrary shell execution RPC.

Reference examples: calendar uses EDataServer/ECal/ICalGLib, `getSnapshot` and `update` events; metrics uses GTop/UPowerGlib, `getSnapshot`, `setPeriodMs` (250–10000 ms), `metrics` events with `{snapshot}`. Verify GI dependencies locally; don't install system packages without authorization.

## Security and reliability
Strict CSP is the production baseline. Bundle scripts, styles, fonts and other assets locally; no remote scripts/styles, eval, workers or frames. HTTPS fetch must satisfy server CORS; do not bypass security controls. Render external text with textContent, validate URLs and JSON, avoid injecting untrusted HTML. Never store secrets in widget config or shared WebKit storage. Native backends have user privileges; minimize access, disclose network/file operations, and never silently execute downloaded code. CSP and filesystem confinement reduce risk, not eliminate it. Do not weaken CSP to make a widget work.

## Acceptance checklist
- Manifest validated against actual working schema; all paths and dependencies present.
- Widget loads, displays correctly, and recovers from unavailable data.
- Preferences persist and propagate without losing unrelated config.
- Multiple instances remain independent; pin/unpin and rehost preserve meaningful state.
- Drag handles do not swallow controls; host chrome and keyboard accessibility work.
- Light/dark, RTL, reduced motion, scaling and resize tested where applicable.
- Backend starts, responds, emits updates and shuts down cleanly; no protocol pollution or runaway timers.
- Test actual target compositor; do not claim GNOME/Hyprland/Sway parity without testing.
- Deliver complete files and disclose remaining limitations. If manifest or install contract is missing, obtain a real example rather than claiming installability.
