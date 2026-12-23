# New Document and the Templates folder

Adw-DING builds **New Document** from ordinary files in the user's XDG Templates folder. Right-click **empty desktop space** and choose **New Document → template name**. The desktop receives a copy. Editing it leaves the reusable original intact. A template needs no executable permission.

## Match the user's intent

| User request | What to do |
| --- | --- |
| “Let me right-click to create a text file” | Add an empty `Text File.txt` to the active Templates folder. Explain where **New Document → Text File** appears. |
| “Add a meeting notes option with headings” | Create `Meeting Notes.md` with the requested headings. Keep dates and attendees blank unless the user supplies fixed values. |
| “Use this invoice as a starter” | Copy the approved document into Templates, preserving its real format. Check for private data, comments, tracked changes or macros before encouraging reuse. |
| “Add a blank spreadsheet” | Create a valid spreadsheet with a suitable editor or library. An empty file with an `.xlsx` or `.ods` extension is invalid. |
| “Group my letters under Work” | Put templates under a real `Work/` subdirectory. Each populated subfolder becomes a submenu. Preserve existing entries. |
| “Make a new invoice on my desktop now” | Use the existing template once. Avoid adding another menu entry. |
| “Put today’s date in every new note” | Explain that a template is a literal copy. Dynamic values need an editor feature or a generator. [Scripts](scripts.md) operate on selected items. |
| “Remove this option” | Move the specific template outside the monitored tree when authorized. Leave existing desktop copies alone. |
| “New Document disappeared” | Check the configured path, visible files, hidden-file preference, directory access and monitor state below. |

## Locate the active folder first

```sh
xdg-user-dir TEMPLATES
xdg-user-dir DESKTOP
grep '^XDG_TEMPLATES_DIR=' "${XDG_CONFIG_HOME:-$HOME/.config}/user-dirs.dirs"
```

Respect localized and custom paths. Adw-DING uses GLib's `DIRECTORY_TEMPLATES`. An unset GLib result or the home directory disables the menu. A missing key can also make `xdg-user-dir` print home. Compare normalized paths, including trailing slashes. Never treat home as a templates directory. If the helper is missing, inspect the configuration and query GLib where available. Do not source the config as shell code.

For a requested setup with a valid configured location, create that directory if missing. If disabled, explain that enabling XDG Templates also affects other applications such as GNOME Files. When authorized, back up `user-dirs.dirs`, choose a dedicated absolute directory, create it first, and run `xdg-user-dirs-update --set TEMPLATES "$directory"`. Verify the result. Keep the desktop and Templates paths distinct. Do not reset other XDG directories or move existing desktop files.

## Add a reusable file

Example for a requested Markdown meeting template. This example assumes an existing configured, writable folder. It refuses home, existing destinations and broken destination symlinks.

```sh
(
    set -eu
    directory=$(xdg-user-dir TEMPLATES)
    case "$directory" in /*) ;; *) exit 1 ;; esac
    [ -d "$directory" ] && [ -w "$directory" ] || exit 1
    [ ! "$directory" -ef "$HOME" ] || exit 1
    file="$directory/Meeting Notes.md"
    [ ! -e "$file" ] && [ ! -L "$file" ] || exit 1
    umask 077
    set -C
    printf '%s\n' '# Meeting notes' '' '## Attendees' '' '## Decisions' '' '## Next steps' > "$file"
)
```

For edits, save a backup outside Templates. Avoid recursive directory symlinks. Adw-DING strips the extension from the menu label but preserves it on the copy. Use distinct stems so `Proposal.md` and `Proposal.odt` do not both appear as **Proposal**. Hidden entries follow the desktop's hidden-file preference.

## Refresh and verify

- The running app monitors the configured root and subdirectories. After creating, renaming or moving a file, allow a moment and reopen the background menu. No CSS reload or widget restart is needed. Empty branches are omitted. No eligible files means no **New Document** submenu.
- Changing the XDG root itself differs from editing files under a monitored root. A running instance may still have the old GLib path or no monitor. Verify in a fresh app session if needed. Do not restart the desktop just to add a template.
- Selecting an entry copies the template into the active desktop folder with a collision-safe name. Adw-DING requests placement near the click and attempts to set the copy's permissions to `0600`. Verify the new file and its contents. Do not create a test copy on the user's desktop unless requested.
- For an explicit request to create a document remotely, [verify the live action](SKILL.md#application-actions) `newDocument` accepts `s` and is enabled. Pass one GVariant string containing the verified absolute path of the template, including extension. Use a GVariant serializer for arbitrary filenames. The action has no output-name argument. Check for the actual new path before any requested rename. Never invoke it to list templates.

## Further reference

[GNOME Files documentation on templates](https://help.gnome.org/gnome-help/files-templates.html) describes the shared desktop convention. Check Adw-DING's `app/utils/desktopIconsUtil.js` (`getTemplatesDir`), `app/desktopMenu.js` (`_templatesDirSelectionFilter` and `_newDocument`), `app/templatesScriptsManager.js` and `app/desktopFolderMonitor.js` for implementation details.
