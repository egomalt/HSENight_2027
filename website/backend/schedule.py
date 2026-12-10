"""Publish the editor's schedule and adapt it to the existing public API."""

import json
import re
from contextlib import closing
from datetime import datetime
from pathlib import Path
from typing import Literal
from uuid import uuid4

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field

from .admin_access import require_lead
from .storage import connect

router = APIRouter(prefix="/api/admin", dependencies=[Depends(require_lead)])
WEBSITE = Path(__file__).resolve().parents[1]
DEMO = WEBSITE / "data" / "schedule.json"
FLOORS = json.loads((WEBSITE / "admin" / "floor-plans.json").read_text(encoding="utf-8"))
MAP_ROOMS = {place["name"]: place for floor in FLOORS.values() for place in floor if "name" in place}
ROOM_KEYS = {name.casefold(): place for name, place in MAP_ROOMS.items()}
NIGHT_TIME = re.compile(r"2027-02-(?:20|21)T[0-9]{2}:[0-9]{2}")


class EventEdit(BaseModel):
    id: str = Field(default="", max_length=80)
    title: str = Field(max_length=120)
    location: str = Field(default="", max_length=120)
    start: str = Field(default="", max_length=16)
    end: str = Field(default="", max_length=16)
    capacity: int | None = Field(default=None, strict=True, ge=0, le=2**53 - 1)


class RoomSettings(BaseModel):
    label: str = Field(max_length=45)
    access: Literal["open", "staff", "blocked"]


class ScheduleEdit(BaseModel):
    revision: int = Field(ge=0, le=2**53 - 1)
    events: list[EventEdit] = Field(max_length=100)
    rooms: list[str] = Field(default_factory=list, max_length=100)
    roomSettings: dict[str, RoomSettings] = Field(default_factory=dict, max_length=100)


def read_schedule(db):
    row = db.execute("SELECT revision, payload FROM published_schedule WHERE id = 1").fetchone()
    if row:
        return row["revision"], json.loads(row["payload"])
    demo = json.loads(DEMO.read_text(encoding="utf-8"))
    return 0, {**demo, "rooms": [], "roomSettings": {}}


def editor_payload(revision, data):
    events = []
    first_building = data["buildings"][0]
    for event in data["events"]:
        location = event.get("location")
        if location is None:
            location = event["room"]
            if event["building"] != first_building:
                location = f'{event["building"]} / {location}'
        events.append({
            "id": event["id"], "title": event["title"], "location": location,
            "start": event["start"], "end": event["end"], "capacity": event.get("capacity"),
        })
    return {"revision": revision, "events": events, "rooms": data["rooms"], "roomSettings": data["roomSettings"]}


def normalize_time(value):
    if not NIGHT_TIME.fullmatch(value):
        return None
    try:
        return datetime.fromisoformat(value + ":00+03:00").isoformat()
    except ValueError:
        return None


def room_key(value):
    return " ".join(value.split()).casefold()


def visible_room(location, settings):
    key = re.sub(r"^(?:кабинет|каб\.|ауд\.)\s+(?=[0-9])", "", room_key(location))
    if key in {"чилл-зона", "фото-зона"}:
        key = "рекреация 3"
    exact = ROOM_KEYS.get(key)
    matches = [exact] if exact else [room for room in MAP_ROOMS.values() if room.get("sharedNumber") == key]
    if any(settings.get(room["name"], {}).get("access", room.get("access", "open")) != "open" for room in matches):
        return None
    if exact and exact["name"].startswith("Рекреация "):
        return exact["name"]
    return location


def public_event(event, room):
    fields = ("id", "title", "kind", "start", "end", "building")
    return {key: event[key] for key in fields} | {"room": room}


def published_room(event, data):
    if event["building"] == data["buildings"][0]:
        return visible_room(event["room"], data["roomSettings"])
    return event["room"]


def public_schedule():
    with closing(connect()) as db:
        revision, data = read_schedule(db)
    if revision == 0:
        events = [public_event(event, event["room"]) for event in data["events"]]
        return {"demo": True, "timezone": data["timezone"], "buildings": data["buildings"], "events": events}

    events = []
    for event in data["events"]:
        room = published_room(event, data)
        if room is not None:
            events.append(public_event(event, room))
    return {"demo": False, "timezone": data["timezone"], "buildings": data["buildings"], "events": events}


@router.get("/schedule")
def get_editor_schedule():
    with closing(connect()) as db:
        return editor_payload(*read_schedule(db))


@router.put("/schedule")
def publish_schedule(body: ScheduleEdit):
    rooms = list(dict.fromkeys(room.strip() for room in body.rooms))
    if any(not room or len(room) > 120 for room in rooms):
        raise HTTPException(400, "Проверь список кабинетов.")
    if any(name not in MAP_ROOMS for name in body.roomSettings):
        raise HTTPException(400, "Неизвестное помещение на карте.")

    with closing(connect()) as db, db:
        db.execute("BEGIN IMMEDIATE")
        revision, old = read_schedule(db)
        if revision != body.revision:
            raise HTTPException(409, "Расписание уже изменилось. Обнови страницу перед сохранением.")

        buildings = old["buildings"]
        current = {event["id"]: event for event in old["events"]}
        used_ids = set()
        events = []
        for index, item in enumerate(body.events, start=1):
            title = item.title.strip()
            start = normalize_time(item.start)
            end = normalize_time(item.end)
            has_time = bool(item.start or item.end)
            if not title or (has_time and (not start or not end or start >= end)):
                raise HTTPException(400, f"Проверь название и время события №{index}.")
            previous = current.get(item.id, {})
            event_id = item.id if previous and item.id not in used_ids else str(uuid4())
            used_ids.add(event_id)
            location = item.location.strip()
            prefix, separator, room = location.partition(" / ")
            if separator and prefix in buildings:
                building = prefix
            else:
                building = buildings[0]
                room = location
            events.append({
                "id": event_id, "title": title, "kind": previous.get("kind", ""),
                "start": start or "", "end": end or "", "building": building,
                "room": room, "location": location,
                "capacity": item.capacity if "capacity" in item.model_fields_set else previous.get("capacity"),
            })

        data = {
            "demo": False, "timezone": old["timezone"], "buildings": buildings,
            "events": events, "rooms": rooms,
            "roomSettings": {name: setting.model_dump() for name, setting in body.roomSettings.items()},
        }
        by_id = {event["id"]: event for event in events}
        bookings = db.execute("SELECT event_id, max(seat) AS last_seat FROM activity_bookings GROUP BY event_id")
        for booking in bookings:
            event = by_id.get(booking["event_id"])
            previous = current[booking["event_id"]]
            if (
                event is None
                or (event["capacity"] or 0) < booking["last_seat"]
                or event["start"] != previous["start"] or event["end"] != previous["end"]
                or published_room(event, data) is None
            ):
                raise HTTPException(409, f'На «{previous["title"]}» уже записались. Сохрани время и доступ к событию, а лимит оставь не ниже места №{booking["last_seat"]}.')
        db.execute(
            "INSERT INTO published_schedule VALUES (1, ?, ?) "
            "ON CONFLICT(id) DO UPDATE SET revision = excluded.revision, payload = excluded.payload",
            (revision + 1, json.dumps(data, ensure_ascii=False)),
        )
    return editor_payload(revision + 1, data)
