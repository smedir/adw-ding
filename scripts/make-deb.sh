#!/usr/bin/env bash
set -euo pipefail

# Build one variant; package.sh invokes both.
PACKAGE_MODE="${PACKAGE_MODE:-extension}"
case "$PACKAGE_MODE" in
  extension|app) ;;
  *) echo "Invalid PACKAGE_MODE: $PACKAGE_MODE" >&2; exit 1 ;;
esac
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
BUILD_DIR="${BUILD_DIR:-build-deb-$PACKAGE_MODE}"
PREFIX="${PREFIX:-/usr}"
if [ "$PACKAGE_MODE" = app ]; then
  PKG_NAME="${PKG_NAME:-app-adw-ding}"
  DESCRIPTION="${DESCRIPTION:-Desktop icons application for Wayland with GNOME Shell 50, 51 integration}"
  DEPENDS="${DEPENDS:-gjs, gir1.2-gtk-4.0, gir1.2-adw-1,
         gir1.2-gnomedesktop-4.0, gir1.2-gtk4layershell-1.0,
         libgtk4-layer-shell0, gir1.2-gnomeautoar-0.1,
         gsettings-desktop-schemas, nautilus, xdg-user-dirs}"
  SUGGESTS="${SUGGESTS:-file-roller, gnome-sushi, gir1.2-webkit-6.0,
          gir1.2-soup-3.0, gir1.2-poppler-0.18, zip, xdg-utils, xdg-terminal-exec}"
  CONFLICTS="${CONFLICTS:-gnome-shell-extension-adw-desktop-icons, gnome-shell-extension-desktop-icons-ng}"
else
  PKG_NAME="${PKG_NAME:-gnome-shell-extension-adw-desktop-icons}"
  DESCRIPTION="${DESCRIPTION:-Adw/Gtk4 Fork of Desktop Icons NG Extension that displays icons on the Desktop in GNOME Shell 50, 51}"
  DEPENDS="${DEPENDS:-gir1.2-gnomeautoar-0.1,
         gir1.2-gnomedesktop-4.0,
         gnome-shell (>= 50~),
         gnome-shell (<< 52~),
         gjs,
         nautilus (>= 3.38)}"
  SUGGESTS="${SUGGESTS:-}"
  CONFLICTS="${CONFLICTS:-app-adw-ding, gnome-shell-extension-desktop-icons-ng}"
fi
VERSION="${VERSION:-100.23}"
MAINTAINER="${MAINTAINER:-Sundeep Mediratta <smedius@gmail.com>}"
SECTION="${SECTION:-gnome}"
PRIORITY="${PRIORITY:-optional}"
LICENSE="${LICENSE:-GPL-3+}"
HOMEPAGE="https://gitlab.com/smedius/desktop-icons-ng"
ARCH="all"
STAMP="$(date -u +%Y%m%d%H%M)"
WORKDIR="$(pwd)/debian/$PACKAGE_MODE"
ROOT="$WORKDIR/${PKG_NAME}_${VERSION}_${ARCH}"
DESTDIR="$ROOT"
DIST_DIR="${DIST_DIR:-$PWD/dist}"

rm -rf "$WORKDIR"
mkdir -p "$DESTDIR" "$ROOT/DEBIAN"
mkdir -p "$DIST_DIR"

# Configure/Build
if [ ! -d "$BUILD_DIR" ]; then
  meson setup "$BUILD_DIR" --prefix="$PREFIX" --datadir=share --buildtype=release -Dinstall_mode="$PACKAGE_MODE"
else
  meson configure "$BUILD_DIR" --prefix="$PREFIX" --datadir=share -Dinstall_mode="$PACKAGE_MODE"
fi
meson compile -C "$BUILD_DIR"

# Stage install
meson install -C "$BUILD_DIR" --destdir "$DESTDIR"
if [ "$PACKAGE_MODE" = app ]; then
  python3 "$SCRIPT_DIR/stage-app-extension.py" "$DESTDIR" "$PREFIX"
fi

{
  echo "Package: $PKG_NAME"
  echo "Version: $VERSION"
  echo "Section: $SECTION"
  echo "Priority: $PRIORITY"
  echo "Architecture: $ARCH"
  echo "Maintainer: $MAINTAINER"
  [ -n "$DEPENDS" ] && echo "Depends: $DEPENDS"
  if [ -n "$SUGGESTS" ]; then echo "Suggests: $SUGGESTS"; fi
  echo "Conflicts: $CONFLICTS"
  echo "License: $LICENSE"
  echo "Homepage: $HOMEPAGE"
  echo "Description: $DESCRIPTION"
} > "$ROOT/DEBIAN/control"

if [ -f "$ROOT/etc/apparmor.d/adw-desktop-icons" ]; then
  echo '/etc/apparmor.d/adw-desktop-icons' > "$ROOT/DEBIAN/conffiles"
fi

cat >"$ROOT/DEBIAN/postinst" <<'EOS'
#!/bin/bash

if command -v systemctl >/dev/null 2>&1 &&
   systemctl is-active --quiet apparmor.service; then
    systemctl restart apparmor.service >/dev/null 2>&1 || :
fi
EOS

find "$ROOT" -type d -exec chmod 0755 {} +
chmod 0755 "$ROOT/DEBIAN/postinst"
chmod 0644 "$ROOT/DEBIAN/control"
if [ -f "$ROOT/DEBIAN/conffiles" ]; then
  chmod 0644 "$ROOT/DEBIAN/conffiles"
fi
find "$DESTDIR$PREFIX" -type f ! -name "adw-ding.js" ! -name "adw-ding" -exec chmod 0644 {} +
find "$DESTDIR$PREFIX" -type f \( -name "adw-ding.js" -o -name "adw-ding" \) -exec chmod 0755 {} +

# Build .deb
package="${PKG_NAME}_${VERSION}-${STAMP}_${ARCH}.deb"
OUT="$DIST_DIR/$package"
dpkg-deb --build --root-owner-group "$ROOT" "$OUT"
echo "Built: $OUT"
