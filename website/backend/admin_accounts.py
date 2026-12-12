"""Account moderation for event administrators."""

from contextlib import closing
from typing import Literal
import time

from fastapi import APIRouter, Depends, HTTPException, Query, Request
from pydantic import BaseModel, Field

from .accounts import LOCAL_ADMIN_EMAIL, can_apply, now_text
from .admin_access import admin_emails, lead_emails, require_admin
from .applications import clear_personal_details
from .storage import connect

router = APIRouter(prefix="/api/admin/accounts", dependencies=[Depends(require_admin)])
PAGE_SIZE = 30

ACCOUNT_QUERY = """
    SELECT u.id, u.name, u.email, u.email_verified, l.username, u.created_at,
           b.blocked_at, b.reason AS block_reason,
           CASE WHEN d.decision = 'approved' THEN r.status ELSE NULL END AS registration_status,
           CASE WHEN a.id IS NOT NULL THEN coalesce(d.decision, 'pending') ELSE NULL END AS application_decision,
           a.id AS application_id, a.essay_name, a.submitted_at, a.reviewed,
           CASE WHEN p.user_id IS NOT NULL OR a.given_name != '' THEN 1 ELSE 0 END AS has_personal_details,
           (SELECT count(*) FROM sessions s WHERE s.user_id = u.id AND s.expires_at > ?) AS active_sessions
    FROM users u
    LEFT JOIN account_logins l ON l.user_id = u.id
    LEFT JOIN account_blocks b ON b.user_id = u.id
    LEFT JOIN event_registrations r ON r.user_id = u.id
    LEFT JOIN applications a ON a.user_id = u.id
    LEFT JOIN application_drafts p ON p.user_id = u.id
    LEFT JOIN application_decisions d ON d.application_id = a.id
"""
AUDIT_QUERY = """
    SELECT l.target_id, l.actor_id, l.action, l.created_at, u.name AS actor_name
    FROM account_admin_log l
    LEFT JOIN users u ON u.id = l.actor_id
"""


def account_record(row, protected):
    return {**dict(row), "email": None if row["username"] else row["email"], "protected": row["email"] in protected}


def protected_emails(request: Request) -> set[str]:
    return admin_emails(request) | lead_emails() | {LOCAL_ADMIN_EMAIL}


@router.get("")
def list_accounts(
    request: Request,
    q: str = Query("", max_length=100),
    status: Literal["all", "active", "blocked", "unverified"] = "all",
    data: Literal["all", "has_application", "has_registration"] = "all",
    offset: int = Query(0, ge=0, le=2**31 - 1),
):
    filters = []
    params = [int(time.time())]
    for term in q.casefold().split()[:8]:
        filters.append("instr(casefold(u.name || ' ' || coalesce(l.username, u.email) || ' ' || coalesce(a.telegram, p.telegram, '')), ?) > 0")
        params.append(term)
    if status == "unverified":
        filters.append("u.email_verified = 0 AND l.username IS NULL")
    elif status == "active":
        filters.append("b.user_id IS NULL")
    elif status == "blocked":
        filters.append("b.user_id IS NOT NULL")
    if data == "has_application":
        filters.append("a.id IS NOT NULL")
    elif data == "has_registration":
        filters.append("r.status = 'confirmed' AND d.decision = 'approved'")
    where = " WHERE " + " AND ".join(filters) if filters else ""

    with closing(connect()) as db:
        db.create_function("casefold", 1, str.casefold)
        rows = db.execute(
            ACCOUNT_QUERY + where + " ORDER BY u.id DESC LIMIT ? OFFSET ?",
            (*params, PAGE_SIZE + 1, offset),
        ).fetchall()
        history = db.execute(AUDIT_QUERY + " ORDER BY l.id DESC LIMIT 20").fetchall()
    protected = protected_emails(request)
    return {
        "accounts": [account_record(row, protected) for row in rows[:PAGE_SIZE]],
        "hasMore": len(rows) > PAGE_SIZE,
        "history": [dict(row) for row in history],
    }


@router.get("/{user_id}")
def get_account(user_id: int, request: Request):
    with closing(connect()) as db:
        row = db.execute(ACCOUNT_QUERY + " WHERE u.id = ?", (int(time.time()), user_id)).fetchone()
        if row is None:
            raise HTTPException(404, "Аккаунт не найден.")
        history = db.execute(AUDIT_QUERY + " WHERE l.target_id = ? ORDER BY l.id DESC LIMIT 20", (user_id,)).fetchall()
    return {"account": account_record(row, protected_emails(request)), "history": [dict(item) for item in history]}


class AccountAction(BaseModel):
    action: Literal[
        "block", "unblock", "revoke_sessions", "clear_application", "clear_event_data",
        "cancel_registration", "restore_registration", "clear_personal_details", "delete_account",
    ]
    reason: str = Field(default="", max_length=240)
    confirmation: str = Field(default="", max_length=254)


def revoke_sessions(db, user_id):
    db.execute("DELETE FROM sessions WHERE user_id = ?", (user_id,))
    db.execute("DELETE FROM email_tokens WHERE user_id = ? AND used_at IS NULL", (user_id,))


def update_registration(db, user_id, action, now):
    if action == "cancel_registration":
        return db.execute(
            "UPDATE event_registrations SET status = 'cancelled', cancelled_at = ? "
            "WHERE user_id = ? AND status != 'cancelled'", (now, user_id),
        ).rowcount
    db.execute("DELETE FROM application_drafts WHERE user_id = ?", (user_id,))
    return db.execute(
        "INSERT INTO event_registrations (user_id, status, created_at, confirmed_at) "
        "VALUES (?, 'confirmed', ?, ?) ON CONFLICT(user_id) DO UPDATE SET "
        "status = 'confirmed', confirmed_at = excluded.confirmed_at, cancelled_at = NULL "
        "WHERE event_registrations.status != 'confirmed'",
        (user_id, now, now),
    ).rowcount


@router.post("/{user_id}/actions")
def moderate_account(user_id: int, body: AccountAction, request: Request, actor=Depends(require_admin)):
    action = body.action
    with closing(connect()) as db, db:
        db.execute("BEGIN IMMEDIATE")
        row = db.execute(ACCOUNT_QUERY + " WHERE u.id = ?", (int(time.time()), user_id)).fetchone()
        if row is None:
            raise HTTPException(404, "Аккаунт не найден.")
        if user_id == actor["id"] or row["email"] in protected_emails(request):
            raise HTTPException(403, "Этот аккаунт защищён от изменений через админку.")

        now = now_text()
        changed = True
        if action == "block":
            changed = db.execute(
                "INSERT INTO account_blocks (user_id, reason, blocked_at) VALUES (?, ?, ?) "
                "ON CONFLICT(user_id) DO NOTHING", (user_id, body.reason.strip(), now),
            ).rowcount
            if changed:
                revoke_sessions(db, user_id)
        elif action == "unblock":
            changed = db.execute("DELETE FROM account_blocks WHERE user_id = ?", (user_id,)).rowcount
        elif action == "revoke_sessions":
            revoke_sessions(db, user_id)
        elif action == "clear_personal_details":
            changed = clear_personal_details(db, user_id)
        elif action in {"clear_application", "clear_event_data"}:
            removed = db.execute("DELETE FROM applications WHERE user_id = ?", (user_id,)).rowcount
            if action == "clear_event_data" or removed:
                removed += db.execute("DELETE FROM event_registrations WHERE user_id = ?", (user_id,)).rowcount
                removed += db.execute("DELETE FROM application_drafts WHERE user_id = ?", (user_id,)).rowcount
            changed = removed > 0
        elif action in {"cancel_registration", "restore_registration"}:
            if row["application_decision"] != "approved":
                raise HTTPException(409, "Сначала нужно одобрить заявку во вкладке «Заявки».")
            if action == "restore_registration" and (not can_apply(row) or row["blocked_at"]):
                raise HTTPException(409, "Для восстановления участия аккаунт должен быть активен, а привязанная почта подтверждена.")
            changed = update_registration(db, user_id, action, now)
        elif action == "delete_account":
            if body.confirmation.strip().casefold() != (row["username"] or row["email"]):
                raise HTTPException(422, "Введи логин или почту аккаунта, чтобы подтвердить удаление.")
            db.execute("DELETE FROM users WHERE id = ?", (user_id,))

        if not changed:
            raise HTTPException(409, "Состояние уже изменилось. Обнови данные аккаунта.")
        db.execute(
            "INSERT INTO account_admin_log (target_id, actor_id, action, created_at) VALUES (?, ?, ?, ?)",
            (user_id, actor["id"], action, now),
        )
    return {"action": action}
