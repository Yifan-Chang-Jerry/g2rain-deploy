# 完整版控制台部署

需要智能体、知识库、模型、工具和会话菜单时，在仓库根目录运行 `./full.sh up`。它使用发布镜像，首次安装不需要克隆业务源码、编译 Java 或运行 `init-once.sh`。

在天翼云服务器使用 GitHub 手动发布时，请先按[一次接入步骤](ctyun.md)操作，避免提前用默认 localhost 初始化登录回调。

## 启动和登录

准备 Linux、Bash、Docker Engine、Docker Compose V2.24.4 或更新版本、Python 3.10+ 和 OpenSSL 1.1.1+。Python 需要 `bcrypt` 模块，旧版 Linux Python 也可使用自带的 `crypt` 和系统 bcrypt 支持。镜像来自 GHCR 和 Docker Hub。建议至少为本地试用预留 4 核、16 GB 内存和 40 GB 可用磁盘。使用 VFS 存储驱动时，镜像层会额外占用空间。请为 Milvus 预留磁盘余量，使用率过高时其写入保护会使授权或建表超时。

```sh
docker context show
./full.sh check
./full.sh up
./full.sh ps
```

浏览器打开 [控制台首页](https://localhost:10443/main/home)，使用 `admin` 登录。首次启动生成自签名证书，有效期一年。初始密码只保存在本机 `.g2rain-full/admin-password`，可在私有终端查看。登录后请更改密码。不要把密码、完整的 Compose 输出、SQL 或日志贴到工单中。

| 命令 | 作用 |
| --- | --- |
| `./full.sh check` | 仅解析完整、控制台及各自的演示覆盖配置，不生成凭据，不操作 Docker 服务 |
| `./full.sh prepare` | 生成本机凭据、证书、签名密钥和首次建库文件，重复执行会复用它们 |
| `./full.sh up` | 准备并启动 29 个服务，等待健康检查通过 |
| `./full.sh console` | 新装只启动 27 个服务，保留所有管理页面，跳过 Docling 和 Milvus |
| `./full.sh demo` | 为运行中的控制台构建并启用 [AI 功能演示](ai-studio.md) |
| `./full.sh up-demo` | 用已验证的预构建控制台初始化并启动 29 个服务 |
| `./full.sh demo-apply` | 只重建已运行的主应用壳，加载预构建静态目录 |
| `./full.sh demo-off` | 恢复镜像原有的前端资源，仅重建主应用壳 |
| `./full.sh ps` | 查看容器和健康状态 |
| `./full.sh logs g2rain-knowledge` | 查看指定服务的最近 120 行日志 |
| `./full.sh stop` | 停止本项目服务并保留数据和密钥 |

控制台模式可用来配置应用、查看智能体及管理知识元数据。需要解析文件和向量检索时运行 `./full.sh up`，两种模式共用同一批凭据和数据卷。切换到控制台模式前若要释放文档服务的资源，先执行 `./full.sh stop`。

默认只监听 `127.0.0.1:10443`。原部署仍占用该端口时，在首次准备前执行 `FULL_PORT=11443 ./full.sh up`。可用 `FULL_HOST` 指定浏览器访问的域名或 IPv4 地址，需与证书及登录回调一致。两者写入初始化文件，已有部署上临时修改环境变量不会更新数据库。仅在确需其他主机访问时为启动命令设置 `FULL_BIND`，并配置可信证书、防火墙和访问控制。默认不对外发布 MySQL、Redis、Kafka、Nacos、Milvus、Docling、IAM 和 Gateway 端口。

完整版的 Java 服务在获取 Nacos 配置时采用 5 秒连接超时和 30 秒 HTTP 读取超时，减少多服务同时启动时的登录超时。IAM 显式要求导入服务配置和签名配置，避免权限异常时继续使用缺少 Redis 地址的默认配置。Docker 的 8080 端口检查仅反映监听状态。天翼云首次部署另行检查[授权入口](ctyun.md#登录授权检查)。

## 菜单和数据

平台管理员登录 `/main/home` 后有 15 个一级入口。首页和初始化由主应用提供，其余 13 个由 Basis 根据权限返回。普通租户按授权显示。

| 新增入口 | 可验证的页面 | 主要服务 |
| --- | --- | --- |
| 会员管理 | 会员信息 | g2rain-member |
| 内容管理 | 文章管理 | g2rain-cms |
| 模型管理 | 模型广场 | g2rain-model-nexus |
| 工具管理 | 平台原生工具 | g2rain-mcp-registry |
| 知识库管理 | 知识内容、分类管理 | g2rain-knowledge |
| 智能体管理 | 平台智能体 | g2rain-agent-studio |
| 会话管理 | 会话追踪 | g2rain-agent-runtime |

`g2rain-agent-app` 和 `g2rain-knowledge-app` 分别使用 `/agent/` 和 `/knowledge/`。示例库包含两个平台智能体，知识内容和会话初始为空。对照的官方演示站另有文件管理、本体建模和智能体测评，所用公开版本没有提供这三个可用入口。启用 [AI 与权限功能演示](ai-studio.md) 后可在「本体建模」中使用前端示例，并在「组织权限」中演示三员分权、密级判定和安全审计。演示操作与真实账号权限互相独立。

模型目录使用 `model.example.invalid` 和占位密钥，避免向外部服务发送测试内容。要进行真实对话或生成向量，请先在模型管理中配置可访问的推理和嵌入端点、凭据与模型。知识库的默认模型名见 `full/nacos/g2rain-knowledge.yml`。Milvus 默认使用 4096 维向量，变更维度需要匹配的集合和重新索引。文档切分可能还需下载分词器，离线环境应提前准备缓存。

## 旧部署、备份和回退

- 保留原来的 `./start.sh`、`./update.sh` 和 `./stop.sh` 用于源码部署。完整版使用独立的 Compose 项目 `g2rain-full`，与原来的项目、容器名、网络和数据分离。在同一 Docker Context 下只使用一个完整版目录。
- 旧版与新版的组织、用户、角色、应用 ID 和权限关系不同。升级时先备份旧库和本地配置，使用空卷试运行新版。业务迁移需要显式映射 ID、校验授权并验证数据完整性。脚本不会自动合并旧业务数据。切勿对旧库重放初始化 SQL。
- 备份时先停止写入，保存 MySQL 一致性备份、全部 `g2rain-full` 命名卷和 `.g2rain-full/` 的加密副本。可通过 `docker volume ls --filter label=com.docker.compose.project=g2rain-full` 盘点卷。目录包含首次渲染的 SQL、私钥和密码，需和数据一同恢复。发现已有卷但凭据目录缺失时，启动脚本会拒绝生成新密钥。
- 若要回退，执行 `./full.sh stop`，将流量切回原项目。两套部署间没有自动同步，切换前需核对新写入的数据。不要删除任何数据卷来修复启动错误。
- MySQL 仅在新卷首次初始化时加载 SQL。若初始化中途失败，先检查 `./full.sh logs mysql`，保留现场并从一致备份恢复。单独修改模板不会改变已存在的数据库或 Nacos 配置。

## 实现来源

发布模式依次合并根目录 `compose.yaml`、六个标准业务片段与 `full/compose.yaml`，保留 Kafka 审计开关。控制台模式再合并 `full/console.yaml`。G2rain 的应用镜像固定为 `ghcr.io/g2rain/g2rain-*:1.0.0`。Nginx 使用 Docker DNS 解析可选应用，保留外部 HTTPS 端口。启动脚本等待服务健康，再重新加载各前端的 OpenResty 配置，避免重建 IAM 或 Gateway 后继续使用旧容器地址。

数据结构、权限和国际化种子、Milvus 初始化及 Nginx 路由改编自 [g2rain/g2rain-bootstrap a00e2c7](https://github.com/g2rain/g2rain-bootstrap/tree/a00e2c796170d5569725158c36a9a540382b6918)，采用 Apache-2.0 许可。CMS 复用现有同版 SQL。改动包括隔离数据卷、移除重建表语句、替换示例地址和凭据、分离数据库账号、为每个前端独立生成密钥，并在本地生成 Nacos 配置。
