#!/bin/bash
set -eu

cd "$(dirname "$0")/.."
build_dir=$(mktemp -d)
trap 'rm -rf -- "$build_dir"' EXIT

meson setup "$build_dir" --prefix="$HOME/.local" -Dinstall_mode=app
meson compile -C "$build_dir"
meson install -C "$build_dir" --no-rebuild
