#!/usr/bin/env python3
"""Stage the generated skeleton extension alongside a packaged application."""

import stat
import sys
from pathlib import Path
from zipfile import ZipFile


root, prefix = map(Path, sys.argv[1:])
share = root / prefix.relative_to('/') / 'share'
app_dir = prefix / 'share/com.desktop.ding/app'
extension_dir = share / 'gnome-shell/extensions/gtk4-ding@smedius.gitlab.com'

with ZipFile(share / 'com.desktop.ding/extension.zip') as bundle:
    link = bundle.getinfo('app')
    if not stat.S_ISLNK(link.external_attr >> 16) or bundle.read(link).decode() != str(app_dir):
        raise SystemExit('Extension ZIP does not link to the packaged application')
    for entry in bundle.infolist():
        path = Path(entry.filename)
        if path.is_absolute() or '..' in path.parts:
            raise SystemExit(f'Invalid extension ZIP path: {entry.filename}')
    # zipfile extracts links as regular files; restore the generated app link.
    bundle.extractall(extension_dir)
    (extension_dir / 'app').unlink()
    (extension_dir / 'app').symlink_to(app_dir)
