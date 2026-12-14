use super::*;

pub async fn download(db: &mut Db, aid: &str, kind: &str) -> Result<Response> {
    let query = if kind == "essay" {
        "SELECT essay_name,essay FROM applications WHERE id=$1"
    } else {
        "SELECT consent_name,consent FROM participant_tickets WHERE application_id=$1 AND consent IS NOT NULL"
    };
    let (name, data): (String, Vec<u8>) = sqlx::query_as(query)
        .bind(aid)
        .fetch_optional(db)
        .await?
        .ok_or(MISSING)?;
    Ok((
        [
            ("content-type", "application/octet-stream".to_owned()),
            (
                "content-disposition",
                format!(
                    "attachment; filename*=UTF-8''{}",
                    urlencoding::encode(&name)
                ),
            ),
        ],
        data,
    )
        .into_response())
}

pub async fn clear(db: &mut Db, uid: i64) -> Result<u64> {
    let n = run!(db, "DELETE FROM application_drafts WHERE user_id=$1", uid);
    let a = run!(
        db,
        "UPDATE applications SET given_name='',family_name='',patronymic='',telegram='',reviewed=0 WHERE user_id=$1 AND given_name!=''",
        uid
    );
    if a > 0 {
        for table in [
            "application_reviews",
            "participant_tickets",
            "application_decisions",
        ] {
            run!(
                db,
                &format!(
                    "DELETE FROM {table} WHERE application_id IN (SELECT id FROM applications WHERE user_id=$1)"
                ),
                uid
            );
        }
        run!(db, "DELETE FROM event_registrations WHERE user_id=$1", uid);
    }
    Ok(n + a)
}

fn filename(name: &str) -> Result<String> {
    if name.is_empty() || name.chars().count() > 200 {
        return Err(INVALID);
    }
    Ok(name.replace(|c: char| c.is_control() || matches!(c, '/' | '\\'), "_"))
}

async fn personal(db: &mut Db, r: &Input, m: &str, p: &[&str], uid: i64) -> Result {
    let b = &r.body;
    let cancelled = !one!(
        db,
        "SELECT 1 FROM event_registrations WHERE user_id=$1 AND status='cancelled'",
        uid
    )
    .is_null();
    match (m, p) {
        ("GET", ["application"]) => {}
        ("DELETE", ["application", "details"]) => {
            if cancelled {
                run!(db, "DELETE FROM application_drafts WHERE user_id=$1", uid);
            } else {
                clear(db, uid).await?;
            }
        }
        ("PUT", ["application", "details"]) => {
            let g = required(&b["givenName"], 100).map_err(|_| Error(400, "Проверь имя."))?;
            let f = required(&b["familyName"], 100)?;
            let a = required(&b["patronymic"], 100)?;
            let t = s(&b["telegram"])
                .strip_prefix('@')
                .unwrap_or(s(&b["telegram"]));
            if !regex::Regex::new("^[a-zA-Z0-9_]{1,32}$")
                .unwrap()
                .is_match(t)
            {
                return Err(Error(400, "Проверь Telegram."));
            }
            let t = format!("@{t}");
            if !cancelled
                && !one!(db, "SELECT id FROM applications WHERE user_id=$1", uid).is_null()
            {
                if run!(
                    db,
                    "UPDATE applications SET given_name=$1,family_name=$2,patronymic=$3,telegram=$4,submitted_at=$5 WHERE user_id=$6 AND given_name=''",
                    g,
                    f,
                    a,
                    t,
                    now(),
                    uid
                ) == 0
                {
                    return Err(STALE);
                }
            } else {
                run!(
                    db,
                    "INSERT INTO application_drafts VALUES($1,$2,$3,$4,$5) ON CONFLICT(user_id) DO UPDATE SET given_name=$2,family_name=$3,patronymic=$4,telegram=$5",
                    uid,
                    g,
                    f,
                    a,
                    t
                );
            }
        }
        ("POST", ["application"]) => {
            let meta: V = serde_json::from_str(
                &urlencoding::decode(r.h("x-application-details")).map_err(|_| INVALID)?,
            )
            .map_err(|_| Error(400, "Укажи название файла."))?;
            let name = filename(s(&meta["filename"]))?;
            if r.raw.is_empty()
                || !matches!(
                    name.to_lowercase().rsplit('.').next(),
                    Some("pdf" | "docx" | "txt")
                )
            {
                return Err(Error(400, "Прикрепи эссе в PDF, DOCX или TXT."));
            }
            if cancelled {
                run!(db, "DELETE FROM event_registrations WHERE user_id=$1", uid);
                run!(db, "DELETE FROM applications WHERE user_id=$1", uid);
            }
            if run!(
                db,
                "INSERT INTO applications(id,user_id,given_name,family_name,patronymic,telegram,essay_name,essay,submitted_at) SELECT $1,user_id,given_name,family_name,patronymic,telegram,$2,$3,$4 FROM application_drafts WHERE user_id=$5",
                Uuid::new_v4().to_string(),
                name,
                r.raw.as_ref(),
                now(),
                uid
            ) == 0
            {
                return Err(Error(409, "Сначала сохрани данные заявки."));
            }
            run!(db, "DELETE FROM application_drafts WHERE user_id=$1", uid);
        }
        _ => return Err(MISSING),
    }
    let a = one!(
        db,
        "SELECT given_name,family_name,patronymic,telegram,essay_name,submitted_at,decision,participation,details_required FROM reviews WHERE user_id=$1 AND participation IS DISTINCT FROM 'cancelled'",
        uid
    );
    let d = one!(
        db,
        "SELECT given_name,family_name,patronymic,telegram FROM application_drafts WHERE user_id=$1",
        uid
    );
    Ok(json!({"application":a,"details":d}))
}

async fn ticket(db: &mut Db, m: &str, p: &[&str], r: &Input, uid: i64, aid: &str) -> Result {
    if one!(
        db,
        "SELECT 1 FROM reviews WHERE user_id=$1 AND id=$2 AND participation='confirmed'",
        uid,
        aid
    )
    .is_null()
    {
        return Err(DENIED);
    }
    let b = &r.body;
    match (m, p) {
        ("POST", ["start"]) => {
            run!(
                db,
                "INSERT INTO participant_tickets(application_id,started_at) VALUES($1,$2) ON CONFLICT DO NOTHING",
                aid,
                now()
            );
            Ok(json!({"started":true}))
        }
        ("PUT", []) => {
            let q = required(&b["quote"], 100)?;
            let t = required(&b["track"], 42)?;
            let a = required(&b["artist"], 42)?;
            if run!(
                db,
                "UPDATE participant_tickets SET quote=$1,track=$2,artist=$3 WHERE application_id=$4",
                q,
                t,
                a,
                aid
            ) == 0
            {
                return Err(STALE);
            }
            Ok(json!({"quote":q,"track":t,"artist":a}))
        }
        ("DELETE" | "PUT", ["consent"]) => {
            let (name, data) = if m == "DELETE" {
                (None, None)
            } else {
                let name =
                    filename(&urlencoding::decode(r.h("x-file-name")).map_err(|_| INVALID)?)?;
                let signature: &[u8] = match name.to_lowercase().rsplit('.').next() {
                    Some("pdf") => b"%PDF-",
                    Some("jpg" | "jpeg") => b"\xff\xd8\xff",
                    Some("png") => b"\x89PNG\r\n\x1a\n",
                    _ => return Err(INVALID),
                };
                if !r.raw.starts_with(signature) {
                    return Err(Error(400, "Проверь формат согласия."));
                }
                (Some(name), Some(r.raw.as_ref()))
            };
            if run!(
                db,
                "UPDATE participant_tickets SET consent_name=$1,consent=$2 WHERE application_id=$3 AND quote IS NOT NULL",
                &name,
                data,
                aid
            ) == 0
            {
                return Err(STALE);
            }
            Ok(json!({"consent":name}))
        }
        _ => Err(MISSING),
    }
}

fn stage(a: &V) -> &'static str {
    if a["priority"].is_number() {
        "ranked"
    } else if a["decision"] == "pending" && a["details_required"] == 0 {
        "unrated"
    } else {
        ""
    }
}

async fn queue(db: &mut Db, r: &Input) -> Result {
    let mut list = rows!(
        db,
        "SELECT * FROM reviews ORDER BY priority NULLS LAST,submitted_at DESC,id DESC"
    );
    let mut counts = json!({"all":0,"ranked":0,"unrated":0,"1":0,"2":0,"3":0,"4":0});
    let filter = r.param("stage");
    list.retain(|a| {
        if !admin::matches_query(
            r,
            a,
            &[
                "family_name",
                "given_name",
                "patronymic",
                "telegram",
                "username",
                "email",
                "account_name",
            ],
        ) {
            return false;
        }
        if ["favorite", "recheck"]
            .iter()
            .any(|k| matches!(r.param(k), "true" | "1") && a[*k] != 1)
            || matches!(r.param("unreviewed"), "true" | "1") && a["reviewed"] != 0
        {
            return false;
        }
        let decision = if a["details_required"] == 1 {
            "incomplete"
        } else {
            s(&a["decision"])
        };
        if !matches!(r.param("decision"), "" | "all") && r.param("decision") != decision {
            return false;
        }
        let priority = a["priority"].to_string();
        for key in ["all", stage(a), &priority] {
            if counts[key].is_number() {
                counts[key] = json!(counts[key].as_u64().unwrap() + 1)
            }
        }
        matches!(filter, "" | "all") || filter == stage(a) || filter == priority
    });
    let offset = r.offset()?;
    Ok(json!({
        "counts":counts,"hasMore":list.len().saturating_sub(offset)>50,
        "applications": list.into_iter().skip(offset).take(50).collect::<Vec<_>>()
    }))
}

async fn locked(db: &mut Db, aid: &str) -> Result {
    run!(
        db,
        "SELECT id FROM users WHERE id=(SELECT user_id FROM applications WHERE id=$1) FOR UPDATE",
        aid
    );
    let row = one!(db, "SELECT * FROM reviews WHERE id=$1", aid);
    if row.is_null() { Err(MISSING) } else { Ok(row) }
}

async fn decide(db: &mut Db, aid: &str, b: &V, actor: i64, bulk: bool) -> Result {
    let a = locked(db, aid).await?;
    let decision = if bulk {
        "approved"
    } else {
        required(&b["decision"], 10)?
    };
    if !matches!(decision, "approved" | "rejected" | "pending") {
        return Err(INVALID);
    }
    if bulk
        && (a["priority"].is_null()
            || a["decision"] != "pending"
            || b["revision"].is_null()
            || b["submitted_at"].is_null())
        || (!b["previous"].is_null() && a["decision"] != b["previous"])
        || ["submitted_at", "revision"]
            .iter()
            .any(|k| !b[*k].is_null() && a[*k] != b[*k])
        || a["details_required"] == 1 && decision != "pending"
        || decision == "approved" && a["recheck"] == 1
    {
        return Err(STALE);
    }
    if a["decision"] == decision {
        return Ok(json!({"decision":decision}));
    }
    let uid = id(&a["user_id"])?;
    run!(db, "DELETE FROM application_drafts WHERE user_id=$1", uid);
    if decision == "pending" {
        run!(
            db,
            "DELETE FROM application_decisions WHERE application_id=$1",
            aid
        );
    } else {
        run!(
            db,
            "INSERT INTO application_decisions VALUES($1,$2,$3) ON CONFLICT(application_id) DO UPDATE SET decision=$2,decided_at=$3",
            aid,
            decision,
            now()
        );
    }
    run!(db, "UPDATE applications SET reviewed=1 WHERE id=$1", aid);
    if decision == "approved" {
        admin::registration(db, uid, true).await?;
    } else {
        run!(db, "DELETE FROM event_registrations WHERE user_id=$1", uid);
    }
    admin::audit(db, uid, actor, &format!("application_{decision}")).await?;
    Ok(json!({"decision":decision}))
}

pub async fn handle(db: &mut Db, m: &str, p: &[&str], r: &Input, u: &V) -> Result {
    let uid = id(&u["id"])?;
    let b = &r.body;
    match (m, p) {
        (_, ["application", ..]) => {
            if m != "GET" && u["username"].is_null() && u["email_verified"] != 1 {
                return Err(DENIED);
            }
            personal(db, r, m, p, uid).await
        }
        (_, ["ticket", aid, tail @ ..]) => ticket(db, m, tail, r, uid, aid).await,
        ("GET", ["admin", "applications"]) => queue(db, r).await,
        ("GET", ["admin", "applications", aid]) => {
            let mut a = one!(
                db,
                "SELECT v.*,t.consent_name AS consent FROM reviews v LEFT JOIN participant_tickets t ON t.application_id=v.id WHERE v.id=$1",
                *aid
            );
            if a.is_null() {
                return Err(MISSING);
            }
            a["history"] = json!(rows!(
                db,
                "SELECT l.action,l.created_at,u.name actor FROM account_admin_log l LEFT JOIN users u ON u.id=l.actor_id WHERE l.target_id=$1 AND l.created_at>=$2 AND l.action IN ('application_approved','application_rejected','application_pending') ORDER BY l.id DESC LIMIT 20",
                id(&a["user_id"])?,
                s(&a["submitted_at"])
            ));
            Ok(a)
        }
        ("PATCH", ["admin", "applications", aid]) => {
            let reviewed = b["reviewed"].as_bool().ok_or(INVALID)?;
            if run!(
                db,
                "UPDATE applications SET reviewed=$1 WHERE id=$2",
                reviewed as i64,
                *aid
            ) == 0
            {
                return Err(MISSING);
            }
            Ok(json!({"reviewed":reviewed}))
        }
        ("PUT", ["admin", "applications", aid, "assessment"]) => {
            let n = if b["priority"].is_null() {
                None
            } else {
                Some(id(&b["priority"])?)
            };
            if n.is_some_and(|x| !(1..=4).contains(&x)) {
                return Err(INVALID);
            }
            let fav = b["favorite"].as_bool().ok_or(INVALID)?;
            let check = b["recheck"].as_bool().ok_or(INVALID)?;
            let a = locked(db, aid).await?;
            if a["reviewed"] != 1
                || a["decision"] != "pending"
                || a["details_required"] != 0
                || a["revision"] != b["revision"]
                || a["submitted_at"] != b["submitted_at"]
            {
                return Err(STALE);
            }
            let v = Uuid::new_v4().to_string();
            run!(
                db,
                "INSERT INTO application_reviews VALUES($1,$2,$3,$4,$5) ON CONFLICT(application_id) DO UPDATE SET priority=$2,favorite=$3,recheck=$4,revision=$5",
                *aid,
                n,
                fav as i64,
                check as i64,
                &v
            );
            Ok(json!({"revision":v}))
        }
        ("PATCH", ["admin", "applications", aid, "decision"]) => {
            decide(db, aid, b, uid, false).await
        }
        ("POST", ["admin", "applications", "approve"]) => {
            let mut group = b.as_array().ok_or(INVALID)?.iter().collect::<Vec<_>>();
            group.sort_by_key(|item| s(&item["id"]));
            if !(1..=50).contains(&group.len())
                || group.windows(2).any(|w| w[0]["id"] == w[1]["id"])
            {
                return Err(INVALID);
            }
            for item in &group {
                decide(db, required(&item["id"], 36)?, item, uid, true).await?;
            }
            Ok(json!({"approved":group.len()}))
        }
        _ => Err(MISSING),
    }
}
