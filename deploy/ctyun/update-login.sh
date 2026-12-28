#!/usr/bin/env bash
# Run from an unpacked, reviewed release. Only touch the platform Nginx mount.
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/../.."
die() { echo "$*" >&2; exit 1; }
[[ $# -le 1 ]] || die '用法 bash deploy/ctyun/update-login.sh [已安装的平台目录]'
base=$(realpath -e "${1:-/opt/g2rain-ctyun}")
conf="$base/config/nginx/conf.d"
[[ -d "$conf" && ! -L "$conf" ]] || die '平台 Nginx 配置目录不存在或为链接'
container=$(docker ps -q --filter label=com.docker.compose.project=g2rain-full \
    --filter label=com.docker.compose.service=nginx)
[[ "$container" =~ ^[0-9a-f]+$ ]] || die '未找到唯一运行中的平台 Nginx'
mounted=$(docker inspect -f '{{range .Mounts}}{{if eq .Destination "/etc/nginx/conf.d"}}{{.Source}}{{end}}{{end}}' "$container")
[[ "$mounted" == "$conf" ]] || die '平台 Nginx 挂载目录不匹配，停止更新'

route=config/nginx/conf.d/locations.inc
brand=deploy/ctyun/iam-brand-telecom.inc
logo=demo/src/china-telecom.png
for src in "$route" "$brand" "$logo"; do
    [[ -s "$src" && ! -L "$conf/${src##*/}" ]] || die "文件缺失或目标为链接 $src"
done
# Only upgrade the stock pre-branding routes. Never replace local changes.
old=96affa4e6a5372b3333e6da54d2c00b670191ac1352c4f46d7abd7677db25013
cmp -s "$route" "$conf/locations.inc" ||
    [[ "$(sha256sum "$conf/locations.inc" | cut -d' ' -f1)" == "$old" ]] ||
    die '发现自定义路由，请手动合并登录页配置'
for src in "$brand" "$logo"; do
    dst="$conf/${src##*/}"
    [[ ! -e "$dst" ]] || cmp -s "$src" "$dst" || die "拒绝覆盖已有文件 $dst"
done

docker exec "$container" nginx -t
backup=$(mktemp -d "$base/login-backup.XXXXXXXX")
echo "原配置备份在 $backup"
cp -p "$conf/locations.inc" "$backup/"
added=()
restore() {
    echo '更新失败，恢复原登录页配置' >&2
    cp -p "$backup/locations.inc" "$conf/"
    for file in "${added[@]}"; do mv "$file" "$backup/"; done
    docker exec "$container" nginx -t && docker exec "$container" nginx -s reload
}
trap restore EXIT
for src in "$logo" "$brand"; do
    dst="$conf/${src##*/}"
    if [[ ! -e "$dst" ]]; then
        install -m 0644 "$src" "$dst"
        added+=("$dst")
    fi
done
if ! cmp -s "$route" "$conf/locations.inc"; then
    install -m 0644 "$route" "$conf/locations.inc"
fi
docker exec "$container" nginx -t
docker exec "$container" nginx -s reload
trap - EXIT
echo '平台 Nginx 已重载，请在无痕窗口打开控制台检查登录页。'
