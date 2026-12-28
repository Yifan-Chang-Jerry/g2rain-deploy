# 天翼云 Linux 手动发布

在天翼云控制台用有管理权限的本机终端接入一次。此后在 GitHub Actions 手动发布。服务器每隔约 3 分钟出站查询公开仓库，不向 GitHub 提供服务器用户名、密码、SSH 私钥、云 API 密钥或 Docker 远程接口。无需在服务器安装 GitHub Runner 或 Node.js。

首次部署启动 [完整版](full-platform.md) 的 29 个 Docker Compose 服务，包括登录、知识库、智能体和[演示菜单](ai-studio.md)。日常发布只重建 `g2rain-main-shell`，不更新后端镜像、SQL、服务器脚本或定时器。完整平台的业务权限仍由原系统管理。三员与密级操作只在演示前端生效。

## 一次性准备

1. 使用可管理的 Linux 服务器，准备 systemd、系统级 Docker Engine、Docker Compose 2.24.4+、Bash、curl、tar、coreutils 和 OpenSSL 1.1.1+、系统 Python 3.10+ 和 bcrypt 模块。Python 3.10 至 3.12 也可使用支持 bcrypt 的 crypt 模块。只有 Git 安装方式要求服务器安装 Git。建议至少 4 核、16 GB 内存、40 GB 可用磁盘，并为镜像、Kafka 和 Milvus 预留增长空间。请先做云盘快照，确认没有其他同名的 `g2rain-full` 容器或数据卷。
2. 使用 GitHub 手动更新时，允许服务器出站访问 GitHub、api.github.com、GitHub Release 下载及重定向域名，Docker 需能拉取 GHCR 和 Docker Hub 镜像。天翼云各区域的出网条件可能不同。镜像站返回 401 通常是认证挑战。若下载受限，请给 Docker 守护进程配置可信镜像加速或提前导入核验过的镜像。首次部署要拉取平台镜像，日常只下载前端 ZIP。
3. 先确定浏览器使用的最终域名或 IPv4、HTTPS 端口和本机绑定地址。域名和端口会写入首次建库的登录回调，不能只改环境变量来迁移。天翼云 EIP 做 NAT 时，访问地址可填写公网域名，绑定地址填写网卡实际拥有的内网 IPv4。仅绑定 `127.0.0.1` 时需在本机访问或另配反向代理。反向代理需保留原始 Host 和外部 HTTPS 端口。
4. 天翼云安全组和主机防火墙只给演示人员的来源 IP 放行所用 HTTPS 端口，默认 10443。无需为流水线开放 22、2375、数据库和中间件端口。初始 TLS 证书为自签名，正式对外展示前应配置受信任的证书并更改应用初始密码。
5. 合并工作流到 `main`。仓库为公开仓库，发布 ZIP 也会公开。不要把真实资料、凭据或内部专用代码放入前端。保护 `main` 和 `.github/workflows/ctyun.yml`，限制有权发布的人员。在 GitHub Settings → Environments 可为 `ctyun` 配置仅允许 main 及指定审批人。发布任务仅需 GitHub 自动提供的 `GITHUB_TOKEN` 写入本仓库 Releases 的权限。

## 使用现有 Nginx 和服务器 IP

浏览器访问 `http://服务器IP/g2rain/` 或 `http://服务器IP/g2rain`，宿主机的 Nginx 返回 302，目标固定为 `https://服务器IP:10443/main/home`。未登录时平台转到 SSO 登录页。地址栏会变成 HTTPS 地址。端口 80 只用于这两个跳转，登录、控制台、子应用和接口都由容器里的 HTTPS 入口提供。这样保留了浏览器 Web Crypto 所需的安全上下文、登录回调和原站点路由。不要把平台的根路径、`/api/` 或 `/main/` 加入现有站点。

1. 先确认访问者能连接现有 80 端口。**天翼云安全组及主机防火墙需要额外放行 TCP 10443，仅限可信来源 IP。** Docker 发布端口可能绕过某些主机防火墙规则，务必核对云安全组。安装程序不会修改任何防火墙或安全组。使用其他 HTTPS 端口时，在安装前指定 `FULL_PORT`，并放行相同的端口。
2. 取得已核验来源的 `g2rain-ctyun.tar.gz`。可以从成功的 GitHub Actions 运行页下载 `g2rain-ctyun-install`，先在自己电脑上解开外层 ZIP。构建页 Summary 给出内部 tar.gz 的 SHA-256。也可以在可信构建机的干净提交中运行 `./demo.sh shell`、`bash deploy/ctyun/install.sh --pack`。需要 Node.js 24、Git 和 Docker Compose。请确认生成的前端对应此提交。
3. 把 tar.gz 上传到服务器的 `/data/`。它含运行脚本、Compose、SQL 模板、镜像清单和构建好的演示控制台。新凭据、证书和数据卷在目标服务器生成。包内没有 Docker 镜像，镜像下载受限时先按下方说明导入。
4. 在服务器 root 终端执行下列命令，替换第一行的校验值。整个安装包会以本机管理权限运行，务必通过可信渠道核对 SHA-256。

```bash
(
  digest=替换为安装包的64位SHA256
  set -eu
  cd /data
  echo '正在校验本机安装包'
  printf '%s  g2rain-ctyun.tar.gz\n' "$digest" | sha256sum -c -
  src=$(mktemp -d)
  tar --no-same-owner -xzf g2rain-ctyun.tar.gz -C "$src"
  bash "$src/deploy/ctyun/install.sh" --bundle
)
```

提示输入浏览器访问的 IPv4（一般是天翼云公网 EIP）和本机网卡 IPv4。后者默认值取自本机路由表，确认与 EIP 绑定的内网地址一致后按回车。不要把只存在于云网关上的公网 EIP 填到监听地址。多网卡需选择正确的本机地址。地址和端口会写入首次初始化的配置和数据库。交互输入限时 180 秒。

安装目录为 `/opt/g2rain-ctyun`。安装完成时只启用了后台定时器，约 20 至 45 秒后开始首次启动，使用随包前端，首次启动无需连接 GitHub API 或下载源码。镜像拉取、数据库初始化和健康检查可能耗时数分钟。可执行 `journalctl -fu g2rain-ctyun.service` 查看实时输出。此时 Ctrl+C 仅退出日志查看。等到日志显示“部署和 HTTPS 校验成功”再登录。后续定时检查仍需 GitHub 出网，出网失败不会停掉已运行的控制台。

### 现有网站和 Nginx 配置

安装器会尝试识别由 systemd 管理的宿主机 Nginx。识别到单个标准 80 端口站点时，先显示目标文件和两条规则。确认网站和其他待生效改动后输入 `y`，程序将原文件备份到 `/opt/g2rain-ctyun/nginx-site.before`，写入精确匹配规则、运行 `nginx -t`、重载，再从本机验证两个 302。若检查或重载失败会尝试恢复原文件。已有配置被其他进程同时编辑时，停止覆盖并提示人工核对。

如果跳过、站点不唯一、已有相关路由、Nginx 运行在容器内或采用自定义配置，请先确认目标文件和路径冲突。将 `/opt/g2rain-ctyun/g2rain-location.inc` 的两行内容放到**现有接收 IP 请求且监听 80 端口的 server 块内**。不要覆盖原站点，也不要在 http 层直接加载 location。以下为示例，地址需替换为实际 IP。

```nginx
location = /g2rain  { return 302 https://203.0.113.42:10443/main/home; }
location = /g2rain/ { return 302 https://203.0.113.42:10443/main/home; }
```

宿主机标准安装执行 `nginx -t && systemctl reload nginx`。容器内的 Nginx 需在对应容器中检查并重载。若原站点有 server 级别的无条件跳转或拦截，需先确认它对这两个路径的影响。撤销入口只需移除这两条规则并检查、重载，保留站点后来发生的其他修改。

```bash
# 在有访问权限的电脑上验证，将 203.0.113.42 替换为实际地址
curl --max-time 8 -sSI http://203.0.113.42/g2rain/
# 在服务器上核对证书指纹
openssl x509 -in /opt/g2rain-ctyun/.g2rain-full/tls/server.crt -noout -fingerprint -sha256
```

预期 HTTP 返回 302 和指定的 HTTPS 地址。若 302 正常但 HTTPS 超时，检查部署日志、10443 端口、EIP 与网卡映射和安全组。自签名证书会触发浏览器信任提示，在输入密码前通过可信渠道核对证书的 SHA-256 指纹。跳转本身经过明文 HTTP，后续推荐直接收藏核验过的 HTTPS 地址。

### 镜像仓库不可达

在可信、同架构、可访问 GHCR 和 Docker Hub 的机器上，从已校验的 tar.gz 读取清单并准备镜像。完整镜像文件较大，先检查磁盘空间。先检查 `images.txt` 中的镜像名称、来源及标签，再执行拉取。

```bash
tar -xOf g2rain-ctyun.tar.gz ./images.txt > images.txt
cat images.txt
# 核对后执行
(
  set -eu
  mapfile -t images < images.txt
  for image in "${images[@]}"; do docker pull "$image"; done
  docker save -o g2rain-images.tar "${images[@]}"
  sha256sum g2rain-images.tar
)
```

将镜像包传到服务器，核对散列值和已有同名标签后运行 `docker load -i /data/g2rain-images.tar`，再安装平台。若安装已完成但首次启动失败，核实服务、数据卷及备份状态，再按下文使用 `retry`。不要删除原卷或重复执行安装器。

## 从 Git 提交接入并等待首次发布

如果服务器可以直接连接 GitHub，也可用以下方式安装。此模式不自动调整宿主机 Nginx，等待 GitHub 手动发布。把 `REV` 改成已审查的完整 40 位提交号。旧命令的 `git fetch -q` 隐藏了下载进度，网络中断时可能长时间没有输出。下列命令禁止交互索要 Git 凭据，限制下载时间并显示阶段。

```bash
(
  set -eu
  REV=替换为已审核的40位提交号
  src=$(mktemp -d)
  echo '正在连接 GitHub 并下载指定提交，最多等待 90 秒'
  git -C "$src" init -q
  GIT_TERMINAL_PROMPT=0 timeout -k 5 90 git -C "$src" \
    -c http.lowSpeedLimit=1024 -c http.lowSpeedTime=20 \
    fetch --progress --no-tags --depth=1 https://github.com/Yifan-Chang-Jerry/g2rain-deploy.git "$REV" || {
      echo 'Git 下载失败或超时，请检查出网或使用本机安装包' >&2
      exit 1
    }
  echo '正在检出版本并检查服务器'
  git -C "$src" checkout --detach "$REV"
  bash "$src/deploy/ctyun/install.sh" --install
)
```

也可先在检出的目录运行 `bash deploy/ctyun/install.sh --check`。该模式不安装定时器、不拉镜像、不操作容器或生成凭据。`--install` 会再次检查环境，再交互询问最终域名或 IPv4（不带协议和端口）、HTTPS 端口、监听 IPv4。自动化安装可以同时提供 `FULL_HOST`、`FULL_PORT` 和 `FULL_BIND`。如提供 FULL_HOST，其余两项缺省为 10443 和 127.0.0.1。

安装目录固定为 `/opt/g2rain-ctyun`，仅提取固定提交中的平台运行文件及接收程序。初次安装后启用 `g2rain-ctyun.timer`，约 20 至 45 秒后开始检查。若已有成功发布，将直接接收最新版本。若没有成功发布，等待首次手动发布。未合并工作流、Actions 被禁用或 GitHub 受限时可能看到 HTTP 404 或 403。

## 登录页与控制台品牌

新安装的天翼云演示环境已启用中国电信登录页。控制台的公共页脚在构建时移除，日常通过下方的 GitHub 发布更新。登录页由 IAM 单独生成。平台 Nginx 仅替换 HTML 中的固定品牌元素，直接使用随安装包提供的中国电信图片。表单、登录接口和回调仍由原服务处理。升级 IAM 镜像时请重新核对模板是否匹配。

旧服务器只需额外更新一次平台 Nginx。先按上方说明核验新版 `g2rain-ctyun.tar.gz` 的 SHA-256，然后在服务器本地执行以下命令。无需重新安装平台，也不涉及服务器上原有的其他站点。

```bash
(
  set -eu
  src=$(mktemp -d)
  tar --no-same-owner -xzf /data/g2rain-ctyun.tar.gz -C "$src"
  bash "$src/deploy/ctyun/update-login.sh"
)
```

脚本只接受 `g2rain-full` 项目中挂载了目标目录的 Nginx，默认目录为 `/opt/g2rain-ctyun`。有自定义路由时会停止。它在平台目录内备份原配置，通过 `nginx -t` 后平滑重载。检查或重载命令失败时尝试恢复。用无痕窗口从 `/main/home` 进入，核对登录页的白色标志和“中国电信统一身份认证”。登录后默认进入工作流编排，不再展示首页菜单、首页标签、平台介绍或项目外链。收藏的功能页仍可直接进入。

如需恢复原始 IAM 外观，将 `config/nginx/conf.d/iam-brand-telecom.inc` 移到配置目录外，执行 `docker exec g2rain-full-nginx-1 nginx -t && docker exec g2rain-full-nginx-1 nginx -s reload`。前端版本回滚与登录页外观互相独立。

## 独立管理平台和 AI 助手

日常 `console.zip` 只更新 `/main/`。新版 `--bundle` 初装包还为 `/admin/` 和 `/chat/` 启用中国电信界面。管理端默认显示账号管理，聊天端同步替换旧的推荐提问和多语言提示。已有服务器或从 Git 安装的服务器需要单独更新这两个入口，无需重装平台或再次更新登录页。

从本次工作流的 `g2rain-ctyun-install` 下载并核验 `g2rain-ctyun.tar.gz`。确认 Docker 指向本机、平台服务与备份正常，且没有正在执行的发布。上传到 `/data/` 后在服务器执行以下命令。

```bash
(
  set -eu
  src=$(mktemp -d)
  tar --no-same-owner -xzf /data/g2rain-ctyun.tar.gz -C "$src"
  bash "$src/deploy/ctyun/update-portals.sh"
)
```

脚本核对运行中的两个容器和安装目录，将静态文件保存到 `demo/.build/portals.*`，仅重建 `g2rain-admin-shell` 和 `g2rain-chat-shell`。这两个入口会短暂中断。脚本禁止拉取镜像，保留原有运行配置、密钥和后端服务。它会等待健康检查并比对两个入口的 HTML。失败会尝试恢复原挂载。成功后请在浏览器刷新两个入口。保留运行中的挂载目录，如需回退可从上一次核验过的安装包执行同一脚本。

## 在 GitHub 点发布

打开 [发布天翼云控制台](https://github.com/Yifan-Chang-Jerry/g2rain-deploy/actions/workflows/ctyun.yml)，点 **Run workflow**，选 **main**，再次点 **Run workflow**。若配置审批则按提示批准。提交、推送、外部 PR 和普通 Release 均不会触发部署。日常界面改动合入 main 后重复本步骤即可。

- GitHub 托管的构建任务只读仓库，验证 Compose、运行测试并生成前端。独立的发布任务不检出源码，核对 ZIP 的 SHA-256 后发布 `ctyun-运行ID-重试次数` 预发布包，不改变其他 Release 的 Latest 标识。
- 本机程序固定读取 `Yifan-Chang-Jerry/g2rain-deploy` 中该工作流在 main 上手动触发的最新成功运行。它从对应运行和尝试的成功任务名核对哈希，只解压两份 HTML 及 assets 下的 JS、CSS。它不会从 Release 加载部署脚本、Compose、配置或数据库文件。
- 首次执行 `./full.sh up-demo`，在服务器初始化独立密钥、证书和数据卷。之后执行 `./full.sh demo-apply`，仅替换前端，短时间内页面可能不可用。重复运行、过期版本和已知失败的版本不会反复重启服务。定时器只取最近成功版本，短时间内的多个发布可能跳过中间版本。
- **GitHub 绿色表示发布包已生成。实际部署状态以服务器日志中的“部署和 HTTPS 校验成功”为准。** 服务会检查最终 HTTPS 返回的 studio.html 与发布文件逐字节一致。没有从服务器回写 GitHub 的令牌。

## 登录授权检查

首次启动会通过本机 HTTPS 请求一次 `/auth/authorize`，确认 IAM 能在 Redis 中建立短期授权事务，并返回带有事务编号的同站跳转。检查不会提交用户密码、保存 Cookie 或跟随跳转。仍需从浏览器验证公网访问、账号登录和菜单权限。日常前端更新只校验静态文件，避免认证服务故障引发前端回退。

如果出现 `Unable to connect to Redis`，先在宿主机运行 `docker exec g2rain-full-redis-1 redis-cli ping`。若返回 `PONG`，但 IAM 日志显示读取 `g2rain-iam.yml` 或 `g2rain-token-keypair.yml` 时收到 403、随后连接 `localhost:6379`，请先确认 Nacos 登录已恢复，再执行 `docker restart g2rain-full-g2rain-iam-1`。这会短暂中断认证。等 IAM 就绪后从 `/main/home` 发起全新登录。若首次部署处于 failed，排除故障后使用下文的 `retry`。不要清空 Redis，也不要分享原始认证日志。

## 本机验收与维护

```bash
cd /opt/g2rain-ctyun
systemctl list-timers g2rain-ctyun.timer
journalctl -u g2rain-ctyun.service -n 80 --no-pager
./full.sh ps
/usr/bin/python3 -IB deploy/ctyun/sync.py status
```

首次拉取镜像和初始化依赖需要时间。看到 29 个服务均健康后，打开 `https://最终地址:10443/main/home`（端口按配置），以应用账号 `admin` 登录。初始密码只保存在服务器的 `/opt/g2rain-ctyun/.g2rain-full/admin-password`，请仅在私有终端查阅并尽快修改。验证「组织权限 → 三员权限」和「本体建模 → 智能构建」。不要分享完整日志、密码、环境文件或签名密钥。

- 立即检查最新发布可执行 `systemctl start g2rain-ctyun.service`。暂停拉取可执行 `systemctl disable --now g2rain-ctyun.timer`。暂停不会终止正在进行的部署，也不影响已运行的容器。恢复使用 `systemctl enable --now g2rain-ctyun.timer`。
- GitHub API 限流、网络异常、文件校验失败或磁盘不足会阻止切换，恢复后下个周期再检查。若运行目录或 Docker 盘可用空间不足 1 GiB，先释放空间再操作。长期运行请配日志轮换、磁盘告警及备份。
- 已有版本更新失败时，程序尝试恢复上一个本机静态目录并重新检查 HTTPS。若恢复失败或切换中断，保留 pending，暂停自动更新。首次失败保留初始化现场，不删除卷、不重放 SQL。先核查数据卷和 [备份与恢复](backup-and-rollback.md)。后端升级、数据和证书回退需要另外安排。
- 确认现场安全后，在安装目录的 root 终端执行下列维护命令。仅存在 pending 时用 `recover` 恢复，已有 failed 时确认故障排除后才用 `retry`，Git 安装方式也可在 GitHub 手动发布新版本。本机包首次启动失败需在本机重试。正常情况下无需手动恢复。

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
