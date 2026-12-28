"""Release checks without root privileges, systemd access, credentials or Docker mutations."""
import hashlib
import io
import json
import os
from pathlib import Path
import shutil
import stat
import subprocess
import tempfile
import unittest
from unittest.mock import Mock, patch
import zipfile

import sync

FIXTURE = {"index.html": b"shell", "studio.html": b"studio", "assets/a.js": b"script"}
RUN = {"id": 123, "number": 3, "attempt": 1, "commit": "e" * 40}


def zip_bytes(contents):
    result = io.BytesIO()
    with zipfile.ZipFile(result, "w") as archive:
        for name, data in contents.items():
            archive.writestr(name, data)
    return result.getvalue()


def digest(blob):
    return hashlib.sha256(blob).hexdigest()


class ReleaseTest(unittest.TestCase):
    def setUp(self):
        where = tempfile.TemporaryDirectory()
        self.addCleanup(where.cleanup)
        self.root = Path(where.name)
        build = self.root / "demo/.build"
        build.mkdir(parents=True)
        paths = patch.multiple(sync, ROOT=self.root, BUILD=build, CURRENT=build / "console",
                               STATE=build / "ctyun-state.json")
        paths.start()
        self.addCleanup(paths.stop)
        env = patch.dict(os.environ, FULL_HOST="test.example", FULL_PORT="10443", FULL_BIND="0.0.0.0")
        env.start()
        self.addCleanup(env.stop)
        storage = patch.object(sync, "check_storage")
        self.disk = storage.start()
        self.addCleanup(storage.stop)
        auth = patch.object(sync, "probe_authorization")
        self.auth = auth.start()
        self.addCleanup(auth.stop)
        self.run_data = dict(id=123, run_number=3, run_attempt=1, head_sha=RUN["commit"],
                             event="workflow_dispatch", head_branch="main", status="completed",
                             conclusion="success", repository={"full_name": sync.REPO},
                             head_repository={"full_name": sync.REPO},
                             path=".github/workflows/ctyun.yml")
        self.zip = zip_bytes(FIXTURE)
        self.job = {"name": "publish-" + digest(self.zip), "head_sha": RUN["commit"],
                    "conclusion": "success"}

    def request(self, url):
        if "/workflows/ctyun.yml/runs?" in url:
            return json.dumps({"workflow_runs": [self.run_data]}).encode()
        if "/runs/123/attempts/1/jobs?" in url:
            return json.dumps({"jobs": [self.job]}).encode()
        self.assertEqual(url, f"https://github.com/{sync.REPO}/releases/download/ctyun-123-1/console.zip")
        return self.zip

    def test_only_approved_dispatch(self):
        with patch.object(sync, "download", side_effect=self.request):
            self.assertEqual(sync.latest(), RUN)
            for field, value in [("event", "pull_request"), ("head_branch", "dev"),
                                 ("path", ".github/workflows/second.yml"), ("id", "../"),
                                 ("head_repository", {"full_name": "other/repo"}),
                                 ("conclusion", "failure"), ("head_sha", "not-a-commit")]:
                with self.subTest(field=field), patch.dict(self.run_data, {field: value}):
                    with self.assertRaises(ValueError):
                        sync.latest()
        with patch.object(sync, "download", return_value=b'{"workflow_runs":[]}'):
            self.assertIsNone(sync.latest())

    def test_no_changed_assets_or_wrong_job(self):
        with patch.object(sync, "download", side_effect=self.request):
            for key, value in [("head_sha", "f" * 40), ("name", "publish"),
                               ("conclusion", "skipped")]:
                with patch.dict(self.job, {key: value}), self.assertRaises(ValueError):
                    sync.stage(RUN)
            self.zip += b'changed'
            with self.assertRaises(ValueError):
                sync.stage(RUN)
            self.assertFalse(sync.CURRENT.exists())
            self.assertFalse(list(sync.BUILD.iterdir()))

    def prepare_initial(self):
        (sync.ROOT / "initial.zip").write_bytes(self.zip)
        (sync.ROOT / "initial.sha256").write_text(digest(self.zip))
        (sync.ROOT / "installed-commit").write_text("a" * 40)

    def test_local_first_start_then_normal_release(self):
        state = {}
        self.prepare_initial()
        with patch.object(sync, "download", side_effect=self.request) as download, \
             patch.object(sync.subprocess, "run") as execute:
            execute.return_value = subprocess.CompletedProcess([], 0, b"studio")
            sync.sync(state)
            download.assert_not_called()
            self.assertEqual(execute.call_args_list[0].args[0][-1], "up-demo")
            self.assertEqual(state["active"]["number"], 0)
            self.assertEqual((sync.CURRENT / "studio.html").read_bytes(), b"studio")
            (self.root / ".g2rain-full").mkdir()
            (self.root / ".g2rain-full/.env").touch()
            sync.sync(state)
            self.assertEqual(execute.call_args_list[2].args[0][-1], "demo-apply")
            self.assertEqual(state["active"]["number"], RUN["number"])
            self.assertEqual(state["previous"]["number"], 0)
            self.auth.assert_called_once_with()

    def test_failed_initial_authorization_does_not_mark_release_active(self):
        self.prepare_initial()
        state = {}
        self.auth.side_effect = RuntimeError("IAM")
        with patch.object(sync.subprocess, "run", return_value=Mock(returncode=0, stdout=b"studio")):
            with self.assertRaisesRegex(RuntimeError, "IAM"):
                sync.sync(state)
        self.assertIn("failed", state)
        self.assertNotIn("active", state)

    def test_invalid_or_failed_local_start(self):
        state = {}
        self.prepare_initial()
        with patch.object(sync, "download") as download, patch.object(sync, "apply_version") as use:
            (sync.ROOT / "initial.zip").write_bytes(b"bad")
            with self.assertRaisesRegex(ValueError, "校验失败"):
                sync.sync(state)
            self.assertFalse(sync.CURRENT.exists())
            self.assertFalse(state)
            use.assert_not_called()
            self.prepare_initial()
            use.side_effect = [RuntimeError("pull"), None]
            with self.assertRaises(RuntimeError):
                sync.sync(state)
            sync.sync(state)
            self.assertEqual(use.call_count, 1)
            sync.sync(state, retry=True)
            self.assertEqual(use.call_count, 2)
            self.assertEqual(state["active"]["number"], 0)
            download.assert_not_called()

    def test_only_regular_static_files(self):
        link = zipfile.ZipInfo("assets/b.js")
        link.external_attr = (stat.S_IFLNK | 0o777) << 16
        for bad in ["../startup", "assets/../x.js", ".env", "/etc/profile", "assets/key.pem",
                    "full.sh", "assets/env.js.map", "assets/" + "a" * 200 + ".css", link]:
            with tempfile.TemporaryDirectory(dir=sync.BUILD) as tmp:
                data = zip_bytes({**FIXTURE, bad: b"bad"})
                with self.assertRaises(ValueError):
                    sync.unpack(data, digest(data), Path(tmp))
        with self.assertRaises(ValueError):
            sync.check_files([*FIXTURE, "index.html"])
        with self.assertRaises(ValueError):
            sync.check_files(["index.html", "assets/app.js"])

    def test_pack_excludes_host_files(self):
        for filename, content in FIXTURE.items():
            path = sync.CURRENT / filename
            path.parent.mkdir(exist_ok=True, parents=True)
            path.write_bytes(content)
        (sync.ROOT / ".env").write_bytes(b"sample only")
        sync.pack()
        with zipfile.ZipFile(sync.ROOT / "console.zip") as archive:
            self.assertEqual(set(archive.namelist()), set(FIXTURE))
        (sync.CURRENT / "assets/b.js").symlink_to(sync.ROOT / ".env")
        with self.assertRaises(ValueError):
            sync.pack()

    def test_initial_then_frontend_only_then_noop(self):
        state = {}
        with patch.object(sync, "download", side_effect=self.request), \
             patch.object(sync.subprocess, "run") as execute:
            execute.return_value = subprocess.CompletedProcess([], 0, b"studio")
            sync.sync(state)
            self.assertEqual(execute.call_args_list[0].args[0][-1], "up-demo")
            self.assertIn("::127.0.0.1:10443", execute.call_args_list[1].args[0])
            self.assertEqual((sync.CURRENT / "studio.html").read_bytes(), b"studio")
            self.assertEqual(json.loads(sync.STATE.read_text()), state)
            self.assertEqual(state["active"]["sha256"], digest(self.zip))
            execute.reset_mock()
            with self.assertRaises(ValueError):
                sync.sync(state)
            self.assertFalse(execute.called)
            (sync.ROOT / ".g2rain-full").mkdir()
            (sync.ROOT / ".g2rain-full/.env").touch()
            sync.sync(state)
            self.assertFalse(execute.called)
            with patch.dict(self.run_data, {"run_number": 4}):
                sync.sync(state)
            self.assertEqual(execute.call_args_list[0].args[0][-1], "demo-apply")
            self.assertEqual(state["previous"]["number"], 3)
            self.assertEqual(state["active"]["number"], 4)
            execute.reset_mock()
            sync.sync(state)
            self.assertFalse(execute.called)

    def test_update_failure_restores_only_ui_and_stops_restarts(self):
        state = {}
        (sync.ROOT / ".g2rain-full").mkdir()
        (sync.ROOT / ".g2rain-full/.env").touch()
        with patch.object(sync, "download", side_effect=self.request), \
             patch.object(sync.subprocess, "run") as execute, \
             patch.object(sync, "probe", side_effect=[None, RuntimeError("health"), None, None]):
            sync.sync(state)
            previous = sync.CURRENT.resolve()
            self.run_data["run_number"] = 4
            with self.assertRaisesRegex(RuntimeError, "health"):
                sync.sync(state)
            self.assertEqual(sync.CURRENT.resolve(), previous)
            self.assertEqual([c.args[0][-1] for c in execute.call_args_list],
                             ["up-demo", "demo-apply", "demo-apply"])
            self.assertIn("failed", state)
            sync.sync(state)
            self.assertEqual(execute.call_count, 3)
            sync.sync(state, retry=True)
            self.assertNotIn("failed", state)
            self.assertNotEqual(sync.CURRENT.resolve(), previous)

    def test_low_disk_stops_before_activation(self):
        self.disk.side_effect = ValueError("磁盘不足")
        with patch.object(sync, "download", side_effect=self.request), patch.object(sync, "stage") as stage:
            with self.assertRaisesRegex(ValueError, "磁盘不足"):
                sync.sync({})
            self.assertFalse(stage.called)
            self.assertFalse(sync.CURRENT.exists())
            self.assertFalse(sync.STATE.exists())

    def test_https_probe_requires_exact_content(self):
        sync.CURRENT.mkdir()
        (sync.CURRENT / "studio.html").write_bytes(b"complete page")
        reply = Mock(returncode=0, stdout=b"partial page")
        with patch.object(sync.subprocess, "run", return_value=reply), patch.object(sync.time, "sleep"):
            with self.assertRaises(RuntimeError):
                sync.probe()
            reply.stdout = b"complete page"
            sync.probe()

    def test_interruption_and_first_failure(self):
        state = {}
        with patch.object(sync, "download", side_effect=self.request), \
             patch.object(sync, "apply_version", side_effect=RuntimeError("failure")) as install:
            with self.assertRaises(RuntimeError):
                sync.sync(state)
            self.assertIn("failed", state)
            self.assertNotIn("active", state)
            sync.sync(state)
            self.assertEqual(install.call_count, 1)
            state["pending"] = state.pop("failed")
            with self.assertRaises(RuntimeError):
                sync.sync(state)
            sync.recover(state)
            self.assertEqual(install.call_count, 1)

    def test_full_sh_uses_demo_mounts_without_changing_any_docker_service(self):
        # Fake only the engine invocations and the password validator. A real
        # compose config check runs separately in scripts/check-compose.sh.
        source = Path(__file__).resolve().parents[2] / "full.sh"
        shutil.copyfile(source, self.root / "full.sh")
        (self.root / ".g2rain-full").mkdir()
        script = """
        docker() {
            echo "$*" >> calls
            if [[ "$*" == *' ps --status running '* ]]; then echo existing; fi
        }
        python3() { [[ "$*" == 'full/prepare.py --validate' ]]; }
        export -f docker python3
        bash ./full.sh "$1"
        """
        def run(cmd):
            return subprocess.run(["bash", "-c", script, "_", cmd], cwd=self.root,
                                  stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True)
        self.assertNotEqual(run("up-demo").returncode, 0)
        self.assertNotIn(" up ", (self.root / "calls").read_text())
        sync.CURRENT.mkdir()
        sync.unpack(self.zip, digest(self.zip), sync.CURRENT)
        (sync.BUILD / "portals").mkdir()
        for cmd in ("up-demo", "demo-apply"):
            (self.root / "calls").write_text("")
            result = run(cmd)
            self.assertEqual(result.returncode, 0, result.stderr)
            calls = (self.root / "calls").read_text().splitlines()
            updates = [c for c in calls if " up " in c]
            self.assertEqual(len(updates), 1)
            self.assertIn("-f demo/compose.yaml", updates[0])
            self.assertEqual("-f demo/portals.yaml" in updates[0], cmd == "up-demo")
            self.assertIn("--wait", updates[0])
            self.assertEqual("--no-deps" in updates[0], cmd == "demo-apply")
            if cmd == "demo-apply":
                self.assertTrue(updates[0].endswith(" g2rain-main-shell"))
                self.assertFalse(any(" run " in c or " exec " in c for c in calls))


class AuthorizationTest(unittest.TestCase):
    @patch.dict(os.environ, FULL_HOST="203.0.113.42", FULL_PORT="10443", FULL_BIND="10.0.0.7")
    @patch.object(sync.time, "sleep")
    @patch.object(sync.subprocess, "run")
    def test_requires_local_transaction_redirect(self, request, sleep):
        base = b"https://203.0.113.42:10443"
        for response in (b"500 ", b"200 ", b"302 https://other.example/auth/authorize?tid=test",
                         b"302 " + base + b"/auth/error?tid=test", b"302 " + base + b"/auth/authorize?tid="):
            request.return_value = Mock(returncode=0, stdout=response)
            with self.subTest(response=response), self.assertRaisesRegex(RuntimeError, "IAM"):
                sync.probe_authorization()
        request.reset_mock()
        request.side_effect = [Mock(returncode=22, stdout=b"500 "),
                               Mock(returncode=0, stdout=b"302 " + base + b"/auth/authorize?tid=test")]
        sync.probe_authorization()
        args = request.call_args.args[0]
        self.assertIn("::10.0.0.7:10443", args)
        self.assertIn("--cacert", args)
        self.assertNotIn("-L", args)
        self.assertIn("applicationCode=g2rain-main-shell", args[-1])
        self.assertIn("redirectUri=https%3A%2F%2F203.0.113.42%3A10443%2Fmain%2Fsso_callback", args[-1])
        self.assertNotEqual(args[-1], request.call_args_list[0].args[0][-1])
