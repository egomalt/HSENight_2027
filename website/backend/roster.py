"""Event-day roster. Admission follows the application; team assignments are independent."""

from contextlib import closing
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Query, Request
from pydantic import BaseModel, Field

from .accounts import now_text
from .admin_access import admin_emails, require_lead
from .admin_accounts import update_registration
from .storage import connect

router = APIRouter(prefix="/api/admin", dependencies=[Depends(require_lead)])
TeamRole = Literal["", "organizer", "duty", "volunteer", "speaker", "guest", "other"]
ROSTER = """
    SELECT p.id, p.user_id, p.team_role, p.assignment, p.arrived_at, p.revision,
           coalesce(nullif(p.name, ''), nullif(trim(a.family_name || ' ' || a.given_name || ' ' || a.patronymic), ''), u.name) AS name,
           coalesce(nullif(p.contact, ''), nullif(a.telegram, ''), CASE WHEN l.username IS NULL THEN u.email END, '') AS contact,
           CASE WHEN l.username IS NULL THEN u.email END AS account_email, l.username AS account_username, a.id AS application_id, r.status AS participation
    FROM night_people p LEFT JOIN users u ON u.id = p.user_id
    LEFT JOIN account_logins l ON l.user_id = u.id
    LEFT JOIN applications a ON a.user_id = p.user_id
    LEFT JOIN application_decisions d ON d.application_id = a.id
    LEFT JOIN event_registrations r ON r.user_id = p.user_id AND d.decision = 'approved'
    WHERE p.team_role != '' OR r.status IN ('confirmed', 'cancelled')
"""


@router.get("/workspace")
def workspace(request: Request, actor=Depends(require_lead)):
    return {"manage_accounts": actor["email"] in admin_emails(request)}


@router.get("/people")
def people(q: str = Query("", max_length=100), role: str = Query("", max_length=30),
           presence: Literal["active", "expected", "arrived", "cancelled"] = "active",
           offset: int = Query(0, ge=0, le=2**31 - 1)):
    active = "(team_role != '' OR participation = 'confirmed')"
    conditions = [active if presence != "cancelled" else "participation = 'cancelled'"]
    params = []
    if presence in {"expected", "arrived"}:
        conditions.append("arrived_at IS " + ("NULL" if presence == "expected" else "NOT NULL"))
    if role == "participant":
        conditions.append("participation = 'confirmed'")
    elif role:
        conditions.append("team_role = ?")
        params.append(role)
    for term in q.casefold().split():
        conditions.append("instr(casefold(name || ' ' || contact || ' ' || assignment || ' ' || coalesce(account_username, account_email, '')), ?) > 0")
        params.append(term)
    with closing(connect()) as db:
        db.create_function("casefold", 1, str.casefold)
        db.execute("BEGIN")
        counts = db.execute(f"SELECT count(*) AS total, count(arrived_at) AS arrived FROM ({ROSTER}) WHERE {active}").fetchone()
        rows = db.execute(f"SELECT * FROM ({ROSTER}) WHERE " + " AND ".join(conditions) +
                          " ORDER BY casefold(name), id LIMIT 51 OFFSET ?", (*params, offset)).fetchall()
    return {"people": [dict(row) for row in rows[:50]], "hasMore": len(rows) > 50, **dict(counts)}


class PersonFields(BaseModel):
    name: str = Field(min_length=1, max_length=300)
    contact: str = Field(default="", max_length=254)
    assignment: str = Field(default="", max_length=300)
    team_role: TeamRole

    def values(self):
        if not self.name.strip():
            raise HTTPException(422, "Введи имя человека.")
        return (self.name.strip(), self.contact.strip(), self.assignment.strip(), self.team_role)


class NewPerson(PersonFields):
    account_email: str = Field(default="", max_length=254)


class EditPerson(NewPerson):
    revision: int


def current_person(db, person_id, revision):
    row = db.execute(f"SELECT * FROM ({ROSTER}) WHERE id = ?", (person_id,)).fetchone()
    if not row:
        raise HTTPException(404, "Человек больше не числится в списке.")
    if row["revision"] != revision:
        raise HTTPException(409, "Запись уже изменилась. Закрой карточку и открой её снова.")
    return row


def linked_user(db, identity):
    identity = identity.strip().casefold()
    if not identity:
        return None
    account = db.execute(
        "SELECT u.id FROM users u LEFT JOIN account_logins l ON l.user_id = u.id "
        "WHERE coalesce(l.username, u.email) = ?", (identity,),
    ).fetchone()
    if not account:
        raise HTTPException(422, "Аккаунт с таким логином или почтой не найден. Для человека без аккаунта оставь поле пустым.")
    return account["id"]


@router.post("/people", status_code=201)
def add_person(body: NewPerson):
    values = body.values()
    if not body.team_role:
        raise HTTPException(422, "Выбери роль. Участники попадают в список по одобренной заявке.")
    with closing(connect()) as db, db:
        db.execute("BEGIN IMMEDIATE")
        user_id = linked_user(db, body.account_email)
        if user_id and db.execute("SELECT 1 FROM night_people WHERE user_id = ?", (user_id,)).fetchone():
            raise HTTPException(409, "Этот аккаунт уже есть в списке. Найди его по логину или почте и измени роль в карточке.")
        cursor = db.execute("INSERT INTO night_people (name, contact, assignment, team_role, user_id) VALUES (?, ?, ?, ?, ?)",
                            (*values, user_id))
        return {"id": cursor.lastrowid}


@router.put("/people/{person_id}")
def edit_person(person_id: int, body: EditPerson):
    values = body.values()
    with closing(connect()) as db, db:
        db.execute("BEGIN IMMEDIATE")
        row = current_person(db, person_id, body.revision)
        if not row["participation"] and not body.team_role:
            raise HTTPException(422, "Выбери роль в команде или убери человека из списка.")
        if body.account_email and not row["user_id"]:
            user_id = linked_user(db, body.account_email)
            existing = db.execute("SELECT * FROM night_people WHERE user_id = ?", (user_id,)).fetchone()
            if existing and existing["team_role"]:
                raise HTTPException(409, "У аккаунта уже есть роль в команде. Проверь обе карточки перед объединением.")
            if existing:
                # The participant keeps their admission and arrival when a separate invitation is linked.
                person_id = existing["id"]
                db.execute("UPDATE night_people SET arrived_at = coalesce(arrived_at, ?) WHERE id = ?",
                           (row["arrived_at"], person_id))
                db.execute("DELETE FROM night_people WHERE id = ?", (row["id"],))
            else:
                db.execute("UPDATE night_people SET user_id = ? WHERE id = ?", (user_id, person_id))
        db.execute("UPDATE night_people SET name = ?, contact = ?, assignment = ?, team_role = ?, revision = revision + 1, "
                   "arrived_at = CASE WHEN ? = '' AND ? = 'cancelled' THEN NULL ELSE arrived_at END WHERE id = ?",
                   (*values, body.team_role, row["participation"], person_id))
    return {"id": person_id}


class RosterAction(BaseModel):
    revision: int
    action: Literal["arrive", "undo_arrival", "cancel", "restore", "remove_team"]


@router.post("/people/{person_id}/actions")
def change_person(person_id: int, body: RosterAction, actor=Depends(require_lead)):
    with closing(connect()) as db, db:
        db.execute("BEGIN IMMEDIATE")
        row = current_person(db, person_id, body.revision)
        action = body.action
        if action in {"arrive", "undo_arrival"}:
            if not row["team_role"] and row["participation"] != "confirmed":
                raise HTTPException(409, "Участие отменено.")
            db.execute("UPDATE night_people SET arrived_at = ?, revision = revision + 1 WHERE id = ?",
                       (now_text() if action == "arrive" else None, person_id))
        elif action == "remove_team":
            if not row["team_role"]:
                raise HTTPException(409, "У человека нет роли в команде.")
            if row["participation"]:
                db.execute("UPDATE night_people SET team_role = '', assignment = '', name = '', contact = '', "
                           "revision = revision + 1, arrived_at = CASE WHEN ? = 'cancelled' THEN NULL ELSE arrived_at END "
                           "WHERE id = ?", (row["participation"], person_id))
            else:
                db.execute("DELETE FROM night_people WHERE id = ?", (person_id,))
        else:
            expected = "confirmed" if action == "cancel" else "cancelled"
            if row["participation"] != expected:
                raise HTTPException(409, "Проверь текущее решение по заявке.")
            if action == "restore" and db.execute("SELECT 1 FROM account_blocks WHERE user_id = ?", (row["user_id"],)).fetchone():
                raise HTTPException(409, "Вход в аккаунт заблокирован. Обратись к администратору.")
            registration_action = "cancel_registration" if action == "cancel" else "restore_registration"
            now = now_text()
            update_registration(db, row["user_id"], registration_action, now)
            db.execute("INSERT INTO account_admin_log (target_id, actor_id, action, created_at) VALUES (?, ?, ?, ?)",
                       (row["user_id"], actor["id"], registration_action, now))
    return {"id": person_id}
