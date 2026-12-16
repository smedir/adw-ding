#!/usr/bin/env bash
set -euo pipefail

RAW_VERSION="${VERSION:-100.23}"
VERSION="$(printf '%s' "$RAW_VERSION" | sed -E 's|^refs/tags/||; s|^[Gg]tk4-||')"
COMMIT_SHA="${COMMIT_SHA:-$(git rev-parse HEAD)}"
DIST_DIR="${DIST_DIR:-$PWD/dist}"

if [ -z "$VERSION" ]; then
  echo "Could not derive package VERSION from input: $RAW_VERSION" >&2
  exit 1
fi

# Each variant needs its own publishing checkout.
if [ -n "${AUR_REPO_DIR:-}" ]; then
  echo "Use AUR_EXTENSION_REPO_DIR and AUR_APP_REPO_DIR with package.sh, not AUR_REPO_DIR" >&2
  exit 1
fi
AUR_EXTENSION_REPO_DIR="${AUR_EXTENSION_REPO_DIR:-$PWD/../gnome-shell-extension-gtk4-desktop-icons-ng}"
AUR_APP_REPO_DIR="${AUR_APP_REPO_DIR:-$PWD/../app-adw-ding}"
if [ "$(realpath -m "$AUR_EXTENSION_REPO_DIR")" = "$(realpath -m "$AUR_APP_REPO_DIR")" ]; then
  echo "Extension and app AUR directories must be different" >&2
  exit 1
fi
export AUR_EXTENSION_REPO_DIR AUR_APP_REPO_DIR

mkdir -p "$DIST_DIR"
find "$DIST_DIR" -maxdepth 1 -type f -delete

export VERSION COMMIT_SHA DIST_DIR

for mode in extension app; do
  PACKAGE_MODE="$mode" "$PWD/scripts/make-rpm.sh"
  PACKAGE_MODE="$mode" "$PWD/scripts/make-deb.sh"
  PACKAGE_MODE="$mode" "$PWD/scripts/make-arch.sh"
done
"$PWD/scripts/export-zip.sh"
