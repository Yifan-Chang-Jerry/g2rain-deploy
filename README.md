<p align="center">
  <img src="https://github.com/g2rain.png" alt="G2Rain" width="180" />
</p>

# g2rain-deploy

[![License](https://img.shields.io/badge/License-Apache%202.0-blue.svg)](LICENSE)
[![Docker Compose](https://img.shields.io/badge/deploy-Docker%20Compose-2496ED?logo=docker&logoColor=white)](https://docs.docker.com/compose/)
[![Shell](https://img.shields.io/badge/scripts-Bash-4EAA25?logo=gnubash&logoColor=white)](https://www.gnu.org/software/bash/)

> 下一代AI软件开发范式，AI原生Agent平台，开源的企业级SaaS底座。

G2rain 平台标准化部署与环境编排仓库，负责基础设施、后端服务、前端应用和业务扩展的初始化、启动、停止、源码镜像构建与持续更新。

[工程文档](docs/index.md) · [官网](https://www.g2rain.com) · [Issues](https://github.com/g2rain/g2rain/issues) · [Discussions](https://github.com/g2rain/g2rain/discussions)

## AI 与权限功能演示

运行 `./demo.sh`，用浏览器打开生成的 `demo/dist/index.html`。页面内置三员分权与密级管理、工作流编排、本体建模中的「智能构建」、知识脱敏、模型微调和五份虚构理赔材料。构建需要 Node.js 22.13+ 或 24+ 和 npm，演示时可离线使用。

已有完整版控制台时，运行 `./full.sh demo` 可在「组织权限」「模型管理」「本体建模」「知识库管理」「智能体管理」中启用演示入口，运行 `./full.sh demo-off` 恢复。三员账号和密级判定仅用于前端演示，不修改现有登录账号或后台授权。模型和业务执行使用模拟数据，文件在浏览器本地处理。详见[演示步骤、数据边界与回退](docs/operations/ai-studio.md)。

## 通过 GitHub 发布到天翼云 Linux

已有 Nginx 的服务器可以[上传安装包接入](docs/operations/ctyun.md)。使用 `http://服务器IP/g2rain/` 跳到平台自带的 `https://服务器IP:10443/main/home`，无需域名。首次安装自带前端，仍需拉取或导入 29 个服务的镜像。之后在 GitHub Actions 手动运行「发布天翼云控制台」，服务器主动拉取并验证前端更新。无需提供服务器账号、密码或 SSH 私钥。

## 启动带智能体和知识库的控制台

在仓库根目录运行以下命令，首次启动自动准备数据库、证书和独立的签名密钥。

```sh
./full.sh check
./full.sh up
```

打开 [控制台首页](https://localhost:10443/main/home)，账号为 `admin`，初始密码见本机 `.g2rain-full/admin-password`。默认仅本机可访问，首次使用自签名证书。

完整部署使用发布镜像启动 29 个服务。只需查看管理页面时可直接运行 `./full.sh console`，跳过文档解析和向量服务。平台管理员可见 15 个一级入口，包括智能体、知识库、模型、工具和会话管理。真实推理需要配置模型服务。

[安装条件、可用菜单和旧版切换说明](docs/operations/full-platform.md)。本模式使用独立数据卷，保留原有数据，不自动迁移。下文中的 `init-once.sh`、`start.sh` 和 `update.sh` 属于原有源码部署流程。

## 目录

- [项目简介](#项目简介)
- [功能概览](#功能概览)
- [部署拓扑](#部署拓扑)
- [环境要求](#环境要求)
- [快速开始](#快速开始)
- [配置与扩展](#配置与扩展)
- [部署命令](#部署命令)
- [验证](#验证)
- [安全说明](#安全说明)
- [模块说明](#模块说明)
- [职责边界](#职责边界)
- [常见问题](#常见问题)
- [关联仓库](#关联仓库)
- [参与贡献](#参与贡献)
- [许可证](#许可证)

## 项目简介

本仓库位于 G2rain 平台交付与运维层，以 Bash 和 Docker Compose 组装 MySQL、Redis、Nacos、Kafka、Nginx、平台后端、微前端主应用及子应用。部署脚本统一使用 Docker Compose V2 和根目录 `compose.yaml`，通过独立片段扩展业务服务和源码构建映射。

本仓库不实现各服务的业务逻辑，也不替代生产级 Secret 管理、备份恢复、集群调度与高可用方案。

## 功能概览

| 能力 | 说明 |
| --- | --- |
| 首次初始化 | `init-once.sh` 准备 `.env`、可选证书、数据库初始化配置、源码目录和服务镜像。 |
| 生命周期管理 | `start.sh`、`stop.sh` 统一处理配置合并、依赖检查、健康等待与服务启停。 |
| 服务更新 | `update.sh` 支持全量或按 Compose 服务名同步源码、执行构建或拉取镜像并重建容器。 |
| 业务扩展 | `business.d/*.yml` 在主 Compose 后合并，可增加 CMS 或其他业务模块。 |
| 服务映射扩展 | `service_config.d/*.conf` 可追加或按 Compose 服务名覆盖 `services.conf` 中的源码构建映射。 |
| 交付配置 | `config/` 管理 MySQL 初始化、Redis、Nacos、Nginx、SSL 和前端应用密钥材料。 |

## 部署拓扑

主编排包含 16 个服务：

- 基础设施：MySQL、Redis、Nacos、Kafka、Nginx
- 平台入口：`g2rain-gateway`
- 平台后端：`g2rain-infra`、`g2rain-basis`、`g2rain-iam`、`g2rain-department`、`g2rain-member`
- 前端：`g2rain-main-shell`、`g2rain-infra-app`、`g2rain-manager-app`、`g2rain-department-app`、`g2rain-member-app`

默认合并以下 6 个业务片段，共 27 个服务。

- `business.d/g2rain-cms.yml` 增加 `g2rain-cms` 和 `g2rain-cms-app`
- `business.d/g2rain-admin-shell.yml` 增加 `g2rain-admin-shell`（入口 `/admin/`）
- `business.d/g2rain-chat-shell.yml` 增加 `g2rain-chat-shell`（入口 `/chat/`）
- `business.d/g2rain-knowledge.yml` 增加 `docling-serve`、`milvus` 和 `g2rain-knowledge`
- `business.d/g2rain-agent.yml` 增加 `g2rain-agent-runtime`、`g2rain-agent-studio` 和 `g2rain-mcp-registry`
- `business.d/g2rain-model.yml` 增加 `g2rain-model-nexus`

```mermaid
flowchart TD
  O[运维人员] --> I[init-once.sh]
  I --> E[环境、证书、源码与镜像]
  E --> S[start.sh]
  S --> C[主 Compose]
  S --> B[business.d 业务片段]
  C --> F[MySQL / Redis / Nacos / Kafka]
  F --> P[Gateway / 平台后端]
  P --> A[Main Shell / 前端子应用]
  B --> P
  B --> A
  O --> U[update.sh]
  U --> P
  U --> A
```

## 环境要求

- Linux 或兼容 Bash 的执行环境
- Git
- Docker Engine
- Docker Compose V2 插件，使用 `docker compose version` 确认可用
- JDK 与 Maven（初始化脚本会检查，源码镜像构建需要）
- OpenSSL（仅生成 SSL/应用密钥时需要）
- 足够的磁盘空间、内存、开放端口和持久化目录

## 快速开始

### 1. 准备环境配置

```shell
cp env.example .env
```

逐项修改 `.env` 中的平台地址、端口、数据库、Redis、Nacos 及其他认证配置。`env.example` 中的固定值仅供本地示例，禁止直接用于生产。

### 2. 检查 Compose 配置

```shell
docker compose --env-file .env -f compose.yaml config --quiet
```

上面的命令只校验主配置。启动、停止和更新脚本默认还会合并 `business.d/*.yml`。已有部署请先阅读[升级说明](docs/operations/lifecycle.md#升级已有部署)，核对项目名和审计数据处理要求。

### 3. 首次初始化

```shell
./init-once.sh --host <平台域名或IP> --port <HTTPS端口>
```

初始化会克隆或更新多个 G2rain 仓库，并执行 `services.conf` 中声明的构建命令，但不会启动完整平台。仅准备配置或源码时可加 `--skip-build`。

### 4. 启动与检查

```shell
./start.sh
docker compose -f compose.yaml ps --all
```

启动脚本先启动 MySQL 与 Redis，再等待 MySQL、Redis、Nacos、Kafka 健康，最后启动完整服务栈。启动后还应检查容器日志、HTTPS 入口、登录和核心服务调用。

## 配置与扩展

| 文件或目录 | 作用 | 关键规则 |
| --- | --- | --- |
| `env.example` / `.env` | 平台地址、端口、中间件与运行参数 | `.env` 不应提交；生产环境必须替换所有示例凭据。 |
| `compose.yaml` | 唯一主编排 | 脚本先加载该文件，再按顺序追加业务片段。 |
| `compose.fragment.gateway-webmvc.yml` | 可选 WebMVC 网关 | 复制到 `business.d/gateway-webmvc.yml` 后生效，默认网关为 WebFlux。 |
| `business.d/*.yml` | 业务 Compose 扩展 | 默认加载全部；`--business <name>` 可重复并限定片段。 |
| `services.conf` | 默认源码构建映射 | 格式为 `repo|dir|compose_service|build_cmd`。 |
| `service_config.d/*.conf` | 服务映射扩展 | 相同 `compose_service` 后加载项整行覆盖；文件会被 Shell `source`。 |

业务片段和服务配置目录的默认扫描没有显式排序。存在覆盖关系时，应使用重复的 `--business` 或 `--service` 参数显式指定所需片段和顺序。

### Kafka 审计

默认 WebFlux 网关向 `gateway.exchange.event` 发送审计事件，Basis 消费后写入 `audit_event` 表。以下三项可在 `.env` 配置，留空时使用默认值。

| 变量 | 默认值 | 作用 |
| --- | --- | --- |
| `SPRING_KAFKA_BOOTSTRAP_SERVERS` | `kafka:9092` | Gateway 和 Basis 共用的 Kafka 地址 |
| `SPRING_KAFKA_ENABLED` | `true` | 控制网关事件发送 |
| `G2RAIN_AUDIT_EVENT_ENABLED` | `true` | 控制 Basis 监听器注册 |

启用前请核对[审计数据安全要求](docs/security/secrets-and-data.md)和[收发验证步骤](docs/development/testing.md)。调整开关或地址后需重建相应容器。

## 部署命令

### 初始化

```shell
./init-once.sh [--host HOST] [--port PORT] [--skip-build] [--ssl-ip IP] [--force]
./init-once.sh --service <name> [--service <name> ...]
```

`--force` 会忽略安装完成标记重新执行；使用前先确认 `.env`、SQL 文件、源码目录和镜像的预期状态。

### 启动

```shell
./start.sh
./start.sh --business g2rain-cms
./start.sh --business <name> --service <name>
./start.sh kafka
```

### 停止

```shell
./stop.sh
./stop.sh --business <name>
```

需要扩大清理范围时才执行：

```shell
./stop.sh --cleanup
```

`--cleanup` 会清理容器、网络和未使用镜像。执行前必须确认当前 Docker Context、数据卷保留行为和恢复方案。

### 更新

```shell
./update.sh
./update.sh <compose-service>
./update.sh <compose-service> --force-pull
```

指定参数是 Compose 服务名，不一定等于仓库名。源码路径使用 `git fetch` 与 `git pull --ff-only`；`--force-pull` 使用镜像拉取路径。

以下命令会调用 Docker system prune，仅在明确接受影响时使用：

```shell
./update.sh --cleanup-all
```

完整参数见 [命令参考](docs/operations/commands.md)。

## 验证

在仓库根目录运行 `./scripts/check-compose.sh`（需要 Bash、Docker Compose V2 和 jq）。它检查 Shell 语法、主配置、业务片段、WebMVC 覆盖及 Kafka 审计环境变量，不启动容器。服务健康和审计落库需单独验证。

验证策略详见 [工程验证文档](docs/development/testing.md)。

## 安全说明

| 主题 | 要求 |
| --- | --- |
| 示例凭据 | `env.example` 中存在固定示例密码和认证材料，生产环境必须全部替换并通过受控 Secret 注入。 |
| 应用私钥 | 仓库当前跟踪多个前端应用目录下命名为私钥的 PEM/DER 文件；只能视为不可信演示材料，禁止生产复用。若曾被使用，必须轮换。 |
| 扩展脚本 | `service_config.d/*.conf` 会被 `source`，其中的 `build_cmd` 以及被拉取仓库的 `build.sh` 都属于代码执行边界，只能使用受评审来源。 |
| 数据与网络 | MySQL、Redis、Nacos、Kafka 不应暴露到不可信网络；需要最小权限、备份、TLS/网络隔离和恢复演练。 |
| 镜像与源码 | 避免只依赖不可追溯的 `latest`；生产发布应记录镜像 digest、源码提交和配置版本。 |
| 清理命令 | `--cleanup`、`--cleanup-all` 会扩大 Docker 清理范围，执行前确认 Context、数据影响和回滚方案。 |

生产安全要求见 [安全、密钥与数据](docs/security/secrets-and-data.md)。本仓库中的演示密钥是否从当前版本及 Git 历史删除，需要单独的安全治理决策。

## 模块说明

| 模块 | 职责 |
| --- | --- |
| `init-once.sh` | 创建环境、可选生成证书、同步源码、执行镜像构建并管理安装标记。 |
| `start.sh` | 检查配置与镜像、等待基础设施健康并启动服务。 |
| `stop.sh` | 停止当前合并栈；显式参数可执行额外清理。 |
| `update.sh` | 全量或按服务更新源码/镜像、重建容器并可选清理镜像。 |
| `compose-merge.inc` | 检查 Compose V2 和主文件，按顺序合并业务片段。 |
| `services.conf` / `services-merge.inc` | 定义并合并仓库、源码目录、Compose 服务与构建命令。 |
| `business.d` | 提供可选业务服务编排，默认包含 CMS、Admin Shell、Chat Shell、Knowledge、Agent 和 Model。 |
| `service_config.d` | 按环境或业务模块追加、覆盖源码构建映射。 |
| `config` | 提供中间件、数据库初始化、Nginx、SSL 与应用密钥配置。 |

## 职责边界

本仓库负责：

- 维护平台部署拓扑、环境装配和服务生命周期脚本
- 维护源码构建映射、主编排及业务片段扩展机制
- 提供本地、演示或私有化环境的标准部署入口

本仓库不负责：

- 各后端服务或前端应用的内部业务实现
- 生产 Secret 托管、证书权威、数据库迁移平台和灾难恢复系统
- Kubernetes 等集群调度、高可用架构和多节点自动容灾
- 在未经验证的环境中保证脚本执行结果或数据可恢复性

## 常见问题

| 问题 | 可能原因 | 处理建议 |
| --- | --- | --- |
| Compose 命令不可用 | Docker CLI 缺少 Compose 插件 | 安装 Docker Compose V2，执行 `docker compose version` 验证。 |
| Compose 合并结果异常 | 业务片段重复定义服务，或依赖默认扫描顺序 | 使用 `docker compose ... config` 检查最终结果，并显式指定片段顺序。 |
| 服务镜像构建失败 | Git 访问、JDK/Maven、源码目录或目标仓库 `build.sh` 异常 | 检查 `services.conf`、扩展映射、仓库日志和构建工具。 |
| 平台服务未就绪 | MySQL、Redis、Nacos、Kafka 未健康，或端口/卷/权限异常 | 查看 Compose 状态与容器日志，先恢复基础设施。 |
| 指定服务未更新 | 参数使用了仓库名而非 Compose 服务名，或映射被片段覆盖 | 检查最终服务映射和 Compose 服务名称。 |
| MySQL 初始化 SQL 未生效 | 数据卷已存在 | 初始化 SQL 只在空数据卷首次创建时执行；已有数据使用受控迁移流程。 |
| 源码无法快进更新 | checkout 存在本地提交、分叉或冲突 | 先确认本地变更归属，再人工处理分支；脚本使用 `pull --ff-only`。 |

## 关联仓库

`services.conf` 维护各服务的源码仓库、目录和构建命令。完整服务清单见[部署拓扑](docs/architecture/topology.md)。各项目独立负责自身构建与运行行为。

## 参与贡献

欢迎通过 Issue、文档改进、功能建议和代码提交参与贡献。部署变更应保持单一目的，验证根目录 `compose.yaml`、相关业务片段和 Shell 语法；涉及数据、密钥或清理行为时，请在 Pull Request 中说明影响与回滚方案。

## 许可证

本项目基于 [Apache License 2.0](LICENSE) 开源。

## 联系我们

- Issues: [GitHub Issues](https://github.com/g2rain/g2rain/issues)
- 讨论: [GitHub Discussions](https://github.com/g2rain/g2rain/discussions)
- 邮箱: g2rain_developer@163.com

## 致谢

感谢所有为 G2rain 项目提交 Issue、代码、文档、建议和使用反馈的开发者们！
