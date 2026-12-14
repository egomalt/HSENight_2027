use super::*;
use std::sync::LazyLock;
const MAX: i64 = (1 << 53) - 1;
// A shared number can refer to several rooms. Hide the slot if any of them is restricted.
struct RoomIndex {
    names: HashMap<String, V>,
    shared: HashMap<String, Vec<String>>,
}
static ROOMS: LazyLock<RoomIndex> = LazyLock::new(|| {
    let floors: HashMap<String, Vec<V>> =
        serde_json::from_str(include_str!("../../website/admin/floor-plans.json")).unwrap();
    let mut names = HashMap::new();
    let mut shared: HashMap<String, Vec<String>> = HashMap::new();
    for room in floors
        .into_values()
        .flatten()
        .filter(|v| v["name"].is_string())
    {
        let key = s(&room["name"]).to_lowercase();
        if let Some(number) = room["sharedNumber"].as_str() {
            shared.entry(number.into()).or_default().push(key.clone());
        }
        names.insert(key, room);
    }
    RoomIndex { names, shared }
});

async fn read(db: &mut Db) -> Result<(i64, V)> {
    if let Some((rev, data)) = sqlx::query_as::<_, (i64, V)>(
        "SELECT revision,payload::json FROM published_schedule WHERE id=1",
    )
    .fetch_optional(db)
    .await?
    {
        return Ok((rev, data));
    }
    let mut data: V =
        serde_json::from_str(include_str!("../../website/data/schedule.json")).unwrap();
    data["rooms"] = json!([]);
    data["roomSettings"] = json!({});
    Ok((0, data))
}

fn events(data: &V) -> &[V] {
    data["events"]
        .as_array()
        .map(Vec::as_slice)
        .unwrap_or_default()
}

fn find<'a>(data: &'a V, key: &str) -> Option<&'a V> {
    events(data).iter().find(|e| e["id"] == key)
}

fn visible(e: &V, data: &V) -> Option<V> {
    let location = &e["room"];
    if data["demo"] == true || e["building"] != data["buildings"][0] {
        return Some(location.clone());
    }
    let norm = s(location)
        .split_whitespace()
        .collect::<Vec<_>>()
        .join(" ")
        .to_lowercase();
    let key = match norm.split_once(' ') {
        Some(("ауд." | "каб." | "кабинет", n)) if n.starts_with(|c: char| c.is_ascii_digit()) => {
            n
        }
        _ if matches!(norm.as_str(), "чилл-зона" | "фото-зона") => "рекреация 3",
        _ => &norm,
    };
    let allowed = |room: &V| {
        data["roomSettings"][s(&room["name"])]["access"]
            .as_str()
            .or(room["access"].as_str())
            .unwrap_or("open")
            == "open"
    };
    if let Some(room) = ROOMS.names.get(key) {
        if !allowed(room) {
            return None;
        }
        if s(&room["name"]).starts_with("Рекреация ") {
            return Some(room["name"].clone());
        }
    } else if let Some(keys) = ROOMS.shared.get(key)
        && keys.iter().any(|k| !allowed(&ROOMS.names[k]))
    {
        return None;
    }
    Some(location.clone())
}

pub async fn public(db: &mut Db) -> Result {
    let (rev, d) = read(db).await?;
    let list: Vec<_> = events(&d)
        .iter()
        .filter_map(|e| {
            let room = visible(e, &d)?;
            Some(json!({
                "id":e["id"],
                "title": e["title"],
                "kind": e["kind"],
                "start": e["start"],
                "end": e["end"],
                "building": e["building"],
                "room": room
            }))
        })
        .collect();
    Ok(json!({"demo":rev==0,"timezone":d["timezone"],"buildings":d["buildings"],"events":list}))
}

fn editor(rev: i64, d: &V) -> V {
    let list: Vec<_> = events(d)
        .iter()
        .map(|e| {
            let location = e["location"].as_str().map(String::from).unwrap_or_else(|| {
                if e["building"] == d["buildings"][0] {
                    s(&e["room"]).into()
                } else {
                    format!("{} / {}", s(&e["building"]), s(&e["room"]))
                }
            });
            json!({
                "id": e["id"], "title": e["title"], "location": location,
                "start": e["start"], "end": e["end"], "capacity": e["capacity"]
            })
        })
        .collect();
    json!({"revision":rev,"events":list,"rooms":d["rooms"],"roomSettings":d["roomSettings"]})
}

fn time(t: &str) -> Result<String> {
    if t.is_empty() {
        return Ok(String::new());
    }
    if t.len() != 16
        || !(t.starts_with("2027-02-20T") || t.starts_with("2027-02-21T"))
        || chrono::NaiveDateTime::parse_from_str(t, "%Y-%m-%dT%H:%M").is_err()
    {
        return Err(INVALID);
    }
    Ok(format!("{t}:00+03:00"))
}

async fn publish(db: &mut Db, b: &V) -> Result {
    // Publication excludes bookings, while bookings by different users can proceed together.
    run!(db, "SELECT pg_advisory_xact_lock(20270220)");
    let (rev, d) = read(db).await?;
    if id(&b["revision"])? != rev {
        return Err(STALE);
    }
    let settings = b.get("roomSettings").cloned().unwrap_or(json!({}));
    let rooms = b.get("rooms").cloned().unwrap_or(json!([]));
    if settings.as_object().ok_or(INVALID)?.len() > 100
        || rooms.as_array().ok_or(INVALID)?.len() > 100
        || b["events"].as_array().ok_or(INVALID)?.len() > 100
    {
        return Err(INVALID);
    }
    for (key, v) in settings.as_object().unwrap() {
        if !ROOMS.names.values().any(|r| r["name"] == *key)
            || v["label"].as_str().ok_or(INVALID)?.chars().count() > 45
            || !matches!(s(&v["access"]), "open" | "blocked" | "staff")
        {
            return Err(INVALID);
        }
    }
    let mut names = vec![];
    for room in rooms.as_array().unwrap() {
        let name = required(room, 120)?;
        if !names.contains(&name) {
            names.push(name)
        }
    }
    let mut list = Vec::<V>::new();
    for e in events(b) {
        let title = required(&e["title"], 120)?;
        let loc = s(&e["location"]);
        if loc.chars().count() > 120 || s(&e["id"]).chars().count() > 80 {
            return Err(INVALID);
        }
        let (building, room) = loc
            .split_once(" / ")
            .filter(|(k, _)| d["buildings"].as_array().unwrap().iter().any(|v| v == k))
            .unwrap_or((s(&d["buildings"][0]), loc));
        let start = time(s(&e["start"]))?;
        let end = time(s(&e["end"]))?;
        if start.is_empty() != end.is_empty() || !start.is_empty() && start >= end {
            return Err(Error(400, "Проверь время события."));
        }
        let old = find(&d, s(&e["id"])).unwrap_or(&V::Null);
        let key = if old.is_null() || list.iter().any(|x| x["id"] == old["id"]) {
            Uuid::new_v4().to_string()
        } else {
            s(&old["id"]).into()
        };
        let cap = e.get("capacity").unwrap_or(&old["capacity"]);
        if !cap.is_null() && !(0..=MAX).contains(&id(cap)?) {
            return Err(INVALID);
        }
        list.push(json!({
            "id":key,
            "title": title,
            "kind": s(&old["kind"]),
            "building": building,
            "room": room,
            "location": loc,
            "start": start,
            "end": end,
            "capacity": cap
        }));
    }
    let new = json!({
        "demo":false,
        "timezone": d["timezone"],
        "buildings": d["buildings"],
        "events": list,
        "rooms": names,"roomSettings":settings
    });
    for row in rows!(
        db,
        "SELECT event_id,max(seat) last_seat FROM activity_bookings GROUP BY event_id"
    ) {
        let key = s(&row["event_id"]);
        let old = find(&d, key).ok_or(STALE)?;
        let error = Error(
            409,
            "Уже есть записи. Сохрани время, доступ и занятые места.",
        );
        let e = find(&new, key).ok_or(error)?;
        if e["capacity"].as_i64().unwrap_or_default() < id(&row["last_seat"])?
            || e["start"] != old["start"]
            || e["end"] != old["end"]
            || visible(e, &new).is_none()
        {
            return Err(Error(
                409,
                "Уже есть записи. Сохрани время, доступ и занятые места.",
            ));
        }
    }
    run!(
        db,
        "INSERT INTO published_schedule VALUES (1,$1,$2) ON CONFLICT(id) DO UPDATE SET revision=excluded.revision,payload=excluded.payload",
        rev + 1,
        new.to_string()
    );
    Ok(editor(rev + 1, &new))
}

pub async fn handle(db: &mut Db, m: &str, p: &[&str], r: &Input, u: &V) -> Result {
    if p == ["admin", "schedule"] {
        return match m {
            "PUT" => publish(db, &r.body).await,
            "GET" => {
                let (rev, d) = read(db).await?;
                Ok(editor(rev, &d))
            }
            _ => Err(MISSING),
        };
    }
    let uid = id(&u["id"])?;
    if m != "GET" {
        run!(
            db,
            "SELECT user_id FROM event_registrations WHERE user_id=$1 FOR SHARE",
            uid
        );
    }
    run!(db, "SELECT pg_advisory_xact_lock_shared(20270220)");
    if (u["username"].is_null() && u["email_verified"] != 1)
        || one!(
            db,
            "SELECT user_id FROM reviews WHERE user_id=$1 AND participation='confirmed'",
            uid
        )
        .is_null()
    {
        return Err(DENIED);
    }
    if let ("DELETE", ["activities", key, "booking"]) = (m, p) {
        run!(
            db,
            "DELETE FROM activity_bookings WHERE user_id=$1 AND event_id=$2",
            uid,
            *key
        );
        return Ok(json!({"seat":null}));
    }
    let (rev, d) = read(db).await?;
    let counts = rows!(
        db,
        "SELECT event_id,count(*) total,max(seat) FILTER (WHERE user_id=$1) seat FROM activity_bookings GROUP BY event_id",
        uid
    );
    let booked: Vec<_> = counts
        .iter()
        .filter(|x| !x["seat"].is_null())
        .filter_map(|x| find(&d, s(&x["event_id"])))
        .collect();
    let mut list = vec![];
    let now = Utc::now();
    for e in events(&d) {
        let key = s(&e["id"]);
        if rev == 0
            || e["capacity"].as_i64().unwrap_or_default() == 0
            || s(&e["end"]).is_empty()
            || p.get(1).is_some_and(|k| *k != key)
        {
            continue;
        }
        let Some(room) = visible(e, &d) else { continue };
        let Ok(start) = chrono::DateTime::parse_from_rfc3339(s(&e["start"])) else {
            continue;
        };
        let open = now < start;
        let count = counts
            .iter()
            .find(|x| x["event_id"] == key)
            .unwrap_or(&V::Null);
        let conflict = booked.iter().find(|x| {
            x["id"] != key && s(&x["start"]) < s(&e["end"]) && s(&e["start"]) < s(&x["end"])
        });
        match (m, p) {
            ("GET", ["activities"]) => {
                if !open && count["seat"].is_null() {
                    continue;
                }
                list.push(json!({
                    "id":key,
                    "title": e["title"],
                    "kind": e["kind"],
                    "room": room,
                    "start": e["start"],
                    "end": e["end"],
                    "capacity": e["capacity"],
                    "booked": count["total"].as_i64().unwrap_or_default(),
                    "seat": count["seat"],
                    "open": open,
                    "conflict": conflict.map(|x|&x["title"])
                }));
            }
            ("GET", ["activities", _, "seats"]) => {
                let offset = r.offset()?;
                if offset > MAX as usize {
                    return Err(INVALID);
                }
                let statement = "SELECT seat FROM activity_bookings WHERE event_id=$1 AND seat>$2 AND seat<=$2+60 ORDER BY seat";
                let occupied = sqlx::query_scalar::<_, i64>(statement)
                    .bind(key)
                    .bind(offset as i64)
                    .fetch_all(db)
                    .await?;
                return Ok(
                    json!({"capacity":e["capacity"],"occupied":occupied,"seat":count["seat"]}),
                );
            }
            ("PUT", ["activities", _, "booking"]) => {
                let seat = id(&r.body["seat"])?;
                if !(1..=id(&e["capacity"])?).contains(&seat) {
                    return Err(INVALID);
                }
                if !open {
                    return Err(Error(409, "Активность уже началась."));
                }
                if conflict.is_some() {
                    return Err(Error(409, "На это время уже выбрана другая активность."));
                }
                let statement = "INSERT INTO activity_bookings(user_id,event_id,seat) VALUES($1,$2,$3) ON CONFLICT(user_id,event_id) DO UPDATE SET seat=excluded.seat";
                sqlx::query(statement)
                    .bind(uid)
                    .bind(key)
                    .bind(seat)
                    .execute(db)
                    .await
                    .map_err(|err| {
                        if err
                            .as_database_error()
                            .is_some_and(|d| d.is_unique_violation())
                        {
                            Error(409, "Это место уже заняли. Выбери другое.")
                        } else {
                            err.into()
                        }
                    })?;
                return Ok(json!({"seat":seat}));
            }
            _ => return Err(MISSING),
        }
    }
    if m != "GET" || p.len() != 1 {
        return Err(MISSING);
    }
    list.sort_by(|a, b| s(&a["start"]).cmp(s(&b["start"])));
    Ok(json!({"activities":list,"csrf_token":u["csrf_token"]}))
}
