# 命令参考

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
