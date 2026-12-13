"""Account, email confirmation and event registration API."""

import base64
import hashlib
import hmac
import os
import re
import secrets
import smtplib
import sqlite3
import ssl
import time
from datetime import datetime, timezone
from email.message import EmailMessage

from fastapi import APIRouter, HTTPException, Request, Response
from pydantic import BaseModel, Field

from .storage import connect, init_db


router = APIRouter(prefix="/api", tags=["accounts"])
SESSION_COOKIE = "solyanka_session"
LOCAL_ADMIN_EMAIL = "admin@localhost.test"
INTERNAL_EMAIL_SUFFIX = "@account.solyanka.invalid"
USERNAME_PATTERN = re.compile(r"[a-z0-9_]{3,24}", re.ASCII)
LOOPBACK_HOSTS = {"localhost", "127.0.0.1", "::1"}
SESSION_SECONDS = 7 * 24 * 60 * 60
EMAIL_PATTERN = re.compile(r"^[^\s@]+@[^\s@]+\.[^\s@]+$")
SCRYPT_N, SCRYPT_R, SCRYPT_P = 2**15, 8, 3


def now_text() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


def digest(value: str) -> str:
    return hashlib.sha256(value.encode("utf-8")).hexdigest()


def password_hash(password: str) -> str:
    salt = secrets.token_bytes(16)
    result = hashlib.scrypt(password.encode("utf-8"), salt=salt, n=SCRYPT_N, r=SCRYPT_R, p=SCRYPT_P, dklen=32, maxmem=64 * 1024 * 1024)
    return f"scrypt${SCRYPT_N}${SCRYPT_R}${SCRYPT_P}${base64.urlsafe_b64encode(salt).decode()}${base64.urlsafe_b64encode(result).decode()}"


def password_matches(password: str, stored: str) -> bool:
    try:
        algorithm, n, r, p, salt, expected = stored.split("$")
        if algorithm != "scrypt":
            return False
        result = hashlib.scrypt(password.encode("utf-8"), salt=base64.urlsafe_b64decode(salt), n=int(n), r=int(r), p=int(p), dklen=32, maxmem=64 * 1024 * 1024)
        return hmac.compare_digest(result, base64.urlsafe_b64decode(expected))
    except (ValueError, TypeError):
        return False


DUMMY_PASSWORD_HASH = password_hash("dummy password for equal timing")


def normalized_email(value: str) -> str:
    email = value.strip().casefold()
    if len(email) > 254 or not EMAIL_PATTERN.fullmatch(email):
        raise HTTPException(422, "Введите корректный адрес почты")
    return email


def normalized_name(value: str) -> str:
    name = " ".join(value.split())
    if not 2 <= len(name) <= 80:
        raise HTTPException(422, "Имя должно содержать от 2 до 80 символов")
    return name


def check_origin(request: Request) -> None:
    origin = request.headers.get("origin")
    expected = os.getenv("SOLYANKA_PUBLIC_URL", f"{request.url.scheme}://{request.headers.get('host', '')}").rstrip("/")
    allowed = {expected}
    if is_development():
        allowed.update({"http://127.0.0.1:3000", "http://localhost:3000"})
    if not origin or origin not in allowed:
        raise HTTPException(403, "Запрос должен быть отправлен с этого сайта")


def rate_limit(key: str, limit: int, window: int) -> None:
    current = int(time.time())
    with connect() as db:
        db.execute("BEGIN IMMEDIATE")
        db.execute("DELETE FROM rate_limits WHERE window_start < ?", (current - 24 * 3600,))
        row = db.execute("SELECT window_start, attempts FROM rate_limits WHERE key = ?", (key,)).fetchone()
        if row is None or row["window_start"] + window <= current:
            db.execute("INSERT INTO rate_limits(key, window_start, attempts) VALUES (?, ?, 1) ON CONFLICT(key) DO UPDATE SET window_start = excluded.window_start, attempts = 1", (key, current))
            return
        if row["attempts"] >= limit:
            raise HTTPException(429, "Слишком много попыток. Попробуйте позже")
        db.execute("UPDATE rate_limits SET attempts = attempts + 1 WHERE key = ?", (key,))


def limit_request(request: Request, action: str, limit: int, window: int, email: str | None = None) -> None:
    ip = request.client.host if request.client else "unknown"
    rate_limit(f"{action}:ip:{digest(ip)}", limit, window)
    if email:
        rate_limit(f"{action}:email:{digest(email)}", max(3, limit // 2), window)


def is_development() -> bool:
    return os.getenv("SOLYANKA_ENV") == "development"


def local_admin_available(request: Request) -> bool:
    return (
        is_development()
        and not os.getenv("SOLYANKA_PUBLIC_URL")
        and request.url.hostname in LOOPBACK_HOSTS
        and request.client is not None
        and request.client.host in LOOPBACK_HOSTS
    )


def mail_ready() -> None:
    if not is_development() and (not os.getenv("SOLYANKA_SMTP_HOST") or not os.getenv("SOLYANKA_SMTP_FROM") or not os.getenv("SOLYANKA_PUBLIC_URL", "").startswith("https://") or (os.getenv("SOLYANKA_SMTP_USER") and not os.getenv("SOLYANKA_SMTP_PASSWORD"))):
        raise HTTPException(503, "Регистрация временно недоступна")


def link_for(request: Request, purpose: str, token: str) -> str:
    base = os.getenv("SOLYANKA_PUBLIC_URL", request.headers.get("origin", "")).rstrip("/")
    path = "verify" if purpose == "verify" else "reset-password"
    return f"{base}/{path}#token={token}"


def deliver_email(address: str, purpose: str, link: str) -> str | None:
    if is_development():
        return link
    message = EmailMessage()
    message["From"] = os.environ["SOLYANKA_SMTP_FROM"]
    message["To"] = address
    message["Subject"] = "Подтверждение почты — Ночь Солянки" if purpose == "verify" else "Восстановление пароля — Ночь Солянки"
    message.set_content(("Подтвердите почту для регистрации на Ночь Солянки: " if purpose == "verify" else "Создайте новый пароль: ") + link + "\n\nЕсли вы не запрашивали это письмо, проигнорируйте его.\n")
    host = os.environ["SOLYANKA_SMTP_HOST"]
    port = int(os.getenv("SOLYANKA_SMTP_PORT", "587"))
    try:
        if port == 465:
            with smtplib.SMTP_SSL(host, port, context=ssl.create_default_context(), timeout=10) as smtp:
                if os.getenv("SOLYANKA_SMTP_USER"):
                    smtp.login(os.environ["SOLYANKA_SMTP_USER"], os.environ["SOLYANKA_SMTP_PASSWORD"])
                smtp.send_message(message)
        else:
            with smtplib.SMTP(host, port, timeout=10) as smtp:
                smtp.starttls(context=ssl.create_default_context())
                if os.getenv("SOLYANKA_SMTP_USER"):
                    smtp.login(os.environ["SOLYANKA_SMTP_USER"], os.environ["SOLYANKA_SMTP_PASSWORD"])
                smtp.send_message(message)
    except (OSError, smtplib.SMTPException):
        raise HTTPException(503, "Письмо пока не удалось отправить. Попробуйте повторить позже") from None
    return None


def issue_email_token(db: sqlite3.Connection, user_id: int, purpose: str) -> str:
    raw = secrets.token_urlsafe(32)
    db.execute("DELETE FROM email_tokens WHERE user_id = ? AND purpose = ? AND used_at IS NULL", (user_id, purpose))
    require_active_account(db, user_id)
    db.execute("INSERT INTO email_tokens(token_hash, user_id, purpose, expires_at, created_at) VALUES (?, ?, ?, ?, ?)", (digest(raw), user_id, purpose, int(time.time()) + (24 * 3600 if purpose == "verify" else 3600), now_text()))
    return raw


def create_session(db: sqlite3.Connection, response: Response, user_id: int) -> None:
    raw = secrets.token_urlsafe(32)
    current = int(time.time())
    db.execute("DELETE FROM sessions WHERE expires_at <= ?", (current,))
    require_active_account(db, user_id)
    db.execute("INSERT INTO sessions(token_hash, user_id, csrf_token, expires_at, created_at) VALUES (?, ?, ?, ?, ?)", (digest(raw), user_id, secrets.token_urlsafe(32), current + SESSION_SECONDS, now_text()))
    response.set_cookie(SESSION_COOKIE, raw, max_age=SESSION_SECONDS, path="/", httponly=True, secure=not is_development(), samesite="lax")


def require_active_account(db: sqlite3.Connection, user_id: int) -> None:
    row = db.execute(
        "SELECT b.user_id AS blocked FROM users u LEFT JOIN account_blocks b ON b.user_id = u.id WHERE u.id = ?",
        (user_id,),
    ).fetchone()
    if row is None:
        raise HTTPException(401, "Войдите в аккаунт")
    if row["blocked"] is not None:
        raise HTTPException(403, "Аккаунт заблокирован. Обратитесь к организаторам.")


def current_user(request: Request) -> sqlite3.Row:
    token = request.cookies.get(SESSION_COOKIE)
    if not token:
        raise HTTPException(401, "Войдите в аккаунт")
    with connect() as db:
        row = db.execute(
            "SELECT u.id, u.name, u.email, u.email_verified, s.csrf_token, l.username FROM sessions s "
            "JOIN users u ON u.id = s.user_id LEFT JOIN account_blocks b ON b.user_id = u.id "
            "LEFT JOIN account_logins l ON l.user_id = u.id "
            "WHERE s.token_hash = ? AND s.expires_at > ? AND b.user_id IS NULL",
            (digest(token), int(time.time())),
        ).fetchone()
    if row is None or (row["email"] == LOCAL_ADMIN_EMAIL and not local_admin_available(request)):
        raise HTTPException(401, "Войдите в аккаунт")
    return row


def check_csrf(request: Request, user: sqlite3.Row) -> None:
    check_origin(request)
    token = request.headers.get("x-csrf-token", "")
    if not token or not hmac.compare_digest(token, user["csrf_token"]):
        raise HTTPException(403, "Обновите страницу и повторите действие")


def can_apply(user):
    return bool(user["username"] or user["email_verified"])


def account_payload(db: sqlite3.Connection, user: sqlite3.Row) -> dict:
    application = db.execute(
        "SELECT a.id, coalesce(d.decision, 'pending') AS decision, a.given_name = '' AS details_required FROM applications a "
        "LEFT JOIN application_decisions d ON d.application_id = a.id WHERE a.user_id = ?",
        (user["id"],),
    ).fetchone()
    registration = db.execute(
        "SELECT status, created_at, confirmed_at FROM event_registrations WHERE user_id = ?",
        (user["id"],),
    ).fetchone() if application and application["decision"] == "approved" else None
    ticket = None
    if registration and registration["status"] == "confirmed":
        row = db.execute(
            "SELECT quote, track, artist, consent_name FROM participant_tickets WHERE application_id = ?",
            (application["id"],),
        ).fetchone()
        ticket = {
            "id": application["id"],
            "started": row is not None,
            "song": {key: row[key] for key in ("quote", "track", "artist")} if row and row["quote"] else None,
            "consent": row["consent_name"] if row else None,
        }
    return {
        "user": {"name": user["name"], "email": None if user["username"] else user["email"],
                 "username": user["username"], "email_verified": bool(user["email_verified"])},
        "can_apply": can_apply(user),
        "ticket": ticket,
        "registration": dict(registration) if registration else None,
        "application_decision": application["decision"] if application else None,
        "application_details_required": bool(application and application["details_required"]),
        "csrf_token": user["csrf_token"],
    }


class RegisterBody(BaseModel):
    name: str = Field(min_length=2, max_length=80)
    email: str = Field(min_length=3, max_length=254)
    password: str = Field(min_length=12, max_length=128)


class UsernameRegistration(BaseModel):
    name: str = Field(min_length=2, max_length=80)
    username: str = Field(min_length=3, max_length=24)
    password: str = Field(min_length=12, max_length=128)


class LoginBody(BaseModel):
    email: str = Field(min_length=1, max_length=254)
    password: str = Field(max_length=128)


class EmailBody(BaseModel):
    email: str


class TokenBody(BaseModel):
    token: str = Field(min_length=30, max_length=200)


class ResetBody(TokenBody):
    password: str = Field(min_length=12, max_length=128)


@router.post("/auth/register", status_code=201)
def register(body: RegisterBody, request: Request, response: Response):
    check_origin(request)
    mail_ready()
    email = normalized_email(body.email)
    if email == LOCAL_ADMIN_EMAIL or email.endswith(INTERNAL_EMAIL_SUFFIX):
        raise HTTPException(422, "Этот адрес зарезервирован.")
    name = normalized_name(body.name)
    limit_request(request, "signup", 10, 3600, email)
    with connect() as db:
        if db.execute("SELECT 1 FROM users WHERE email = ?", (email,)).fetchone():
            raise HTTPException(409, "На эту почту уже создан аккаунт")
        password = password_hash(body.password)
        try:
            cursor = db.execute("INSERT INTO users(name, email, password_hash, created_at) VALUES (?, ?, ?, ?)", (name, email, password, now_text()))
        except sqlite3.IntegrityError:
            raise HTTPException(409, "На эту почту уже создан аккаунт") from None
        user_id = cursor.lastrowid
        token = issue_email_token(db, user_id, "verify")
        create_session(db, response, user_id)
    try:
        debug_link = deliver_email(email, "verify", link_for(request, "verify", token))
        return {"message": "Проверьте почту и подтвердите адрес", "debug_link": debug_link}
    except HTTPException:
        return {"message": "Аккаунт создан, но письмо пока не отправлено. Войдите в кабинет и запросите его повторно", "debug_link": None}


@router.post("/auth/register-username", status_code=201)
def register_username(body: UsernameRegistration, request: Request, response: Response):
    check_origin(request)
    username = body.username.strip().lower()
    if not USERNAME_PATTERN.fullmatch(username) or username in {"admin", "administrator"}:
        raise HTTPException(422, "Выбери логин из 3–24 латинских букв, цифр или знаков подчёркивания.")
    name = normalized_name(body.name)
    limit_request(request, "signup", 10, 3600, username)
    password = password_hash(body.password)
    internal_email = secrets.token_hex(16) + INTERNAL_EMAIL_SUFFIX
    with connect() as db:
        cursor = db.execute(
            "INSERT INTO users(name, email, password_hash, created_at) VALUES (?, ?, ?, ?)",
            (name, internal_email, password, now_text()),
        )
        user_id = cursor.lastrowid
        try:
            db.execute("INSERT INTO account_logins (user_id, username) VALUES (?, ?)", (user_id, username))
        except sqlite3.IntegrityError:
            raise HTTPException(409, "Этот логин уже занят.") from None
        create_session(db, response, user_id)
    return {"message": "Аккаунт создан."}


@router.post("/auth/login")
def login(body: LoginBody, request: Request, response: Response):
    check_origin(request)
    identity = body.email.strip().casefold()
    if identity == "admin":
        identity = LOCAL_ADMIN_EMAIL
    if identity.endswith(INTERNAL_EMAIL_SUFFIX) or (identity == LOCAL_ADMIN_EMAIL and not local_admin_available(request)):
        raise HTTPException(401, "Неверный логин или пароль")
    limit_request(request, "login", 30, 600, identity)
    with connect() as db:
        if "@" in identity:
            user = db.execute("SELECT id, password_hash FROM users WHERE email = ?", (identity,)).fetchone()
        else:
            user = db.execute(
                "SELECT u.id, u.password_hash FROM account_logins l JOIN users u ON u.id = l.user_id WHERE l.username = ?",
                (identity,),
            ).fetchone()
        if not password_matches(body.password, user["password_hash"] if user else DUMMY_PASSWORD_HASH) or not user:
            raise HTTPException(401, "Неверный логин или пароль")
        create_session(db, response, user["id"])
    return {"message": "Вход выполнен"}


def admin_emails(request: Request) -> set[str]:
    allowed = {
        email.strip().casefold()
        for email in os.getenv("SOLYANKA_ADMIN_EMAILS", "").split(",")
        if email.strip()
    }
    if local_admin_available(request):
        allowed.add(LOCAL_ADMIN_EMAIL)
    return allowed


def lead_emails():
    return {email.strip().casefold() for email in os.getenv("SOLYANKA_LEAD_EMAILS", "").split(",") if email.strip()}


@router.get("/auth/me")
def me(request: Request):
    user = current_user(request)
    with connect() as db:
        account = account_payload(db, user)
    role = "participant"
    if user["email_verified"]:
        if user["email"] in admin_emails(request):
            role = "admin"
        elif user["email"] in lead_emails():
            role = "lead"
    return {**account, "role": role}


@router.post("/auth/logout")
def logout(request: Request, response: Response):
    user = current_user(request)
    check_csrf(request, user)
    with connect() as db:
        db.execute("DELETE FROM sessions WHERE token_hash = ?", (digest(request.cookies[SESSION_COOKIE]),))
    response.delete_cookie(SESSION_COOKIE, path="/")
    return {"message": "Вы вышли из аккаунта"}


@router.post("/auth/resend-verification")
def resend_verification(request: Request):
    user = current_user(request)
    check_csrf(request, user)
    mail_ready()
    if user["username"]:
        raise HTTPException(409, "К аккаунту не привязана почта.")
    if user["email_verified"]:
        raise HTTPException(409, "Почта уже подтверждена")
    limit_request(request, "resend", 5, 3600, user["email"])
    with connect() as db:
        token = issue_email_token(db, user["id"], "verify")
    debug_link = deliver_email(user["email"], "verify", link_for(request, "verify", token))
    return {"message": "Новое письмо отправлено", "debug_link": debug_link}


@router.post("/auth/verify")
def verify_email(body: TokenBody, request: Request):
    check_origin(request)
    with connect() as db:
        db.execute("BEGIN IMMEDIATE")
        token = db.execute("SELECT user_id FROM email_tokens WHERE token_hash = ? AND purpose = 'verify' AND used_at IS NULL AND expires_at > ?", (digest(body.token), int(time.time()))).fetchone()
        if not token:
            raise HTTPException(400, "Ссылка недействительна или устарела")
        db.execute("UPDATE email_tokens SET used_at = ? WHERE token_hash = ?", (now_text(), digest(body.token)))
        db.execute("UPDATE users SET email_verified = 1 WHERE id = ?", (token["user_id"],))
    return {"message": "Почта подтверждена. Теперь вы можете отправить заявку на Ночь Солянки."}


@router.post("/auth/forgot-password")
def forgot_password(body: EmailBody, request: Request):
    check_origin(request)
    mail_ready()
    email = normalized_email(body.email)
    limit_request(request, "forgot", 10, 3600, email)
    with connect() as db:
        db.execute("BEGIN IMMEDIATE")
        user = db.execute(
            "SELECT u.id FROM users u LEFT JOIN account_blocks b ON b.user_id = u.id "
            "WHERE u.email = ? AND b.user_id IS NULL", (email,),
        ).fetchone()
        token = issue_email_token(db, user["id"], "reset") if user and email != LOCAL_ADMIN_EMAIL and not email.endswith(INTERNAL_EMAIL_SUFFIX) else None
    debug_link = deliver_email(email, "reset", link_for(request, "reset", token)) if token else None
    return {"message": "Если аккаунт существует, письмо для восстановления отправлено", "debug_link": debug_link}


@router.post("/auth/reset-password")
def reset_password(body: ResetBody, request: Request):
    check_origin(request)
    with connect() as db:
        db.execute("BEGIN IMMEDIATE")
        token = db.execute("SELECT user_id FROM email_tokens WHERE token_hash = ? AND purpose = 'reset' AND used_at IS NULL AND expires_at > ?", (digest(body.token), int(time.time()))).fetchone()
        if not token:
            raise HTTPException(400, "Ссылка недействительна или устарела")
        db.execute("UPDATE email_tokens SET used_at = ? WHERE token_hash = ?", (now_text(), digest(body.token)))
        db.execute("UPDATE users SET password_hash = ? WHERE id = ?", (password_hash(body.password), token["user_id"]))
        db.execute("DELETE FROM sessions WHERE user_id = ?", (token["user_id"],))
    return {"message": "Пароль изменён. Войдите с новым паролем"}


@router.post("/registration")
def event_register(request: Request):
    user = current_user(request)
    check_csrf(request, user)
    if not can_apply(user):
        raise HTTPException(403, "Сначала подтвердите почту")
    with connect() as db:
        db.execute("BEGIN IMMEDIATE")
        require_active_account(db, user["id"])
        account = account_payload(db, user)
        if account["application_decision"] != "approved":
            raise HTTPException(403, "В список участников добавляют после одобрения заявки.")
        if not account["registration"] or account["registration"]["status"] != "confirmed":
            raise HTTPException(409, "Чтобы восстановить участие, обратитесь к организаторам.")
    return {"message": "Вы уже в списке участников Ночи Солянки."}


@router.delete("/registration")
def event_cancel(request: Request):
    user = current_user(request)
    check_csrf(request, user)
    with connect() as db:
        db.execute("BEGIN IMMEDIATE")
        require_active_account(db, user["id"])
        changed = db.execute(
            "UPDATE event_registrations SET status = 'cancelled', cancelled_at = ? WHERE user_id = ? "
            "AND status = 'confirmed' AND EXISTS (SELECT 1 FROM applications a "
            "JOIN application_decisions d ON d.application_id = a.id WHERE a.user_id = ? AND d.decision = 'approved')",
            (now_text(), user["id"], user["id"]),
        )
        if not changed.rowcount:
            raise HTTPException(409, "Вы не в списке участников.")
    return {"message": "Участие отменено."}
