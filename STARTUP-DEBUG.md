# Startup debug branch

Branch: `debug/startup-branch`. This separate diagnostics branch is intended to be rebased onto the latest `main` as needed. Full diagnostics are on when the runtime trace configuration file is absent. No environment variables or GSettings changes are required. Check `metadata.json` for the version under test; the branch is not tied to a particular release.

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

The allowed operation names are:

| Operation | Records selected |
| --- | --- |
| `startup` | App/manager initialization, Shell launch and general lifecycle |
| `shutdown` | Termination, destruction, disable, unmap/unrealize |
| `windows` | Grid/window mapping, allocation, Shell window policy and geometry |
| `widgets` | Widget startup, layout and widget windows |
| `files` | Folder monitoring, enumeration and desktop redraw |
| `icons` | Individual icon lifecycle/loading/placement |
| `drag-drop` | Drop negotiation and its associated content/file operations |
| `clipboard` | Clipboard availability, link eligibility and associated reads |
| `copy` | Clipboard copy/cut publication |
| `paste` | Ordinary paste and its associated content/file operations |
| `paste-as-link` | Paste as Link and its associated content/link operations |
| `file-operations` | File operations without a registered drag/paste scope |

`verbose` and `payloadPreviews` default to `false` in a valid file. Normal detail omits intermediate byte-read, stream-open, text-decode, queue/mutation, snapshot and placement records; operation errors remain eligible for selected operations. Decoded completion summaries remain available. Set `verbose: true` to retain those intermediate records for the selected operations. Payload previews can include clipboard text and local paths; enable them only when useful.

A transfer captures its selection when its cancellation scope is created. Changing the file affects new transfers; existing ones finish under their original selection. Begun diagnostic spans also retain their selection through completion. This avoids unrelated clipboard reads and redraws appearing when only drag/drop is selected. Diagnostic transfer bookkeeping is bounded to the most recent 256 scopes in each process.

To stop diagnostic tracing, save:

```json
{"operations": []}
```

To restore the original full debug output, remove `trace.json`. The configuration file is optional and is not created by DING.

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
- `files.*` records monitor registration/events, refresh overlap, enumeration, metadata queries, cancellations, errors, and result counts.
- `windows.*` and `grid.*` distinguish creation, mapping, allocation, the existing two-second fallback, and the first overlay snapshot.
- `desktop.queue` separates queued operations from running `desktop.mutation`.
- `icon.load`, `icon.placement.wait`, and `icon.placement.resolved` identify each anonymous item and distinguish snapshot completion from destruction or the cannot-be-shown fallback.
- `widgets.*` and `widget.window.*` show widget state loading, layout, and pinned window mapping.
- `startup.state` reports window/container/overlay allocations and pending icon state at 5, 15, and 30 seconds. `startup.pending` gives each outstanding span and how long it has waited. Timers cannot report while the main thread is blocked.

A completed draw means the application promises settled, not proof of compositor presentation. Overlay/icon snapshot observations provide additional evidence, which should be compared with Shell window management and the observed desktop.

The patch adds no recovery timeout, promise resolution, or forced redraw. Logging and promise observation can still affect timing. Per-frame logging is avoided; regular desktop updates continue to produce diagnostic records in this branch. Item IDs do not expose filenames; the surrounding journal can contain normal application paths, window titles, and other applications' messages.

## Clipboard and drag/drop diagnostics

Transfers use the same `DING-STARTUP` journal records, subject to runtime selection:

- `clipboard.*`: published copy/cut references, offered formats, paste/link eligibility, captured positions, outcomes, cancellation, and destruction.
- `drop.*`: offered MIME/typed formats and actions, routing, classification, destination decisions, captured context, execution, cancellation, and native finish. `drop.finish.begin` records the attempt; `drop.finish` confirms the native finish call returned. Repeated hover decisions are suppressed.
- `content.*`: requested and returned MIME types, typed reads, transferred byte counts, read limits, timeouts, stream closure, text encoding and decoded previews, cached reuse, URI classification, image dimensions, and fallback errors. These records observe existing reads without requesting extra data.
- `operations.*`: normalized references, placement, copy/move partitioning, chooser responses, symbolic links, and content writes.

Match `sourceId` and `transferId` across records. A source identifies the clipboard or native drop; a transfer identifies its cancellation scope. Span `id`, `result`, and `duration_ms` link operation beginnings to their outcomes. Replaced or cancelled transfers retain their original identities.

Payload diagnostics include text/HTML, URLs, titles, filenames and file URIs. Text previews are limited to 1,024 characters; lists show at most 20 entries, with original counts and truncation flags. Binary bodies are omitted; size, format and available image dimensions are logged. These logs can contain clipboard content and local paths, so inspect them before sharing.

`completion: "remote-dispatch"` means a copy/move request was handed to the remote file-operation service. It does not confirm filesystem completion. `operations.content.write` reports the local writer's returned `written` value; `operations.links.complete` reports completion of local symbolic-link creation.

## Maintaining the branch

Keep diagnostics on `debug/startup-branch` and rebase its committed changes onto the latest `main` when updating the debug build. Both Meson installation and the normal ZIP export include the shared `utils/startupTrace.js` helper automatically.
