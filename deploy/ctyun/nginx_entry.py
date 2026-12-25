"""Offer two exact redirects in a single, identifiable host nginx site."""
import ipaddress
import os
from pathlib import Path
import re
import select
import shutil
import subprocess
import sys
import tempfile
import time

ROOT = Path(__file__).resolve().parents[2]
# Only an unambiguous, ordinary IPv4 HTTP listener is eligible for automatic edits.
LISTEN = re.compile(rb"^[ \t]*listen\s+([^;#\n]+?)[ \t]*;[ \t]*(?:#[^\n]*)?$", re.M)
HEADER = re.compile(rb"^# configuration file (/etc/nginx/[^:\n]+):$", re.M)


def redirects(host, port):
    address = str(ipaddress.IPv4Address(host))
    port = int(port)
    if not 1 <= port <= 65535 or port == 80:
        raise ValueError("HTTPS 端口无效")
    authority = address if port == 443 else f"{address}:{port}"
    target = f"https://{authority}/main/home"
    lines = "".join(f"    location = {path} {{ return 302 {target}; }}\n"
                    for path in ("/g2rain", "/g2rain/"))
    return target, lines.encode()


def candidate(dump):
    # Do not infer a vhost for multi-site setups, explicit IP listeners, or
    # includes shared by several servers. The operator can use the snippet.
    if b"/g2rain" in dump:
        return None
    files = HEADER.split(dump)
    found = []
    for name, content in zip(files[1::2], files[2::2]):
        for line in LISTEN.finditer(content):
            args = line[1].split()
            if not args or args[0].startswith(b"[::]"):
                continue
            if args[0].split(b":")[-1] != b"80":
                continue
            if (args[0] not in (b"80", b"*:80", b"0.0.0.0:80")
                    or args[1:] not in ([], [b"default_server"])
                    or not re.search(rb"(?m)^[ \t]*server\s*\{\s*(?:#[^\n]*\n\s*)*\Z",
                                     content[:line.start()])):
                return None
            found.append((Path(os.fsdecode(name)), line[0]))
    return found[0] if len(found) == 1 else None


def checked(*command):
    return subprocess.run(command, check=True, stdout=subprocess.PIPE, timeout=15).stdout


def verify(host, target):
    # Do not follow the redirect. The containers can still be starting up.
    for _ in range(6):
        for suffix in ("", "/"):
            response = checked("curl", "-q", "-sS", "--noproxy", "*", "--max-time", "2",
                               "-o", "/dev/null", "-w", "%{http_code} %{redirect_url}",
                               "-H", f"Host: {host}", f"http://127.0.0.1/g2rain{suffix}")
            if response != f"302 {target}".encode():
                break
        else:
            return
        time.sleep(0.5)
    raise RuntimeError("本机 HTTP 跳转验证失败")


def replace_site(path, before, after):
    with tempfile.NamedTemporaryFile(dir=path.parent, prefix=".g2rain-", delete=False) as out:
        temp = Path(out.name)
        try:
            out.write(after)
            out.flush()
            meta = path.stat()
            os.chown(temp, meta.st_uid, meta.st_gid)
            shutil.copystat(path, temp)
            if path.read_bytes() != before:
                raise RuntimeError("站点配置已被其他进程修改，请人工核对")
            temp.replace(path)
        finally:
            temp.unlink(missing_ok=True)


def apply(path, original, changed, host, target):
    backup = ROOT / "nginx-site.before"
    with backup.open("xb") as f:
        f.write(original)
    print(f"已备份 {path} 到 {backup}，正在检查配置和重载 Nginx", flush=True)
    replace_site(path, original, changed)
    try:
        checked("nginx", "-t")
        checked("systemctl", "reload", "nginx")
        verify(host, target)
    except BaseException:
        print("入口验证未完成，正在恢复原站点配置", file=sys.stderr)
        replace_site(path, changed, original)
        checked("nginx", "-t")
        checked("systemctl", "reload", "nginx")
        raise


def main():
    os.umask(0o077)
    host = os.environ["FULL_HOST"]
    target, snippet = redirects(host, os.environ["FULL_PORT"])
    entry = ROOT / "g2rain-location.inc"
    entry.write_bytes(snippet)
    print(f"HTTP 入口 http://{host}/g2rain/  →  {target}", flush=True)
    print("检查本机 Nginx 站点。只在确认后备份和修改配置。", flush=True)
    try:
        checked("systemctl", "is-active", "--quiet", "nginx.service")
        site = candidate(checked("nginx", "-T"))
        if not site or not sys.stdin.isatty():
            raise RuntimeError("无法唯一确认 80 端口站点、路由已存在或当前没有交互终端")
        path, listener = site
        path = path.resolve(strict=True)
        meta = path.stat()
        if (not path.is_relative_to("/etc/nginx") or not path.is_file()
                or meta.st_uid != 0 or meta.st_mode & 0o022 or meta.st_nlink != 1):
            raise RuntimeError("站点文件不适合自动编辑")
        original = path.read_bytes()
        anchor = b"\n" + listener + b"\n"
        if original.count(anchor) != 1 or b"/g2rain" in original:
            raise RuntimeError("站点配置无法安全定位或路由可能冲突")
        print(f"将向 {path} 的 {listener.decode().strip()} 后加入\n{snippet.decode()}", end="")
        print("确认备份该文件，添加以上两条路由并重载 Nginx？[y/N] ", end="", flush=True)
        if not select.select([sys.stdin], [], [], 180)[0] or sys.stdin.readline().strip().lower() != "y":
            raise RuntimeError("已跳过自动修改")
        apply(path, original, original.replace(anchor, anchor + snippet), host, target)
        print("本机已验证 /g2rain 和 /g2rain/ 均返回预期的 302 跳转。")
    except (ValueError, OSError, RuntimeError, subprocess.SubprocessError) as exc:
        print(f"\n{exc}。请核对原站点和备份。", file=sys.stderr)
        print(f"手动配置时，在接收 IP 请求的 80 端口 server 块内加入 {entry} 中的两行。")
        print(snippet.decode(), "然后执行 nginx -t && systemctl reload nginx", sep="")


if __name__ == "__main__":
    main()
