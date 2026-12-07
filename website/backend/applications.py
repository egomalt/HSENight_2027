"""Collect applications and let administrators review their essays."""

import json
import re
import sqlite3
from contextlib import closing
from pathlib import PurePath
from urllib.parse import quote, unquote
from uuid import UUID, uuid4

from fastapi import APIRouter, Depends, HTTPException, Query, Request, Response
from pydantic import BaseModel, StrictBool

from .accounts import check_csrf, current_user, now_text
from .admin_access import require_admin
from .storage import connect

router = APIRouter(prefix="/api")
admin = APIRouter(prefix="/admin", dependencies=[Depends(require_admin)])
MAX_ESSAY = 10 * 1024 * 1024
DETAIL_COLUMNS = "given_name, family_name, patronymic, telegram, essay_name, submitted_at"


def own_application(db, user_id):
    row = db.execute(
        f"SELECT {DETAIL_COLUMNS} FROM applications WHERE user_id = ?", (user_id,),
    ).fetchone()
    return dict(row) if row else None


@router.get("/application")
def get_application(user=Depends(current_user)):
    with closing(connect()) as db:
        return {"application": own_application(db, user["id"])}


def submission_metadata(request):
    try:
        raw = request.headers.get("x-application-details", "")
        if len(raw) > 16000:
            raise ValueError
        metadata = json.loads(unquote(raw))
        names = [metadata[key].strip() for key in ("givenName", "familyName", "patronymic")]
        telegram = metadata["telegram"].strip()
        filename = re.sub(r"[\x00-\x1f\x7f/\\]", "_", metadata["filename"])[-200:]
    except (ValueError, KeyError, TypeError, AttributeError):
        raise HTTPException(400, "Проверь данные заявки.") from None
    if any(not name or len(name) > 100 for name in names) or not re.fullmatch(r"@?[A-Za-z0-9_]{1,32}", telegram):
        raise HTTPException(400, "Проверь ФИО и юзернейм Telegram.")
    if PurePath(filename).suffix.lower() not in {".pdf", ".docx", ".txt"}:
        raise HTTPException(400, "Выбери PDF, DOCX или TXT.")
    return (*names, "@" + telegram.removeprefix("@"), filename)


@router.post("/application", status_code=201)
async def submit_application(request: Request, user=Depends(current_user)):
    check_csrf(request, user)
    if not user["email_verified"]:
        raise HTTPException(403, "Подтверди почту перед отправкой заявки.")
    details = submission_metadata(request)
    essay = bytearray()
    async for chunk in request.stream():
        if len(essay) + len(chunk) > MAX_ESSAY:
            raise HTTPException(413, "Размер эссе не должен превышать 10 МБ.")
        essay.extend(chunk)
    if not essay:
        raise HTTPException(400, "Выбери непустой файл эссе.")

    with closing(connect()) as db, db:
        try:
            db.execute(
                "INSERT INTO applications (id, user_id, given_name, family_name, patronymic, telegram, "
                "essay_name, essay, submitted_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
                (str(uuid4()), user["id"], *details, essay, now_text()),
            )
        except sqlite3.IntegrityError:
            raise HTTPException(409, "Ты уже отправил заявку.") from None
        return {"application": own_application(db, user["id"])}


@admin.get("/applications")
def list_applications(offset: int = Query(0, ge=0, le=2**31 - 1), unreviewed: bool = False, q: str = Query("", max_length=100)):
    words = q.casefold().split()[:8]
    filters = ["(? = 0 OR reviewed = 0)"]
    for _ in words:
        filters.append("instr(casefold(family_name || ' ' || given_name || ' ' || patronymic || ' ' || telegram), ?) > 0")
    with closing(connect()) as db:
        db.create_function("casefold", 1, str.casefold)
        rows = db.execute(
            f"SELECT id, {DETAIL_COLUMNS}, reviewed FROM applications WHERE "
            + " AND ".join(filters) + " ORDER BY submitted_at DESC, id DESC LIMIT 51 OFFSET ?",
            (unreviewed, *words, offset),
        ).fetchall()
    return {"applications": [dict(row) for row in rows[:50]], "hasMore": len(rows) > 50}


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
