# Startup debug branch

Branch: `debug/startup-branch`. This branch adds startup, layout, and transfer diagnostics on top of `main`. Full diagnostics are on when the runtime trace configuration file is absent. No environment variables or GSettings changes are required. Check `metadata.json` for the version under test; the branch is not tied to a particular release.

## Select tracing at runtime

Tracing uses the application's XDG configuration directory:

| Process | Default runtime file |
| --- | --- |
| Desktop app and GNOME Shell extension | `~/.config/com.desktop.ding/trace.json` |
| Command-line test app (`dingtest`, or `app/adw-ding.js` without `-E`) | `~/.config/com.desktop.dingtest/trace.json` |

When `XDG_CONFIG_HOME` is set, it replaces `~/.config`. The two selections are independent. The test app selects its directory before emitting `app.entry`; GNOME Shell always reads the desktop app's selection. The working directory has no effect.

Reading and monitoring are implemented in `utils/startupTrace.js`, rather than in separate extension or application code. GNOME Shell and the desktop app are separate processes, so each has its own instance of this utility. Both read `~/.config/com.desktop.ding/trace.json` and independently reload their local trace configuration when it changes; neither forwards the selection to the other. The test app's utility instance instead reads `~/.config/com.desktop.dingtest/trace.json`.

Each utility instance watches its configuration directory using `Gio.FileMonitor`; saving or atomically replacing the file reloads the selection without restarting. Creation of a previously missing directory is also detected. Allow about 100 ms for reload in each process. The file controls journal output; it is not a log destination or a replacement for normal application settings.

- Missing file: full existing tracing, including bounded payload previews.
- Valid file: only the named operations, with optional detail controls.
- Empty `operations`: diagnostic tracing off.
- Invalid JSON, unknown operations/keys or invalid types: warn once per distinct error and keep the previous configuration; initially, that means full tracing.
- Removing the file: restore full tracing. Ordinary application warnings/errors are unaffected by diagnostic filtering.

For example, trace just drag/drop and paste-as-link:

```sh
mkdir -p ~/.config/com.desktop.ding
cat > ~/.config/com.desktop.ding/trace.json <<'EOF'
{
  "operations": ["drag-drop", "paste-as-link"],
  "verbose": false,
  "payloadPreviews": true
}
EOF
```

For `dingtest`, use `~/.config/com.desktop.dingtest/trace.json` in the commands above. Use `$XDG_CONFIG_HOME` instead of `~/.config` if your session overrides it. Configuration belongs here alongside CSS overrides; generated custom link icons remain in `$XDG_DATA_HOME/<app-id>/link-icons`, normally `~/.local/share/com.desktop.ding/link-icons` or `~/.local/share/com.desktop.dingtest/link-icons`.

## Runtime JSON configuration

`trace.json` is input configuration. It contains one JSON object with only the keys below. Log event names such as `trace.configuration`, `operations.remote` and `shutdown.summary` are output emitted into the log; do not put them in this file or in `operations`.

| Configuration key | Required | Accepted value | Default when omitted |
| --- | --- | --- | --- |
| `operations` | Yes | Array containing any combination of the operation selectors listed below; an empty array disables diagnostic tracing. | No default: omitting this key makes the file invalid. |
| `verbose` | No | Boolean `true` or `false`; includes intermediate/polling records for selected operations when true. | `false` |
| `payloadPreviews` | No | Boolean `true` or `false`; includes payload text, file-reference previews and Shell target paths/names when true. | `false` |

This is the complete configuration with all accepted keys and all available operation selectors. Save this object as `trace.json` to select every group with verbose detail and payload previews, or remove selectors and change the booleans to narrow the output:

```json
{
  "operations": [
    "startup",
    "shutdown",
    "windows",
    "widgets",
    "files",
    "icons",
    "drag-drop",
    "shell-drag-drop",
    "clipboard",
    "copy",
    "paste",
    "paste-as-link",
    "file-operations",
    "desktop-mutation",
    "layout",
    "layout-profile",
    "layout-solver",
    "layout-reconcile",
    "layout-io",
    "layout-format"
  ],
  "verbose": true,
  "payloadPreviews": true
}
```

There are four accepted key combinations. Each optional boolean may be true or false, and each operation array may contain any valid selection:

```json
{"operations": ["shell-drag-drop"]}
```

```json
{"operations": ["shell-drag-drop"], "verbose": true}
```

```json
{"operations": ["shell-drag-drop"], "payloadPreviews": true}
```

```json
{"operations": ["shell-drag-drop"], "verbose": true, "payloadPreviews": true}
```

The following JSON Schema describes the accepted input. It is a schema reference, not configuration to paste into `trace.json`. Its `default` entries document the runtime defaults; the app supplies those defaults when reading a valid file.

```json
{
  "type": "object",
  "required": ["operations"],
  "additionalProperties": false,
  "properties": {
    "operations": {
      "type": "array",
      "items": {
        "type": "string",
        "enum": [
          "startup",
          "shutdown",
          "windows",
          "widgets",
          "files",
          "icons",
          "drag-drop",
          "shell-drag-drop",
          "clipboard",
          "copy",
          "paste",
          "paste-as-link",
          "file-operations",
          "desktop-mutation",
          "layout",
          "layout-profile",
          "layout-solver",
          "layout-reconcile",
          "layout-io",
          "layout-format"
        ]
      }
    },
    "verbose": {
      "type": "boolean",
      "default": false
    },
    "payloadPreviews": {
      "type": "boolean",
      "default": false
    }
  }
}
```

Key order does not matter. Duplicate operation names are accepted and deduplicated. `{}`, a top-level array or `null`, unknown keys/selectors, `"all"` as a selector, nonboolean options such as `"true"` or `1`, comments and trailing commas are invalid. A missing file restores full tracing; an invalid file retains the previous valid selection, or full tracing if none has been loaded.

## Operation selectors

The `operations` array accepts the following exact strings. Select any combination; duplicate names are ignored and unknown names invalidate the configuration. An empty array turns diagnostic tracing off. There is no `"all"` selector: omit the configuration file for full tracing, or list every selector explicitly.

* **`layout`** — Pipeline trigger, planned display manifest and flags, stage selection, execution order/timings, skipped stages and final placement outcome.
* **`layout-profile`** — Physical monitor collection/transport, desktop-window associations, profile candidates and matching decisions, selected profile and monitor correspondence.
* **`layout-solver`** — Detailed restore/affine/WebCoLa/Hungarian execution, fallback reasons, resulting coordinates, stacked originals and widget adaptation.
* **`layout-reconcile`** — Capture, accepted settled state, reconciliation inputs/results, per-record changes, placement authority and pending save identity.
* **`layout-io`** — Layout JSON reads, queued/coalesced saves and write attempts/results.
* **`layout-format`** — JSON decode, schema validation and JSON encode results.

* **`startup`** — App entry, options, dependencies, manager initialization and startup steps; Shell enable, launch, child exit/respawn, D-Bus ownership and general lifecycle; 5/15/30-second state and pending-span reports. Also includes diagnostic stages that do not belong to a more specific group.
* **`shutdown`** — Manager termination, extension disable, destruction, window unmap/unrealize and widget backend shutdown requests, plus the pre-cancellation `shutdown.summary`. Generic teardown events take precedence over their usual windows/widgets/files/clipboard groups. Shell drag cleanup remains under `shell-drag-drop`.
* **`windows`** — `windows.*`, `grid.*`, `geometry.*`, Shell window policy/management and Shell geometry delivery, plus the shared `layout.profile.monitors.*` records described below: creation, mapping, allocation, readiness/fallback and compositor policy observations. Generic teardown events belong to `shutdown`.
* **`widgets`** — Widget state loading, startup/layout, widget window events and backend selection, launch, protocol responsiveness, disconnection and process exit. Generic destruction/shutdown events belong to `shutdown`.
* **`files`** — Desktop folder monitoring, enumeration/metadata updates, refresh requests, desktop draw results. It does not enable file-transfer commands; those follow their transfer scope or `file-operations`.
* **`desktop-mutation`** — Serialized desktop update requests, lock acquisition/release, trigger, mutation ID, current owner, waiting count, wait/hold durations and errors. Outstanding wait/hold spans emit slow diagnostics after 1,000 ms. Verbose mode includes their begin/completion records. Independent of `files`.
* **`icons`** — Individual icon creation, loading, first snapshot, placement waits and placement resolution. Generic destruction belongs to `shutdown`. Normal verbosity suppresses intermediate snapshots and placement events.
* **`drag-drop`** — Desktop GTK drop offers, acceptance, classification, action/destination selection, execution, native finish and release. Its registered transfer scope also selects related content reads/decoding, placement, local writes/link creation and remote file-operation replies. It does not select Shell dock/actor discovery.
* **`shell-drag-drop`** — The Shell drag path in `app/gnomeShellDragDrop.js`, the app's extension-control D-Bus calls and the extension's service/hover handlers in `dingManager.js`. Selects target queries/results, actor/delegate matching, hover/cursor decisions, spring-open decisions and drop outcomes/cleanup. File operations dispatched by a registered Shell drag scope also follow this selection.
* **`clipboard`** — Clipboard creation/change/availability, offered formats, Paste as Link eligibility checks and their related content reads/decoding. Also selects unscoped `content.*` and other `clipboard.*` events. It does not select copy/cut publication or the execution of ordinary paste/paste-as-link, which have their own selectors; destruction belongs to `shutdown`.
* **`copy`** — Clipboard publication of selected file references for both Copy and Cut, including offered MIME/typed formats and bounded file summaries. It does not enable paste or remote copy/move operations.
* **`paste`** — Ordinary clipboard paste, captured position, decoded content, dispatch/write result, cancellation and completion. Related reader and file-operation events follow the registered paste scope. It does not enable Paste as Link eligibility checks or paste-as-link execution.
* **`paste-as-link`** — Executing Paste as Link: captured position, content read/decoding, file-reference normalization, local symbolic-link creation, cancellation and completion. Eligibility checks remain under `clipboard`.
* **`file-operations`** — Unscoped `operations.*`: reference normalization, incoming placement, copy/move partitioning/dispatch, chooser decisions, local links/content writes and remote service replies. Operations carrying a registered desktop-drop, Shell-drag or paste scope follow that scope's selector instead; selecting this group does not override a disabled originating scope. Generic operations destruction belongs to `shutdown`.

`trace.configuration` is a control acknowledgement outside these selectors and remains visible when the array is empty. Ordinary application warnings and errors are not controlled by `operations`. The `verbose` and `payloadPreviews` keys change detail for the selected groups; they are not values inside `operations`.

`verbose` and `payloadPreviews` default to `false` in a valid file. Normal detail omits intermediate byte-read, stream-open, text-decode, queue/mutation, snapshot and placement records; operation errors remain eligible for selected operations. Decoded completion summaries remain available. Set `verbose: true` to retain those intermediate records for the selected operations. Payload previews can include clipboard text and local paths; enable them only when useful.

A transfer captures its selection when its cancellation scope is created. Changing the file affects new transfers; existing ones finish under their original selection. Begun diagnostic spans also retain their selection through completion. This avoids unrelated clipboard reads and redraws appearing when only drag/drop is selected. Diagnostic transfer bookkeeping is bounded to the most recent 256 scopes in each process.

To stop diagnostic tracing, save:

```json
{"operations": []}
```

To restore the original full debug output, remove `trace.json`. The configuration file is optional and is not created by DING.

## Targeted diagnostic events

The names below are emitted into the log as the JSON `stage` field in `DING-STARTUP` records. They are not configuration keys or valid `operations` values. The operation selector determines which records are emitted; `verbose` and `payloadPreviews` determine their detail.

| Emitted log stage | Enabled by operation selector | What the log record reports |
| --- | --- | --- |
| `trace.configuration` | No selector required; emitted even when `operations` is empty. | The process-local active configuration: app ID, file path, mode, selected operations, verbosity and payload-preview setting. |
| `<stage>.slow`, for example `content.bytes.read.slow` | The operation owning that traced span. | A span is still outstanding after 1,000 ms, with span/transfer IDs, original stage and elapsed waiting time. |
| `desktop.mutation.*` | `desktop-mutation`. | Queued/acquired/released lock state, request trigger and owner, waiting count, wait/hold durations and failures; wait/hold slow events after one second. |
| `operations.remote` | The originating `drag-drop`, `shell-drag-drop`, `paste` or `paste-as-link` scope when present; otherwise `file-operations`. | Copy/move request begins, then receives a D-Bus reply or encounters an availability/dispatch error. |
| `widget.backend.*` | `widgets`; `widget.backend.shutdown` uses `shutdown`. | Backend selection, launch attempt, spawned PID, protocol responsiveness, disconnection, actual exit status/signal and shutdown request state. |
| `shutdown.summary` | `shutdown`. | Outstanding diagnostic spans, read spans, traced transfer IDs, active drop sessions, pending clipboard work and chooser state before cancellation. |

`<stage>` and `*` are documentation notation for event families, not literal values to configure. For example, selecting `"shutdown"` can emit a record whose `stage` is `"shutdown.summary"`.

Illustrative log output after loading `{"operations": []}` (this line is emitted into the log, not stored in `trace.json`):

```text
DING-STARTUP {"pid":1234,"seq":1,"elapsed_ms":10,"stage":"trace.configuration","applicationId":"com.desktop.ding","path":"/home/user/.config/com.desktop.ding/trace.json","mode":"selected","operations":[],"verbose":false,"payloadPreviews":false}
```

This record confirms that the process loaded an empty selection. `pid`, `seq` and `elapsed_ms` identify the emitting process, record sequence and time since process startup. `applicationId` and `path` identify the configuration being read. The output-only fields `mode`, `applicationId` and `path` are not accepted configuration keys. In full-trace mode the emitted record reports `operations: ["all"]`; that is a log summary, not an accepted input selector.

`trace.configuration` is a control acknowledgement and is emitted even when the selected operation list is empty. It is emitted on initial selection and whenever the effective selection or app-ID path changes; saving the same valid selection again does not repeat it. Invalid configurations retain the previous selection and produce the existing warning instead. Each process acknowledges its own configuration independently.

Slow-operation events fire once per outstanding traced span after one second. Completion removes its timer, and no recovery action or timeout is introduced. Normal verbosity still includes these events for selected operations, even when their intermediate read records are hidden. Nested spans can report the same stalled transfer at different stages; use IDs to distinguish them. Disabled operations create no slow timers.

For remote copy/move, `operations.remote` uses a span ID to correlate begin and result, alongside the originating `transferId` when available. `completion: "dbus-reply"` with `acknowledged: true` means the service replied without a D-Bus error. `acknowledged: false` records a reply error; `completion: "not-dispatched"` means the service was unavailable, and `completion: "dispatch-error"` means setup or dispatch threw. These events observe the existing callback and do not wait for filesystem completion or change callback behavior. The existing `remote-dispatch` records remain separate from acknowledgement.

Widget events are selected by `widgets`, with teardown events selected by `shutdown`. `widget.backend.ready` is emitted once per backend launch on its first response or event, with `evidence: "protocol-message"`. This confirms protocol responsiveness, not that the widget has rendered or finished initialization. `widget.backend.exit` records process wait results, including intentional termination, separately from stream disconnection. Widget and instance IDs correlate backend events; environment variables and message payloads are not logged by these lifecycle events.

`shutdown.summary` is selected by `shutdown` and captures state before manager teardown begins (`phase: "before-cancellation"`). Its `outstandingReadSpans` counts tracked byte/typed reads, not all reader objects; only enabled diagnostic spans are tracked. Span details are limited to 20 entries with a truncation flag. This snapshot identifies work that teardown must cancel; it does not prove cancellation completion, object garbage collection or remote filesystem completion. Compare it with subsequent destroy, cancellation and `app.shutdown` records.

## Capture a reproduction

Install the debug extension using the normal project installation procedure, then reboot and log in. For full startup capture, remove any trace selection file first. Confirm `DING-STARTUP` records are present. When the empty desktop occurs, leave it undisturbed for at least 35 seconds so the 5/15/30-second state dumps run. Note the initial DING PID and the visible symptoms.

Send SIGTERM only to that DING subprocess as in the original reproduction. Wait another 35 seconds after its replacement starts. Note the replacement PID and whether the desktop and widgets appeared. Keep the same settings and session.

DING startup logs are recorded in the systemd journal. DING does not write log files to your home directory. The commands below export journal records to files in your home directory for sharing.

Run these commands after the broken startup and SIGTERM/respawn so both processes are included.

Export only the debug records from the current boot:

```sh
journalctl -b _UID="$(id -u)" -o short-precise --no-pager |
  rg 'DING-STARTUP' > ~/ding-startup.log
```

To also include DING messages and matching GTK/GJS warnings:

```sh
journalctl -b _UID="$(id -u)" -o short-precise --no-pager |
  rg -i 'DING-STARTUP|ding|GtkOverlay|snapshot|allocation|system-run-symbolic' \
  > ~/ding-startup-with-warnings.log
```

These filters require `rg` (ripgrep). Keep a full copy too, since filtering can omit unrelated-looking warnings or stack-trace continuation lines:

```sh
journalctl -b _UID="$(id -u)" -o short-precise --no-pager > ~/ding-startup-full.log
```

The Shell forwards subprocess output, so the PID inside each JSON record is more useful than the journal sender PID for separating the two app lifetimes. IDs and elapsed times are process-local; compare stage sequences across PIDs.

## Reading the trace

- `app.*` and `manager.component` show initialization milestones.
- `shell.*` records session readiness, D-Bus name ownership, geometry delivery, child creation/exit/respawn, and management of desktop/widget windows.
- `files.*` records monitor registration/events, enumeration, metadata queries, cancellations, errors, and result counts. `files.refresh.queued` and `files.refresh.replay` show when an overlapping folder change is deferred and processed. `files.preferences.desktopFolder` shows whether Preferences read the default desktop folder when opened or updated by the settings monitor.
- `shell.geometry.layoutMode.*` traces the Mutter layout-mode query and any default. `geometry.layoutMode.changed` shows when the app observes a new mode. `shell.geometry.margin.*` shows when the shared margin timer is cancelled or settles.
- `windows.*` and `grid.*` distinguish creation, mapping, allocation, the existing two-second fallback, and the first overlay snapshot.
- `desktop.mutation.queued`, `desktop.mutation.acquired` and `desktop.mutation.released` show queue requests and lock ownership under the separate `desktop-mutation` selector.
- `desktop.icons.wait` reports the input count and the number of displayed icons or stack markers being awaited.
- `icon.load`, `icon.placement.wait`, and `icon.placement.resolved` identify each anonymous item and distinguish snapshot completion from destruction or the cannot-be-shown fallback.
- `widgets.*` and `widget.window.*` show widget state loading, layout, and pinned window mapping.
- `startup.state` reports window/container/overlay allocations and pending icon state at 5, 15, and 30 seconds. `startup.pending` gives each outstanding span and how long it has waited. Timers cannot report while the main thread is blocked.

A completed draw means the application promises settled, not proof of compositor presentation. Overlay/icon snapshot observations provide additional evidence, which should be compared with Shell window management and the observed desktop.

The patch adds no recovery timeout, promise resolution, or forced redraw. Logging and promise observation can still affect timing. Per-frame logging is avoided; regular desktop updates continue to produce diagnostic records in this branch. Item IDs do not expose filenames; the surrounding journal can contain normal application paths, window titles, and other applications' messages.

## Clipboard and drag/drop diagnostics

Transfers use the same `DING-STARTUP` journal records, subject to runtime selection:

- `clipboard.*`: published copy/cut references, offered formats, paste/link eligibility, captured positions, outcomes, cancellation, and destruction.
- `drop.*`: offered MIME/typed formats and actions, routing, classification, destination decisions, captured context, execution, cancellation, and native finish. `drop.finish.begin` records the attempt; `drop.finish` confirms the native finish call returned. `drop.files.route` identifies whether file references were routed to an icon or the grid, with the reference count and action. Repeated hover decisions are suppressed.
- `content.*`: requested and returned MIME types, typed reads, transferred byte counts, read limits, timeouts, stream closure, text encoding and decoded previews, cached reuse, URI classification, image dimensions, and fallback errors. These records observe existing reads without requesting extra data.
- `operations.*`: normalized references, placement, copy/move partitioning, chooser responses, symbolic links, and content writes.

Match `sourceId` and `transferId` across records. A source identifies the clipboard or native drop; a transfer identifies its cancellation scope. Span `id`, `result`, and `duration_ms` link operation beginnings to their outcomes. Replaced or cancelled transfers retain their original identities.

Payload diagnostics include text/HTML, URLs, titles, filenames and file URIs. Text previews are limited to 1,024 characters; lists show at most 20 entries, with original counts and truncation flags. Binary bodies are omitted; size, format and available image dimensions are logged. These logs can contain clipboard content and local paths, so inspect them before sharing.

`completion: "remote-dispatch"` means a copy/move request was handed to the remote file-operation service. It does not confirm filesystem completion. `operations.content.write` reports the local writer's returned `written` value; `operations.links.complete` reports completion of local symbolic-link creation.

## GNOME Shell drag/drop diagnostics

Select `shell-drag-drop` independently of `drag-drop` to diagnose transfers onto Shell actors such as dock app/location targets. The app and extension each apply their own runtime selection. For a desktop session, both read `~/.config/com.desktop.ding/trace.json`; when running `dingtest`, enable this selector separately in `~/.config/com.desktop.dingtest/trace.json` for the client and in the desktop file for GNOME Shell.

```json
{"operations": ["shell-drag-drop"], "verbose": false, "payloadPreviews": true}
```

* `shell.drag.dbus.call` observes `getShellGlobalCoordinates`, `getDropTargetAppInfoDesktopFile` and `setDragCursor`. Verbose records include each request and completion, method, client/server side, process-local request/span IDs, coordinates or cursor argument, returned value, duration and errors. These records do not change D-Bus signatures or return values.
* `shell.drag.dbus.result.<method>` reports changed target/cursor query results in normal mode. Pointer-coordinate polling is verbose-only; errors remain visible for the selected operation.
* `shell.drag.target` reports effective coordinates, picked actor, matched actor/delegate, match depth/reason (`appInfo`, `location` or `none`) and returned target, including the `"null"` sentinel. `shell.drag.actor.scan` adds each step of the existing search, bounded to ten actors, in verbose mode.
* `shell.drag.hover` and `shell.drag.hover.clear` show synthesized hover entry, target changes, disable and timer expiry. Repeated hover refreshes are verbose-only.
* `shell.drag.cursor` shows the requested/resolved cursor, whether the override was applied and rejection/reset reasons such as no grab, Shell-stage grab, modal grab or no owned current grab. `shell.drag.app.cursor` records app-side cursor requests and releases; `shell.drag.app.compatibility` records app/file-type compatibility and the folder-hover preference, while `shell.drag.app.cursor.error` reports cursor decision failures.
* `shell.drag.start`, `shell.drag.app.target`, `shell.drag.scan`, `shell.drag.poll.*` and `shell.drag.spring.*` show app-side selection count, normalized target, scan attempts, polling errors/stops and folder spring-open decisions. Scan attempts are verbose-only.
* `shell.drag.drop.*` and `shell.drag.destroy` record dispatch kind (application, trash or files), rejection/error, synchronous drop result and drag cleanup. A successful synchronous result confirms handling/dispatch, not remote file-operation completion; use `operations.remote` for service acknowledgement.

Actor/delegate summaries contain anonymous process-local IDs and bounded type/name strings. They do not serialize or retain Shell objects. `payloadPreviews: false` redacts returned path/URI strings and actor names while retaining IDs, types, target kind/reason, coordinates, counts and the `"null"` sentinel. Binary data, arbitrary actor properties and full object graphs are never logged.

Normal mode suppresses unchanged targets/results/cursor decisions. Verbose mode includes every polling call, scan and repeated hover decision. Deduplication resets when the effective configuration changes. IDs are process-local: compare client/server method, coordinates, timestamps and returned values across PIDs rather than matching request IDs between processes.

## Maintaining the branch

Rebase the diagnostics history on the feature branch being tested. Both Meson installation and the normal ZIP export include the shared `utils/startupTrace.js` helper automatically.

## Desktop mutation lock diagnostics

Use `{"operations":["desktop-mutation"]}` to trace only serialized desktop updates. The lock is the existing promise queue: every request keeps its turn, and failures release ownership before the next request runs.

`desktop.mutation.queued` records a request and the current lock owner; `desktop.mutation.acquired` records ownership with `locked: true`; `desktop.mutation.released` records `locked: false`, `result` (`complete`, `skipped` or `error`) and hold duration. Draw requests also report `drawOutcome`: `complete` after drawing finishes, or `skipped` when the draw guard returns early. A skipped draw includes `skipReasons`, containing `waiting-for-startup` while the startup gate is set, `no-file-list` when the file list is absent, or both. These fields appear at normal verbosity with only `desktop-mutation` selected; they do not require `files`. `mutationId` identifies the request, `ownerId` and `ownerTrigger` identify the current holder, `waitingCount` excludes the holder, `wait_ms` measures time until acquisition, and `held_ms` measures execution time. An unlocked release can still have waiting requests; the next request acquires in the following promise turn.

Triggers are `startup-draw`, `redraw` (fallback for callers without a specific redraw reason), `folder-refresh` (updated folder contents), `sort-by-position`, `geometry-change`, `preference-keep-arranged`, `preference-unstacked-types`, `preference-keep-stacked`, `preference-sort-order`, and `preference-icon-size`. Callers without an explicit trigger are labeled `unspecified`; `operation` also records the callback function name.

Redraw callers supply these specific `trigger` values, also reflected in `ownerTrigger` while they hold the lock:

- `gtk-icon-theme-changed`: the `Gtk.IconTheme::changed` signal, including icon-cache changes detected by GTK.
- `gtk-theme-name-changed`: GTK's `gtk-theme-name` setting notification.
- `preference-accent-color`: the older GNOME accent-color setting callback after its 500 ms delay.
- `preference-dark-text-in-labels`: the desktop label text-color preference changed.
- `preference-show-link-emblem`: the link-emblem preference changed.
- `preference-show-image-thumbnails`: the GNOME Files thumbnail preference changed.
- `drag-keep-arranged`: an icon drag requests redisplay with Keep Arranged enabled.

These labels identify the immediate callback requesting the redraw. For example, `gtk-icon-theme-changed` confirms GTK's signal fired; it does not establish which external process changed the icon cache.

`desktop.mutation.wait.slow` reports a request waiting at least 1,000 ms, including the current owner's ID/trigger and waiting count. `desktop.mutation.hold.slow` reports a holder still running after 1,000 ms. Each fires once per span; these diagnostics do not time out, cancel or unlock work. Set `verbose` to `true` to include `desktop.mutation.wait` and `desktop.mutation.hold` begin/completion records. Payload previews do not change these records.


## Layout diagnostics

Operation selection controls scope; `verbose` controls detail within the selected
scope. All selectors are independent: `layout-profile` does not enable `layout`
or solver/reconciliation payloads. To investigate physical monitor/profile matching:

```json
{
  "operations": ["layout-profile"],
  "verbose": true,
  "payloadPreviews": true
}
```

Use the existing desktop or dingtest `trace.json` location described above.
For the pipeline overview, select `layout`. Add `layout-solver` for detailed
coordinate adaptation, `layout-reconcile` for remembered-state decisions,
`layout-io` for actual file access, `layout-format` for JSON interpretation, or
`desktop-mutation` for queue ownership and waiting.

The diagnostic branch collects a complete `layoutChangeFacts` record for the
manifest and `layout.plan.stages`, including request reasons, icon-size
direction, profile status, mode, and reference area/grid comparisons. The
pipeline selector receives only the individual inputs needed to choose stages;
the remaining facts describe the request and do not change its behavior.
Unknown reference comparisons and icon-size directions are recorded as `null`.

`startup.animation` indicates whether startup uses a fade. With `files`
selected, `desktop.redisplay.fadeOut` shows whether outgoing monitor fades
finished or reached the timeout, `desktop.redisplay.fadeIn` reports the incoming
fade request, and `desktop.redisplay.bounce` identifies whole-window animation
requests, including icon-size changes.

For margin glides, `files` records `desktop.redisplay.iconTransitions` with
the number of moving icons. Verbose `layout-solver` with payload previews
records `layout.solver.widgets.transitionSnapshots` with the starting and
ending bounds of matched widgets.

For overcrowded grids, `layout.solver.assign` reports `result: "partial"`,
`reason: "overcrowded-grid"`, and icon, cell, and unassigned counts. A
completed assignment span can contain this partial result; excess icons use
sequential fallback and may not be shown. `layout.solver.fallbackMonitor`
reports the search origin on both axes and the chosen monitor and squared
distance. Successful selections require verbose mode.

`layout.reconcile.skipped` records when icons have yet to attach to grids.
`layout.reconcile.dropPositions` reports incoming destinations captured before
placement. `layout.reconcile.pruned` counts removed icon and widget placements.
Verbose reconciliation output identifies removed records and the corresponding
save request.

| Operation | Normal output | Additional verbose output |
| --- | --- | --- |
| `layout` | `layout.plan.stages` decision predicates, reference geometry/grid matches, icon-size direction and selected stages including reference protection; `layout.pipeline.stage` ordered begin/complete/error/skipped records; `layout.place` final placement span/outcome | `layout.plan.manifest`: full request, all flags, source profile, monitor mapping, grid geometry and relevant preferences; pre-display manifests include icon inputs and widget placements; placement results |
| `layout-profile` | `layout.profile.select.*` exact/unique/new/ambiguous selection outcomes; `layout.profile.monitors.*` transport/application status | Physical and logical monitor snapshots, candidate rejection explanations, member match scores/reasons, correspondence, selected saved profile and backing file, grid/window associations |
| `layout-solver` | `layout.solver.restore/transform/refine/assign/stack/widgets` execution spans and fallback reasons | Per-stage coordinate results, original stacked positions and widget adaptation output |
| `layout-reconcile` | `layout.reconcile.capture/update/accept` spans and failures | Input snapshot, previous/resulting remembered state, intentional-edit arguments, added/updated/retained/removed records, authority changes and pending save ID |
| `layout-io` | `layout.io.read`, `layout.io.load`, `layout.io.write.queue`, `layout.io.write.prepare`, `layout.io.write`: read/load, coalescing, write preparation and completion/failure | Raw JSON read, including malformed input; loaded state |
| `layout-format` | `layout.format.decode/validate/encode` spans and errors | Decoded JSON, validation input/result, exact state and serialized JSON passed to the writer |

These are emitted `stage` names, not extra configuration selectors. A completed
method span means it returned; a nested event can still report a fallback.
Sequential placement remains authoritative. Missing manifest fields are encoded
as `{"absent":true}`, distinct from explicit `false` flags. Pruning preserves
positions for items still present on the desktop, including collapsed icons and
hidden widgets. Failed writes retain their pending request for the existing retry path.

### Physical monitors, windows and saved profiles

`layout.profile.monitors.*` is shared: selecting **either `windows` or
`layout-profile`** emits it. Selecting both emits each record once. All other
profile matching events require `layout-profile`; window mapping/allocation and
compositor policy events retain their existing selectors.

The extension emits `collected` and `sent` snapshots, followed by `dispatched`,
or a skipped-send reason when there are no monitors/remote actions. `sent` means
about to dispatch; `dispatched` means the action call returned, not application
acknowledgement. Snapshots contain logical geometry and each logical monitor's
physical members (connector, vendor, product, serial), including mirrored groups.

WindowManager emits `received` (with queue/superseded-pending status), `decoded`,
`unchanged`, `windows-created`, and `applied`. The decoded event identifies
geometry changes; the applied event also identifies profile changes, including
membership-only changes with unchanged geometry. Creation/application payloads
connect `monitorIndex` to `gridId`, `windowId`, `windowTitle`, geometry,
`physicalMembers`, and cached `sourceMonitorReferences`, alongside active and
source profile keys. `correspondenceAvailable: false` means the cache has not
been established or has been invalidated; empty references must not be treated
as proof of a match. Diagnostics do not recompute matching or change the cache.

Profile events complete the chain:

* `layout.profile.physical-match`: compared members, score, and vendor/product
  conflict, serial conflict/match, or connector fallback/mismatch reason.
* `layout.profile.correspondence`: score matrix, saved monitor references,
  current indices and the resulting correspondence. Matching requires a unique
  best match in both directions, with the existing unique exact-identity fallback.
* `layout.profile.candidate`: candidate key and acceptance/rejection, with
  namespace/count mismatch or dimensions/correspondence evidence.
* `layout.profile.select.output`: current live configuration, active saved key,
  adaptation source key, cached correspondence, selected saved snapshot and
  backing `layouts.json` path. Repeated identical selection payloads report
  `unchanged: true` instead of dumping the same saved snapshot. This does not
  dump every stored profile.

Monitor indices are local to a snapshot and can change after reconfiguration.
Grid/window IDs are process-local and must be read with `pid`. Compare the
extension and application snapshots using physical membership and geometry;
there is no cross-process window ID or added transport field.

### Correlation and payload controls

`layoutId` connects planning and execution. `mutationId` and `trigger` connect
pipeline work to the serialized desktop update when available. `saveId` connects
reconciliation and queued requests to serialization and the eventual write.
Startup reads may precede any desktop mutation and therefore have no mutation ID.

Normal verbosity reports summaries. Verbose mode adds complete payloads.
`payloadPreviews: false` retains structure, numbers and boolean flags but anonymizes
string values and identity keys, including file paths, monitor identities and
profile keys. Raw JSON is redacted as a string in that mode. Enable both controls
for complete physical identifiers, matching explanations and exact JSON captures.

Verbose payloads are emitted as numbered chunks without silent truncation.
Group records by process `pid` and `payloadId`, verify that all `parts` are present,
sort by `part` (starting at 1), concatenate the decoded `chunk` strings, then parse
that concatenation as JSON. Journal loss can leave a payload incomplete; the part
count makes this visible. Payloads are collected only when verbose tracing is
selected. The existing journal export commands capture these records unchanged.
