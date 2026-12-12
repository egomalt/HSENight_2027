"""Collect applications and let administrators review their essays."""

import json
import re
import sqlite3
from contextlib import closing
from pathlib import PurePath
from typing import Literal
from urllib.parse import quote, unquote
from uuid import UUID, uuid4

from fastapi import APIRouter, Depends, HTTPException, Query, Request, Response
from pydantic import BaseModel, StrictBool

from .accounts import can_apply, check_csrf, current_user, now_text, require_active_account
from .admin_access import require_lead
from .storage import connect

router = APIRouter(prefix="/api")
admin = APIRouter(prefix="/admin", dependencies=[Depends(require_lead)])
MAX_ESSAY = 10 * 1024 * 1024
DETAIL_COLUMNS = "given_name, family_name, patronymic, telegram, essay_name, submitted_at"
PERSONAL_COLUMNS = "given_name, family_name, patronymic, telegram"


def own_application(db, user_id):
    row = db.execute(
        f"SELECT {DETAIL_COLUMNS}, coalesce(d.decision, 'pending') AS decision, r.status AS participation, "
        "a.given_name = '' AS details_required "
        "FROM applications a LEFT JOIN application_decisions d ON d.application_id = a.id "
        "LEFT JOIN event_registrations r ON r.user_id = a.user_id AND d.decision = 'approved' "
        "WHERE a.user_id = ?", (user_id,),
    ).fetchone()
    return dict(row) if row else None


@router.get("/application")
def get_application(user=Depends(current_user)):
    with closing(connect()) as db:
        return application_state(db, user["id"])


def application_state(db, user_id):
    draft = db.execute(
        f"SELECT {PERSONAL_COLUMNS} FROM application_drafts WHERE user_id = ?", (user_id,),
    ).fetchone()
    application = own_application(db, user_id)
    if application and application["participation"] == "cancelled":
        application = None
    return {"application": application, "details": dict(draft) if draft else None}


class PersonalDetails(BaseModel):
    givenName: str
    familyName: str
    patronymic: str
    telegram: str

    def normalized(self):
        names = [name.strip() for name in (self.givenName, self.familyName, self.patronymic)]
        telegram = self.telegram.strip()
        if any(not name or len(name) > 100 for name in names) or not re.fullmatch(r"@?[A-Za-z0-9_]{1,32}", telegram):
            raise HTTPException(400, "Проверь ФИО и юзернейм Telegram.")
        return (*names, "@" + telegram.removeprefix("@"))


def verify_applicant(request, user):
    check_csrf(request, user)
    if not can_apply(user):
        raise HTTPException(403, "Подтверди почту перед сохранением данных заявки.")


@router.put("/application/details")
def save_personal_details(body: PersonalDetails, request: Request, user=Depends(current_user)):
    verify_applicant(request, user)
    user_id = user["id"]
    values = body.normalized()
    with closing(connect()) as db, db:
        db.execute("BEGIN IMMEDIATE")
        require_active_account(db, user_id)
        application = application_state(db, user_id)["application"]
        if application:
            if application["given_name"]:
                raise HTTPException(409, "Сначала сбрось данные, чтобы изменить отправленную заявку.")
            db.execute(
                "UPDATE applications SET given_name = ?, family_name = ?, patronymic = ?, telegram = ?, "
                "submitted_at = ? WHERE user_id = ?", (*values, now_text(), user_id),
            )
        else:
            db.execute(
                f"INSERT INTO application_drafts (user_id, {PERSONAL_COLUMNS}) VALUES (?, ?, ?, ?, ?) "
                "ON CONFLICT(user_id) DO UPDATE SET given_name = excluded.given_name, family_name = excluded.family_name, "
                "patronymic = excluded.patronymic, telegram = excluded.telegram", (user_id, *values),
            )
        return application_state(db, user_id)


def clear_personal_details(db, user_id):
    draft = db.execute("DELETE FROM application_drafts WHERE user_id = ?", (user_id,)).rowcount
    application = db.execute(
        "UPDATE applications SET given_name = '', family_name = '', patronymic = '', telegram = '', reviewed = 0 "
        "WHERE user_id = ? AND given_name != ''", (user_id,),
    ).rowcount
    if application:
        db.execute(
            "DELETE FROM application_decisions WHERE application_id IN (SELECT id FROM applications WHERE user_id = ?)",
            (user_id,),
        )
        db.execute("DELETE FROM event_registrations WHERE user_id = ?", (user_id,))
    return bool(draft or application)


@router.delete("/application/details")
def reset_personal_details(request: Request, user=Depends(current_user)):
    check_csrf(request, user)
    with closing(connect()) as db, db:
        db.execute("BEGIN IMMEDIATE")
        require_active_account(db, user["id"])
        application = own_application(db, user["id"])
        if application and application["participation"] == "cancelled":
            db.execute("DELETE FROM application_drafts WHERE user_id = ?", (user["id"],))
        else:
            clear_personal_details(db, user["id"])
        return application_state(db, user["id"])


def submission_filename(request):
    try:
        raw = request.headers.get("x-application-details", "")
        if len(raw) > 16000:
            raise ValueError
        metadata = json.loads(unquote(raw))
        filename = re.sub(r"[\x00-\x1f\x7f/\\]", "_", metadata["filename"])[-200:]
    except (ValueError, KeyError, TypeError, AttributeError):
        raise HTTPException(400, "Проверь данные заявки.") from None
    if PurePath(filename).suffix.lower() not in {".pdf", ".docx", ".txt"}:
        raise HTTPException(400, "Выбери PDF, DOCX или TXT.")
    return filename


@router.post("/application", status_code=201)
async def submit_application(request: Request, user=Depends(current_user)):
    check_csrf(request, user)
    if not can_apply(user):
        raise HTTPException(403, "Подтверди почту перед отправкой заявки.")
    filename = submission_filename(request)
    essay = bytearray()
    async for chunk in request.stream():
        if len(essay) + len(chunk) > MAX_ESSAY:
            raise HTTPException(413, "Размер эссе не должен превышать 10 МБ.")
        essay.extend(chunk)
    if not essay:
        raise HTTPException(400, "Выбери непустой файл эссе.")

    with closing(connect()) as db, db:
        db.execute("BEGIN IMMEDIATE")
        require_active_account(db, user["id"])
        saved = application_state(db, user["id"])
        if saved["application"]:
            raise HTTPException(409, "Эссе уже отправлено.")
        if not saved["details"]:
            raise HTTPException(409, "Сначала сохрани данные о себе.")
        # Keep the previous decision restorable until the replacement is ready.
        if db.execute("DELETE FROM event_registrations WHERE user_id = ? AND status = 'cancelled'",
                      (user["id"],)).rowcount:
            db.execute("DELETE FROM applications WHERE user_id = ?", (user["id"],))
        try:
            db.execute(
                "INSERT INTO applications (id, user_id, given_name, family_name, patronymic, telegram, "
                "essay_name, essay, submitted_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
                (str(uuid4()), user["id"], *saved["details"].values(), filename, essay, now_text()),
            )
        except sqlite3.IntegrityError:
            raise HTTPException(409, "Ты уже отправил заявку.") from None
        db.execute("DELETE FROM application_drafts WHERE user_id = ?", (user["id"],))
        return application_state(db, user["id"])


REVIEW_QUERY = f"""
    SELECT a.id, {DETAIL_COLUMNS}, reviewed, coalesce(d.decision, 'pending') AS decision,
           a.given_name = '' AS details_required, u.name AS account_name, CASE WHEN l.username IS NULL THEN u.email END AS email, l.username, u.id AS user_id,
           CASE WHEN d.decision = 'approved' THEN r.status END AS participation
    FROM applications a JOIN users u ON u.id = a.user_id
    LEFT JOIN account_logins l ON l.user_id = u.id
    LEFT JOIN application_decisions d ON d.application_id = a.id
    LEFT JOIN event_registrations r ON r.user_id = u.id
"""


@admin.get("/applications")
def list_applications(
    offset: int = Query(0, ge=0, le=2**31 - 1),
    unreviewed: bool = False,
    q: str = Query("", max_length=100),
    decision: Literal["all", "pending", "approved", "rejected", "incomplete"] = "all",
):
    words = q.casefold().split()[:8]
    filters = ["(? = 0 OR reviewed = 0)"]
    params = [unreviewed]
    if decision == "incomplete":
        filters.append("a.given_name = ''")
    elif decision != "all":
        filters.append("a.given_name != '' AND coalesce(d.decision, 'pending') = ?")
        params.append(decision)
    for _ in words:
        filters.append("instr(casefold(family_name || ' ' || given_name || ' ' || patronymic || ' ' || telegram || ' ' || coalesce(l.username, u.email) || ' ' || u.name), ?) > 0")
    with closing(connect()) as db:
        db.create_function("casefold", 1, str.casefold)
        rows = db.execute(
            REVIEW_QUERY + " WHERE " + " AND ".join(filters) + " ORDER BY submitted_at DESC, a.id DESC LIMIT 51 OFFSET ?",
            (*params, *words, offset),
        ).fetchall()
    return {"applications": [dict(row) for row in rows[:50]], "hasMore": len(rows) > 50}


@admin.get("/applications/{application_id}")
def get_review(application_id: UUID):
    with closing(connect()) as db:
        row = db.execute(REVIEW_QUERY + " WHERE a.id = ?", (str(application_id),)).fetchone()
        if not row:
            raise HTTPException(404, "Заявка не найдена.")
        history = db.execute(
            "SELECT l.action, l.created_at, u.name AS actor FROM account_admin_log l "
            "LEFT JOIN users u ON u.id = l.actor_id WHERE l.target_id = ? AND l.created_at >= ? "
            "AND l.action IN ('application_approved', 'application_rejected', 'application_pending') "
            "ORDER BY l.id DESC LIMIT 20", (row["user_id"], row["submitted_at"]),
        ).fetchall()
        return {**dict(row), "history": [dict(change) for change in history]}


class ReviewEdit(BaseModel):
    reviewed: StrictBool


@admin.patch("/applications/{application_id}")
def review_application(application_id: UUID, body: ReviewEdit):
    with closing(connect()) as db, db:
        changed = db.execute(
            "UPDATE applications SET reviewed = ? WHERE id = ?", (body.reviewed, str(application_id)),
        )
        if not changed.rowcount:
            raise HTTPException(404, "Заявка не найдена.")
    return {"reviewed": body.reviewed}


class DecisionEdit(BaseModel):
    decision: Literal["approved", "rejected", "pending"]
    previous: Literal["approved", "rejected", "pending"] | None = None
    submitted_at: str | None = None


@admin.patch("/applications/{application_id}/decision")
def decide_application(application_id: UUID, body: DecisionEdit, actor=Depends(require_lead)):
    with closing(connect()) as db, db:
        db.execute("BEGIN IMMEDIATE")
        row = db.execute(
            "SELECT a.user_id, a.given_name, a.submitted_at, u.email_verified, l.username, b.blocked_at, coalesce(d.decision, 'pending') AS decision "
            "FROM applications a JOIN users u ON u.id = a.user_id "
            "LEFT JOIN account_logins l ON l.user_id = u.id "
            "LEFT JOIN account_blocks b ON b.user_id = u.id "
            "LEFT JOIN application_decisions d ON d.application_id = a.id WHERE a.id = ?",
            (str(application_id),),
        ).fetchone()
        if not row:
            raise HTTPException(404, "Заявка не найдена.")
        if ((body.previous is not None and body.previous != row["decision"])
                or (body.submitted_at is not None and body.submitted_at != row["submitted_at"])):
            raise HTTPException(409, "Заявку уже изменили. Открой её заново.")
        if not row["given_name"] and body.decision != "pending":
            raise HTTPException(409, "Дождись, пока участник заново заполнит данные.")
        if body.decision == row["decision"]:
            return {"decision": body.decision}
        if body.decision == "approved" and (not can_apply(row) or row["blocked_at"]):
            raise HTTPException(409, "Для одобрения аккаунт должен быть активен, а привязанная почта подтверждена.")

        now = now_text()
        db.execute("DELETE FROM application_drafts WHERE user_id = ?", (row["user_id"],))
        if body.decision == "pending":
            db.execute("DELETE FROM application_decisions WHERE application_id = ?", (str(application_id),))
        else:
            db.execute(
                "INSERT INTO application_decisions (application_id, decision, decided_at) VALUES (?, ?, ?) "
                "ON CONFLICT(application_id) DO UPDATE SET decision = excluded.decision, decided_at = excluded.decided_at",
                (str(application_id), body.decision, now),
            )
        db.execute("UPDATE applications SET reviewed = 1 WHERE id = ?", (str(application_id),))
        if body.decision == "approved":
            db.execute(
                "INSERT INTO event_registrations (user_id, status, created_at, confirmed_at) "
                "VALUES (?, 'confirmed', ?, ?) ON CONFLICT(user_id) DO UPDATE SET "
                "status = 'confirmed', confirmed_at = excluded.confirmed_at, cancelled_at = NULL",
                (row["user_id"], now, now),
            )
        else:
            db.execute("DELETE FROM event_registrations WHERE user_id = ?", (row["user_id"],))
        db.execute(
            "INSERT INTO account_admin_log (target_id, actor_id, action, created_at) VALUES (?, ?, ?, ?)",
            (row["user_id"], actor["id"], "application_" + body.decision, now),
        )
    return {"decision": body.decision}


@admin.get("/applications/{application_id}/essay")
def download_essay(application_id: UUID):
    with closing(connect()) as db:
        row = db.execute("SELECT essay_name, essay FROM applications WHERE id = ?", (str(application_id),)).fetchone()
    if not row:
        raise HTTPException(404, "Файл не найден.")
    filename = quote(row["essay_name"], safe="")
    return Response(
        content=row["essay"], media_type="application/octet-stream",
        headers={"Content-Disposition": f"attachment; filename*=UTF-8''{filename}"},
    )


router.include_router(admin)
