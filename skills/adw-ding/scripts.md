# Right-click scripts for selected desktop icons

For a **New Document** entry on empty space, use [Templates](templates.md). Use this for “add a right-click action”, “run my script on selected icons”, “make a batch action for these files” or “why is my script missing?”. Adw-DING shares the Nautilus scripts directory even when another app handles `inode/directory`.

For “share with LocalSend” or “send these files to my phone”, see [GSConnect and the LocalSend script example](sharing.md).

## Install and discover a script

1. Inspect `~/.local/share/nautilus/scripts/`. Adw-DING builds this path from the home directory, even when `XDG_DATA_HOME` differs. Check existing names and symlinks. Create the folder as the desktop user if needed for a requested installation. Preserve other scripts. Keep backups outside the monitored tree.
2. Add a trusted script with a valid interpreter line and a descriptive filename such as `Show selected names`. The filename becomes the menu label, including any extension. Use a visible subdirectory to group related scripts into a submenu. Avoid recursive symlinks. Give the new file owner execute permission, for example `chmod u+x -- "$HOME/.local/share/nautilus/scripts/Show selected names"`. Never mark a downloaded script executable without reviewing it.
3. Select one or more ordinary desktop files or folders. Right-click a selected icon and choose **Scripts → Show selected names**. Empty desktop space has a different menu. Stack markers do not offer this submenu. The separate **Run as a Program** action runs an executable icon itself.
4. Adw-DING watches the directory and subdirectories in real time and rebuilds its menu model on changes. After adding, removing, renaming or changing permissions, allow a moment for the monitor and reopen the context menu. No desktop restart, widget restart or CSS reload is normally needed. An already open popover may still show the old model.
5. If absent, check the exact path, filename (no leading dot), execute permission, parent traversal permissions and selection. An empty submenu is omitted. Check the interpreter and executable dependencies if the item appears but fails. To remove an entry, move only the requested script outside the directory or remove its executable permission. Verify by reopening the menu.

## What a script receives

Adw-DING invokes the chosen executable once for the current selection. It skips special icons. Each selected local file or directory path is a separate positional argument. Use `"$@"` in shell or `sys.argv[1:]` in Python. Use explicit paths rather than assuming the working directory is the desktop.

| Variable | Adw-DING value |
| --- | --- |
| `NAUTILUS_SCRIPT_SELECTED_FILE_PATHS` | Local paths separated by newlines, with a trailing newline for a nonempty selection |
| `NAUTILUS_SCRIPT_SELECTED_URIS` | Corresponding URIs in the same newline-delimited format |
| `NAUTILUS_SCRIPT_CURRENT_URI` | URI of the configured desktop folder, which may differ from `~/Desktop` |

Prefer positional arguments for file operations. They preserve spaces and embedded newlines. Never evaluate filenames as shell code. Quote expansions and use `--` for tools that accept it. Do not assume Nautilus-specific window geometry or automatic terminal output. Check scope before running scripts that alter files or send data.

### Read-only example

For a requested **Show selected names** script, this example displays basenames with `notify-send`. Verify the command exists first. The notification contains filenames, so use disposable examples for tests.

```sh
#!/bin/sh
[ "$#" -gt 0 ] || exit 0
names=$(for item in "$@"; do
    printf '%s\n' "${item##*/}"
done)
notify-send -- "Selected items ($#)" "$names"
```

Test a script with disposable paths including spaces and multiple arguments before relying on it. A shell test cannot confirm menu registration. For a requested remote invocation, verify the live `onScriptClicked` action, exact trusted script and current selection first. Its single string argument is the script path. Adw-DING supplies the selection itself. Never activate it as a discovery probe.

## Online references for agents

- [GNOME Files help on executable text files and Scripts](https://help.gnome.org/gnome-help/nautilus-behavior.html) covers installation, file permissions, selection and differences for remote folders.
- [GNOME Discourse example of Nautilus script variables and accelerators](https://discourse.gnome.org/t/nautilus-open-current-folder-in-vs-code-through-a-keyboard-shortcut/30705) illustrates the Nautilus environment. Nautilus keyboard accelerators do not automatically create Adw-DING global shortcuts.

For exact Adw-DING behavior, check `app/fileItemMenu.js` (`_scriptsDirSelectionFilter`, `showMenu` and `_onScriptClicked`), `app/templatesScriptsManager.js` for monitoring and submenus, and `getScriptsDir()` in `app/utils/desktopIconsUtil.js` with `app/enums.js`. Follow the app's actual argument and newline handling if an external example differs.
