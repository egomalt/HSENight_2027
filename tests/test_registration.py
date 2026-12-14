"""End-to-end account flow against Axum with a temporary PostgreSQL database."""

from concurrent.futures import ThreadPoolExecutor
import http.cookiejar
import json
import os
import socket
import subprocess
import uuid
import time
import unittest
from datetime import datetime
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]


class RegistrationFlowTest(unittest.TestCase):
    def setUp(self):
        db = 'night_test_' + uuid.uuid4().hex
        subprocess.run(['createdb', db], check=True)
        self.addCleanup(subprocess.run, ['dropdb', '--force', db], check=True)
        with socket.socket() as sock:
            sock.bind(("127.0.0.1", 0))
            port = sock.getsockname()[1]
        self.base = f"http://127.0.0.1:{port}"
        environment = os.environ.copy()
        environment.update({
            "SOLYANKA_ENV": "development",
            "DATABASE_URL": f"postgresql://localhost/{db}?" + environment["DATABASE_URL"].split("?", 1)[1],
            "BIND": f"127.0.0.1:{port}",
            "SOLYANKA_ADMIN_EMAILS": "manager@example.com",
            "SOLYANKA_LEAD_EMAILS": "lead@example.com",
        })
        environment.pop("SOLYANKA_PUBLIC_URL", None)
        self.server = subprocess.Popen([str(ROOT / "backend/target/debug/solyanka")], cwd=ROOT, env=environment)
        self.addCleanup(self.tearDownServer)
        self.opener = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(http.cookiejar.CookieJar()))
        for _ in range(60):
            try:
                urllib.request.urlopen(self.base + "/api/schedule", timeout=0.2)
                break
            except (OSError, urllib.error.URLError):
                time.sleep(0.1)
        else:
            self.fail("Rust server did not start")

    def tearDownServer(self):
        self.server.terminate()
        try:
            self.server.wait(timeout=3)
        except subprocess.TimeoutExpired:
            self.server.kill()
            self.server.wait()

    def call(self, path, method="GET", body=None, headers=None, *, opener=None):
        request = urllib.request.Request(
            self.base + path,
            data=body if isinstance(body, bytes) else None if body is None else json.dumps(body).encode(),
            headers={**({"Origin": self.base, "Content-Type": "application/json"} if method != "GET" else {}), **(headers or {})},
            method=method,
        )
        try:
            response = (opener or self.opener).open(request, timeout=10)
            with response:
                return response.status, json.load(response), response.headers
        except urllib.error.HTTPError as error:
            with error:
                return error.code, json.load(error), error.headers

    def test_auth_origin_and_resend_limits(self):
        path = "/api/auth/register"
        data = {"email": "new@example.com", "name": "Участник", "password": "sample password"}
        self.assertEqual(self.call(path, "POST", data, {"Origin": "https://example.org"})[0], 403)
        self.assertEqual(self.call(path, "POST", data)[0], 201)
        csrf = {"X-CSRF-Token": self.call("/api/auth/me")[1]["csrf_token"]}
        for expected in [200, 200, 200, 429]:
            self.assertEqual(self.call("/api/auth/resend-verification", "POST", headers=csrf)[0], expected)
        self.assertEqual(self.call("/api/auth/logout", "POST", headers=csrf)[0], 200)
        self.assertEqual(self.call("/api/auth/me")[0], 401)

    def test_activity_capacity_is_private(self):
        path = "/api/admin/schedule"
        self.assertEqual(self.call(path)[0], 401)
        self.signup("visitor@example.com", "Посетитель")
        self.assertEqual(self.call(path)[0], 403)

        organizer = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(http.cookiejar.CookieJar()))
        csrf = self.signup("lead@example.com", "Главный организатор", organizer)
        initial = self.call(path, opener=organizer)[1]
        self.assertTrue(all(event["capacity"] is None for event in initial["events"]))
        data = {"revision": initial["revision"], "events": [
            {"title": "Лекция", "capacity": 24},
            {"title": "Настолки"},
        ]}
        self.assertEqual(self.call(path, "PUT", data, opener=organizer)[0], 403)
        for capacity in (-1, 1.5, True, 2**53):
            data["events"][0]["capacity"] = capacity
            self.assertEqual(self.call(path, "PUT", data, csrf, opener=organizer)[0], 422)
        data["events"][0]["capacity"] = 24
        self.assertEqual(self.call(path, "PUT", data, csrf, opener=organizer)[0], 200)

        saved = self.call(path, opener=organizer)[1]
        self.assertEqual([event["capacity"] for event in saved["events"]], [24, None])
        public = self.call("/api/schedule")[1]["events"]
        self.assertEqual([event["title"] for event in public], ["Лекция", "Настолки"])
        self.assertTrue(all("capacity" not in event for event in public))

        saved["events"][0]["capacity"] = None
        saved["events"][1]["capacity"] = 0
        self.assertEqual(self.call(path, "PUT", saved, csrf, opener=organizer)[0], 200)
        saved = self.call(path, opener=organizer)[1]
        self.assertEqual([event["capacity"] for event in saved["events"]], [None, 0])

    def test_room_visibility_and_publication_revision(self):
        csrf = self.signup("lead@example.com", "Организатор", self.opener)
        path = "/api/admin/schedule"
        payload = {
            "revision": 0,
            "events": [{"title": "Служебное событие", "location": "каб. 104"}],
            "roomSettings": {"104": {"label": "Кабинет", "access": "staff"}},
        }
        code, saved, _ = self.call(path, "PUT", payload, csrf)
        self.assertEqual(code, 200)
        self.assertEqual(self.call("/api/schedule")[1]["events"], [])
        self.assertEqual(self.call(path, "PUT", payload, csrf)[0], 409)
        saved["roomSettings"]["104"]["access"] = "open"
        self.assertEqual(self.call(path, "PUT", saved, csrf)[0], 200)
        self.assertEqual(self.call("/api/schedule")[1]["events"][0]["room"], "каб. 104")

    def test_activity_booking_admission_and_conflicts(self):
        cookies = lambda: urllib.request.build_opener(urllib.request.HTTPCookieProcessor(http.cookiejar.CookieJar()))
        organizer = cookies()
        first, second = cookies(), cookies()
        admin_csrf = self.signup("lead@example.com", "Организатор", organizer)
        payload = {"name": "Первый участник", "username": "Night_One", "password": "correct horse battery staple"}
        self.assertEqual(self.call("/api/auth/register-username", "POST", payload, opener=first)[0], 201)
        code, state, _ = self.call("/api/auth/me", opener=first)
        self.assertEqual(code, 200)
        self.assertTrue(state["can_apply"])
        self.assertIsNone(state["user"]["email"])
        self.assertFalse(state["user"]["email_verified"])
        self.assertEqual(state["user"]["username"], "night_one")
        self.assertEqual(self.call("/api/auth/register-username", "POST", {**payload, "username": "night_one"})[0], 409)
        self.assertEqual(self.call("/api/auth/register-username", "POST", {**payload, "username": "admin"})[0], 422)
        self.assertEqual(self.call("/api/auth/logout", "POST", headers={"X-CSRF-Token": state["csrf_token"]}, opener=first)[0], 200)
        self.assertEqual(self.call("/api/auth/login", "POST", {"email": "nIgHt_OnE", "password": payload["password"]}, opener=first)[0], 200)
        first_csrf = {"X-CSRF-Token": self.call("/api/auth/me", opener=first)[1]["csrf_token"]}
        second_csrf = self.signup("second@example.com", "Второй участник", second)
        signup = "/api/activities"
        schedule = "/api/admin/schedule"

        self.assertEqual(self.call(signup)[0], 401)
        self.assertEqual(self.call(signup, opener=first)[0], 403)

        def approve(participant, csrf):
            self.assertEqual(self.call("/api/application/details", "PUT", {
                "givenName": "Анна", "familyName": "Иванова", "patronymic": "Ивановна", "telegram": "@pupil",
            }, csrf, opener=participant)[0], 200)
            self.assertEqual(self.call("/api/application", "POST", b"Essay", {
                **csrf, "Content-Type": "application/octet-stream",
                "X-Application-Details": urllib.parse.quote(json.dumps({"filename": "test.txt"})),
            }, opener=participant)[0], 201)
            items = self.call("/api/admin/applications?decision=pending", opener=organizer)[1]["applications"]
            self.assertEqual(len(items), 1)
            decision = "/api/admin/applications/" + items[0]["id"] + "/decision"
            self.assertEqual(self.call(decision, "PATCH", {"decision": "approved"}, admin_csrf, opener=organizer)[0], 200)

        approve(first, first_csrf)
        approve(second, second_csrf)
        if time.time() >= datetime.fromisoformat("2027-02-20T23:30:00+03:00").timestamp():
            # The fixed February 2027 programme is in the past.
            return
        data = {"revision": 0, "events": [
            {"title": "Поздняя лекция", "start": "2027-02-20T23:30", "end": "2027-02-21T00:30", "capacity": 2},
            {"title": "Кино", "start": "2027-02-21T00:00", "end": "2027-02-21T01:00", "capacity": 3},
            {"title": "Музыка", "start": "2027-02-21T00:30", "end": "2027-02-21T01:30", "capacity": 4},
            {"title": "Общий зал", "start": "2027-02-20T23:00", "end": "2027-02-21T01:30"},
        ]}
        status, saved, _ = self.call(schedule, "PUT", data, admin_csrf, opener=organizer)
        self.assertEqual(status, 200)
        listed = self.call(signup, opener=first)[1]["activities"]
        self.assertEqual([event["title"] for event in listed], ["Поздняя лекция", "Кино", "Музыка"])
        lecture, film, music = [signup + "/" + event["id"] for event in listed]

        def book(event, seat, user=first, csrf=first_csrf):
            return self.call(event + "/booking", "PUT", {"seat": seat}, csrf, opener=user)[0]

        self.assertEqual(self.call(lecture + "/booking", "PUT", {"seat": 1}, opener=first)[0], 403)
        self.assertEqual(book(lecture, 3), 422)
        with ThreadPoolExecutor(max_workers=2) as pool:
            race = [pool.submit(book, lecture, 1, user, csrf) for user, csrf in ((first, first_csrf), (second, second_csrf))]
            self.assertEqual(sorted(task.result() for task in race), [200, 409])
        for user, csrf in ((first, first_csrf), (second, second_csrf)):
            self.assertEqual(self.call(lecture + "/booking", "DELETE", headers=csrf, opener=user)[0], 200)
        self.assertEqual(book(lecture, 1), 200)
        self.assertEqual(book(film, 1), 409)
        self.assertEqual(book(music, 1), 200)
        self.assertEqual(book(lecture, 1, second, second_csrf), 409)
        self.assertEqual(book(lecture, 2, second, second_csrf), 200)
        self.assertEqual(self.call(lecture + "/seats", opener=first)[1], {"capacity": 2, "occupied": [1, 2], "seat": 1})
        self.assertEqual(self.call(lecture + "/booking", "DELETE", headers=first_csrf, opener=first)[0], 200)

        saved["events"][0]["capacity"] = 1
        for item in saved["events"]:
            item["start"] = item["start"][:16]
            item["end"] = item["end"][:16]
        self.assertEqual(self.call(schedule, "PUT", saved, admin_csrf, opener=organizer)[0], 409)
        self.assertEqual(self.call("/api/registration", "DELETE", headers=second_csrf, opener=second)[0], 200)
        self.assertEqual(self.call(signup, opener=second)[0], 403)
        self.assertEqual(self.call(lecture + "/seats", opener=first)[1]["occupied"], [])
        self.assertEqual(book(lecture, 2), 200)
        self.assertEqual(book(lecture, 1), 200)
        self.assertEqual(self.call(lecture + "/seats", opener=first)[1]["occupied"], [1])

    def test_account_and_event_registration(self):
        self.assertEqual(self.call("/api/auth/me")[0], 401)
        status, created, headers = self.call("/api/auth/register", "POST", {"name": "Тестовый Участник", "email": "check@example.com", "password": "correct horse battery staple"})
        self.assertEqual(status, 201)
        self.assertIn("HttpOnly", headers["Set-Cookie"])
        self.assertIn("SameSite=lax", headers["Set-Cookie"])
        token = urllib.parse.parse_qs(urllib.parse.urlsplit(created["debug_link"]).fragment)["token"][0]
        status, account, _ = self.call("/api/auth/me")
        self.assertEqual(status, 200)
        self.assertIsNone(account["registration"])
        csrf = account["csrf_token"]
        self.assertEqual(self.call("/api/registration", "POST", headers={"X-CSRF-Token": csrf})[0], 403)
        self.assertEqual(self.call("/api/auth/verify", "POST", {"token": token}, {"Origin": "http://wrong.example"})[0], 403)
        self.assertEqual(self.call("/api/auth/verify", "POST", {"token": token})[0], 200)
        self.assertEqual(self.call("/api/auth/verify", "POST", {"token": token})[0], 400)
        self.assertIsNone(self.call("/api/auth/me")[1]["registration"])
        self.assertEqual(self.call("/api/registration", "DELETE")[0], 403)
        self.assertEqual(self.call("/api/registration", "DELETE", headers={"X-CSRF-Token": csrf})[0], 409)
        self.assertEqual(self.call("/api/registration", "POST", headers={"X-CSRF-Token": csrf})[0], 403)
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


    def signup(self, email, name, opener=None):
        code, response, _ = self.call(
            "/api/auth/register", "POST", {"name": name, "email": email, "password": "correct horse battery staple"}, opener=opener,
        )
        self.assertEqual(code, 201)
        token = urllib.parse.parse_qs(urllib.parse.urlsplit(response["debug_link"]).fragment)["token"][0]
        self.assertEqual(self.call("/api/auth/verify", "POST", {"token": token}, opener=opener)[0], 200)
        return {"X-CSRF-Token": self.call("/api/auth/me", opener=opener)[1]["csrf_token"]}


    def test_review_queue(self):
        manager = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(http.cookiejar.CookieJar()))
        csrf = self.signup("lead@example.com", "Главорг", manager)
        base = "/api/admin/applications"

        def admin(path="", method="GET", body=None):
            return self.call(base + path, method, body, csrf, opener=manager)[:2]

        for i in range(2):
            pupil = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(http.cookiejar.CookieJar()))
            headers = self.signup(f"pupil{i}@example.com", "Автор", pupil)
            details = {"givenName": "Анна", "familyName": "Иванова", "patronymic": "Ивановна", "telegram": "@pupil"}
            self.assertEqual(self.call("/api/application/details", "PUT", details, headers, opener=pupil)[0], 200)
            headers.update({"Content-Type": "application/octet-stream",
                            "X-Application-Details": urllib.parse.quote(json.dumps({"filename": "test.txt"}))})
            self.assertEqual(self.call("/api/application", "POST", b"Essay", headers, opener=pupil)[0], 201)

        queue = admin("?decision=pending")[1]
        self.assertEqual(queue["counts"]["unrated"], 2)
        batch = []
        for row, priority in zip(queue["applications"], [4, 1]):
            remaining = 2 - len(batch)
            path = "/" + row["id"]
            body = dict(priority=priority, favorite=True, recheck=False, revision="", submitted_at=row["submitted_at"])
            self.assertEqual(admin(path + "/assessment", "PUT", body)[0], 409)
            self.assertEqual(admin(path, "PATCH", {"reviewed": True})[0], 200)
            self.assertEqual(len(admin("?stage=unrated")[1]["applications"]), remaining)
            self.assertEqual(admin(path + "/assessment", "PUT", dict(body, priority=5))[0], 422)
            code, saved = admin(path + "/assessment", "PUT", body)
            self.assertEqual(code, 200)
            batch.append(dict(id=row["id"], revision=saved["revision"], submitted_at=row["submitted_at"]))
        ranked = admin("?stage=ranked&favorite=true")[1]
        self.assertEqual([r["priority"] for r in ranked["applications"]], [1, 4])
        self.assertEqual(ranked["counts"]["1"], 1)
        self.assertEqual(admin("/approve", "POST", batch + batch)[0], 422)
        body.update(recheck=True, revision=batch[-1]["revision"])
        saved = admin(path + "/assessment", "PUT", body)[1]
        self.assertEqual(admin("/approve", "POST", batch)[0], 409)
        body.update(revision=saved["revision"], recheck=False)
        batch[-1]["revision"] = saved["revision"]
        self.assertEqual(admin("/approve", "POST", batch)[0], 409)
        self.assertEqual(admin("?decision=approved")[1]["counts"]["all"], 0)
        self.assertEqual(admin("?recheck=true")[1]["counts"]["all"], 1)
        batch[-1]["revision"] = admin(path + "/assessment", "PUT", body)[1]["revision"]
        self.assertEqual(admin("/approve", "POST", batch), (200, {"approved": 2}))
        self.assertEqual(admin("?decision=approved")[1]["counts"]["all"], 2)
        self.assertEqual(admin("/approve", "POST", batch)[0], 409)

    def test_ticket_progress_and_consent(self):
        manager = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(http.cookiejar.CookieJar()))
        chief = self.signup("lead@example.com", "Организатор", manager)
        csrf = self.signup("ticket@example.com", "Участник")
        details = {"givenName": "Анна", "familyName": "Иванова", "patronymic": "Ивановна", "telegram": "@pupil"}
        self.assertEqual(self.call("/api/application/details", "PUT", details, csrf)[0], 200)
        headers = {**csrf, "Content-Type": "application/octet-stream",
                   "X-Application-Details": urllib.parse.quote(json.dumps({"filename": "test.txt"}))}
        self.assertEqual(self.call("/api/application", "POST", b"Essay", headers)[0], 201)
        aid = self.call("/api/admin/applications", opener=manager)[1]["applications"][0]["id"]
        review = "/api/admin/applications/" + aid
        path = "/api/ticket/" + aid
        start = path + "/start"

        def current():
            return self.call("/api/auth/me")[1]["ticket"]

        self.assertIsNone(current())
        self.assertEqual(self.call(start, "POST", headers=csrf)[0], 403)
        self.assertEqual(self.call(review + "/decision", "PATCH", {"decision": "approved"}, chief, opener=manager)[0], 200)
        self.assertFalse(current()["started"])
        self.assertEqual(self.call(start, "POST")[0], 403)
        self.assertEqual(self.call(start, "POST", headers=chief, opener=manager)[0], 403)
        self.assertEqual(self.call(start, "POST", headers=csrf)[0], 200)
        self.assertTrue(current()["started"])
        self.assertIsNone(current()["song"])
        song = {"quote": "Ночь", "artist": "Автор", "track": "Название"}
        self.assertEqual(self.call(path, "PUT", dict(song, track=" "), csrf)[0], 422)
        self.assertEqual(self.call(path, "PUT", song, csrf)[0], 200)
        self.assertEqual(self.call(start, "POST", headers=csrf)[0], 200)
        self.assertEqual(current()["song"], song)
        file_headers = {**csrf, "X-File-Name": "signed.pdf", "Content-Type": "application/pdf"}
        consent = path + "/consent"
        self.assertEqual(self.call(consent, "PUT", b"invalid", file_headers)[0], 400)
        self.assertEqual(self.call(consent, "PUT", b"%PDF-1.7", file_headers)[0], 200)
        self.assertEqual(current()["consent"], "signed.pdf")
        self.assertEqual(self.call(review + "/consent")[0], 403)
        with manager.open(self.base + review + "/consent") as response:
            self.assertEqual(response.read(), b"%PDF-1.7")
        self.assertEqual(self.call(consent, "DELETE", headers=csrf)[0], 200)
        self.assertIsNone(current()["consent"])
        self.assertEqual(self.call("/api/registration", "DELETE", headers=csrf)[0], 200)
        self.assertIsNone(current())
        self.assertEqual(self.call(path, "PUT", song, csrf)[0], 403)

    def test_account_moderation(self):
        manager = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(http.cookiejar.CookieJar()))
        password = "correct horse battery staple"

        user_email = "participant@example.com"
        manager_headers = self.signup("manager@example.com", "Организатор", manager)
        user_headers = self.signup(user_email, "Тестовый Участник")
        personal_details = {
            "givenName": "Имя", "familyName": "Фамилия", "patronymic": "Отчество", "telegram": "@pupil",
        }
        details_path = "/api/application/details"
        upload_headers = {
            **user_headers,
            "Content-Type": "application/octet-stream",
            "X-Application-Details": urllib.parse.quote(json.dumps({"filename": "essay.txt"})),
        }
        self.assertEqual(self.call(details_path, "PUT", personal_details, user_headers)[0], 200)
        draft = self.call("/api/application")[1]
        self.assertEqual(draft["details"]["telegram"], "@pupil")
        self.assertIsNone(draft["application"])
        self.assertEqual(self.call(details_path, "DELETE", headers=user_headers)[0], 200)
        self.assertIsNone(self.call("/api/application")[1]["details"])
        self.assertEqual(self.call("/api/application", "POST", b"Essay content", upload_headers)[0], 409)
        self.assertEqual(self.call(details_path, "PUT", personal_details, user_headers)[0], 200)
        status, _, _ = self.call("/api/application", "POST", b"Essay content", upload_headers)
        self.assertEqual(status, 201)
        base = "/api/admin/accounts"
        self.assertEqual(self.call(base)[0], 403)
        accounts = self.call(base, opener=manager)[1]["accounts"]
        user = next(account for account in accounts if account["email"] == user_email)
        admin = next(account for account in accounts if account["email"] == "manager@example.com")
        self.assertTrue(admin["protected"])
        self.assertEqual(self.call(base + "?q=%40pupil&data=has_application", opener=manager)[1]["accounts"], [user])
        endpoint = f'{base}/{user["id"]}'

        def moderate(action, **fields):
            return self.call(endpoint + "/actions", "POST", {"action": action, **fields}, manager_headers, opener=manager)[0]

        review = f'/api/admin/applications/{user["application_id"]}'

        def decide(decision):
            return self.call(review + "/decision", "PATCH", {"decision": decision}, manager_headers, opener=manager)[0]

        self.assertEqual(moderate("restore_registration"), 409)
        self.assertEqual(self.call("/api/auth/me")[1]["application_decision"], "pending")
        self.assertEqual(self.call(review, "PATCH", {"reviewed": True}, manager_headers, opener=manager)[0], 200)
        self.assertIsNone(self.call("/api/auth/me")[1]["registration"])
        self.assertEqual(self.call(review + "/decision", "PATCH", {"decision": "approved"}, user_headers)[0], 403)
        self.assertEqual(decide("approved"), 200)
        self.assertEqual(self.call("/api/auth/me")[1]["registration"]["status"], "confirmed")
        self.assertEqual(self.call(base + "?data=has_registration", opener=manager)[1]["accounts"][0]["id"], user["id"])
        self.assertEqual(moderate("clear_personal_details"), 200)
        cleared = self.call("/api/application")[1]["application"]
        self.assertEqual(cleared["given_name"], "")
        self.assertEqual(cleared["essay_name"], "essay.txt")
        self.assertTrue(cleared["details_required"])
        self.assertIsNone(self.call("/api/auth/me")[1]["registration"])
        self.assertEqual(decide("approved"), 409)
        with manager.open(self.base + review + "/essay", timeout=10) as response:
            self.assertEqual(response.read(), b"Essay content")
        self.assertEqual(self.call(details_path, "PUT", personal_details, user_headers)[0], 200)
        self.assertEqual(self.call("/api/application")[1]["application"]["decision"], "pending")
        self.assertEqual(decide("approved"), 200)
        self.assertEqual(decide("rejected"), 200)
        self.assertEqual(self.call("/api/application")[1]["application"]["decision"], "rejected")
        self.assertIsNone(self.call("/api/auth/me")[1]["registration"])
        self.assertEqual(self.call(base + "?data=has_registration", opener=manager)[1]["accounts"], [])
        self.assertEqual(decide("pending"), 200)
        self.assertEqual(self.call("/api/application")[1]["application"]["decision"], "pending")
        self.assertEqual(decide("approved"), 200)

        self.assertEqual(self.call(endpoint + "/actions", "POST", {"action": "block"}, opener=manager)[0], 403)
        self.assertEqual(self.call(f'{base}/{admin["id"]}/actions', "POST", {"action": "block"}, manager_headers, opener=manager)[0], 403)
        self.assertEqual(moderate("block", reason="Тест блокировки"), 200)
        self.assertEqual(self.call("/api/auth/me")[0], 401)
        login = {"email": user_email, "password": password}
        self.assertEqual(self.call("/api/auth/login", "POST", login)[0], 403)
        blocked = self.call(base + "?status=blocked", opener=manager)[1]["accounts"]
        self.assertEqual([item["id"] for item in blocked], [user["id"]])
        self.assertEqual(blocked[0]["application_id"], user["application_id"])
        self.assertEqual(moderate("unblock"), 200)
        self.assertEqual(self.call("/api/auth/login", "POST", login)[0], 200)
        self.assertEqual(moderate("cancel_registration"), 200)
        self.assertEqual(self.call("/api/auth/me")[1]["registration"]["status"], "cancelled")
        self.assertEqual(self.call("/api/application")[1], {"application": None, "details": None})
        self.assertEqual(moderate("restore_registration"), 200)
        self.assertEqual(moderate("cancel_registration"), 200)
        csrf = {"X-CSRF-Token": self.call("/api/auth/me")[1]["csrf_token"]}
        self.assertEqual(self.call(details_path, "PUT", personal_details, csrf)[0], 200)
        status, replacement, _ = self.call("/api/application", "POST", b"Replacement essay", {**upload_headers, **csrf})
        self.assertEqual(status, 201)
        self.assertEqual(replacement["application"]["decision"], "pending")
        self.assertIsNone(self.call("/api/auth/me")[1]["registration"])
        self.assertEqual(moderate("restore_registration"), 409)
        self.assertEqual(moderate("revoke_sessions"), 200)
        self.assertEqual(self.call("/api/auth/me")[0], 401)
        self.assertEqual(moderate("clear_application"), 200)
        self.assertEqual(self.call(f'/api/admin/applications/{user["application_id"]}/essay', opener=manager)[0], 404)
        self.assertEqual(moderate("clear_event_data"), 409)
        self.assertIsNone(self.call(endpoint, opener=manager)[1]["account"]["registration_status"])
        self.assertEqual(moderate("delete_account", confirmation="wrong@example.com"), 422)
        self.assertEqual(moderate("delete_account", confirmation=user_email), 200)
        self.assertEqual(self.call(endpoint, opener=manager)[0], 404)
        self.assertEqual(self.call(base, opener=manager)[1]["history"][0]["action"], "delete_account")

    def test_lead_roster_and_admission(self):
        team = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(http.cookiejar.CookieJar()))
        chief = self.signup("lead@example.com", "Главорг", team)
        pupil = self.signup("student@example.com", "Автор")
        people = "/api/admin/people"

        def lead(path, method="GET", body=None):
            code, result, _ = self.call(path, method, body, chief, opener=team)
            return code, result

        def roster(query=""):
            return lead(people + query)[1]

        def current(query=""):
            return roster(query)["people"][0]

        def act(person, action):
            return lead(f'{people}/{person["id"]}/actions', "POST", {"revision": person["revision"], "action": action})[0]

        self.assertEqual(lead("/api/admin/workspace"), (200, {"manage_accounts": False}))
        self.assertEqual(lead("/api/admin/schedule")[0], 200)
        self.assertEqual(lead("/api/admin/accounts")[0], 403)
        self.assertEqual(self.call(people)[0], 403)
        self.assertEqual(self.call(people, "POST", {}, opener=team)[0], 403)
        member = {"name": "Ася", "team_role": "volunteer", "contact": "@asya", "assignment": "У входа"}
        self.assertEqual(lead(people, "POST", {**member, "team_role": ""})[0], 422)
        self.assertEqual(lead(people, "POST", member)[0], 201)
        volunteer = current("?role=volunteer")
        self.assertEqual(act(volunteer, "arrive"), 200)
        self.assertEqual(act(volunteer, "undo_arrival"), 409)
        self.assertEqual(roster("?presence=arrived")["arrived"], 1)
        self.assertEqual(roster("?presence=expected")["people"], [])

        personal = {"givenName": "Анна", "familyName": "Иванова", "patronymic": "Ивановна", "telegram": "@pupil"}
        self.assertEqual(self.call("/api/application/details", "PUT", personal, pupil)[0], 200)
        self.assertEqual(self.call("/api/application", "POST", b"My essay", {**pupil, "Content-Type": "application/octet-stream",
                         "X-Application-Details": urllib.parse.quote(json.dumps({"filename": "test.txt"}))})[0], 201)
        review = "/api/admin/applications/" + lead("/api/admin/applications?decision=pending")[1]["applications"][0]["id"]
        self.assertEqual(lead(review)[1]["email"], "student@example.com")
        self.assertEqual(roster("?role=participant")["people"], [])
        self.assertEqual(lead(review + "/decision", "PATCH", {"decision": "approved", "previous": "pending"})[0], 200)
        self.assertEqual(lead(review + "/decision", "PATCH", {"decision": "rejected", "previous": "pending"})[0], 409)
        self.assertEqual(roster()["total"], 2)

        volunteer = current("?role=volunteer")
        edit = {**member, "account_email": "student@example.com", "revision": volunteer["revision"]}
        self.assertEqual(lead(f'{people}/{volunteer["id"]}', "PUT", edit)[0], 200)
        person = current("?role=participant")
        self.assertEqual(roster()["total"], 1)
        self.assertEqual(person["team_role"], "volunteer")
        self.assertEqual(roster()["arrived"], 1)
        self.assertEqual(act(person, "cancel"), 200)
        self.assertEqual(roster()["total"], 1)
        self.assertEqual(roster("?role=participant")["people"], [])
        self.assertEqual(act(current("?presence=cancelled"), "restore"), 200)
        self.assertEqual(act(current(), "remove_team"), 200)
        self.assertEqual(current()["name"], "Иванова Анна Ивановна")
        self.assertEqual(act(current(), "cancel"), 200)
        self.assertEqual(roster()["total"], 0)
        self.assertEqual(act(current("?presence=cancelled"), "arrive"), 409)
        self.assertEqual(act(current("?presence=cancelled"), "restore"), 200)
        self.assertEqual(roster()["arrived"], 0)
        self.assertEqual(self.call("/api/application/details", "DELETE", headers=pupil)[0], 200)
        self.assertEqual(roster()["people"], [])
        self.assertEqual(len(lead("/api/admin/applications?decision=incomplete")[1]["applications"]), 1)
        self.assertEqual(lead(review + "/decision", "PATCH", {"decision": "approved"})[0], 409)
        self.assertEqual(lead(people, "POST", member)[0], 201)
        self.assertEqual(act(current(), "remove_team"), 200)
        self.assertEqual(roster()["total"], 0)


if __name__ == "__main__":
    unittest.main()
