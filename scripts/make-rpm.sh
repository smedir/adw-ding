#!/usr/bin/env bash
set -euo pipefail

PACKAGE_MODE="${PACKAGE_MODE:-extension}"
case "$PACKAGE_MODE" in
  extension|app) ;;
  *) echo "Invalid PACKAGE_MODE: $PACKAGE_MODE" >&2; exit 1 ;;
esac
if [ "$PACKAGE_MODE" = app ]; then
  PKG_NAME="${PKG_NAME:-app-adw-ding}"
  SUMMARY="${SUMMARY:-Desktop icons application for Wayland with GNOME Shell 50, 51 integration}"
  REQUIRES="${REQUIRES:-gjs, gtk4, libadwaita, gnome-desktop4, gtk4-layer-shell, gnome-autoar, gsettings-desktop-schemas, nautilus, xdg-user-dirs}"
  SUGGESTS="${SUGGESTS:-file-roller, sushi, webkitgtk6.0, libsoup3, poppler-glib, zip, xdg-utils, xdg-terminal-exec}"
  CONFLICTS="${CONFLICTS:-gnome-shell-extension-adw-desktop-icons}"
else
  PKG_NAME="${PKG_NAME:-gnome-shell-extension-adw-desktop-icons}"
  CONFLICTS="${CONFLICTS:-app-adw-ding}"
  SUGGESTS="${SUGGESTS:-}"
fi
VERSION="${VERSION:-100.23}"
# RPM macro to set dist
RELEASE="${RELEASE:-1%{?dist}}"
SUMMARY="${SUMMARY:-Adw/Gtk4 Fork of Desktop Icons NG Extension that displays icons on the Desktop in GNOME Shell 50, 51}"
LICENSE_TEXT="${LICENSE_TEXT:-GPL-3.0-or-later}"
URL="${URL:-https://gitlab.com/smedius/desktop-icons-ng}"
PREFIX="${PREFIX:-/usr}"
NOARCH="${NOARCH:-1}"
LOCALE_DOMAIN="${LOCALE_DOMAIN:-gtk4-ding}"
DIST_DIR="${DIST_DIR:-$PWD/dist}"

REQUIRES="${REQUIRES:-gnome-shell >= 50, \
         gnome-shell < 52, \
         gjs, \
         nautilus >= 3.38, \
         gsettings-desktop-schemas}"

TOPDIR="$PWD/rpmbuild/$PACKAGE_MODE"
SOURCEDIR="$TOPDIR/SOURCES"
SPECDIR="$TOPDIR/SPECS"
BUILDDIR="$TOPDIR/BUILD"
BUILDROOT="$TOPDIR/BUILDROOT"
RPMDIR="$TOPDIR/RPMS"
SRPMDIR="$TOPDIR/SRPMS"
RPMDBDIR="$TOPDIR/RPMDB"
TMPDIR_RPM="$TOPDIR/TMP"
SPECFILE="$SPECDIR/${PKG_NAME}.spec"

mkdir -p "$SOURCEDIR" "$SPECDIR" "$BUILDDIR" "$BUILDROOT" "$RPMDIR" "$SRPMDIR" "$RPMDBDIR" "$TMPDIR_RPM"
mkdir -p "$DIST_DIR"

rpmdb --dbpath "$RPMDBDIR" --initdb >/dev/null 2>&1 || :

BUILD_DIR="${BUILD_DIR:-build-rpm-$PACKAGE_MODE}"

if [ ! -d "$BUILD_DIR" ]; then
  meson setup "$BUILD_DIR" --prefix="$PREFIX" --datadir=share --buildtype=release -Dinstall_mode="$PACKAGE_MODE"
else
  meson configure "$BUILD_DIR" --prefix="$PREFIX" --datadir=share -Dinstall_mode="$PACKAGE_MODE"
fi

meson dist -C "$BUILD_DIR" --allow-dirty

DISTDIR="$BUILD_DIR/meson-dist"
shopt -s nullglob
tarballs=( "$DISTDIR"/*.tar.xz )
shopt -u nullglob
if [ ${#tarballs[@]} -eq 0 ]; then
  echo "No dist tarballs found in $DISTDIR" >&2
  exit 1
fi

TARBALL_SRC="$(ls -t "$DISTDIR"/*.tar.xz | head -n1)"
EXTRACT_ENTRY="$(tar -tf "$TARBALL_SRC" | sed -n '1p')"
EXTRACT_DIR="${EXTRACT_ENTRY%%/*}"
TARBALL_BASENAME="$(basename "$TARBALL_SRC")"
cp -f "$TARBALL_SRC" "$SOURCEDIR/$TARBALL_BASENAME"


cat >"$SPECFILE" <<EOF
Name:           ${PKG_NAME}
Version:        ${VERSION}
Release:        ${RELEASE}
Summary:        ${SUMMARY}
License:        ${LICENSE_TEXT}
$( [ -n "$URL" ] && echo "URL:            $URL" )
Source0:        ${TARBALL_BASENAME}
$( [ "$NOARCH" = "1" ] && echo "BuildArch:      noarch" )
BuildRequires:  meson, ninja-build, gettext, python3
Requires:       ${REQUIRES}
Conflicts:      ${CONFLICTS}
$( [ -n "$SUGGESTS" ] && echo "Suggests:       $SUGGESTS" )

%description
${SUMMARY}

%prep
%setup -q -n ${EXTRACT_DIR}

%build
meson setup _build --prefix=%{_prefix} --datadir=share --buildtype=release -Dinstall_mode="$PACKAGE_MODE"
meson compile -C _build

%install
rm -rf %{buildroot}
meson install -C _build --destdir %{buildroot}
if [ "$PACKAGE_MODE" = app ]; then
  python3 scripts/stage-app-extension.py "%{buildroot}" "%{_prefix}"
fi

find "%{buildroot}%{_prefix}" -xtype f -o -type f -o -type l | sed "s|%{buildroot}||" > filelist || :

# Restart AppArmor if present and active
%post
if command -v systemctl >/dev/null 2>&1; then
  if systemctl is-active --quiet apparmor.service; then
    echo 'Reloading AppArmor profiles...'
    systemctl restart apparmor.service >/dev/null 2>&1 || :
  fi
fi

%postun
if command -v systemctl >/dev/null 2>&1; then
  if systemctl is-active --quiet apparmor.service; then
    echo 'Reloading AppArmor profiles (postun)...'
    systemctl restart apparmor.service >/dev/null 2>&1 || :
  fi
fi

%files -f filelist
%defattr(-,root,root,-)
%attr(0644,root,root) %config(noreplace) /etc/apparmor.d/adw-desktop-icons
%license  COPYING*
%doc README*  HISTORY*

%changelog
* $(date +"%a %b %d %Y") Sundeep Mediratta <smedius@gmail.com> - ${VERSION}-${RELEASE}
- Initial RPM build
EOF

rpmbuild -bb --nodeps "$SPECFILE" \
  --define "_topdir $TOPDIR" \
  --define "_sourcedir $SOURCEDIR" \
  --define "_specdir $SPECDIR" \
  --define "_builddir $BUILDDIR" \
  --define "_buildrootdir $BUILDROOT" \
  --define "_rpmdir $RPMDIR" \
  --define "_srcrpmdir $SRPMDIR" \
  --define "_dbpath $RPMDBDIR" \
  --define "_tmppath $TMPDIR_RPM" \
  --define "_prefix $PREFIX" \
  --define "LOCALE_DOMAIN $LOCALE_DOMAIN"

echo "RPMS => $TOPDIR/RPMS/*/*.rpm"
mv "$TOPDIR"/RPMS/*/*.rpm "$DIST_DIR"/
