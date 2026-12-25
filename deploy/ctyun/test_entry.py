"""Verify safe handling of the host's existing HTTP sites without changing nginx."""
from pathlib import Path
import subprocess
import tempfile
import unittest
from unittest.mock import call, patch

import nginx_entry as entry

IP = "203.0.113.17"
SITE = b"""# configuration file /etc/nginx/sites-enabled/default:
server {
    # IP vhost
    listen 80 default_server;
    listen [::]:80 default_server;
    location / { return 200 "original"; }
}
"""


class EntryTest(unittest.TestCase):
    def test_only_two_exact_locations(self):
        target, lines = entry.redirects(IP, "10443")
        self.assertEqual(target, "https://203.0.113.17:10443/main/home")
        self.assertEqual(lines.decode().splitlines(), [
            f"    location = {path} {{ return 302 {target}; }}"
            for path in ("/g2rain", "/g2rain/")])
        self.assertEqual(entry.redirects(IP, 443)[0], "https://203.0.113.17/main/home")
        for host, port in [("$host", 10443), ("10.1.2.3;", 443), (IP, 80), (IP, 65536)]:
            with self.subTest(host=host, port=port), self.assertRaises(ValueError):
                entry.redirects(host, port)

    def test_only_unambiguous_listener(self):
        self.assertEqual(entry.candidate(SITE), (Path("/etc/nginx/sites-enabled/default"),
                                                 b"    listen 80 default_server;"))
        for dump in [SITE + SITE, SITE + b"location /g2rain/ {}", SITE.replace(b"80 ", b"81 "),
                     SITE.replace(b"80 default_server;", b"10.0.0.1:80;"),
                     SITE.replace(b"server {", b"stream {"),
                     SITE.replace(b"/etc/nginx/", b"/tmp/")]:
            with self.subTest(dump=dump):
                self.assertIsNone(entry.candidate(dump))

    def test_apply_and_rollback(self):
        target, lines = entry.redirects(IP, "10443")
        for failure in ("syntax", "reload", "probe", None):
            with self.subTest(failure=failure), tempfile.TemporaryDirectory() as tmp, \
                    patch.object(entry, "ROOT", Path(tmp)), patch.object(entry, "checked") as checked, \
                    patch.object(entry, "verify") as verify:
                path = Path(tmp) / "site.conf"
                path.write_bytes(SITE)
                original_mode = path.stat().st_mode
                changed = SITE.replace(b"    location /", lines + b"    location /")
                if failure:
                    error = subprocess.CalledProcessError(1, "test")
                    if failure == "probe":
                        verify.side_effect = error
                    else:
                        checked.side_effect = ([None] if failure == "reload" else []) + [error, None, None]
                    with self.assertRaises(subprocess.CalledProcessError):
                        entry.apply(path, SITE, changed, IP, target)
                else:
                    entry.apply(path, SITE, changed, IP, target)
                    verify.assert_called_once_with(IP, target)
                self.assertEqual((Path(tmp) / "nginx-site.before").read_bytes(), SITE)
                self.assertEqual(path.read_bytes(), SITE if failure else changed)
                self.assertEqual(path.stat().st_mode, original_mode)
                self.assertEqual(checked.call_args_list[-2:],
                                 [call("nginx", "-t"), call("systemctl", "reload", "nginx")])
                with self.assertRaises(FileExistsError):
                    entry.apply(path, SITE, changed, IP, target)
