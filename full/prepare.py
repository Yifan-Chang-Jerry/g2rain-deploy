"""为独立的完整部署准备本地凭据和首次初始化文件。无需连接数据库。"""

import argparse
import base64
import hashlib
import ipaddress
import os
from pathlib import Path
import re
import secrets
import subprocess
import tempfile
import textwrap

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent
STATE = ROOT / ".g2rain-full"
APPS = ("main-shell", "admin-shell", "chat-shell", "infra-app", "manager-app",
        "department-app", "member-app", "cms-app", "agent-app", "knowledge-app")
DATABASES = ("basis", "infra", "department", "member", "cms", "agent-studio",
             "agent-runtime", "model-nexus", "mcp-registry", "knowledge")


def secret():
    return "G" + secrets.token_hex(20)


def b64(data):
    return base64.b64encode(data).decode()


def passport(password):
    salt = secrets.token_bytes(16)
    digest = hashlib.pbkdf2_hmac("sha256", password.encode(), salt, 65536, 32)
    return f"PBKDF2WithHmacSHA256$65536${b64(salt)}${b64(digest)}"


def nacos_hash(password):
    try:
        import bcrypt
    except ImportError:
        # 老版 Linux Python 可直接使用系统的 bcrypt。
        import warnings
        with warnings.catch_warnings():
            warnings.simplefilter("ignore", DeprecationWarning)
            try:
                import crypt
                value = crypt.crypt(password, crypt.mksalt(crypt.METHOD_BLOWFISH))
                if value and value.startswith("$2"):
                    return "$2a$" + value[4:]
            except (ImportError, AttributeError):
                pass
        raise SystemExit("请安装 Python bcrypt 模块后重试") from None
    return bcrypt.hashpw(password.encode(), bcrypt.gensalt(prefix=b"2a")).decode()


def openssl(*args, data=None):
    return subprocess.check_output(["openssl", *args], input=data)


def keypair():
    private = openssl("genpkey", "-algorithm", "EC", "-pkeyopt", "ec_paramgen_curve:prime256v1")
    public = openssl("pkey", "-pubout", data=private)
    return private, public


def write_keys(work, values):
    private, public = keypair()
    kid = secrets.token_hex(16)
    # 签发 Token 的 IAM 私钥只进 Nacos，不挂载给前端。
    token = (f"token:\n  keys:\n    - key-id: {kid}\n      algorithm: ES256\n"
             "      active: true\n      public-key: |\n" + textwrap.indent(public.decode(), " " * 8)
             + "      private-key: |\n" + textwrap.indent(private.decode(), " " * 8))
    for app in APPS:
        path = work / "keys" / ("g2rain-" + app)
        path.mkdir(parents=True)
        prv, pub = keypair()
        (path / "private-key.der").write_bytes(openssl("pkey", "-outform", "DER", data=prv))
        (path / "public-key.der").write_bytes(openssl("pkey", "-pubout", "-outform", "DER", data=prv))
        (path / "iam-public-key.pem").write_bytes(public)
        (path / "iam-key-id.txt").write_text(kid)
        values["PUBLIC_" + app.upper().replace("-", "_")] = pub.decode().strip().replace("\n", "\\n")
    return token


def render(template, values):
    return re.sub(r"__([A-Z][A-Z0-9_]*)__", lambda m: values[m[1]], template)


def config_row(name, content, group=None):
    # 以十六进制写入完整 YAML，避免 MySQL 字符串转义破坏密钥或缩进。
    content_hex = content.encode().hex()
    group = group or name.rsplit(".", 1)[0]
    return ("INSERT INTO config_info (data_id, group_id, content, md5, tenant_id, type, encrypted_data_key) "
            f"VALUES ('{name}', '{group}', X'{content_hex}', MD5(X'{content_hex}'), 'g2rain-test', 'yaml', '');\n")


def write_sql(work, values, token):
    dest = work / "mysql"
    dest.mkdir()
    configs = HERE / "nacos"
    redis = (configs / "redis.yml").read_text()
    datasource = (configs / "datasource.yml").read_text()
    seed = render((HERE / "mysql" / "init-nacos.sql").read_text(), values)
    seed += config_row("g2rain-token-keypair.yml", token, "g2rain")
    for app in (*DATABASES, "gateway", "iam"):
        name = "g2rain-" + app
        content = redis
        if app in DATABASES:
            db = name.replace("-", "_")
            source = (ROOT / "config" if app == "cms" else HERE) / "mysql" / (name + ".sql")
            sql = render(source.read_text(), values)
            sql += f"\nGRANT SELECT, INSERT, UPDATE, DELETE ON `{db}`.* TO 'g2rain'@'%';\n"
            (dest / source.name).write_text(sql)
            content += datasource.replace("__DATABASE__", db)
        extra = configs / (name + ".yml")
        if extra.exists():
            content += extra.read_text()
        content = render(content, values)
        seed += config_row(name + ".yml", content)
        if app == "member":
            seed += config_row(name + ".yaml", content)
    (dest / "init-nacos.sql").write_text(seed)


def prepare(target, host, port):
    if target.exists():
        raise SystemExit("运行目录已存在，拒绝覆盖既有凭据")
    if not (1 <= port <= 65535):
        raise SystemExit("HTTPS 端口无效")
    try:
        ipaddress.IPv4Address(host)
        san = "IP:" + host
    except ValueError:
        if len(host) > 253 or not all(re.fullmatch(r"[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?", part)
                                     for part in host.split(".")):
            raise SystemExit("请使用域名或 IPv4 地址，不含协议、路径或端口")
        san = "DNS:" + host
    authority = host if port == 443 else f"{host}:{port}"
    env = {key: secret() for key in (
        "MYSQL_ROOT_PASSWORD", "MYSQL_PASSWORD", "REDIS_PASSWORD", "NACOS_MYSQL_PASSWORD",
        "NACOS_AUTH_IDENTITY_KEY", "NACOS_AUTH_IDENTITY_VALUE", "NACOS_USER_PASSWORD")}
    env.update(CHAT_ENTRY=secrets.token_hex(16), PLATFORM_BASE_URL="https://" + authority, NGINX_HTTPS_PORT=str(port),
               NACOS_AUTH_TOKEN=b64(secrets.token_bytes(48)), MILVUS_TOKEN="knowledge:" + secret(),
               MILVUS_BOOTSTRAP_TOKEN="root:" + secret())
    admin = "G2!" + secrets.token_hex(10)
    values = dict(env, ADMIN_HASH=passport(admin), TEST_HASH=passport(secret()),
                  NACOS_HASH=nacos_hash(env["NACOS_USER_PASSWORD"]), AUTHORITY=authority)
    # 在同一个文件系统中完成准备后整体改名。顶层 0700，只把子目录挂载到容器。
    with tempfile.TemporaryDirectory(dir=target.parent, prefix=".g2rain-full-") as tmp:
        work = Path(tmp)
        (work / ".env").write_text("".join(f"{key}={value}\n" for key, value in env.items()))
        (work / "admin-password").write_text(admin + "\n")
        (work / ".env").chmod(0o600)
        (work / "admin-password").chmod(0o600)
        (work / "tls").mkdir()
        openssl("req", "-new", "-x509", "-nodes", "-newkey", "ec", "-pkeyopt", "ec_paramgen_curve:prime256v1",
                "-days", "365", "-subj", "/CN=G2Rain", "-addext", "subjectAltName=" + san,
                "-keyout", work / "tls/server.key", "-out", work / "tls/server.crt")
        template = (HERE / "milvus" / "user.yaml").read_text()
        (work / "milvus.yaml").write_text(template.replace("__ROOT_PASSWORD__", env["MILVUS_BOOTSTRAP_TOKEN"].split(":")[1]))
        (work / "milvus.yaml").chmod(0o644)
        write_sql(work, values, write_keys(work, values))
        for folder in ("keys", "mysql"):
            for item in (work / folder).rglob("*"):
                item.chmod(0o755 if item.is_dir() else 0o644)
            (work / folder).chmod(0o755)
        work.rename(target)


def validate(state):
    required = [".env", "milvus.yaml", "tls/server.crt", "tls/server.key", "mysql/init-nacos.sql"]
    required.extend(f"mysql/g2rain-{name}.sql" for name in DATABASES)
    for app in APPS:
        for key in ("iam-key-id.txt", "iam-public-key.pem", "private-key.der", "public-key.der"):
            required.append(f"keys/g2rain-{app}/{key}")
    for item in required:
        path = state / item
        if not path.is_file() or not path.stat().st_size:
            raise SystemExit(f"缺少 {path}，请恢复对应备份")
    env = dict(row.split("=", 1) for row in (state / ".env").read_text().splitlines()
               if "=" in row and not row.startswith("#"))
    for key in ("MYSQL_ROOT_PASSWORD", "MYSQL_PASSWORD", "REDIS_PASSWORD", "NACOS_MYSQL_PASSWORD",
                "NACOS_AUTH_IDENTITY_KEY", "NACOS_AUTH_IDENTITY_VALUE", "NACOS_AUTH_TOKEN",
                "NACOS_USER_PASSWORD", "MILVUS_TOKEN", "MILVUS_BOOTSTRAP_TOKEN", "CHAT_ENTRY",
                "PLATFORM_BASE_URL", "NGINX_HTTPS_PORT"):
        if not env.get(key):
            raise SystemExit(f"运行配置缺少 {key}，请恢复对应备份")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--validate", action="store_true")
    options = parser.parse_args()
    os.umask(0o077)
    if options.validate:
        validate(STATE)
    else:
        port = os.getenv("FULL_PORT", "10443")
        if not port.isdecimal():
            raise SystemExit("HTTPS 端口无效")
        prepare(STATE, os.getenv("FULL_HOST", "localhost"), int(port))
