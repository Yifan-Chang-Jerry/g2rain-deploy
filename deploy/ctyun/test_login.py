"""Exercise the one-time migration in a temporary copy of the Nginx mount."""
import os
from pathlib import Path
import subprocess
import tempfile
import unittest


ROOT = Path(__file__).resolve().parents[2]
ROUTES = (ROOT / "config/nginx/conf.d/locations.inc").read_text()
BRAND = "iam-brand-telecom.inc"
LOGO = "china-telecom.png"


class LoginBrandTest(unittest.TestCase):
    def setUp(self):
        work = tempfile.TemporaryDirectory()
        self.addCleanup(work.cleanup)
        self.base = Path(work.name).resolve()
        self.conf = self.base / "config/nginx/conf.d"
        self.conf.mkdir(parents=True)
        self.routes = self.conf / "locations.inc"
        self.original = ROUTES.replace("    include /etc/nginx/conf.d/iam-brand-*.inc;\n", "")
        self.routes.write_text(self.original)
        docker = self.base / "docker"
        docker.write_text("""#!/bin/bash
case "$1" in
    ps) echo abc123 ;;
    inspect) echo "$MOUNT" ;;
    exec)
        echo "$*" >> "$MOUNT/calls"
        if [[ $FAIL_TEST == yes && -e $MOUNT/iam-brand-telecom.inc ]]; then exit 1; fi ;;
    *) exit 2 ;;
esac
""")
        docker.chmod(0o700)

    def apply(self, fail="no", mount=None):
        return subprocess.run(["bash", ROOT / "deploy/ctyun/update-login.sh", self.base],
                              env=dict(os.environ, PATH=f"{self.base}:{os.environ['PATH']}",
                                       MOUNT=str(mount or self.conf), FAIL_TEST=fail),
                              capture_output=True, text=True)

    def test_brand_is_repeatable_and_reloads_only_the_platform_proxy(self):
        for _ in range(2):
            result = self.apply()
            self.assertEqual(result.returncode, 0, result.stderr)
            self.assertEqual(self.routes.read_text(), ROUTES)
            for name, src in [(BRAND, "deploy/ctyun"), (LOGO, "demo/src")]:
                self.assertEqual((self.conf / name).read_bytes(), (ROOT / src / name).read_bytes())
            self.assertTrue((self.conf / "calls").read_text().endswith("exec abc123 nginx -s reload\n"))

    def test_wrong_mount_and_custom_routes_are_untouched(self):
        self.assertNotEqual(self.apply(mount=self.base).returncode, 0)
        self.routes.write_text("# local overrides\n" + self.original)
        self.assertNotEqual(self.apply().returncode, 0)
        self.assertTrue(self.routes.read_text().startswith("# local overrides"))
        self.assertEqual(list(self.conf.iterdir()), [self.routes])

    def test_failed_config_check_restores_original(self):
        self.assertNotEqual(self.apply(fail="yes").returncode, 0)
        self.assertEqual(self.routes.read_text(), self.original)
        self.assertFalse((self.conf / BRAND).exists())
        self.assertFalse((self.conf / LOGO).exists())
        self.assertIn("nginx -s reload", (self.conf / "calls").read_text())
