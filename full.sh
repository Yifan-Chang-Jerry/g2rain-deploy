#!/usr/bin/env bash
# 使用发布镜像和独立的数据卷，不复用源码部署的 .env 或安装标记。
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")"
state=.g2rain-full
cmd=${1:-up}
if (( $# )); then shift; fi

usage() {
  echo "用法 ./full.sh [up|console|prepare|check|images|ps|stop|demo|demo-off|logs [服务名...]]"
  echo "up-demo 初始化完整平台并启用预构建前端，demo-apply 仅替换已运行的前端"
}

case "$cmd" in
  -h|--help) usage; exit 0 ;;
  up|console|prepare|check|images|ps|stop|demo|demo-off|up-demo|demo-apply) [[ $# == 0 ]] || { echo "多余的参数 $*" >&2; exit 2; } ;;
  logs) ;;
  *) usage >&2; exit 2 ;;
esac

# 明确列出上游模块，避免加载其他部署的本地片段。
args=(-p g2rain-full -f compose.yaml)
for module in admin-shell agent chat-shell cms knowledge model; do
  args+=(-f "business.d/g2rain-$module.yml")
done
args+=(-f full/compose.yaml)
if [[ "$cmd" == console ]]; then args+=(-f full/console.yaml); fi

# 防止终端中同名的数据库变量覆盖渲染 SQL 时使用的值。
unset TELECOM_PORTALS MYSQL_ROOT_PASSWORD MYSQL_PASSWORD MYSQL_USER MYSQL_DATABASE REDIS_PASSWORD \
  NACOS_AUTH_TOKEN NACOS_AUTH_IDENTITY_KEY NACOS_AUTH_IDENTITY_VALUE NACOS_MYSQL_PASSWORD \
  NACOS_MYSQL_USER NACOS_USER_PASSWORD NACOS_DATABASE NACOS_SERVER_ADDR NACOS_NAMESPACE \
  CHAT_ENTRY MILVUS_TOKEN MILVUS_BOOTSTRAP_TOKEN PLATFORM_BASE_URL NGINX_HTTPS_PORT IAM_BASE_URL SPRING_PROFILES_ACTIVE
static_config() {
  NACOS_USER_PASSWORD=check CHAT_ENTRY=check MILVUS_BOOTSTRAP_TOKEN=root:check MILVUS_TOKEN=knowledge:check \
    docker compose --env-file env.example "${args[@]}" "$@"
}
static_check() { static_config "$@" config --quiet; }
if [[ "$cmd" == images ]]; then
  # Match the generated environment, not the source deployment's sample image overrides.
  DOCLING_IMAGE='' MILVUS_IMAGE='' static_config -f demo/compose.yaml config --images | LC_ALL=C sort -u
  exit 0
fi
static_check
if [[ "$cmd" == check ]]; then
  static_check -f full/console.yaml
  static_check -f demo/compose.yaml
  static_check -f demo/compose.yaml -f demo/portals.yaml
  static_check -f full/console.yaml -f demo/compose.yaml
  exit 0
fi

if [[ "$cmd" == up-demo || "$cmd" == demo-apply ]]; then
  bundle=demo/.build/console
  [[ -s "$bundle/index.html" && -s "$bundle/studio.html" && -d "$bundle/assets" ]] ||
    { echo "缺少预构建控制台，拒绝调整服务" >&2; exit 1; }
  args+=(-f demo/compose.yaml)
  # Only the offline installer includes the other shells. A daily console
  # release remains compatible with existing main-only installations.
  if [[ "$cmd" == up-demo && -d demo/.build/portals ]]; then
    args+=(-f demo/portals.yaml)
  fi
  static_check
fi

if [[ ! -e "$state" ]]; then
  case "$cmd" in
    up|up-demo|console|prepare)
      volumes=$(docker volume ls -q --filter label=com.docker.compose.project=g2rain-full)
      if [[ -n "$volumes" ]]; then
        echo "检测到已有 g2rain-full 数据卷，请先恢复对应的 $state 目录，拒绝重新生成密钥" >&2
        exit 1
      fi
      python3 full/prepare.py ;;
    *) echo "未找到 $state，尚未在此目录初始化" >&2; exit 1 ;;
  esac
fi
case "$cmd" in
  up|up-demo|console|prepare|demo-apply) python3 full/prepare.py --validate ;;
esac

dc() {
  docker compose --env-file "$state/.env" "${args[@]}" "$@"
}
dc config --quiet
case "$cmd" in
  prepare) echo "配置已就绪，凭据保存在 $state，本次未执行启动操作" ;;
  ps|stop) dc "$cmd" ;;
  demo|demo-apply|demo-off)
    # Only replace static assets in the running console. Never initialize or restart its dependencies.
    if [[ -z "$(dc ps --status running -q g2rain-main-shell)" ]]; then
      echo "请先启动完整版或控制台模式，离线演示可直接运行 ./demo.sh" >&2
      exit 1
    fi
    if [[ "$cmd" == demo ]]; then
      ./demo.sh shell
      args+=(-f demo/compose.yaml)
      dc config --quiet
    fi
    dc up -d --no-deps --force-recreate --wait --wait-timeout 120 g2rain-main-shell
    echo "请刷新控制台 $(sed -n 's/^PLATFORM_BASE_URL=//p' "$state/.env")/main/home"
    ;;
  logs) dc logs --tail 120 "$@" ;;
  up|up-demo|console)
    # 官方 Kafka 镜像使用 uid 1000，空命名卷的顶层默认由 root 持有。
    dc run --rm --no-deps --user 0:0 --entrypoint chown kafka 1000:1000 /tmp/kraft-combined-logs
    dc up -d --wait --wait-timeout 1200
    # 发布版 OpenResty 在读取配置时解析 IAM 和 Gateway 的地址。
    # 后端重建后，即便前端容器没变，也要刷新它们缓存的上游地址。
    services=$(dc config --services)
    while IFS= read -r service; do
      case "$service" in
        g2rain-*-app|g2rain-*-shell) dc exec -T "$service" nginx -s reload </dev/null ;;
      esac
    done <<< "$services"
    echo "控制台 $(sed -n 's/^PLATFORM_BASE_URL=//p' "$state/.env")/main/home"
    echo "管理员 admin，密码保存在 $state/admin-password"
    ;;
esac
