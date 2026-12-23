# 启动、停止与更新

## 升级已有部署

1. 运行 `docker compose version` 确认已安装 Compose V2 插件。将自动化命令的主文件统一改为根目录 `compose.yaml`，移除旧的版本选择参数，否则脚本会报错退出。脚本不再读写 CLI 偏好文件。可选 WebMVC 覆盖文件现为 `compose.fragment.gateway-webmvc.yml`。
2. 在目标 Docker Context 中用 `docker compose ls` 核对原项目名和卷归属。默认项目名为 `g2rain-deploy`。如现有项目名不同，沿用原 `COMPOSE_PROJECT_NAME`，避免挂载新卷。保留原 `.env`、业务片段和数据，按[备份与回滚](backup-and-rollback.md)准备恢复方案。
3. [Kafka 审计](../architecture/configuration-model.md#kafka-审计配置)默认开启。若需保持审计关闭，在升级前将 `SPRING_KAFKA_ENABLED` 与 `G2RAIN_AUDIT_EVENT_ENABLED` 都显式设为 `false`。核对已有 Nacos 自定义配置及宿主环境覆盖。
4. 校验合并配置后，在获授权的维护窗口使用与原部署相同的业务片段重建 Gateway 和 Basis 容器。如仅变更这两项服务且依赖已就绪，可在下方合并配置校验通过后运行 `g2rain_dc --env-file .env up -d --no-deps g2rain-gateway g2rain-basis`。仅执行 `restart` 不会应用新的环境变量。无需重新初始化数据库或删除卷。完成后按[验证策略](../development/testing.md)检查审计链路。

## 启动

在仓库根目录用 Bash 检查与脚本一致的合并配置。若部署只选择部分业务，按实际顺序填写 `G2RAIN_BUSINESS_NAMES`，例如 `'g2rain-cms g2rain-chat-shell'`。

```bash
COMPOSE_DEPLOY_ROOT="$PWD"
G2RAIN_BUSINESS_NAMES=''
source ./compose-merge.inc
g2rain_dc --env-file .env config --quiet
```

校验通过后执行 `./start.sh`，指定业务时为每个片段传入相应的 `--business <name>`。脚本会检查镜像、启动基础设施、等待健康并启动其余服务。完成后应检查 Compose 状态、关键容器日志、HTTPS 入口、登录和核心服务调用。

## 停止

普通维护使用 `./stop.sh`。只有明确要清理容器、网络和未使用镜像时才使用 `--cleanup`；持久化卷是否保留必须依据脚本输出与 Compose 定义再次确认。

## 更新

指定更新参数是 Compose 服务名，而不一定等于仓库名，例如默认 Gateway 映射。源码更新使用 `git pull --ff-only`，本地分叉或冲突会阻止更新。更新前备份数据和当前镜像/提交信息，更新后验证健康状态和业务冒烟流程。

`--force-pull` 与源码构建路径不同；选择前先确认目标版本来自镜像仓库还是本地源码。
