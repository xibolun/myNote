#!/usr/bin/env bash
set -euo pipefail
# Install only in a caller-selected directory. No system packages are changed.
target=${1:?Pass a directory for the Hugo executable}
mkdir -p "$target"
target=$(realpath "$target")
scratch=$(mktemp -d)
trap 'rm -rf -- "$scratch"' EXIT
cd "$scratch"
file=hugo_extended_0.111.3_linux-amd64.tar.gz
curl -fsSL --retry 3 "https://github.com/gohugoio/hugo/releases/download/v0.111.3/$file" -o "$file"
echo "b382aacb522a470455ab771d0e8296e42488d3ea4e61fe49c11c32ec7fb6ee8b  $file" | sha256sum -c -
tar -xzf "$file" -C "$target" hugo
