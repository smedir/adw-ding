#!/usr/bin/env python3
"""Bundle the extension with a link to the separately installed application."""

import stat
import sys
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile, ZipInfo


source_root, build_root, app_path, output, *inputs = sys.argv[1:]
source_root = Path(source_root).resolve()
build_root = Path(build_root).resolve()

with ZipFile(output, 'w', compression=ZIP_DEFLATED) as bundle:
    for filename in inputs:
        path = Path(filename).resolve()
        if path.is_relative_to(build_root):
            relative = path.relative_to(build_root)
            if relative.parts[0] == 'po':
                relative = Path('locale', *relative.parts[1:])
        else:
            relative = path.relative_to(source_root)
        bundle.write(path, relative.as_posix())

    link = ZipInfo('app')
    link.create_system = 3
    link.external_attr = (stat.S_IFLNK | 0o777) << 16
    bundle.writestr(link, app_path)
