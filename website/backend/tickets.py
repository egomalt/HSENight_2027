"""Tickets and signed consent for confirmed participants."""

import re
from contextlib import closing, contextmanager
from urllib.parse import quote, unquote
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Request, Response
from pydantic import BaseModel, ConfigDict, Field

from .accounts import check_csrf, current_user, now_text, require_active_account
from .admin_access import require_lead
from .storage import connect

router = APIRouter(prefix="/api")
MAX_CONSENT = 10 * 1024 * 1024


@contextmanager
def ticket_write(user, application_id):
    with closing(connect()) as db, db:
        db.execute("BEGIN IMMEDIATE")
        require_active_account(db, user["id"])
        row = db.execute(
            "SELECT 1 FROM applications a JOIN application_decisions d ON d.application_id = a.id "
            "JOIN event_registrations r ON r.user_id = a.user_id "
            "WHERE a.id = ? AND a.user_id = ? AND d.decision = 'approved' AND r.status = 'confirmed'",
            (str(application_id), user["id"]),
        ).fetchone()
        if not row:
            raise HTTPException(403, "Участие не подтверждено. Обнови страницу.")
        yield db


@router.post("/ticket/{application_id}/start")
def start_ticket(application_id: UUID, request: Request, user=Depends(current_user)):
    check_csrf(request, user)
    with ticket_write(user, application_id) as db:
        db.execute(
            "INSERT INTO participant_tickets (application_id, started_at) VALUES (?, ?) "
            "ON CONFLICT(application_id) DO NOTHING", (str(application_id), now_text()),
        )
    return {"started": True}


class Song(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)
    quote: str = Field(min_length=1, max_length=100)
    track: str = Field(min_length=1, max_length=42)
    artist: str = Field(min_length=1, max_length=42)


@router.put("/ticket/{application_id}")
def save_ticket(application_id: UUID, song: Song, request: Request, user=Depends(current_user)):
    check_csrf(request, user)
    with ticket_write(user, application_id) as db:
        if not db.execute(
            "UPDATE participant_tickets SET quote = ?, track = ?, artist = ? WHERE application_id = ?",
            (song.quote, song.track, song.artist, str(application_id)),
        ).rowcount:
            raise HTTPException(409, "Сначала нажми «Оформить билет».")
    return song


def set_consent(user, application_id, name=None, content=None):
    with ticket_write(user, application_id) as db:
        if not db.execute(
            "UPDATE participant_tickets SET consent_name = ?, consent = ? WHERE application_id = ? AND quote IS NOT NULL",
            (name, content, str(application_id)),
        ).rowcount:
            raise HTTPException(409, "Сначала оформи билет.")
    return {"consent": name}


@router.put("/ticket/{application_id}/consent")
async def attach_consent(application_id: UUID, request: Request, user=Depends(current_user)):
    check_csrf(request, user)
    raw = unquote(request.headers.get("x-file-name", ""))
    name = re.sub(r"[\x00-\x1f\x7f/\\]", "_", raw)[-200:]
    signatures = {"pdf": b"%PDF-", "jpg": b"\xff\xd8\xff", "jpeg": b"\xff\xd8\xff", "png": b"\x89PNG\r\n\x1a\n"}
    signature = signatures.get(name.rpartition(".")[2].lower())
    data = bytearray()
    async for chunk in request.stream():
        if len(data) + len(chunk) > MAX_CONSENT:
            raise HTTPException(413, "Размер файла не должен превышать 10 МБ.")
        data.extend(chunk)
    if not signature or not data.startswith(signature):
        raise HTTPException(400, "Прикрепи подписанное согласие в формате PDF, JPG или PNG.")
    return set_consent(user, application_id, name, data)


@router.delete("/ticket/{application_id}/consent")
def remove_consent(application_id: UUID, request: Request, user=Depends(current_user)):
    check_csrf(request, user)
    return set_consent(user, application_id)


@router.get("/admin/applications/{application_id}/consent", dependencies=[Depends(require_lead)])
def download_consent(application_id: UUID):
    with closing(connect()) as db:
        row = db.execute(
            "SELECT consent_name, consent FROM participant_tickets WHERE application_id = ? AND consent IS NOT NULL",
            (str(application_id),),
        ).fetchone()
    if not row:
        raise HTTPException(404, "Согласие не найдено.")
    return Response(row["consent"], media_type="application/octet-stream", headers={
        "Content-Disposition": "attachment; filename*=UTF-8''" + quote(row["consent_name"], safe=""),
    })
