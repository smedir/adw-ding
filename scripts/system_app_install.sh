#!/bin/bash
set -eu

cd "$(dirname "$0")/.."
build_dir=$(mktemp -d)
trap 'rm -rf -- "$build_dir"' EXIT

meson setup "$build_dir" --prefix=/usr/local -Dinstall_mode=app
meson compile -C "$build_dir"
if [[ -n ${DESTDIR:-} || $EUID == 0 ]]; then
    meson install -C "$build_dir" --no-rebuild
else
    sudo meson install -C "$build_dir" --no-rebuild
fi
