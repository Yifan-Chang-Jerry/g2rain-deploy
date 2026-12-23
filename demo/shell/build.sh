#!/usr/bin/env bash
# Build from reviewed source in an ignored working directory. No checkout or
# configuration of the operator's existing deployment is changed here.
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."

revision=f9668f61c4c55731728abbcd21a2c277d9c705a9
source_url=https://github.com/g2rain/g2rain-main-shell.git
cache=.build/main-shell.git
mkdir -p .build
if [[ ! -d "$cache" ]]; then git init --bare --quiet "$cache"; fi
if ! git -C "$cache" cat-file -e "$revision^{commit}" 2>/dev/null; then
  git -C "$cache" fetch --no-tags --depth=1 "$source_url" "$revision"
fi
[[ "$(git -C "$cache" rev-parse "$revision^{commit}")" == "$revision" ]]
work=$(mktemp -d .build/source.XXXXXXXX)
trap 'rm -rf -- "$work"' EXIT
git -C "$cache" archive "$revision" | tar -x -C "$work"
node shell/install.mjs "$work"
(
  cd "$work"
  npm ci --ignore-scripts --no-fund --no-audit
  VITE_CONTEXT_PATH=/main npm run build
)
# A distinct directory per build keeps the running container's bind mounts
# unchanged until Compose switches the front end.
target=$(mktemp -d .build/shell.XXXXXXXX)
chmod 755 "$target"
cp -R "$work/dist/assets" "$work/dist/index.html" "$target/"
cp dist/index.html "$target/studio.html"
chmod -R a+rX "$target"
ln -s "$(basename "$target")" "$target.link"
node -e 'require("node:fs").renameSync(process.argv[1], ".build/console")' "$target.link"
printf '演示控制台静态资源已生成在 %s\n' "$target"
