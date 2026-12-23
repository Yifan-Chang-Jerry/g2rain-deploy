#!/usr/bin/env bash
# Offline demo by default. "shell" also produces the optional console overlay.
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/demo"
case "${1:-build}" in
  build|shell) ;;
  *) echo '用法 ./demo.sh [build|shell]' >&2; exit 2 ;;
esac
if (( $# > 1 )); then echo '用法 ./demo.sh [build|shell]' >&2; exit 2; fi
if ! node -e 'const [major,minor] = process.versions.node.split(".").map(Number); process.exit(major >= 24 || (major === 22 && minor >= 13) ? 0 : 1)'; then
  echo '需要 Node.js 22.13+ 或 24+ 以及 npm' >&2
  exit 1
fi
npm ci --ignore-scripts --no-audit --no-fund
npm run build
echo "离线演示已生成，可直接打开 $PWD/dist/index.html"
if [[ "${1:-build}" == shell ]]; then
  npm run shell
fi
