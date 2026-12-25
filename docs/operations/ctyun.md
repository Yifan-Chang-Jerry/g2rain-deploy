# 天翼云 Linux 手动发布

在天翼云控制台用有管理权限的本机终端接入一次。此后在 GitHub Actions 手动发布。服务器每隔约 3 分钟出站查询公开仓库，不向 GitHub 提供服务器用户名、密码、SSH 私钥、云 API 密钥或 Docker 远程接口。无需在服务器安装 GitHub Runner 或 Node.js。

首次成功发布启动 [完整版](full-platform.md) 的 29 个 Docker Compose 服务，包括登录、知识库、智能体和[演示菜单](ai-studio.md)。日常发布只重建 `g2rain-main-shell`，不更新后端镜像、SQL、服务器脚本或定时器。完整平台的业务权限仍由原系统管理。三员与密级操作只在演示前端生效。

## 一次性准备

1. 使用独立的 Linux 服务器，准备 systemd、系统级 Docker Engine、Docker Compose 2.24.4+、Bash、Git、curl、tar、OpenSSL 1.1.1+、系统 Python 3.10+ 和 bcrypt 模块。旧版 Python 也可使用支持 bcrypt 的 crypt 模块。建议至少 4 核、16 GB 内存、40 GB 可用磁盘，并为镜像、Kafka 和 Milvus 预留增长空间。请先做云盘快照，确认没有其他同名的 `g2rain-full` 容器或数据卷。
2. 允许服务器出站访问 GitHub、api.github.com、GitHub Release 下载及重定向域名，Docker 需能拉取 GHCR 和 Docker Hub 镜像。天翼云各区域的出网条件可能不同。镜像站返回 401 通常是认证挑战。若下载受限，请给 Docker 守护进程配置可信镜像加速或提前导入核验过的镜像。首次部署要拉取平台镜像，日常只下载前端 ZIP。
3. 先确定浏览器使用的最终域名或 IPv4、HTTPS 端口和本机绑定地址。域名和端口会写入首次建库的登录回调，不能只改环境变量来迁移。天翼云 EIP 做 NAT 时，访问地址可填写公网域名，绑定地址填写网卡实际拥有的内网 IPv4。仅绑定 `127.0.0.1` 时需在本机访问或另配反向代理。反向代理需保留原始 Host 和外部 HTTPS 端口。
4. 天翼云安全组和主机防火墙只给演示人员的来源 IP 放行所用 HTTPS 端口，默认 10443。无需为流水线开放 22、2375、数据库和中间件端口。初始 TLS 证书为自签名，正式对外展示前应配置受信任的证书并更改应用初始密码。
5. 合并工作流到 `main`。仓库为公开仓库，发布 ZIP 也会公开。不要把真实资料、凭据或内部专用代码放入前端。保护 `main` 和 `.github/workflows/ctyun.yml`，限制有权发布的人员。在 GitHub Settings → Environments 可为 `ctyun` 配置仅允许 main 及指定审批人。发布任务仅需 GitHub 自动提供的 `GITHUB_TOKEN` 写入本仓库 Releases 的权限。

## 首次接入

在天翼云控制台的 root 终端执行。将 `REV` 改为已审查的完整 40 位提交号，使用该固定版本安装。以下命令不向外发送本机凭据。

```bash
(
  set -eu
  REV=替换为已审核的40位提交号
  src=$(mktemp -d)
  git -C "$src" init -q
  git -C "$src" fetch -q --depth=1 https://github.com/Yifan-Chang-Jerry/g2rain-deploy.git "$REV"
  git -C "$src" checkout -q --detach "$REV"
  bash "$src/deploy/ctyun/install.sh" --install
)
```

也可先在检出的目录运行 `bash deploy/ctyun/install.sh --check`。该模式不安装定时器、不拉镜像、不操作容器或生成凭据。`--install` 会再次检查环境，再交互询问最终域名或 IPv4（不带协议和端口）、HTTPS 端口、监听 IPv4。自动化安装可以同时提供 `FULL_HOST`、`FULL_PORT` 和 `FULL_BIND`。如提供 FULL_HOST，其余两项缺省为 10443 和 127.0.0.1。

安装目录固定为 `/opt/g2rain-ctyun`，仅提取固定提交中的平台运行文件及接收程序。初次安装后启用 `g2rain-ctyun.timer`，约 20 至 45 秒后开始检查。若已有成功发布，将直接接收最新版本。若没有成功发布，等待首次手动发布。未合并工作流、Actions 被禁用或 GitHub 受限时可能看到 HTTP 404 或 403。

## 在 GitHub 点发布

打开 [发布天翼云控制台](https://github.com/Yifan-Chang-Jerry/g2rain-deploy/actions/workflows/ctyun.yml)，点 **Run workflow**，选 **main**，再次点 **Run workflow**。若配置审批则按提示批准。提交、推送、外部 PR 和普通 Release 均不会触发部署。日常界面改动合入 main 后重复本步骤即可。

- GitHub 托管的构建任务只读仓库，验证 Compose、运行测试并生成前端。独立的发布任务不检出源码，核对 ZIP 的 SHA-256 后发布 `ctyun-运行ID-重试次数` 预发布包，不改变其他 Release 的 Latest 标识。
- 本机程序固定读取 `Yifan-Chang-Jerry/g2rain-deploy` 中该工作流在 main 上手动触发的最新成功运行。它从对应运行和尝试的成功任务名核对哈希，只解压两份 HTML 及 assets 下的 JS、CSS。它不会从 Release 加载部署脚本、Compose、配置或数据库文件。
- 首次执行 `./full.sh up-demo`，在服务器初始化独立密钥、证书和数据卷。之后执行 `./full.sh demo-apply`，仅替换前端，短时间内页面可能不可用。重复运行、过期版本和已知失败的版本不会反复重启服务。定时器只取最近成功版本，短时间内的多个发布可能跳过中间版本。
- **GitHub 绿色表示发布包已生成。实际部署状态以服务器日志中的“部署和 HTTPS 校验成功”为准。** 服务会检查最终 HTTPS 返回的 studio.html 与发布文件逐字节一致。没有从服务器回写 GitHub 的令牌。

## 本机验收与维护

```bash
cd /opt/g2rain-ctyun
systemctl list-timers g2rain-ctyun.timer
journalctl -u g2rain-ctyun.service -n 80 --no-pager
./full.sh ps
/usr/bin/python3 -IB deploy/ctyun/sync.py status
```

首次拉取 29 个镜像和初始化依赖需要时间。看到 29 个服务均健康后，打开 `https://最终地址:10443/main/home`（端口按配置），以应用账号 `admin` 登录。初始密码只保存在服务器的 `/opt/g2rain-ctyun/.g2rain-full/admin-password`，请仅在私有终端查阅并尽快修改。验证「组织权限 → 三员权限」和「本体建模 → 智能构建」。不要分享完整日志、密码、环境文件或签名密钥。

- 立即检查最新发布可执行 `systemctl start g2rain-ctyun.service`。暂停拉取可执行 `systemctl disable --now g2rain-ctyun.timer`。暂停不会终止正在进行的部署，也不影响已运行的容器。恢复使用 `systemctl enable --now g2rain-ctyun.timer`。
- GitHub API 限流、网络异常、文件校验失败或磁盘不足会阻止切换，恢复后下个周期再检查。若运行目录或 Docker 盘可用空间不足 1 GiB，先释放空间再操作。长期运行请配日志轮换、磁盘告警及备份。
- 已有版本更新失败时，程序尝试恢复上一个本机静态目录并重新检查 HTTPS。若恢复失败或切换中断，保留 pending，暂停自动更新。首次失败保留初始化现场，不删除卷、不重放 SQL。先核查数据卷和 [备份与恢复](backup-and-rollback.md)。后端升级、数据和证书回退需要另外安排。
- 确认现场安全后，在安装目录的 root 终端执行下列维护命令。仅存在 pending 时用 `recover` 恢复，已有 failed 时确认故障排除后才用 `retry`，也可在 GitHub 手动发布新版本。正常情况下无需手动恢复。

```bash
cd /opt/g2rain-ctyun
set -a
. ./ctyun.env
set +a
/usr/bin/python3 -IB deploy/ctyun/sync.py status
# 以下两条按状态择一执行
# /usr/bin/python3 -IB deploy/ctyun/sync.py recover
# /usr/bin/python3 -IB deploy/ctyun/sync.py retry
```

安装时固定的服务定义和后端不会随主分支更新。请保留 `installed-commit`、`ctyun.env`、受控加密的 `.g2rain-full/` 备份以及数据卷。版本目录位于 `demo/.build/`。不要清理当前挂载、上一个可用版本或 pending 目录。恢复原版前端时先暂停定时器，再执行 `./full.sh demo-off`。要重新启用演示，请恢复定时器并在 GitHub 发布一个新版本。
