# Recover appearance across sessions

Use this before **every** appearance change, including undo, resets and installing or disabling theme synchronization. The agent maintains these records. Adw-DING itself does not create them. Never assume an earlier conversation or installation saved a backup.

**Return to stock GNOME/libadwaita styling:** Remove the active Adw-DING override, `~/.config/com.desktop.ding/stylesheet-override.css` (use `$XDG_CONFIG_HOME` if set). Moving it to a backup has the same effect. If Omarchy sync is installed, run the helper’s `uninstall` command first to retire the hook and generated palette. Back up and move aside any remaining active desktop stylesheet in `themes/` and the personal override and run `gapplication action com.desktop.ding reloadCSS` in the desktop session, or restart Adw-DING. The app then uses its bundled CSS and the current system libadwaita theme.

## Choose the recovery scope

| Request | Result |
| --- | --- |
| “Undo that” | Reverse the most recent relevant successful change. Preserve earlier styling. |
| “Undo everything you changed” | Reverse recorded agent edits in scope, newest first, back to the user's previous appearance. Preserve unrelated user edits. |
| “My desktop looks broken” | Inspect the last change, CSS diagnostics and active hook first. Recover the affected surface from its last known good version. Check visibility separately if the desktop is missing. |
| “Stop following Omarchy” | Disable the identified hook. Keep the current palette if the user wants to freeze it. Uninstall the managed palette if they want the previous appearance. |
| “Restore default GTK appearance” | Back up and deactivate the entire app override, including user rules, and stop its managed theme writer. This exposes the bundled CSS under the current system theme. |
| “Reset icon size” or “restore default labels” | Reset only the requested appearance keys and remove only conflicting styling in scope. |

Clarify whether “reset everything” means undo agent changes or remove personal styling too when that affects the result. Never reset desktop files, icon positions, widget instances, unrelated preferences, global GTK CSS or the Omarchy theme as part of appearance recovery.

## Before writing

1. Identify the user, application ID and actual paths. The desktop override defaults to `${XDG_CONFIG_HOME:-$HOME/.config}/com.desktop.ding/stylesheet-override.css`. Windowed mode uses the `com.desktop.dingtest` directory. Check symlinks including broken ones before testing file existence. Preserve links and their targets separately. Never overwrite a link target owned by another theme manager.
2. Make a private, unique timestamped directory outside the live configuration. Use a new one for each operation. Keep earlier snapshots intact. For example, in a subshell or dedicated script:

   ```sh
   umask 077
   history_dir="${XDG_STATE_HOME:-$HOME/.local/state}/adw-ding/appearance-history"
   mkdir -p -- "$history_dir" || exit 1
   snapshot=$(mktemp -d "$history_dir/$(date -u +%Y%m%dT%H%M%SZ)-XXXXXXXX") || exit 1
   printf '%s\n' "$snapshot"
   ```

3. Write `manifest.json` there with status `pending`. Record UTC time, application ID, requested effect, feature names and affected paths. For each affected file record its role, original type (absent, regular or symlink), link destination if applicable, permissions, relative backup path and before checksum. Copy existing files with metadata into unique paths under `before/`. Record absent files explicitly. Include the managed hook, generator, imported CSS and user-owned web styles when affected. Avoid copying unrelated widget data or credentials. Verify copies before writing.
4. For each changed preference record schema, relocatable path if any, key, GVariant type, effective value and explicit user value. Use `Gio.Settings.get_user_value(key)` to distinguish an unset key from an explicit default. Store the typed value using `GLib.Variant.print_(True)` in PyGObject or an equivalent lossless representation. An effective value from `gsettings get` alone cannot make this distinction.
5. Save the exact proposed changes or a diff alongside the snapshot. Check the original still matches before replacing it. Write through a temporary file in the same directory, preserve modes and atomically rename. On success record after checksums, the changed blocks or after copies and resulting settings. Mark the operation `applied`, `rolled-back` or `partially-applied` and record verification separately. Record which operation an undo reverses. Tell the user the snapshot location.

## Validate and roll back

Parse proposed native CSS before activation. Keep the candidate beside the live stylesheet so relative imports resolve. Validate generated theme CSS and personal CSS independently. With GTK4 PyGObject available, the following reads a candidate path from its first argument without installing a provider on a display.

```python
import sys
import gi
gi.require_version("Gtk", "4.0")
from gi.repository import Gtk

errors = []
provider = Gtk.CssProvider()
provider.connect("parsing-error", lambda _provider, section, error: errors.append(str(error)))
provider.load_from_path(sys.argv[1])
if errors:
    raise SystemExit("\n".join(errors))
```

Treat diagnostics conservatively. If validation fails, leave the working files intact. If an applied change causes parse errors or breaks the requested appearance, automatically restore the affected files and settings from that operation, then reload again. Inspect application logs and the visible result. A successful D-Bus call alone cannot confirm rendering. If no live session is reachable, report what was verified offline.

## Restore from a later session

- Locate `appearance-history` using the same state directory. Inspect manifests as data, never source or execute them. Match the app ID and scope. Reconcile interrupted operations against before and after contents before undoing anything. Skip completed rollbacks and already reversed edits.
- Snapshot the current state first so recovery itself is reversible. Stop an affected [theme hook](omarchy-theming.md#stop-following-the-theme) before restoring files. Wait for in-flight generation under the same lock. Restore dependencies before their imports. Re-enable a previously active hook last only when appropriate.
- Compare live files with recorded after versions. If unchanged, restore the original bytes, permissions or symlink. Remove an originally absent file only if it is still wholly owned by the operation. If later edits exist, reverse just the matching managed block or diff. Preserve other content. Resolve overlapping user changes before replacing them.
- Restore a previously unset key with `gsettings reset SCHEMA KEY`. For an explicit prior value, use typed `Gio.Settings.set_value` or the corresponding `gsettings set` and verify the result. Use a key reset for a requested factory default. Never use a schema-wide reset.
- For an explicit full GTK reset, back up and move aside both the active desktop stylesheet and the personal override. If it is a symlink, move only the link. The running app clears its override provider when [reloadCSS](appearance.md#live-workflow) finds no file. For a partial reset keep the file and remove only the intended blocks. For web CSS follow [widget rollback and restart](customization.md#apply-widget-css-changes). Track the original widget ID, scope and whether a complete local shadow copy was added. Restoring its CSS alone leaves the system definition shadowed.
- If history is missing, inspect managed markers, existing backups and hook ownership. Remove only clearly attributable changes within scope. Explain any original values that cannot be reconstructed. Never claim an exact restoration from guessed defaults.
