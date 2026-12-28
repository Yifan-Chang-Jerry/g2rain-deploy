#!/usr/bin/env bash
# 仅解析配置，不连接 Docker Engine，也不输出可能含凭据的完整模型。
set -euo pipefail
COMPOSE_DEPLOY_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$COMPOSE_DEPLOY_ROOT"
source ./compose-merge.inc
unset G2RAIN_BUSINESS_NAMES SPRING_KAFKA_BOOTSTRAP_SERVERS SPRING_KAFKA_ENABLED G2RAIN_AUDIT_EVENT_ENABLED
g2rain_check_compose
command -v jq >/dev/null || { echo '验证 Compose JSON 需要 jq' >&2; exit 1; }

for f in *.sh *.inc config/*.sh scripts/*.sh demo/shell/*.sh deploy/ctyun/*.sh services.conf service_config.d/*.conf; do
  [[ -f "$f" ]] || continue
  bash -n "$f"
done

# 从标准输入读取 config --format json，分别断言发送端和消费端的配置。
check_audit() {
  jq -e --arg broker "$1" --arg send "$2" --arg consume "$3" '
    .services as $s |
    $s["g2rain-gateway"] as $gateway |
    $s["g2rain-basis"] as $basis |
    $gateway.environment.SPRING_KAFKA_BOOTSTRAP_SERVERS == $broker and
    $basis.environment.SPRING_KAFKA_BOOTSTRAP_SERVERS == $broker and
    $gateway.environment.SPRING_KAFKA_ENABLED == $send and
    $basis.environment.G2RAIN_AUDIT_EVENT_ENABLED == $consume and
    $gateway.depends_on.kafka.condition == "service_healthy" and
    $basis.depends_on.kafka.condition == "service_healthy"
  ' >/dev/null || { echo "Kafka 审计配置不符合预期 ($2/$3)" >&2; return 1; }
}

base=(docker compose --env-file env.example -f compose.yaml)
"${base[@]}" config --format json | check_audit kafka:9092 true true
"${base[@]}" -f compose.fragment.gateway-webmvc.yml config --quiet
for file in business.d/*.yml; do
  [[ -f "$file" ]] || continue
  G2RAIN_BUSINESS_NAMES="${file##*/}" g2rain_dc --env-file env.example config --quiet
done

merged() {
  g2rain_dc --env-file env.example config --format json
}
merged | check_audit kafka:9092 true true
# 显式空值应回落到 Compose 默认值，独立开关不能互相覆盖。
SPRING_KAFKA_BOOTSTRAP_SERVERS='' SPRING_KAFKA_ENABLED='' G2RAIN_AUDIT_EVENT_ENABLED='' \
  merged | check_audit kafka:9092 true true
SPRING_KAFKA_BOOTSTRAP_SERVERS=broker:19092 SPRING_KAFKA_ENABLED=false \
  merged | check_audit broker:19092 false true
G2RAIN_AUDIT_EVENT_ENABLED=false merged | check_audit kafka:9092 true false

# 检查文件顺序和实际渲染的服务清单。
hint=$(G2RAIN_BUSINESS_NAMES='g2rain-model g2rain-cms.yml' g2rain_compose_cli_hint)
[[ "$hint" == 'docker compose -f compose.yaml -f business.d/g2rain-model.yml -f business.d/g2rain-cms.yml' ]] ||
  { echo '业务片段顺序错误' >&2; exit 1; }
expected=$("${base[@]}" -f business.d/g2rain-model.yml -f business.d/g2rain-cms.yml config --services | sort)
actual=$(G2RAIN_BUSINESS_NAMES='g2rain-model g2rain-cms.yml' g2rain_dc --env-file env.example config --services | sort)
[[ "$actual" == "$expected" ]] || { echo '业务片段选择错误' >&2; exit 1; }
if G2RAIN_BUSINESS_NAMES='g2rain-cms __missing_fragment__' g2rain_dc --env-file env.example config --quiet 2>/dev/null; then
  echo '缺失的业务片段未被拒绝' >&2
  exit 1
fi
base_count=$("${base[@]}" config --services | wc -l)
merged_count=$(merged | jq -e '.services | length')
echo "检查通过，主配置 $base_count 个服务，合并后 $merged_count 个服务"

# 发布镜像路径复用相同的 Compose 基础和 Kafka 开关，但不复用源码部署的私钥和数据。
./full.sh check
images=$(./full.sh images)
[[ $(wc -l <<< "$images") -eq 29 && "$images" == *"ghcr.io/docling-project/docling-serve-cpu:"* ]] ||
  { echo "完整部署的离线镜像清单不符合预期" >&2; exit 1; }
release_model() {
  NACOS_USER_PASSWORD=check MILVUS_BOOTSTRAP_TOKEN=root:check MILVUS_TOKEN=knowledge:check CHAT_ENTRY=check FULL_BIND=127.0.0.1 \
    G2RAIN_BUSINESS_NAMES="g2rain-admin-shell g2rain-agent g2rain-chat-shell g2rain-cms g2rain-knowledge g2rain-model" \
    g2rain_dc --env-file env.example -f full/compose.yaml "$@" config --format json
}
release_model | check_audit kafka:9092 true true
release_model | jq -e --arg root "$COMPOSE_DEPLOY_ROOT/" '
  .services as $s |
  ($s | length) == 29 and
  ([ $s[].ports[]? | [.host_ip, .target] ] == [["127.0.0.1",443]]) and
  (all($s[]; .container_name == null)) and
  (all($s[].volumes[]?; .type != "bind" or
    (.source | ltrimstr($root) | test("^(config/g2rain-|data/|logs/)") | not))) and
  ($s.mysql.volumes | any(.target == "/docker-entrypoint-initdb.d" and .read_only)) and
  ([ $s[] | select(.image | startswith("ghcr.io/g2rain/g2rain-")) ] | length) == 22 and
  ([ $s[] | select(.environment.APPLICATION_CODE) ] | length) == 10 and
  ($s["g2rain-gateway"].depends_on["g2rain-basis"].condition == "service_healthy") and
  ($s["g2rain-agent-app"].environment.CONTEXT_PATH == "/agent") and
  ($s["g2rain-knowledge-app"].environment.CONTEXT_PATH == "/knowledge") and
  ($s["g2rain-iam"].environment.SPRING_CONFIG_IMPORT == "nacos:g2rain-iam.yml?group=g2rain-iam,nacos:g2rain-token-keypair.yml?group=g2rain") and
  ($s["g2rain-iam"].environment.SPRING_CLOUD_NACOS_CONFIG_SERVER_ADDR == $s["g2rain-iam"].environment.NACOS_SERVER_ADDR) and
  ($s["g2rain-iam"].environment.JAVA_TOOL_OPTIONS | contains("-DNACOS.READ.TIMEOUT=30000")) and
  ($s["g2rain-knowledge"].depends_on.milvus.condition == "service_healthy") and
  ($s["g2rain-knowledge"].depends_on["docling-serve"].condition == "service_healthy") and
  ($s["g2rain-knowledge"].environment.MILVUS_BOOTSTRAP_TOKEN == null) and
  ($s["g2rain-knowledge"].environment.MILVUS_TOKEN == $s.milvus.environment.MILVUS_TOKEN)
' >/dev/null || { echo "完整部署的服务、凭据、依赖或隔离配置异常" >&2; exit 1; }
release_model -f full/console.yaml | jq -e '
  (.services | length) == 27 and
  (.services | has("milvus") or has("docling-serve") | not) and
  (.services["g2rain-knowledge"].depends_on | has("milvus") or has("docling-serve") | not)
' >/dev/null || { echo "控制台模式的依赖配置异常" >&2; exit 1; }
release_model -f demo/compose.yaml | jq -e '
  (.services | length) == 29 and
  (.services["g2rain-main-shell"].volumes as $v |
    ($v | any(.target == "/usr/local/openresty/nginx/lua/keys" and .read_only)) and
    ([$v[] | select(.target | startswith("/usr/local/openresty/nginx/html/"))] as $assets |
      ($assets | length) == 3 and
      all($assets[]; .type == "bind" and .read_only and (.bind.create_host_path != true)))) and
  ([.services[].ports[]? | [.host_ip, .target]] == [["127.0.0.1",443]])
' >/dev/null || { echo "演示控制台应只增加三个只读静态挂载" >&2; exit 1; }
release_model -f demo/compose.yaml -f demo/portals.yaml | jq -e '
  .services as $s | ($s | length) == 29 and
  all(["g2rain-admin-shell", "g2rain-chat-shell"][];
    $s[.].volumes as $v |
    ($v | any(.target == "/usr/local/openresty/nginx/lua/keys" and .read_only)) and
    ([$v[] | select(.target | startswith("/usr/local/openresty/nginx/html/"))] as $files |
      ($files | map(.target | split("/")[-1]) | sort) == ["assets","index.html"] and
      all($files[]; .type == "bind" and .read_only and (.bind.create_host_path != true))))
' >/dev/null || { echo "管理平台和聊天端的只读挂载异常" >&2; exit 1; }
for f in full/milvus/*.sh; do sh -n "$f"; done
echo "发布镜像配置检查通过，完整部署 29 个服务，控制台模式 27 个服务"
