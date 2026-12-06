"""End-to-end account flow against FastAPI with a temporary SQLite database."""

import http.cookiejar
import json
import os
import socket
import subprocess
import tempfile
import time
import unittest
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]


class RegistrationFlowTest(unittest.TestCase):
    def setUp(self):
        self.temporary = tempfile.TemporaryDirectory()
        with socket.socket() as sock:
            sock.bind(("127.0.0.1", 0))
            port = sock.getsockname()[1]
        self.base = f"http://127.0.0.1:{port}"
        environment = os.environ.copy()
        environment.update({"SOLYANKA_ENV": "development", "SOLYANKA_DB_PATH": str(Path(self.temporary.name) / "accounts.sqlite3")})
        self.server = subprocess.Popen([str(ROOT / ".venv/bin/python"), "-m", "uvicorn", "server:app", "--host", "127.0.0.1", "--port", str(port)], cwd=ROOT, env=environment, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        self.opener = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(http.cookiejar.CookieJar()))
        for _ in range(60):
            try:
                urllib.request.urlopen(self.base + "/api/schedule", timeout=0.2)
                break
            except (OSError, urllib.error.URLError):
                time.sleep(0.1)
        else:
            self.fail("FastAPI did not start")

    def tearDown(self):
        self.server.terminate()
        try:
            self.server.wait(timeout=3)
        except subprocess.TimeoutExpired:
            self.server.kill()
        self.temporary.cleanup()

    def call(self, path, method="GET", body=None, headers=None):
        request = urllib.request.Request(
            self.base + path,
            data=None if body is None else json.dumps(body).encode(),
            headers={**({"Origin": self.base, "Content-Type": "application/json"} if method != "GET" else {}), **(headers or {})},
            method=method,
        )
        try:
            response = self.opener.open(request, timeout=10)
            with response:
                return response.status, json.load(response), response.headers
        except urllib.error.HTTPError as error:
            with error:
                return error.code, json.load(error), error.headers

    def test_account_and_event_registration(self):
        self.assertEqual(self.call("/api/auth/me")[0], 401)
        status, created, headers = self.call("/api/auth/register", "POST", {"name": "Тестовый Участник", "email": "check@example.com", "password": "correct horse battery staple"})
        self.assertEqual(status, 201)
        self.assertIn("HttpOnly", headers["Set-Cookie"])
        self.assertIn("SameSite=lax", headers["Set-Cookie"])
        token = urllib.parse.parse_qs(urllib.parse.urlsplit(created["debug_link"]).fragment)["token"][0]
        status, account, _ = self.call("/api/auth/me")
        self.assertEqual(status, 200)
        self.assertEqual(account["registration"]["status"], "pending_email")
        csrf = account["csrf_token"]
        self.assertEqual(self.call("/api/registration", "POST", headers={"X-CSRF-Token": csrf})[0], 403)
        self.assertEqual(self.call("/api/auth/verify", "POST", {"token": token}, {"Origin": "http://wrong.example"})[0], 403)
        self.assertEqual(self.call("/api/auth/verify", "POST", {"token": token})[0], 200)
        self.assertEqual(self.call("/api/auth/verify", "POST", {"token": token})[0], 400)
        self.assertEqual(self.call("/api/auth/me")[1]["registration"]["status"], "confirmed")
        self.assertEqual(self.call("/api/registration", "DELETE")[0], 403)
        self.assertEqual(self.call("/api/registration", "DELETE", headers={"X-CSRF-Token": csrf})[0], 200)
        self.assertEqual(self.call("/api/auth/me")[1]["registration"]["status"], "cancelled")
        self.assertEqual(self.call("/api/registration", "POST", headers={"X-CSRF-Token": csrf})[0], 200)
        self.assertEqual(self.call("/api/auth/register", "POST", {"name": "Ещё один", "email": "check@example.com", "password": "correct horse battery staple"})[0], 409)
        status, recovery, _ = self.call("/api/auth/forgot-password", "POST", {"email": "check@example.com"})
        self.assertEqual(status, 200)
        reset_token = urllib.parse.parse_qs(urllib.parse.urlsplit(recovery["debug_link"]).fragment)["token"][0]
        self.assertEqual(self.call("/api/auth/reset-password", "POST", {"token": reset_token, "password": "a new long password 2027"})[0], 200)
        self.assertEqual(self.call("/api/auth/me")[0], 401)
        self.assertEqual(self.call("/api/auth/login", "POST", {"email": "check@example.com", "password": "correct horse battery staple"})[0], 401)
        self.assertEqual(self.call("/api/auth/login", "POST", {"email": "check@example.com", "password": "a new long password 2027"})[0], 200)
        csrf = self.call("/api/auth/me")[1]["csrf_token"]
        self.assertEqual(self.call("/api/auth/logout", "POST", headers={"X-CSRF-Token": csrf})[0], 200)
        self.assertEqual(self.call("/api/auth/me")[0], 401)


if __name__ == "__main__":
    unittest.main()
