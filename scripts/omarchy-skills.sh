#!/bin/bash
# Use Omarchy's agent directories without changing the Omarchy tree.
set -eu
if [[ $# != 1 || ! $1 =~ ^(install|uninstall|status)$ ]]; then
    echo 'Usage: adw-ding skill {install|uninstall|status}' >&2
    exit 2
fi
if (( EUID == 0 )); then
    echo 'Run this command as your regular user.' >&2
    exit 1
fi
if [[ ${HOME:-} != /* ]]; then
    echo 'Set HOME to an absolute path.' >&2
    exit 1
fi
if [[ $1 == install ]] && ! type -P omarchy-agent-skills-link >/dev/null; then
    echo 'Omarchy agent integration was not found.' >&2
    exit 1
fi

root=${0%/*}/skills
skills=(adw-ding adw-ding-developer adw-ding-developer/adw-ding-webwidgets)
if [[ $1 == install ]]; then
    for skill in "${skills[@]}"; do
        target=$root/$skill
        if [[ ! -f $target/SKILL.md ]]; then
            echo "Missing skill: $target" >&2
            exit 1
        fi
    done
fi

dirs=(~/.agents/skills ~/.claude/skills ~/.codex/skills ~/.pi/agent/skills
      ~/.gemini/config/skills ~/.hermes/skills ~/.hermes/profiles/*/skills)
found=0
result=0
for dir in "${dirs[@]}"; do
    [[ -d $dir ]] || continue
    found=1
    for skill in "${skills[@]}"; do
        target=$root/$skill
        link=$dir/${skill##*/}
        # Preserve trailing newlines when comparing the literal link target.
        if [[ -L $link ]] && IFS= read -r -d '' destination < <(readlink -z -- "$link") &&
            [[ $destination == "$target" ]]; then
            state=installed
            if [[ $1 == uninstall ]]; then
                unlink -- "$link"
                state=removed
            elif [[ ! -f $target/SKILL.md ]]; then
                state=broken
            fi
        elif [[ -e $link || -L $link ]]; then
            state='conflict (preserved)'
            if [[ $1 == install ]]; then
                result=1
            fi
        elif [[ $1 == install ]]; then
            ln -sT -- "$target" "$link"
            state=linked
        else
            state=missing
        fi
        printf '%s  %s\n' "$state" "$link"
    done
done
if (( ! found )); then
    echo 'No existing Omarchy agent skill directories found.' >&2
    exit 1
fi
exit "$result"
