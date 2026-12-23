# 配置与合并模型

## 环境变量

`env.example` 是 `.env` 模板，包含平台地址、端口、数据库、Redis、Nacos、时区和镜像等配置。模板中的固定值仅用于本地示例，生产环境必须全部审查并替换敏感项。

## 测试环境资源上限

根目录 `compose.yaml` 通过文件级 YAML 锚点（`x-deploy-*`、`x-java-tool-options`）为各服务声明 `deploy.resources` 上限，面向低并发测试主机。

| 角色 | 锚点 | 典型 limit |
|------|------|------------|
| 前端 App / Shell | `deploy-frontend` | 0.5 CPU / 256M |
| JDK 25 后端 | `deploy-java` + `JAVA_TOOL_OPTIONS`（`-Xmx128m`、`UseSerialGC`） | 0.5 CPU / 384M |
| MySQL | `deploy-mysql` | 1 CPU / 1G |
| Redis | `deploy-redis` | 0.25 CPU / 256M |
| Nacos | `deploy-nacos` + `JVM_XMS`/`JVM_XMX` | 0.75 CPU / 768M |
| Kafka | `deploy-kafka`（沿用 `KAFKA_HEAP_OPTS`） | 0.5 CPU / 512M |
| Nginx | `deploy-nginx` | 0.25 CPU / 128M |

知识库片段 `business.d/g2rain-knowledge.yml` 内联声明 Docling（1 CPU / 1G）、Milvus（1 CPU / 1536M）与 `g2rain-knowledge`（0.5 CPU / 384M + `JAVA_TOOL_OPTIONS`）；片段文件不能引用主文件 YAML 锚点。

JDK 25 在容器已设 memory limit 时默认 `MaxRAMPercentage≈75%`，因此业务 Java 服务必须显式设置 `JAVA_TOOL_OPTIONS`，不能只靠容器 limit。生产或压测前应按实测调高，避免 OOM（exit 137）或启动失败。

## Kafka 审计配置

`compose.yaml` 将三个变量映射到四个服务环境条目。宿主环境可以覆盖 `.env`，未配置或值为空时使用下列默认值。

| 服务 | 环境变量 | 默认值 | 作用 |
| --- | --- | --- | --- |
| `g2rain-gateway` | `SPRING_KAFKA_BOOTSTRAP_SERVERS` | `kafka:9092` | 网关生产者使用的地址 |
| `g2rain-gateway` | `SPRING_KAFKA_ENABLED` | `true` | 开启 WebFlux 网关事件发送 |
| `g2rain-basis` | `SPRING_KAFKA_BOOTSTRAP_SERVERS` | `kafka:9092` | Basis 消费者使用的地址 |
| `g2rain-basis` | `G2RAIN_AUDIT_EVENT_ENABLED` | `true` | 注册审计事件监听器 |

网关向 `gateway.exchange.event` 发送事件，Basis 默认以 `g2rain-basis-audit` 消费组处理并保存。地址使用 Compose 网络服务名。`127.0.0.1` 指向应用容器自身，改变 Kafka 的宿主机映射端口也不会改变容器间地址。使用外部 Kafka 时应确认两端均能访问其公布的 broker 地址。

两个开关独立生效。只关闭消费者时，网关仍可向 Kafka 写入事件。两端均关闭时，编排仍保留本地 Kafka 健康依赖。变更后按[升级说明](../operations/lifecycle.md#升级已有部署)重建相关容器。

## 主编排

`compose-merge.inc` 检查 Docker Compose V2 插件和根目录 `compose.yaml`，通过 `--project-directory` 固定仓库根路径，使配置、日志、数据和证书挂载不受调用目录影响。默认项目名为 `g2rain-deploy`。

## 业务 Compose 片段

启动、停止和更新脚本默认加载 `business.d/*.yml`；使用可重复的 `--business <name>` 时只加载指定片段。主 Compose 始终位于参数链第一位，业务片段随后追加。指定的文件缺失时中止操作。默认目录扫描不显式排序，多个片段不得依赖隐含顺序。

## 服务构建映射

`services.conf` 中每项格式为：

```text
repo|dir|compose_service|build_cmd
```

默认继续加载 `service_config.d/*.conf`。相同 `compose_service` 的后加载记录会整行覆盖已有记录；可重复使用 `--service <name>` 限定片段并固定命令行顺序。片段会被 Shell `source`，因此只能接受受信任内容。
