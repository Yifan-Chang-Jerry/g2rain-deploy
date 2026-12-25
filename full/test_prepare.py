"""发布部署的离线回归测试。只使用临时目录，不操作 Docker 或现有凭据。"""

import re
import subprocess
import tempfile
import unittest
from pathlib import Path

from full.prepare import APPS, DATABASES, prepare, validate


class FullDeploymentTest(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.state = Path(tmp.name) / "instance"

    def test_templates_and_keys(self):
        prepare(self.state, "localhost", 11443)
        validate(self.state)
        env = dict(row.split("=", 1) for row in (self.state / ".env").read_text().splitlines())
        self.assertEqual(env["PLATFORM_BASE_URL"], "https://localhost:11443")
        self.assertEqual(self.state.stat().st_mode & 0o077, 0)
        self.assertLessEqual(len(env["CHAT_ENTRY"]), 40)
        self.assertNotEqual(env["MILVUS_TOKEN"], env["MILVUS_BOOTSTRAP_TOKEN"])
        self.assertIn(env["MILVUS_BOOTSTRAP_TOKEN"].split(":")[1], (self.state / "milvus.yaml").read_text())
        mysql = self.state / "mysql"
        self.assertEqual(len(list(mysql.glob("*.sql"))), len(DATABASES) + 1)
        basis = (mysql / "g2rain-basis.sql").read_text()
        self.assertNotIn((self.state / "admin-password").read_text().strip(), basis)
        self.assertNotRegex(basis, r"__[A-Z_]+__")
        self.assertEqual(basis.count("//localhost:11443"), len(APPS))
        menus = basis.split("INSERT INTO `resource_menu`", 1)[1].split(";", 1)[0]
        roots = re.findall(r"\(\d+,NULL,\d+,'([^']+)'", menus)
        self.assertEqual(len(roots), 13)
        self.assertTrue({"模型管理", "工具管理", "智能体管理", "知识库管理", "会话管理"} <= set(roots))
        nacos = (mysql / "init-nacos.sql").read_text()
        configs = dict(re.findall(r"VALUES \('([^']+)', '[^']+', X'([0-9a-f]+)'", nacos))
        self.assertEqual(len(configs), 14)
        for service in DATABASES:
            config = bytes.fromhex(configs[f"g2rain-{service}.yml"]).decode()
            self.assertIn("jdbc:mysql://mysql:3306/g2rain_" + service.replace("-", "_"), config)
            self.assertIn(env["MYSQL_PASSWORD"], config)
            self.assertNotIn(env["MYSQL_ROOT_PASSWORD"], config)
        keys = set()
        for app in APPS:
            path = self.state / "keys" / ("g2rain-" + app)
            public = subprocess.check_output([
                "openssl", "pkey", "-inform", "DER", "-in", path / "private-key.der", "-pubout",
            ]).decode().strip()
            self.assertIn(public.replace("\n", "\\n"), basis)
            keys.add(public)
        self.assertEqual(len(keys), len(APPS))
        with self.assertRaises(SystemExit):
            prepare(self.state, "localhost", 11443)
        self.assertEqual((mysql / "g2rain-basis.sql").read_text(), basis)

        (self.state / "keys/g2rain-knowledge-app/private-key.der").unlink()
        with self.assertRaises(SystemExit):
            validate(self.state)

    def test_ip_certificate_and_login_callbacks(self):
        host = "203.0.113.42"
        prepare(self.state, host, 10443)
        cert = self.state / "tls/server.crt"
        result = subprocess.check_output(["openssl", "x509", "-in", cert, "-noout",
                                          "-ext", "subjectAltName"], text=True)
        self.assertIn("IP Address:" + host, result)
        url = "https://" + host + ":10443"
        self.assertIn("PLATFORM_BASE_URL=" + url, (self.state / ".env").read_text().splitlines())
        basis = (self.state / "mysql/g2rain-basis.sql").read_text()
        self.assertEqual(basis.count("'//" + host + ":10443'"), len(APPS))
        nacos = (self.state / "mysql/init-nacos.sql").read_text()
        configs = dict(re.findall(r"VALUES \('([^']+)', '[^']+', X'([0-9a-f]+)'", nacos))
        self.assertIn("base-url: " + url, bytes.fromhex(configs["g2rain-iam.yml"]).decode())

    def test_invalid_address(self):
        for host, port in [("a/b", 443), ("host'", 443), ("localhost", 0), ("localhost", 65536)]:
            with self.subTest(host=host, port=port), self.assertRaises(SystemExit):
                prepare(self.state, host, port)
            self.assertFalse(self.state.exists())


if __name__ == "__main__":
    unittest.main()
