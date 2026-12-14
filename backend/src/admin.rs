use super::*;

pub fn matches_query(r: &Input, row: &V, keys: &[&str]) -> bool {
    let text = keys
        .iter()
        .map(|k| s(&row[*k]))
        .collect::<Vec<_>>()
        .join(" ")
        .to_lowercase();
    r.param("q")
        .to_lowercase()
        .split_whitespace()
        .all(|word| text.contains(word))
}

pub async fn registration(db: &mut Db, uid: i64, restore: bool) -> Result<()> {
    let target = one!(db, "SELECT * FROM accounts WHERE id=$1", uid);
    if target["application_decision"] != "approved" {
        return Err(Error(409, "Нужна одобренная заявка."));
    }
    if restore {
        if !target["blocked_at"].is_null()
            || target["email_verified"] != 1 && target["username"].is_null()
        {
            return Err(Error(409, "Проверь доступ к аккаунту."));
        }
        run!(db, "DELETE FROM application_drafts WHERE user_id=$1", uid);
        if run!(
            db,
            "INSERT INTO event_registrations(user_id,status,created_at,confirmed_at) VALUES($1,'confirmed',$2,$2) ON CONFLICT(user_id) DO UPDATE SET status='confirmed',confirmed_at=$2,cancelled_at=NULL WHERE event_registrations.status!='confirmed'",
            uid,
            now()
        ) == 0
        {
            return Err(STALE);
        }
    } else if run!(
        db,
        "UPDATE event_registrations SET status='cancelled',cancelled_at=$1 WHERE user_id=$2 AND status='confirmed'",
        now(),
        uid
    ) == 0
    {
        return Err(STALE);
    }
    Ok(())
}

pub async fn audit(db: &mut Db, uid: i64, actor: i64, action: &str) -> Result<()> {
    run!(
        db,
        "INSERT INTO account_admin_log(target_id,actor_id,action,created_at) VALUES($1,$2,$3,$4)",
        uid,
        actor,
        action,
        now()
    );
    Ok(())
}

async fn moderate(db: &mut Db, b: &V, uid: i64, actor: i64) -> Result {
    run!(db, "SELECT id FROM users WHERE id=$1 FOR UPDATE", uid);
    let a = one!(db, "SELECT * FROM accounts WHERE id=$1", uid);
    if a.is_null() {
        return Err(MISSING);
    }
    if uid == actor || auth::protected(s(&a["email"])) {
        return Err(DENIED);
    }
    let action = required(&b["action"], 40)?;
    let changed = match action {
        "block" | "revoke_sessions" => {
            if action == "block" {
                let reason = s(&b["reason"]);
                if reason.chars().count() > 240 {
                    return Err(INVALID);
                }
                if run!(
                    db,
                    "INSERT INTO account_blocks VALUES($1,$2,$3) ON CONFLICT DO NOTHING",
                    uid,
                    reason,
                    now()
                ) == 0
                {
                    return Err(STALE);
                }
            }
            run!(db, "DELETE FROM sessions WHERE user_id=$1", uid);
            run!(
                db,
                "DELETE FROM email_tokens WHERE user_id=$1 AND used_at IS NULL",
                uid
            );
            1
        }
        "unblock" => run!(db, "DELETE FROM account_blocks WHERE user_id=$1", uid),
        "clear_personal_details" => applications::clear(db, uid).await?,
        "clear_event_data" | "clear_application" => {
            let mut n = run!(db, "DELETE FROM applications WHERE user_id=$1", uid);
            if n > 0 || action == "clear_event_data" {
                n += run!(db, "DELETE FROM event_registrations WHERE user_id=$1", uid);
                n += run!(db, "DELETE FROM application_drafts WHERE user_id=$1", uid);
            }
            n
        }
        "cancel_registration" | "restore_registration" => {
            registration(db, uid, action == "restore_registration").await?;
            1
        }
        "delete_account" => {
            if s(&b["confirmation"]).to_lowercase()
                != a["username"].as_str().unwrap_or(s(&a["email"]))
            {
                return Err(INVALID);
            }
            run!(
                db,
                "DELETE FROM night_people WHERE user_id=$1 AND team_role=''",
                uid
            );
            run!(db, "DELETE FROM users WHERE id=$1", uid)
        }
        _ => return Err(INVALID),
    };
    if changed == 0 {
        return Err(STALE);
    }
    audit(db, uid, actor, action).await?;
    Ok(json!({"action":action}))
}

async fn accounts(db: &mut Db, r: &Input, uid: Option<i64>) -> Result {
    let mut list = rows!(
        db,
        "SELECT * FROM accounts WHERE $1::bigint IS NULL OR id=$1 ORDER BY id DESC",
        uid
    );
    let history = rows!(
        db,
        "SELECT l.target_id,l.actor_id,l.action,l.created_at,u.name actor_name FROM account_admin_log l LEFT JOIN users u ON u.id=l.actor_id WHERE $1::bigint IS NULL OR target_id=$1 ORDER BY l.id DESC LIMIT 20",
        uid
    );
    if uid.is_none() {
        list.retain(|a| {
            if !matches_query(r, a, &["name", "username", "email", "telegram"]) {
                return false;
            }
            let status = match r.param("status") {
                "active" => a["blocked_at"].is_null(),
                "blocked" => !a["blocked_at"].is_null(),
                "unverified" => a["email_verified"] == 0 && a["username"].is_null(),
                _ => true,
            };
            status
                && match r.param("data") {
                    "has_registration" => a["registration_status"] == "confirmed",
                    "has_application" => !a["application_id"].is_null(),
                    _ => true,
                }
        });
    }
    for a in &mut list {
        a["protected"] = json!(auth::protected(s(&a["email"])));
        a.as_object_mut().unwrap().remove("telegram");
        if !a["username"].is_null() {
            a["email"] = V::Null
        }
    }
    if uid.is_some() {
        return Ok(json!({"account":list.pop().ok_or(MISSING)?,"history":history}));
    }
    let offset = r.offset()?;
    Ok(json!({
        "accounts":list.iter().skip(offset).take(30).collect::<Vec<_>>(),
        "history": history,"hasMore":list.len().saturating_sub(offset)>30
    }))
}

async fn people(db: &mut Db, r: &Input) -> Result {
    let list = rows!(db, "SELECT * FROM roster ORDER BY lower(name),id");
    let mut total = 0;
    let mut arrived = 0;
    let mut filtered = vec![];
    for a in list {
        let active = a["team_role"] != "" || a["participation"] == "confirmed";
        let here = !a["arrived_at"].is_null();
        if active {
            total += 1;
            if here {
                arrived += 1
            }
        }
        let visible = match r.param("presence") {
            "expected" => active && !here,
            "arrived" => active && here,
            "cancelled" => a["participation"] == "cancelled",
            _ => active,
        };
        let role = match r.param("role") {
            "" => true,
            "participant" => a["participation"] == "confirmed",
            v => a["team_role"] == v,
        };
        if visible
            && role
            && matches_query(
                r,
                &a,
                &[
                    "name",
                    "contact",
                    "assignment",
                    "account_username",
                    "account_email",
                ],
            )
        {
            filtered.push(a)
        }
    }
    let offset = r.offset()?;
    Ok(json!({
        "total":total,
        "arrived": arrived,"hasMore":filtered.len().saturating_sub(offset)>50,
        "people": filtered.iter().skip(offset).take(50).collect::<Vec<_>>()
    }))
}

async fn person(db: &mut Db, b: &V, mut pid: Option<i64>, actor: i64, actions: bool) -> Result {
    let a = if let Some(key) = pid {
        run!(
            db,
            "SELECT id FROM night_people WHERE id=$1 FOR UPDATE",
            key
        );
        let row = one!(db, "SELECT * FROM roster WHERE id=$1", key);
        if row.is_null() {
            return Err(MISSING);
        }
        if row["revision"] != b["revision"] {
            return Err(STALE);
        }
        row
    } else {
        V::Null
    };
    if actions {
        let action = s(&b["action"]);
        match action {
            "arrive" | "undo_arrival" => {
                if a["team_role"] == "" && a["participation"] != "confirmed" {
                    return Err(STALE);
                }
                run!(
                    db,
                    "UPDATE night_people SET arrived_at=$1,revision=revision+1 WHERE id=$2",
                    (action == "arrive").then(now),
                    pid
                );
            }
            "remove_team" => {
                if a["team_role"] == "" {
                    return Err(STALE);
                }
                if a["participation"].is_null() {
                    run!(db, "DELETE FROM night_people WHERE id=$1", pid);
                } else {
                    run!(
                        db,
                        "UPDATE night_people SET team_role='',name='',assignment='',contact='',revision=revision+1,arrived_at=CASE WHEN $1 THEN NULL ELSE arrived_at END WHERE id=$2",
                        a["participation"] == "cancelled",
                        pid
                    );
                }
            }
            "cancel" | "restore" => {
                let uid = id(&a["user_id"])?;
                let restore = action == "restore";
                if a["participation"] != if restore { "cancelled" } else { "confirmed" } {
                    return Err(STALE);
                }
                registration(db, uid, restore).await?;
                audit(
                    db,
                    uid,
                    actor,
                    if restore {
                        "restore_registration"
                    } else {
                        "cancel_registration"
                    },
                )
                .await?;
            }
            _ => return Err(INVALID),
        }
    } else {
        let name = required(&b["name"], 300)?;
        let contact = s(&b["contact"]);
        let assignment = s(&b["assignment"]);
        let role = b["team_role"].as_str().ok_or(INVALID)?;
        if !matches!(
            role,
            "" | "organizer" | "duty" | "volunteer" | "speaker" | "guest" | "other"
        ) || role.is_empty() && a["participation"].is_null()
            || contact.chars().count() > 254
            || assignment.chars().count() > 300
        {
            return Err(INVALID);
        }
        let identity = s(&b["account_email"]).to_lowercase();
        let mut uid = a["user_id"].as_i64();
        if !identity.is_empty() && uid.is_none() {
            let account = one!(
                db,
                "SELECT id FROM accounts WHERE coalesce(username,email)=$1",
                identity
            );
            let key = id(&account["id"]).map_err(|_| Error(422, "Аккаунт не найден."))?;
            let existing = one!(
                db,
                "SELECT id,team_role FROM night_people WHERE user_id=$1 FOR UPDATE",
                key
            );
            if !existing.is_null() {
                if pid.is_none() || existing["team_role"] != "" {
                    return Err(Error(409, "Этот аккаунт уже есть в списке."));
                }
                run!(db, "DELETE FROM night_people WHERE id=$1", pid);
                pid = existing["id"].as_i64();
                run!(
                    db,
                    "UPDATE night_people SET arrived_at=coalesce(arrived_at,$1) WHERE id=$2",
                    a["arrived_at"].as_str(),
                    pid
                );
            }
            uid = Some(key);
        }
        if let Some(key) = pid {
            run!(
                db,
                "UPDATE night_people SET name=$1,contact=$2,assignment=$3,team_role=$4,user_id=$5,revision=revision+1,arrived_at=CASE WHEN $6 THEN NULL ELSE arrived_at END WHERE id=$7",
                name,
                contact,
                assignment,
                role,
                uid,
                role.is_empty() && a["participation"] == "cancelled",
                key
            );
        } else {
            let statement = "INSERT INTO night_people(name,contact,assignment,team_role,user_id) VALUES($1,$2,$3,$4,$5) RETURNING id";
            pid = Some(
                sqlx::query_scalar(statement)
                    .bind(name)
                    .bind(contact)
                    .bind(assignment)
                    .bind(role)
                    .bind(uid)
                    .fetch_one(db)
                    .await?,
            );
        }
    }
    Ok(json!({"id":pid}))
}

pub async fn handle(db: &mut Db, m: &str, p: &[&str], r: &Input, actor: i64) -> Result {
    match (m, p) {
        ("GET", ["admin", "accounts"]) => accounts(db, r, None).await,
        ("GET", ["admin", "accounts", key]) => accounts(db, r, Some(number(key)?)).await,
        ("POST", ["admin", "accounts", key, "actions"]) => {
            moderate(db, &r.body, number(key)?, actor).await
        }
        ("GET", ["admin", "people"]) => people(db, r).await,
        ("POST", ["admin", "people"]) => person(db, &r.body, None, actor, false).await,
        ("PUT", ["admin", "people", key]) => {
            person(db, &r.body, Some(number(key)?), actor, false).await
        }
        ("POST", ["admin", "people", key, "actions"]) => {
            person(db, &r.body, Some(number(key)?), actor, true).await
        }
        _ => Err(MISSING),
    }
}
