# Startup debug branch

Branch: `debug/startup-branch`. This separate diagnostics branch is intended
to be rebased onto the latest `main` as needed.
All diagnostics are always on. No environment variables or settings changes
are needed in either GNOME Shell or the application. Check `metadata.json`
for the version under test; the branch is not tied to a particular release.

## Capture a reproduction

Install the debug extension using the normal project installation procedure,
then reboot and log in. Confirm `DING-STARTUP` records are present. When the
empty desktop occurs, leave it undisturbed for at least 35 seconds so the
5/15/30-second state dumps run. Note the initial DING PID and the visible symptoms.

Send SIGTERM only to that DING subprocess as in the original reproduction.
Wait another 35 seconds after its replacement starts. Note the replacement PID
and whether the desktop and widgets appeared. Keep the same settings and session.

DING startup logs are recorded in the systemd journal. DING does not write
log files to your home directory. The commands below export journal records
to files in your home directory for sharing.

Run these commands after the broken startup and SIGTERM/respawn so both
processes are included.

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

These filters require `rg` (ripgrep). Keep a full copy too, since filtering can
omit unrelated-looking warnings or stack-trace continuation lines:

```sh
journalctl -b _UID="$(id -u)" -o short-precise --no-pager > ~/ding-startup-full.log
```

The Shell forwards subprocess output, so the PID inside each JSON record is
more useful than the journal sender PID for separating the two app lifetimes.
IDs and elapsed times are process-local; compare stage sequences across PIDs.

## Reading the trace

- `app.*` and `manager.component` show initialization milestones.
- `shell.*` records session readiness, D-Bus name ownership, geometry delivery,
  child creation/exit/respawn, and management of desktop/widget windows.
- `files.*` records monitor registration/events, refresh overlap, enumeration,
  metadata queries, cancellations, errors, and result counts.
- `windows.*` and `grid.*` distinguish creation, mapping, allocation, the existing
  two-second fallback, and the first overlay snapshot.
- `desktop.queue` separates queued operations from running `desktop.mutation`.
- `icon.load`, `icon.placement.wait`, and `icon.placement.resolved` identify each
  anonymous item and distinguish snapshot completion from destruction or
  the cannot-be-shown fallback.
- `widgets.*` and `widget.window.*` show widget state loading, layout, and pinned
  window mapping.
- `startup.state` reports window/container/overlay allocations and pending icon
  state at 5, 15, and 30 seconds. `startup.pending` gives each outstanding span
  and how long it has waited. Timers cannot report while the main thread is blocked.

A completed draw means the application promises settled, not proof of compositor
presentation. Overlay/icon snapshot observations provide additional evidence,
which should be compared with Shell window management and the observed desktop.

The patch adds no recovery timeout, promise resolution, or forced redraw. Logging
and promise observation can still affect timing. Per-frame logging is avoided;
regular desktop updates continue to produce diagnostic records in this branch.
Item IDs do not expose filenames; the surrounding journal can contain normal
application paths, window titles, and other applications' messages.

## Clipboard and drag/drop diagnostics

Transfers use the same always-on `DING-STARTUP` journal records:

- `clipboard.*`: published copy/cut references, offered formats, paste/link
  eligibility, captured positions, outcomes, cancellation, and destruction.
- `drop.*`: offered MIME/typed formats and actions, routing, classification,
  destination decisions, captured context, execution, cancellation, and native
  finish. `drop.finish.begin` records the attempt; `drop.finish` confirms the
  native finish call returned. Repeated hover decisions are suppressed.
- `content.*`: requested and returned MIME types, typed reads, transferred byte
  counts, read limits, timeouts, stream closure, text encoding and decoded
  previews, cached reuse, URI classification, image dimensions, and fallback
  errors. These records observe existing reads without requesting extra data.
- `operations.*`: normalized references, placement, copy/move partitioning,
  chooser responses, symbolic links, and content writes.

Match `sourceId` and `transferId` across records. A source identifies the
clipboard or native drop; a transfer identifies its cancellation scope. Span
`id`, `result`, and `duration_ms` link operation beginnings to their outcomes.
Replaced or cancelled transfers retain their original identities.

Payload diagnostics include text/HTML, URLs, titles, filenames and file URIs.
Text previews are limited to 1,024 characters; lists show at most 20 entries,
with original counts and truncation flags. Binary bodies are omitted; size,
format and available image dimensions are logged. These logs can contain
clipboard content and local paths, so inspect them before sharing.

`completion: "remote-dispatch"` means a copy/move request was handed to the
remote file-operation service. It does not confirm filesystem completion.
`operations.content.write` reports the local writer's returned `written` value;
`operations.links.complete` reports completion of local symbolic-link creation.

## Maintaining the branch

Keep diagnostics on `debug/startup-branch` and rebase its committed changes
onto the latest `main` when updating the debug build. Both Meson installation
and the normal ZIP export include the shared `utils/startupTrace.js` helper
automatically.
