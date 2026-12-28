#!/usr/bin/env bash
# Only the operator on the target host installs the reviewed runtime.
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/../.."
base=/opt/g2rain-ctyun
units=/etc/systemd/system
name=g2rain-ctyun
runtime=(full.sh full compose.yaml business.d env.example config/nginx
  config/mysql/g2rain-cms.sql demo/compose.yaml demo/portals.yaml demo/src/china-telecom.png deploy/ctyun)
die() { echo "$*" >&2; exit 1; }
case "${1:-}" in
  --check|--install|--pack|--bundle) mode=$1 ;;
  --help|-h|"")
    echo "用法 bash deploy/ctyun/install.sh --check | --install | --pack | --bundle"
    echo "--check 只做本机检查。--install 从已审核 Git 提交安装，等待 GitHub 手动发布。"
    echo "--pack 在构建机打包已生成的演示控制台与运行文件。--bundle 在服务器从解压目录安装，使用 IP 入口。"
    echo "首次安装可交互输入，或指定 FULL_HOST、FULL_PORT、FULL_BIND。"
    exit 0 ;;
  *) die "未知命令，请查看 --help" ;;
esac
[[ $# == 1 ]] || die "仅接受一个操作"
staging=
trap 'if [[ -n "$staging" ]]; then rm -rf -- "$staging"; fi' EXIT
if [[ "$mode" == --pack || "$mode" == --install ]]; then
  echo "检查已审核的 Git 版本"
  git diff --quiet HEAD -- || die "请从未修改的已审核提交操作"
fi
if [[ "$mode" == --pack ]]; then
  echo "打包本机编译的控制台及已跟踪的运行文件，不含 Docker 镜像"
  python3 -B deploy/ctyun/sync.py pack
  staging=$(mktemp -d)
  git archive HEAD "${runtime[@]}" | tar --no-same-owner -x -C "$staging"
  git rev-parse HEAD > "$staging/installed-commit"
  cp console.zip "$staging/initial.zip"
  for app in admin chat; do
    dir=demo/.build/portals/$app
    mkdir -p "$staging/$dir/assets"
    cp "$dir/index.html" "$staging/$dir/"
    cp "$dir"/assets/*.{css,js} "$staging/$dir/assets/"
  done
  sha256sum console.zip | cut -d' ' -f1 > "$staging/initial.sha256"
  ./full.sh images > "$staging/images.txt"
  tar --numeric-owner --owner=0 --group=0 --mode=go-w -czf g2rain-ctyun.tar.gz -C "$staging" .
  sha256sum g2rain-ctyun.tar.gz
  exit 0
fi
echo '[1/5] 检查服务器环境、Docker 和 Compose'
if [[ "$mode" != --check && "$EUID" != 0 ]]; then
  die "安装 systemd 服务需要在服务器本地使用 root 权限"
fi
for tool in bash python3 openssl docker systemctl curl tar timeout sha256sum; do
  command -v "$tool" >/dev/null || die "缺少 $tool"
done
if [[ "$mode" == --bundle ]]; then
  [[ $(<installed-commit) =~ ^[0-9a-f]{40}$ && $(<initial.sha256) =~ ^[0-9a-f]{64}$ ]] ||
    die '安装包缺失或版本无效，请在解压目录运行'
  printf '%s  initial.zip\n' "$(<initial.sha256)" | sha256sum -c -
  echo "本机安装包版本 $(<installed-commit)，首次启动不需要 GitHub 下载源码或前端"
fi
bounded() {
  local seconds=$1 result
  shift
  timeout -k 5 "$seconds" "$@" || {
    result=$?
    if [[ $result == 124 || $result == 137 ]]; then
      echo "执行 $1 ${2:-} 超过 ${seconds} 秒，请检查对应服务" >&2
    fi
    return "$result"
  }
}
[[ -d /run/systemd/system ]] || die "需要由 systemd 管理的 Linux 主机"
[[ -z "${DOCKER_HOST:-}" && -z "${DOCKER_CONTEXT:-}" && "$(bounded 10 docker context show)" == default ]] ||
  die "需要本机默认 Docker Context，拒绝远程或自定义端点"
bounded 15 systemctl is-active --quiet docker.service || die "需要运行中的系统级 docker.service"
bounded 20 docker info --format '本机 Docker {{.ServerVersion}}，架构 {{.Architecture}}'
compose_version=$(bounded 15 docker compose version --short)
/usr/bin/python3 -IB - "$compose_version" <<'PY'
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
echo "[2/5] 检查完整部署配置、出站网络和磁盘"
bounded 45 bash ./full.sh check
urls=(https://ghcr.io/v2/ https://registry-1.docker.io/v2/)
if [[ "$mode" != --bundle ]]; then
  urls+=(https://api.github.com/repos/Yifan-Chang-Jerry/g2rain-deploy https://github.com/)
fi
for url in "${urls[@]}"; do
  echo "正在连接 $url ，最长 10 秒"
  status=$(curl -q -sS --proto '=https' --connect-timeout 5 --max-time 10 -o /dev/null -w "%{http_code}" "$url" || true)
  case "$url $status" in
    *" 200"|*" 301"|*" 302"|*/v2/" 401") echo "出网检查 $url HTTP $status" ;;
    *"/v2/ "*) echo "镜像站 $url HTTP $status，请确认 Docker 缓存、代理或离线镜像" >&2 ;;
    *) die "无法访问 GitHub $url HTTP $status，请检查出网或改用本机安装包" ;;
  esac
done
docker_root=$(bounded 20 docker info --format '{{.DockerRootDir}}')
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
if [[ "$mode" == --check ]]; then echo '检查完成，尚未安装服务。'; exit 0; fi

echo '[3/5] 检查重名资源和浏览器登录地址'
for file in "$base" "$units/$name.service" "$units/$name.timer"; do
  [[ ! -e "$file" && ! -L "$file" ]] || die "已存在 $file，拒绝覆盖"
done
containers=$(bounded 20 docker ps -aq --filter label=com.docker.compose.project=g2rain-full)
volumes=$(bounded 20 docker volume ls -q --filter label=com.docker.compose.project=g2rain-full)
[[ -z "$containers" && -z "$volumes" ]] || die "已有 g2rain-full 容器或卷，拒绝接管。请先备份并核对环境。"
ask() {
  [[ -t 0 ]] || die '交互安装需要终端，或先设置 FULL_HOST 和 FULL_BIND'
  read -r -t 180 -p "$1" "$2" || die '未收到输入，安装已取消'
}
if [[ "$mode" == --bundle ]]; then
  FULL_PORT=${FULL_PORT:-10443}
  echo "请先在安全组中只对演示人员的来源 IP 放行 TCP $FULL_PORT。"
  if [[ -z "${FULL_HOST:-}" ]]; then
    ask '浏览器访问的服务器 IPv4（通常是天翼云公网 IP，不带端口） ' FULL_HOST
  fi
  if [[ -z "${FULL_BIND:-}" ]]; then
    # Ask the kernel for the source address of the default IPv4 route. No packets are sent.
    local_ip=$(/usr/bin/python3 -IB - <<'PY'
import socket
with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as s:
    try:
        s.connect(("192.0.2.1", 443))
        print(s.getsockname()[0])
    except OSError:
        pass
PY
)
    echo 'EIP 经 NAT 转发时，请确认本机网卡地址与该 EIP 对应。'
    ask "Docker 监听的本机 IPv4 [${local_ip:-请填写内网地址}] " FULL_BIND
    FULL_BIND=${FULL_BIND:-$local_ip}
    [[ -n "$FULL_BIND" ]] || die '请指定 FULL_BIND 为本机网卡地址'
  fi
elif [[ -z "${FULL_HOST:-}" ]]; then
  ask '浏览器访问的最终域名或公网 IPv4（不含协议和端口） ' FULL_HOST
  ask '外部 HTTPS 端口 [10443] ' FULL_PORT
  echo '建议只允许演示人员的来源 IP。公网 IP 经 NAT 映射时，绑定本机内网 IPv4。'
  ask '监听 IPv4，回车仅本机 [127.0.0.1] ' FULL_BIND
fi
export FULL_HOST FULL_PORT=${FULL_PORT:-10443} FULL_BIND=${FULL_BIND:-127.0.0.1}
/usr/bin/python3 -IB - "$mode" <<'PY'
import ipaddress, os, re, socket, sys
host = os.environ["FULL_HOST"]
if not (0 < len(host) <= 253 and all(
        re.fullmatch("[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?", part) for part in host.split("."))):
    raise SystemExit("无效域名或 IPv4 地址")
try:
    if re.fullmatch(r"[\d.]+", host) or sys.argv[1] == "--bundle":
        addr = ipaddress.IPv4Address(host)
    bind = ipaddress.IPv4Address(os.environ["FULL_BIND"])
except ValueError:
    raise SystemExit("请输入有效的 IPv4 地址，公网地址与网卡地址都不带端口") from None
port = os.environ["FULL_PORT"]
if not re.fullmatch("[1-9][0-9]{0,4}", port) or int(port) > 65535:
    raise SystemExit("无效 HTTPS 端口")
if sys.argv[1] == "--bundle":
    if addr.is_loopback or addr.is_unspecified or addr.is_multicast or bind.is_loopback or int(port) == 80:
        raise SystemExit("请提供可访问的服务器 IPv4、本机网卡地址和独立的 HTTPS 端口")
with socket.socket() as sock:
    try:
        sock.bind((str(bind), int(port)))
    except OSError as exc:
        raise SystemExit(f"无法监听 {bind}:{port}，请检查本机网卡地址和端口占用。{exc}")
PY
if [[ "$FULL_BIND" == 127.* ]]; then
  echo '仅本机可访问。如需外部访问，请在首次部署前确认反向代理或内网监听地址。'
fi
echo "[4/5] 安装运行文件。登录地址 https://$FULL_HOST:$FULL_PORT/main/home ，监听 $FULL_BIND"
umask 077
staging=$(mktemp -d /opt/.g2rain-ctyun.XXXXXXXX)
if [[ "$mode" == --bundle ]]; then
  tar -cf - "${runtime[@]}" demo/.build/portals installed-commit initial.zip initial.sha256 images.txt | tar --no-same-owner -x -C "$staging"
  chmod -R a+rX "$staging/demo/.build/portals"
else
  git archive HEAD "${runtime[@]}" | tar --no-same-owner -x -C "$staging"
  git rev-parse HEAD > "$staging/installed-commit"
fi
printf 'FULL_HOST=%s\nFULL_PORT=%s\nFULL_BIND=%s\n' "$FULL_HOST" "$FULL_PORT" "$FULL_BIND" > "$staging/ctyun.env"
# IAM serves the login HTML independently of the replaceable console ZIP.
install -m 0644 "$staging/deploy/ctyun/iam-brand-telecom.inc" "$staging/demo/src/china-telecom.png" \
  "$staging/config/nginx/conf.d/"
# The nginx container must traverse the mounted configuration directory.
chmod 755 "$staging/config/nginx" "$staging/config/nginx/conf.d" "$staging/full/milvus"
chmod 644 "$staging/config/nginx/nginx.conf" "$staging/config/nginx/conf.d/"* \
  "$staging/full/my.cnf" "$staging/full/milvus/"*
bounded 45 "$staging/full.sh" check
mv -T -- "$staging" "$base"
staging=
for unit in service timer; do
  install -m 0644 "$base/deploy/ctyun/$name.$unit" "$units/"
done
echo '[5/5] 启用定时器，服务器会在后台完成部署'
bounded 30 systemctl daemon-reload
bounded 30 systemctl enable --now "$name.timer"
echo "本机核对进度用 journalctl -fu $name.service"
if [[ "$mode" == --bundle ]]; then
  echo '首次启动将使用随包前端，约 20 至 45 秒后开始。后续更新通过 GitHub 手动发布。'
  /usr/bin/python3 -IB "$base/deploy/ctyun/nginx_entry.py" ||
    echo "请在服务启动后按文档手动配置 Nginx。安装目录 $base" >&2
else
  echo "接入完成。已启用定时拉取，包括已有的最新成功发布。"
fi
echo "首次启动成功后访问 https://$FULL_HOST:$FULL_PORT/main/home"
echo "应用账号 admin 的初始密码仅保存在 $base/.g2rain-full/admin-password"
