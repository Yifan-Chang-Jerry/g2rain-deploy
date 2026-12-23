# 本地开发

在 Linux 或 Git Bash 中使用 Docker Compose V2 插件。运行配置回归还需要 jq。以下命令只在本地解析文件，无需启动 Docker Engine。

```bash
docker compose version
docker compose --env-file env.example -f compose.yaml config --quiet
./scripts/check-compose.sh
```

直接调用 `docker compose -f compose.yaml` 只加载主文件。可在仓库根目录用与生命周期脚本相同的合并函数检查业务片段。

```bash
COMPOSE_DEPLOY_ROOT="$PWD"
source ./compose-merge.inc
G2RAIN_BUSINESS_NAMES='' g2rain_dc --env-file env.example config --services
G2RAIN_BUSINESS_NAMES='g2rain-model g2rain-cms' g2rain_dc --env-file env.example config --services
```

本仓库默认主配置有 16 个服务，合并全部业务片段后有 27 个。不要为了验证脚本而在开发者的默认 Docker Context 中执行实际启停、清理、克隆或构建操作。
