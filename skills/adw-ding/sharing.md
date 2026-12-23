# Send selected desktop files to a phone or nearby computer

Start with the user's intent. Offering a menu entry, opening a share picker and sending files are separate operations. Setting up or testing a shortcut does not authorize sending anything.

| Request | Approach |
| --- | --- |
| “Send these photos to my phone” | Check the exact selection and destination. Use the live GSConnect device menu if available, or a verified installed sharing tool. |
| “Why is Send to Mobile Device missing?” | Check local files, special icons, directories and GSConnect's device sharing capability. |
| “Add LocalSend to right-click” | Install a user script for the verified local launcher. It appears under **Scripts**. |
| “Use KDE Connect or another installed app” | Check that application's actual launch contract. Prefer a file picker or device chooser when the destination is unspecified. |
| “Send a folder” | Check the tool's directory support. For GSConnect, offer to create an archive first. Confirm what it contains before sharing. |
| “Email this” | Use [Email to…](reference.md#email-attachments). The action `sendto` opens email composition. |

## GNOME and GSConnect

Select one or more ordinary local files, right-click one of the selected icons and choose **Send to Mobile Device → device name**. Choosing the device requests transfer immediately. Do not click a recipient to test availability.

- The native submenu requires the GSConnect session service and a device with the `shareFile` action enabled. Check the phone is paired, reachable and has sharing enabled. Reopen the menu after changes. Adw-DING filters out selections containing special icons, directories or non-`file:` URIs.
- To check for a service owner without starting the service, use the command below in the user's graphical session. An inaccessible bus leaves status unknown. A running service alone does not establish that a device is ready.
- The [application action](SKILL.md#application-actions) `sendfiles` takes one string, the displayed **device name**. It reads the file list captured while building the submenu. Never treat it as a general path-based send command. Reopen the menu for the intended selection and confirm the recipient is unambiguous. If selection or device identity cannot be established, leave final choice to the user.

```sh
gdbus call --session --dest org.freedesktop.DBus --object-path /org/freedesktop/DBus --method org.freedesktop.DBus.NameHasOwner org.gnome.Shell.Extensions.GSConnect
```

## LocalSend and other sharing tools

Adw-DING has no built-in LocalSend transport. On Omarchy, Hyprland or any desktop, use the [right-click Scripts menu](scripts.md) to pass selected paths to an installed tool. For a one-time request use a verified launcher without installing a permanent shortcut. Check `command -v localsend`, `command -v localsend_app`, `command -v kdeconnect-cli` or the user's named application. Check installed desktop entries and Flatpak apps if needed. Do not assume a desktop launcher accepts files or that a Flatpak can read arbitrary host paths.

For a native Linux LocalSend build that accepts positional paths, save the following as `~/.local/share/nautilus/scripts/Share with LocalSend` when requested. Check for an existing script first and use the actual installed executable. This example passes all local regular files together and leaves recipient selection in LocalSend. It rejects directories, symlinks and unreadable paths rather than silently sharing a partial selection.

```sh
#!/bin/sh
set -eu
[ "$#" -gt 0 ] || exit 1
for file in "$@"; do
    case "$file" in /*) ;; *) exit 1 ;; esac
    [ -f "$file" ] && [ -r "$file" ] && [ ! -L "$file" ] || exit 1
done
exec localsend "$@"
```

- Use positional paths, including quotes around `"$@"`. Do not rebuild the list by splitting URI or environment strings. Some Linux builds ignore `file://` arguments. See [the upstream LocalSend Linux file argument report](https://github.com/localsend/localsend/issues/3417).
- Validate with `sh -n` and a stub launcher that records arguments in a temporary directory. Include filenames containing spaces and multiple files. Never transfer real data during tests. Verify visible staging separately when requested.
- Make the new script executable by the owner. Reopen **right-click → Scripts → Share with LocalSend** after the live menu refresh. Verify that all intended files appear before selecting a device. Distinguish a launched app, staged files and confirmed delivery when reporting results.
- For another tool, verify its multi-file syntax, device selection and whether invocation immediately transmits. Never hard-code a guessed recipient. To remove the integration, move only the requested script outside the monitored tree. No changes to Adw-DING, the default file manager or GSConnect are required.

For implementation details see `app/fileItemMenu.js` (selection filters, `_onScriptClicked` and mail), `app/utils/gsConnect.js` (device list, cached selection and `shareFile`) and `app/utils/dbusUtils.js` (service discovery).
