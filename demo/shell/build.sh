#!/usr/bin/env bash
# Compile only the reviewed sources, in ignored, per-build working directories.
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."
mkdir -p .build
work=$(mktemp -d .build/source.XXXXXXXX)
trap 'rm -rf -- "$work"' EXIT

build_shell() {
  local name=$1 revision=$2
  local cache=".build/$name-shell.git" source="$work/$name"
  if [[ ! -d "$cache" ]]; then git init --bare --quiet "$cache"; fi
  if ! git -C "$cache" cat-file -e "$revision^{commit}" 2>/dev/null; then
    git -C "$cache" fetch --no-tags --depth=1 "https://github.com/g2rain/g2rain-$name-shell.git" "$revision"
  fi
  [[ "$(git -C "$cache" rev-parse "$revision^{commit}")" == "$revision" ]]
  mkdir "$source"
  git -C "$cache" archive "$revision" | tar -x -C "$source"
  if [[ "$name" == main ]]; then
    node shell/install.mjs "$source"
  else
    node shell/portals.mjs "$source" "$name"
  fi
  (
    cd "$source"
    npm ci --ignore-scripts --no-fund --no-audit
    VITE_CONTEXT_PATH="/$name" npm run build
  )
  mkdir -p "$work/dist/$name/assets"
  cp "$source/dist/index.html" "$work/dist/$name/"
  cp "$source"/dist/assets/*.{css,js} "$work/dist/$name/assets/"
}

build_shell main f9668f61c4c55731728abbcd21a2c277d9c705a9
build_shell admin 5199c125927f743668283c7a77e5f7577bf1a03f
build_shell chat fe634af4801fbe2679abb8616c00437892756b9f
cp dist/index.html "$work/dist/main/studio.html"
# Keep new static directories separate from the currently mounted versions.
target=$(mktemp -d .build/shell.XXXXXXXX)
mkdir "$target/portals"
mv "$work"/dist/{admin,chat} "$target/portals/"
mv "$work/dist/main" "$target/"
chmod -R a+rX "$target"
for link in console portals; do
  dir=$link
  if [[ "$link" == console ]]; then dir=main; fi
  ln -s "$(basename "$target")/$dir" "$target.link"
  node -e 'require("node:fs").renameSync(process.argv[1], process.argv[2])' "$target.link" ".build/$link"
done
printf '控制台、管理平台和 AI 助手已生成在 %s\n' "$target"
