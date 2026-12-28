"""Verify the optional update on an isolated installation with a fake Docker CLI."""
import os
from pathlib import Path
import shutil
import subprocess
import tempfile
import unittest

ROOT = Path(__file__).resolve().parents[2]


class PortalsTest(unittest.TestCase):
    def setUp(self):
        work = tempfile.TemporaryDirectory()
        self.addCleanup(work.cleanup)
        self.base = Path(work.name).resolve()
        self.script = self.base / "deploy/ctyun/update-portals.sh"
        self.script.parent.mkdir(parents=True)
        shutil.copyfile(ROOT / "deploy/ctyun/update-portals.sh", self.script)
        for name in [".g2rain-full/.env", "full/compose.yaml", "demo/portals.yaml"]:
            path = self.base / name
            path.parent.mkdir(parents=True)
            path.write_text("fixture")
        for name in ["admin", "chat"]:
            path = self.base / "demo/.build/portals" / name
            (path / "assets").mkdir(parents=True)
            (path / "index.html").write_text(name)
            (path / "assets/app.js").write_text(name)
            (path / "assets/app.css").write_text(name)
        docker = self.base / "docker"
        docker.write_text("""#!/bin/bash
case "$*" in
    *" ps --status running "*) echo abc123 ;;
    inspect*working_dir*) echo "$PWD" ;;
    inspect*)
        [[ "$MODE" != custom ]] || echo "/usr/local/openresty/nginx/html /custom"
        exit 0 ;;
    *" config --quiet") test -f "$TELECOM_PORTALS/admin/index.html" ;;
    *" up "*)
        echo "$*" >> calls
        if [[ -n "$TELECOM_PORTALS" ]]; then
            test -f "$TELECOM_PORTALS/chat/assets/app.js" || exit 1
        fi ;;
    *" exec -T g2rain-admin-shell "*) printf admin ;;
    *" exec -T g2rain-chat-shell "*) printf "%s" "$MODE" ;;
    *) exit 2 ;;
esac
""")
        docker.chmod(0o700)

    def apply(self, mode):
        return subprocess.run(["bash", self.script, self.base],
                              env=dict(os.environ, PATH=f"{self.base}:{os.environ['PATH']}",
                                       MODE=mode), capture_output=True, text=True)

    def test_only_recreates_the_two_shells(self):
        result = self.apply("chat")
        self.assertEqual(result.returncode, 0, result.stderr)
        calls = (self.base / "calls").read_text().splitlines()
        self.assertEqual(len(calls), 1)
        self.assertIn("--no-deps", calls[0])
        self.assertIn("--pull never", calls[0])
        self.assertTrue(calls[0].endswith(" g2rain-admin-shell g2rain-chat-shell"))

    def test_custom_mount_aborts_before_recreate(self):
        self.assertNotEqual(self.apply("custom").returncode, 0)
        self.assertFalse((self.base / "calls").exists())

    def test_failed_verification_restores_image_mounts(self):
        self.assertNotEqual(self.apply("mismatch").returncode, 0)
        first, restore = (self.base / "calls").read_text().splitlines()
        self.assertIn("portals.yaml", first)
        self.assertNotIn("portals.yaml", restore)
