"""Build or receive the console's static files. Never download executable host updates."""
import argparse
import fcntl
import hashlib
import io
import json
import os
from pathlib import Path
import re
import secrets
import stat
import subprocess
import sys
import tempfile
import time
from urllib.parse import parse_qs, urlencode, urlsplit
import zipfile

ROOT = Path(__file__).resolve().parents[2]
BUILD = ROOT / "demo/.build"
CURRENT = BUILD / "console"
STATE = BUILD / "ctyun-state.json"
REPO = "Yifan-Chang-Jerry/g2rain-deploy"
API = f"https://api.github.com/repos/{REPO}/actions"
WORKFLOW = "ctyun.yml"
LIMIT = 24 * 1024 * 1024
ASSET = re.compile(r"assets/[A-Za-z0-9_][A-Za-z0-9._-]{0,159}\.(js|css)")


def require(condition, message):
    if not condition:
        raise ValueError(message)


def check_files(names):
    names = list(names)
    require(len(names) == len(set(names)) <= 500, "文件重复或数量过多")
    require({"index.html", "studio.html"} <= set(names), "缺少入口文件")
    for name in names:
        require(name in ("index.html", "studio.html") or ASSET.fullmatch(name),
                "包内含非控制台文件或路径不合法")
    require(any(name.endswith(".js") for name in names), "缺少应用脚本")


def pack():
    files = sorted(CURRENT.rglob("*"))
    require(not any(p.is_symlink() for p in files), "禁止打包符号链接")
    members = {p.relative_to(CURRENT).as_posix(): p for p in files if p.is_file()}
    check_files(members)
    require(sum(p.stat().st_size for p in members.values()) <= LIMIT, "静态文件总量超限")
    with zipfile.ZipFile(ROOT / "console.zip", "w", zipfile.ZIP_DEFLATED) as bundle:
        for name, path in members.items():
            bundle.write(path, name)


def unpack(blob, digest, dest):
    require(len(blob) <= LIMIT and hashlib.sha256(blob).hexdigest() == digest, "发布包校验失败")
    with zipfile.ZipFile(io.BytesIO(blob)) as bundle:
        check_files(bundle.namelist())
        require(sum(item.file_size for item in bundle.infolist()) <= LIMIT, "展开后超过大小限制")
        (dest / "assets").mkdir()
        for item in bundle.infolist():
            mode = stat.S_IFMT(item.external_attr >> 16)
            require(mode in (0, stat.S_IFREG) and item.file_size > 0, "禁止链接或空文件")
            require(item.compress_type in (zipfile.ZIP_STORED, zipfile.ZIP_DEFLATED),
                    "不支持的压缩格式")
            path = dest / item.filename
            with path.open("xb") as output:
                output.write(bundle.read(item))
            path.chmod(0o644)
        (dest / "assets").chmod(0o755)
        dest.chmod(0o755)


def download(url):
    # Public repository. Do not send credentials, even on a redirect to asset storage.
    args = ["curl", "-q", "-fsSL", "--proto", "=https", "--proto-redir", "=https",
            "--max-time", "90", "--connect-timeout", "12",
            "--max-filesize", str(LIMIT), "--user-agent", "g2rain-console-pull", url]
    return subprocess.check_output(args)


def latest():
    path = f"{API}/workflows/{WORKFLOW}/runs?branch=main&event=workflow_dispatch&status=success&per_page=1"
    runs = json.loads(download(path))["workflow_runs"]
    if not runs:
        return None
    run = runs[0]
    require(run["head_repository"]["full_name"] == REPO and run["repository"]["full_name"] == REPO
            and run["path"] == ".github/workflows/" + WORKFLOW
            and run["head_branch"] == "main" and run["event"] == "workflow_dispatch"
            and run["status"] == "completed" and run["conclusion"] == "success", "发布来源不符")
    require(all(type(run[k]) is int and run[k] > 0 for k in ("id", "run_number", "run_attempt"))
            and re.fullmatch("[0-9a-f]{40}", run["head_sha"]), "无效发布编号")
    return {"id": run["id"], "number": run["run_number"], "attempt": run["run_attempt"],
            "commit": run["head_sha"]}


def release_name(run):
    return f"ctyun-{run['id']}-{run['attempt']}"


def stage(run):
    url = f"{API}/runs/{run['id']}/attempts/{run['attempt']}/jobs?per_page=20"
    jobs = json.loads(download(url))["jobs"]
    digests = [job["name"].removeprefix("publish-") for job in jobs
               if job["conclusion"] == "success" and job["head_sha"] == run["commit"]
               and re.fullmatch("publish-[a-f0-9]{64}", job["name"])]
    require(len(digests) == 1, "未找到唯一的成功发布任务及其校验值")
    data = download(f"https://github.com/{REPO}/releases/download/{release_name(run)}/console.zip")
    return stage_blob(run, data, digests[0])


def stage_blob(run, data, digest):
    tag = release_name(run)
    with tempfile.TemporaryDirectory(dir=BUILD, prefix=".incoming-") as temp:
        dest = Path(temp)
        unpack(data, digest, dest)
        # Always stage into a fresh directory. An earlier attempt may still be mounted.
        final = BUILD / (tag + "-" + dest.name.removeprefix(".incoming-"))
        dest.rename(final)
    return {**run, "folder": final.name, "sha256": digest}


def save(state):
    temp = STATE.with_suffix(".tmp")
    temp.write_text(json.dumps(state, sort_keys=True) + "\n")
    temp.replace(STATE)


def activate(run):
    name = run["folder"]
    require(re.fullmatch(r"ctyun-[0-9]+-[0-9]+-[a-z0-9_]+", name)
            and (BUILD / name / "studio.html").is_file(), "控制台版本目录无效")
    link = BUILD / ".console-next"
    link.unlink(missing_ok=True)
    link.symlink_to(name, target_is_directory=True)
    link.replace(CURRENT)


def https_target():
    # The public hostname may resolve to a NAT address the host itself cannot reach.
    host = os.environ["FULL_HOST"]
    port = os.environ["FULL_PORT"]
    bind = os.environ["FULL_BIND"]
    address = "127.0.0.1" if bind == "0.0.0.0" else bind
    base = f"https://{host}" if port == "443" else f"https://{host}:{port}"
    args = ["curl", "-q", "-fsS", "--max-time", "8", "--noproxy", "*", "--cacert",
            str(ROOT / ".g2rain-full/tls/server.crt"), "--connect-to", f"::{address}:{port}"]
    return base, args


def probe():
    base, args = https_target()
    expected = (CURRENT / "studio.html").read_bytes()
    for _ in range(10):
        result = subprocess.run([*args, base + "/main/studio.html"],
                                stdout=subprocess.PIPE, stderr=subprocess.DEVNULL)
        if result.returncode == 0 and result.stdout == expected:
            return
        time.sleep(3)
    raise RuntimeError("HTTPS 入口无法返回所选版本的控制台，请检查服务和证书")


def probe_authorization():
    # Creating the normal short-lived transaction exercises IAM's Redis read and write.
    # Never follow or log a redirect, persist cookies or submit user credentials.
    base, args = https_target()
    for attempt in range(3):
        query = urlencode({"clientId": secrets.token_hex(24), "applicationCode": "g2rain-main-shell",
                           "responseType": "code", "redirectUri": base + "/main/sso_callback"})
        result = subprocess.run([*args, "-o", "/dev/null", "-w", "%{http_code} %{redirect_url}",
                                 base + "/auth/authorize?" + query],
                                stdout=subprocess.PIPE, stderr=subprocess.DEVNULL)
        code, _, location = result.stdout.partition(b" ")
        if result.returncode == 0 and code == b"302":
            target = urlsplit(location.decode(errors="replace"))
            if (target.scheme == "https" and target.netloc.lower() == urlsplit(base).netloc.lower()
                    and target.path == "/auth/authorize" and parse_qs(target.query).get("tid")):
                print("IAM 授权入口已成功创建登录事务", flush=True)
                return
        if attempt < 2:
            time.sleep(5)
    raise RuntimeError("IAM 授权入口未创建登录事务，请检查 IAM 的 Nacos 配置加载和 Redis 连接")


def apply_version(run, first=False):
    activate(run)
    command = "up-demo" if first else "demo-apply"
    subprocess.run([str(ROOT / "full.sh"), command], cwd=ROOT, check=True, timeout=3600)
    probe()
    if first:
        probe_authorization()


def order(run):
    return run["number"], run["attempt"]


def check_storage():
    root = subprocess.check_output(["docker", "info", "--format", "{{.DockerRootDir}}"],
                                   text=True, timeout=20).strip()
    for path in (ROOT, Path(root)):
        fs = os.statvfs(path)
        require(fs.f_bavail * fs.f_frsize >= 1024**3, "可用磁盘不足 1 GiB，保留现有服务，暂停更新")


def sync(state, retry=False):
    # An interrupted switch must not make a partially started database look like
    # an empty host. Stop repeating a failed rollout on every timer tick.
    if "pending" in state:
        raise RuntimeError("上次发布中断，请核对服务和备份后使用 recover")
    previous = state.get("active")
    # The locally uploaded first release is version zero. Never use the local
    # archive to roll back a subsequent, verified GitHub release.
    bundled = not previous and (ROOT / "initial.zip").is_file()
    if bundled:
        commit = (ROOT / "installed-commit").read_text().strip()
        require(re.fullmatch("[a-f0-9]{40}", commit), "安装包缺少有效提交号")
        run = {"id": 0, "number": 0, "attempt": 1, "commit": commit}
    else:
        print("正在检查 GitHub 手动发布", flush=True)
        run = latest()
    if not run:
        print("等待 GitHub 首次手动发布")
        return
    if previous:
        require((ROOT / ".g2rain-full/.env").is_file(), "缺少原运行环境，拒绝重新初始化")
        if order(run) <= order(previous):
            return
    if "failed" in state and order(run) <= order(state["failed"]):
        if not retry or order(run) != order(state["failed"]):
            if bundled:
                print("首次启动失败，已暂停。请先排查镜像、网络和数据卷，再使用 retry。")
            return
    check_storage()
    if bundled:
        print("从本机安装包首次部署，校验控制台文件", flush=True)
        digest = (ROOT / "initial.sha256").read_text().strip()
        version = stage_blob(run, (ROOT / "initial.zip").read_bytes(), digest)
    else:
        version = stage(run)
    print("安装", release_name(run), run["commit"], flush=True)
    state["pending"] = version
    save(state)
    try:
        apply_version(version, first=not previous)
    except Exception:
        recover(state)
        raise
    state.pop("failed", None)
    state["active"] = state.pop("pending")
    if previous:
        state["previous"] = previous
    save(state)
    print("部署和 HTTPS 校验成功", release_name(run))


def recover(state):
    require("pending" in state, "没有中断的发布")
    if state.get("active"):
        print("恢复上一版前端", flush=True)
        apply_version(state["active"])
    else:
        print("首次部署未完成，保留现场。检查服务和数据卷后再重试。")
    state["failed"] = state.pop("pending")
    save(state)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("action", choices=("pack", "sync", "retry", "recover", "status"))
    action = parser.parse_args().action
    if action == "pack":
        pack()
        return
    os.umask(0o077)
    BUILD.mkdir(parents=True, exist_ok=True)
    with (BUILD / "ctyun.lock").open("a") as lock:
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        state = json.loads(STATE.read_text()) if STATE.exists() else {}
        if action == "status":
            print(json.dumps(state, indent=2))
            return
        require(Path("/opt/g2rain-ctyun") == ROOT, "只允许在安装目录运行")
        require(all(os.environ.get(k) for k in ("FULL_HOST", "FULL_PORT", "FULL_BIND")),
                "请通过 systemd 服务运行或载入本机部署配置")
        if action == "recover":
            recover(state)
        else:
            sync(state, retry=action == "retry")


if __name__ == "__main__":
    try:
        main()
    except (OSError, ValueError, KeyError, TypeError, RuntimeError, subprocess.SubprocessError,
            zipfile.BadZipFile) as exc:
        print("天翼云部署检查失败", exc, file=sys.stderr)
        sys.exit(1)
