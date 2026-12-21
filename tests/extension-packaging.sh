#!/usr/bin/env bash
# Build both ZIPs in isolation. export-zip.sh cleans its working directories.
set -euo pipefail
cd "$(dirname "$0")/.."
tmp=$(mktemp -d)
trap 'rm -rf -- "$tmp"' EXIT
uuid=gtk4-ding@smedius.gitlab.com
mkdir "$tmp/src"
cp -R app data dependencies po schemas scripts skills utils apparmor \
    ./*.js metadata.json meson.build meson_options.txt "$tmp/src/"
cd "$tmp/src"
unset DESTDIR
for mode in app extension; do
    meson setup "$tmp/build-$mode" --prefix=/usr -Dinstall_mode="$mode"
    meson install -C "$tmp/build-$mode" --destdir "$tmp/$mode"
done
DIST_DIR="$tmp/dist" bash scripts/export-zip.sh
python3 - "$tmp" "$uuid" <<'PY'
from pathlib import Path
import sys
from zipfile import ZipFile

root = Path(sys.argv[1])
uuid = sys.argv[2]
app = root / 'app/usr/share'
standalone = app / 'adw-ding'
assert (standalone / 'omarchy-skills.sh').is_file()
assert (standalone / 'skills/adw-ding/SKILL.md').is_file()
assert (standalone / 'skills/adw-ding/helpers/omarchy-theme-sync.py').is_file()

def check(entries):
    forbidden = {'skills', 'skill.md', 'agents.md', '.agents', '.codex',
                 'omarchy-skills.sh', 'omarchy-theme-sync.py'}
    for name in entries:
        assert not forbidden.intersection(Path(name.lower()).parts), name

extension = root / 'extension/usr/share/gnome-shell/extensions' / uuid
assert (extension / 'extension.js').is_file()
check(str(p.relative_to(root)) for p in (root / 'extension').rglob('*'))
for archive in [app / 'com.desktop.ding/extension.zip', root / 'dist' / (uuid + '.zip')]:
    with ZipFile(archive) as bundle:
        assert bundle.testzip() is None
        assert {'metadata.json', 'extension.js'} <= set(bundle.namelist())
        check(bundle.namelist())
        print(f'Checked {archive.name} ({len(bundle.namelist())} entries)')
PY
