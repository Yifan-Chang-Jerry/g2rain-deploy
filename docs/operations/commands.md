# 命令参考

## 天翼云部署

`bash deploy/ctyun/install.sh --check` 检查服务器，`--install` 在目标机安装定时器。首次拉取成功后用 `./full.sh up-demo` 启动 29 个服务，后续由 `./full.sh demo-apply` 更新预构建前端。两个命令都需要已验证的静态文件。详见[天翼云手动发布](ctyun.md)。

## AI 与权限功能演示

`./demo.sh` 构建离线单文件，`./demo.sh shell` 额外构建主应用静态资源。对于已运行的发布版控制台，`./full.sh demo` 构建并启用演示菜单，`./full.sh demo-off` 恢复。切换只重建主应用前端，详见[AI 与权限功能演示](ai-studio.md)。

## 发布镜像部署

`./full.sh up` 启动 29 个服务，`./full.sh console` 启动不含文档解析和向量库的 27 个服务。使用 `./full.sh ps` 查看状态、`./full.sh stop` 停止。详见[部署说明](full-platform.md)。以下命令用于源码部署。

## 初始化

```shell
./init-once.sh [--host HOST] [--port PORT] [--skip-build] [--ssl-ip IP] [--force]
./init-once.sh --service <name> [--service <name> ...]
```

- `--skip-build`：仍同步源码，但跳过所有镜像构建。
- `--force`：忽略完成标记重新执行。
- `--ssl-ip`：调用 OpenSSL 生成证书。

## 启动

```shell
./start.sh
./start.sh --business <name> --service <name>
./start.sh --host <host> --port <port>
./start.sh --generate-ssl <ip>
./start.sh kafka
```

## 停止

```shell
./stop.sh
./stop.sh --business <name>
./stop.sh --cleanup
```

`--cleanup` 会扩大清理范围，不应作为普通停止的默认选项。

## 更新

```shell
./update.sh
./update.sh <compose-service>
./update.sh <compose-service> --force-pull
./update.sh --cleanup-all
```

统一使用 Docker Compose V2 和根目录 `compose.yaml`。启动、停止、更新均可重复传入 `--business <name>` 选择业务片段。初始化、启动和更新均可重复传入 `--service <name>` 选择构建映射。升级旧命令时移除 Compose 版本选择参数。
