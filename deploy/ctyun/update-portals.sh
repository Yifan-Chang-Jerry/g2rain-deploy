#!/usr/bin/env bash
# Apply the two independent web shells on an existing installation. The
# installed main-shell updater and its console.zip contract remain unchanged.
set -euo pipefail
die() { echo "$*" >&2; exit 1; }
[[ $# -le 1 ]] || die '用法 bash deploy/ctyun/update-portals.sh [已安装的平台目录]'
src=$(realpath -e "$(dirname "${BASH_SOURCE[0]}")/../../demo")
base=$(realpath -e "${1:-/opt/g2rain-ctyun}")
cd "$base"
[[ -s .g2rain-full/.env && -s full/compose.yaml && -s "$src/portals.yaml" ]] ||
  die '未找到平台安装目录或前端包'
dc=(docker compose --env-file .g2rain-full/.env -p g2rain-full -f compose.yaml)
for module in admin-shell agent chat-shell cms knowledge model; do
  dc+=(-f "business.d/g2rain-$module.yml")
done
dc+=(-f full/compose.yaml)
html=/usr/local/openresty/nginx/html
services=(g2rain-admin-shell g2rain-chat-shell)

# Check the project directory as well as its name. Do not overwrite a
# customized front end or roll back to a different set of static mounts.
previous=
for app in admin chat; do
  id=$("${dc[@]}" ps --status running -q "g2rain-$app-shell")
  [[ "$id" =~ ^[0-9a-f]+$ ]] || die "未找到运行中的 $app 前端"
  dir=$(docker inspect -f '{{index .Config.Labels "com.docker.compose.project.working_dir"}}' "$id")
  [[ "$dir" == "$base" ]] || die "$app 前端的安装目录不匹配"
  files=$(docker inspect -f '{{range .Mounts}}{{println .Destination .Source}}{{end}}' "$id" |
    awk -v root="$html" '$1 == root || index($1, root "/") == 1' | sort)
  if [[ -n "$files" ]]; then
    path=${files#"$html/assets "}
    path=${path%%$'\n'*}
    path=${path%"/$app/assets"}
    [[ "$path" == "$base"/demo/.build/portals* &&
       "$files" == "$html/assets $path/$app/assets"$'\n'"$html/index.html $path/$app/index.html" ]] ||
      die "$app 使用了自定义静态挂载，停止更新"
  else
    path=
  fi
  if [[ "$app" == admin ]]; then previous=$path; fi
  [[ "$path" == "$previous" ]] || die '两个前端当前版本不一致，停止更新'
done

mkdir -p demo/.build
version=$(mktemp -d "$base/demo/.build/portals.XXXXXXXX")
install -m 644 "$src/portals.yaml" "$version/portals.yaml"
for app in admin chat; do
  from="$src/.build/portals/$app"
  mkdir -p "$version/$app/assets"
  install -m 644 "$from/index.html" "$version/$app/"
  install -m 644 "$from"/assets/*.{js,css} "$version/$app/assets/"
done
chmod -R a+rX "$version"

apply() {
  local -a overlay=()
  if [[ -n "$1" ]]; then overlay=(-f "$version/portals.yaml"); fi
  TELECOM_PORTALS="$1" "${dc[@]}" "${overlay[@]}" up -d --no-deps --force-recreate \
    --pull never --wait --wait-timeout 120 "${services[@]}"
}
verify() {
  for app in admin chat; do
    "${dc[@]}" exec -T "g2rain-$app-shell" cat "$html/index.html" |
      cmp -s - "$version/$app/index.html" || return 1
  done
}
TELECOM_PORTALS="$version" "${dc[@]}" -f "$version/portals.yaml" config --quiet
if apply "$version" && verify; then
  echo '管理平台 /admin/ 和 AI 助手 /chat/ 更新成功'
else
  echo '前端更新失败，正在恢复先前挂载' >&2
  apply "$previous" || die '恢复失败，请检查两个前端容器'
  die '已恢复先前挂载，请检查新版本'
fi
