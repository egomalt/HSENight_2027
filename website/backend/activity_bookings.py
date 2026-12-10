"""Seat-based registration for activities with a published capacity."""

from contextlib import closing
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, Query, Request
from pydantic import BaseModel, Field

from .accounts import account_payload, can_apply, check_csrf, current_user, require_active_account
from .schedule import published_room, read_schedule
from .storage import connect

router = APIRouter(prefix="/api/activities")


def require_participant(db, user):
    require_active_account(db, user["id"])
    registration = account_payload(db, user)["registration"]
    if not can_apply(user) or not registration or registration["status"] != "confirmed":
        raise HTTPException(403, "Запись на активности доступна участникам с одобренной заявкой.")


def activities(db):
    revision, data = read_schedule(db)
    if revision == 0:
        return {}
    result = {}
    for event in data["events"]:
        if not (event.get("capacity") and event["start"] and event["end"]):
            continue
        room = published_room(event, data)
        if room is not None:
            result[event["id"]] = {
                **{key: event[key] for key in ("id", "title", "kind", "start", "end", "capacity")},
                "room": room,
            }
    return result


def event_or_404(events, event_id):
    event = events.get(event_id)
    if event is None:
        raise HTTPException(404, "Запись на эту активность недоступна.")
    return event


def booking_is_open(event, now):
    return now < datetime.fromisoformat(event["start"])


def own_seats(db, user_id):
    return {row["event_id"]: row["seat"] for row in db.execute(
        "SELECT event_id, seat FROM activity_bookings WHERE user_id = ?", (user_id,),
    )}


def conflicting_event(event, booked_events):
    return next((
        other for other in booked_events
        if other["id"] != event["id"] and event["start"] < other["end"] and other["start"] < event["end"]
    ), None)


@router.get("")
def list_activities(user=Depends(current_user)):
    with closing(connect()) as db:
        db.execute("BEGIN")
        require_participant(db, user)
        events = activities(db)
        seats = own_seats(db, user["id"])
        booked_events = [events[event_id] for event_id in seats if event_id in events]
        counts = {row["event_id"]: row["total"] for row in db.execute(
            "SELECT event_id, count(*) AS total FROM activity_bookings GROUP BY event_id",
        )}
        now = datetime.now(timezone.utc)
        result = []
        for event in sorted(events.values(), key=lambda event: event["start"]):
            is_open = booking_is_open(event, now)
            if not is_open and event["id"] not in seats:
                continue
            conflict = conflicting_event(event, booked_events)
            result.append({
                **event, "seat": seats.get(event["id"]), "booked": counts.get(event["id"], 0),
                "open": is_open, "conflict": conflict["title"] if conflict else None,
            })
        return {"activities": result, "csrf_token": user["csrf_token"]}


@router.get("/{event_id}/seats")
def list_seats(event_id: str, offset: int = Query(0, ge=0, le=2**53 - 1), user=Depends(current_user)):
    with closing(connect()) as db:
        db.execute("BEGIN")
        require_participant(db, user)
        event = event_or_404(activities(db), event_id)
        occupied = [row["seat"] for row in db.execute(
            "SELECT seat FROM activity_bookings WHERE event_id = ? AND seat > ? AND seat <= ? ORDER BY seat",
            (event_id, offset, offset + 60),
        )]
        return {
            "capacity": event["capacity"], "occupied": occupied,
            "seat": own_seats(db, user["id"]).get(event_id),
        }


class SeatChoice(BaseModel):
    seat: int = Field(strict=True, ge=1, le=2**53 - 1)


@router.put("/{event_id}/booking")
def book_activity(event_id: str, body: SeatChoice, request: Request, user=Depends(current_user)):
    check_csrf(request, user)
    with closing(connect()) as db, db:
        db.execute("BEGIN IMMEDIATE")
        require_participant(db, user)
        events = activities(db)
        event = event_or_404(events, event_id)
        if not booking_is_open(event, datetime.now(timezone.utc)):
            raise HTTPException(409, "Активность уже началась.")
        if body.seat > event["capacity"]:
            raise HTTPException(422, "Такого места нет на схеме.")
        seats = own_seats(db, user["id"])
        conflict = conflicting_event(event, (events[key] for key in seats if key in events))
        if conflict:
            raise HTTPException(409, f'Это время пересекается с твоей записью на «{conflict["title"]}».')
        occupancy = db.execute(
            "SELECT user_id FROM activity_bookings WHERE event_id = ? AND seat = ?", (event_id, body.seat),
        ).fetchone()
        if occupancy and occupancy["user_id"] != user["id"]:
            raise HTTPException(409, "Это место уже заняли. Выбери другое.")
        db.execute(
            "INSERT INTO activity_bookings (user_id, event_id, seat) VALUES (?, ?, ?) "
            "ON CONFLICT(user_id, event_id) DO UPDATE SET seat = excluded.seat",
            (user["id"], event_id, body.seat),
        )
    return {"seat": body.seat}


@router.delete("/{event_id}/booking")
def cancel_activity(event_id: str, request: Request, user=Depends(current_user)):
    check_csrf(request, user)
    with closing(connect()) as db, db:
        db.execute("BEGIN IMMEDIATE")
        require_participant(db, user)
        db.execute("DELETE FROM activity_bookings WHERE user_id = ? AND event_id = ?", (user["id"], event_id))
    return {"seat": None}
