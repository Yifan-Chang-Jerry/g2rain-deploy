# g2rain-deploy 工程文档

本仓库是 G2rain 的交付与运维编排入口，用 Shell 和 Docker Compose 组织基础设施、平台后端、前端应用及可选业务模块。

## 导航

- [天翼云 Linux 一次接入与 GitHub 手动发布](operations/ctyun.md)
- [AI 与权限功能离线演示及控制台接入](operations/ai-studio.md)
- [完整版控制台部署与旧版切换](operations/full-platform.md)
- [项目元数据](project.yaml)
- [本地工程基线](architecture/local-baseline.md)
- [架构与职责](architecture/overview.md)
- [部署拓扑](architecture/topology.md)
- [配置与合并模型](architecture/configuration-model.md)
- [运行流程](architecture/runtime-flows.md)
- [差异与风险](architecture/deviations.md)
- [命令参考](operations/commands.md)
- [首次安装](operations/installation.md)
- [启动、停止与更新](operations/lifecycle.md)
- [备份与回滚](operations/backup-and-rollback.md)
- [安全、密钥与数据](security/secrets-and-data.md)
- [本地开发](development/local-development.md)
- [Shell 与 Compose 约定](development/conventions.md)
- [验证策略](development/testing.md)
- [完成标准](development/definition-of-done.md)
- [Git 工作流](development/git-workflow.md)
- [需求记录](requirements/README.md)
- [架构决策](decisions/README.md)

## 当前验证

在仓库根目录执行 `./scripts/check-compose.sh`。Docker Compose V2 解析 `compose.yaml` 得到 16 个服务，默认合并 6 个业务片段后共 27 个服务。检查包括 Kafka 地址和两个独立审计开关的默认值、空值与覆盖值。容器健康、实际镜像和数据库写入需按[验证策略](development/testing.md)另行验收。

同一检查也覆盖发布镜像下的 29 服务和 27 服务模式、内部端口隔离、新增前端路由、依赖关系及签名目录。
