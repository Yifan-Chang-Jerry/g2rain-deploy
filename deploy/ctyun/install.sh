#!/usr/bin/env bash
# Only run on the target host. A normal release never executes this script.
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/../.."
base=/opt/g2rain-ctyun
units=/etc/systemd/system
name=g2rain-ctyun
die() { echo "$*" >&2; exit 1; }
case "${1:-}" in
  --check|--install) mode=$1 ;;
  --help|-h|"")
    echo "用法 bash deploy/ctyun/install.sh --check | --install"
    echo "--check 只做本机检查。--install 以 root 安装监听 GitHub 手动发布的 systemd 定时器。"
    echo "首次安装可交互输入，或指定 FULL_HOST、FULL_PORT、FULL_BIND。"
    exit 0 ;;
  *) die "未知命令，请查看 --help" ;;
esac
[[ $# == 1 ]] || die "仅接受一个操作"
if [[ "$mode" == --install ]]; then
  [[ "$EUID" == 0 ]] || die "安装 systemd 服务需要在服务器本地使用 root 权限"
  git diff --quiet HEAD -- || die "请从未修改的已审核提交安装"
fi
for tool in bash git python3 openssl docker systemctl curl tar; do
  command -v "$tool" >/dev/null || die "缺少 $tool"
done
[[ -d /run/systemd/system ]] || die "需要由 systemd 管理的 Linux 主机"
[[ -z "${DOCKER_HOST:-}" && -z "${DOCKER_CONTEXT:-}" && "$(docker context show)" == default ]] ||
  die "需要本机默认 Docker Context，拒绝远程或自定义端点"
systemctl is-active --quiet docker.service || die "需要运行中的系统级 docker.service"
docker info --format '本机 Docker {{.ServerVersion}}，架构 {{.Architecture}}'
/usr/bin/python3 -IB - "$(docker compose version --short)" <<'PY'
import re, sys, ssl
if sys.version_info < (3, 10):
    raise SystemExit("需要 Python 3.10+")
v = re.match(r"^v?(\d+)\.(\d+)\.(\d+)", sys.argv[1])
if not v or tuple(map(int, v.groups())) < (2, 24, 4):
    raise SystemExit("需要 Docker Compose 2.24.4+")
if ssl.OPENSSL_VERSION_INFO < (1, 1, 1):
    raise SystemExit("需要 OpenSSL 1.1.1+")
try:
    import bcrypt
except ImportError:
    try:
        import crypt
        if not hasattr(crypt, 'METHOD_BLOWFISH'):
            raise ImportError()
    except ImportError:
        raise SystemExit("需要 Python bcrypt 模块")
PY
openssl req -help 2>&1 | grep -F -- '-addext' >/dev/null || die "openssl req 必须支持 -addext"
./full.sh check
for url in https://api.github.com/repos/Yifan-Chang-Jerry/g2rain-deploy https://github.com/ \
    https://ghcr.io/v2/ https://registry-1.docker.io/v2/; do
  status=$(curl -q -sS --proto '=https' --max-time 15 -o /dev/null -w "%{http_code}" "$url" || true)
  case "$url $status" in
    *" 200"|*" 301"|*" 302"|*/v2/" 401") echo "出网检查 $url HTTP $status" ;;
    *"/v2/ "*) echo "镜像站 $url HTTP $status，请确认 Docker 缓存、代理或离线镜像" >&2 ;;
    *) die "无法访问 GitHub $url HTTP $status，请先检查出网" ;;
  esac
done
docker_root=$(docker info --format '{{.DockerRootDir}}')
df -h "$docker_root" /opt
/usr/bin/python3 -IB - "$docker_root" <<'PY'
import os, sys
for path in set([sys.argv[1], "/opt"]):
    fs = os.statvfs(path)
    remaining = fs.f_bavail * fs.f_frsize
    if remaining < 1024**3:
        raise SystemExit(f"{path} 可用空间不足 1 GiB，停止安装以保护现有数据")
    if path == sys.argv[1] and remaining < 40 * 1024**3:
        print("警告，Docker 数据盘可用空间低于建议值 40 GiB，请核对拉取镜像与数据增长所需空间。")
PY
echo "建议至少 4 核、16 GB 内存和 40 GB 可用磁盘。HTTPS 可达并不保证 Docker 能拉取所有镜像。"
[[ "$mode" == --install ]] || exit 0

for file in "$base" "$units/$name.service" "$units/$name.timer"; do
  [[ ! -e "$file" && ! -L "$file" ]] || die "已存在 $file，拒绝覆盖"
done
containers=$(docker ps -aq --filter label=com.docker.compose.project=g2rain-full)
volumes=$(docker volume ls -q --filter label=com.docker.compose.project=g2rain-full)
[[ -z "$containers" && -z "$volumes" ]] || die "已有 g2rain-full 容器或卷，拒绝接管。请先备份并核对环境。"
if [[ -z "${FULL_HOST:-}" ]]; then
  read -rp '浏览器访问的最终域名或公网 IPv4（不含协议和端口） ' FULL_HOST
  read -rp '外部 HTTPS 端口 [10443] ' FULL_PORT
  echo '建议只允许演示人员的来源 IP。公网 IP 经 NAT 映射时，绑定本机内网 IPv4。'
  read -rp '监听 IPv4，回车仅本机 [127.0.0.1] ' FULL_BIND
fi
export FULL_HOST FULL_PORT=${FULL_PORT:-10443} FULL_BIND=${FULL_BIND:-127.0.0.1}
/usr/bin/python3 -IB - <<'PY'
import ipaddress, os, re, socket
host = os.environ["FULL_HOST"]
if not (0 < len(host) <= 253 and all(
        re.fullmatch("[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?", part) for part in host.split("."))):
    raise SystemExit("无效域名或 IPv4 地址")
if re.fullmatch(r"[\d.]+", host):
    ipaddress.IPv4Address(host)
port = os.environ["FULL_PORT"]
if not re.fullmatch("[1-9][0-9]{0,4}", port) or int(port) > 65535:
    raise SystemExit("无效 HTTPS 端口")
bind = str(ipaddress.IPv4Address(os.environ["FULL_BIND"]))
with socket.socket() as sock:
    sock.bind((bind, int(port)))
PY
if [[ "$FULL_BIND" == 127.* ]]; then
  echo '仅本机可访问。如需外部访问，请在首次部署前确认反向代理或内网监听地址。'
fi
umask 077
staging=$(mktemp -d /opt/.g2rain-ctyun.XXXXXXXX)
trap 'if [[ -n "$staging" ]]; then rm -rf -- "$staging"; fi' EXIT
# Start with tracked, reviewed files only. Never copy a developer's .env, private keys or logs.
git archive HEAD full.sh full compose.yaml business.d env.example config/nginx \
  config/mysql/g2rain-cms.sql demo/compose.yaml deploy/ctyun | tar -x -C "$staging"
git rev-parse HEAD > "$staging/installed-commit"
printf 'FULL_HOST=%s\nFULL_PORT=%s\nFULL_BIND=%s\n' "$FULL_HOST" "$FULL_PORT" "$FULL_BIND" > "$staging/ctyun.env"
# The nginx container must traverse the mounted configuration directory.
chmod 755 "$staging/config/nginx" "$staging/config/nginx/conf.d" "$staging/full/milvus"
chmod 644 "$staging/config/nginx/nginx.conf" "$staging/config/nginx/conf.d/"* \
  "$staging/full/my.cnf" "$staging/full/milvus/"*
"$staging/full.sh" check
mv -T -- "$staging" "$base"
staging=
for unit in service timer; do
  install -m 0644 "$base/deploy/ctyun/$name.$unit" "$units/"
done
systemctl daemon-reload
systemctl enable --now "$name.timer"
echo "接入完成。已启用定时拉取，包括已有的最新成功发布。"
echo "本机核对进度用 journalctl -u $name.service -n 60 --no-pager"
echo "首次启动成功后访问 https://$FULL_HOST:$FULL_PORT/main/home"
echo "应用账号 admin 的初始密码仅保存在 $base/.g2rain-full/admin-password"
