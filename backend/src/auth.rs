use super::*;
use base64::{Engine, engine::general_purpose::URL_SAFE};
use lettre::{
    AsyncSmtpTransport, AsyncTransport, Message, Tokio1Executor,
    transport::smtp::authentication::Credentials,
};
use sha2::{Digest, Sha256};
use subtle::ConstantTimeEq;
const LOCAL: &str = "admin@localhost.test";
const RESERVED: &str = "@account.solyanka.invalid";
const LOGIN: Error = Error(401, "Неверный логин или пароль");
const MAIL: Error = Error(503, "Не удалось отправить письмо.");
const EXPIRED: Error = Error(400, "Ссылка недействительна или устарела");

pub fn hash(s: &str) -> String {
    format!("{:x}", Sha256::digest(s))
}

fn token() -> String {
    format!("{}{}", Uuid::new_v4().simple(), Uuid::new_v4().simple())
}

fn listed(k: &str, email: &str) -> bool {
    env(k).split(',').any(|a| a.trim().to_lowercase() == email)
}

pub fn protected(email: &str) -> bool {
    email == LOCAL
        || listed("SOLYANKA_ADMIN_EMAILS", email)
        || listed("SOLYANKA_LEAD_EMAILS", email)
}

pub fn role(u: &V) -> &'static str {
    let email = s(&u["email"]);
    if u["email_verified"] != 1 {
        "participant"
    } else if email == LOCAL || listed("SOLYANKA_ADMIN_EMAILS", email) {
        "admin"
    } else if listed("SOLYANKA_LEAD_EMAILS", email) {
        "lead"
    } else {
        "participant"
    }
}

pub async fn session(db: &mut Db, r: &Input, write: bool) -> Result {
    let u = one!(
        db,
        "SELECT u.id,u.name,u.email,u.email_verified,l.username,t.csrf_token FROM sessions t JOIN users u ON u.id=t.user_id LEFT JOIN account_logins l ON l.user_id=u.id LEFT JOIN account_blocks b ON b.user_id=u.id WHERE t.token_hash=$1 AND t.expires_at>extract(epoch FROM now()) AND b.user_id IS NULL",
        r.cookie()
    );
    if u.is_null() || u["email"] == LOCAL && !r.local {
        return Err(Error(401, "Войдите в аккаунт"));
    }
    if write {
        if !bool::from(
            r.h("x-csrf-token")
                .as_bytes()
                .ct_eq(s(&u["csrf_token"]).as_bytes()),
        ) {
            return Err(DENIED);
        }
        run!(
            db,
            "SELECT id FROM users WHERE id=$1 FOR UPDATE",
            id(&u["id"])?
        );
        if one!(db, "SELECT 1 FROM sessions WHERE token_hash=$1", r.cookie()).is_null() {
            return Err(DENIED);
        }
    }
    Ok(u)
}

pub async fn profile(db: &mut Db, u: &V) -> Result {
    let uid = id(&u["id"])?;
    let a = one!(
        db,
        "SELECT a.id,coalesce(d.decision,'pending') decision,a.given_name='' missing FROM applications a LEFT JOIN application_decisions d ON d.application_id=a.id WHERE a.user_id=$1",
        uid
    );
    let reg = if a["decision"] == "approved" {
        one!(
            db,
            "SELECT status,created_at,confirmed_at FROM event_registrations WHERE user_id=$1",
            uid
        )
    } else {
        V::Null
    };
    let ticket = if reg["status"] == "confirmed" {
        let t = one!(
            db,
            "SELECT quote,track,artist,consent_name FROM participant_tickets WHERE application_id=$1",
            s(&a["id"])
        );
        json!({"id":a["id"],"started":!t.is_null(),"consent":t["consent_name"],"song":if t["quote"].is_null(){V::Null}else{json!({"quote":t["quote"],"track":t["track"],"artist":t["artist"]})}})
    } else {
        V::Null
    };
    let email = u["username"].is_null().then_some(&u["email"]);
    Ok(json!({
        "role":role(u),
        "user": {"email":email,
        "username": u["username"],
        "name": u["name"],
        "email_verified": u["email_verified"]==1},
        "can_apply": email.is_none()||u["email_verified"]==1,
        "registration": reg,
        "application_decision": a["decision"],
        "application_details_required": a["missing"]==true,
        "csrf_token": u["csrf_token"],
        "ticket": ticket
    }))
}

pub fn cookie(data: V, raw: &str, status: u16) -> Response {
    let age = if raw.is_empty() { 0 } else { 604800 };
    let secure = if dev() { "" } else { "; Secure" };
    (
        StatusCode::from_u16(status).unwrap(),
        [(
            "set-cookie",
            format!(
                "solyanka_session={raw}; Path=/; Max-Age={age}; HttpOnly; SameSite=lax{secure}"
            ),
        )],
        Json(data),
    )
        .into_response()
}

async fn password(value: &str, stored: Option<String>) -> Result<String> {
    static LIMIT: tokio::sync::Semaphore = tokio::sync::Semaphore::const_new(4);
    let permit = LIMIT.acquire().await.unwrap();
    let value = value.to_owned();
    tokio::task::spawn_blocking(move || {
        let _permit = permit;
        let salt = match &stored {
            Some(encoded) => URL_SAFE
                .decode(encoded.split('$').nth(4).unwrap_or(""))
                .unwrap_or_default(),
            None => Uuid::new_v4().as_bytes().to_vec(),
        };
        let mut out = [0; 32];
        openssl::pkcs5::scrypt(value.as_bytes(), &salt, 32768, 8, 3, 64 << 20, &mut out)
            .map_err(|_| Error(500, "Ошибка проверки пароля"))?;
        let encoded = format!(
            "scrypt$32768$8$3${}${}",
            URL_SAFE.encode(salt),
            URL_SAFE.encode(out)
        );
        if let Some(old) = stored
            && !bool::from(old.as_bytes().ct_eq(encoded.as_bytes()))
        {
            return Err(LOGIN);
        }
        Ok(encoded)
    })
    .await
    .map_err(|_| LOGIN)?
}

pub async fn issue(db: &mut Db, uid: i64, purpose: &str, r: &Input) -> Result<String> {
    let raw = token();
    let base = if dev() {
        r.h("origin").to_owned()
    } else {
        env("SOLYANKA_PUBLIC_URL")
    };
    if !dev()
        && (!base.starts_with("https://")
            || env("SOLYANKA_SMTP_HOST").is_empty()
            || env("SOLYANKA_SMTP_FROM").is_empty())
    {
        return Err(MAIL);
    }
    let (page, ttl) = if purpose == "verify" {
        ("verify", 86400)
    } else {
        ("reset-password", 3600)
    };
    run!(
        db,
        "DELETE FROM email_tokens WHERE user_id=$1 AND purpose=$2 AND used_at IS NULL",
        uid,
        purpose
    );
    run!(
        db,
        "INSERT INTO email_tokens(token_hash,user_id,purpose,expires_at,created_at) VALUES($1,$2,$3,$4,$5)",
        hash(&raw),
        uid,
        purpose,
        Utc::now().timestamp() + ttl,
        now()
    );
    Ok(format!("{}/{page}#token={raw}", base.trim_end_matches('/')))
}

pub async fn send(email: &str, link: String, purpose: &str) -> Result {
    if dev() {
        return Ok(json!({"message":"Проверь почту.","debug_link":link}));
    }
    let port = env("SOLYANKA_SMTP_PORT").parse().unwrap_or(587);
    let host = env("SOLYANKA_SMTP_HOST");
    let mut builder = if port == 465 {
        AsyncSmtpTransport::<Tokio1Executor>::relay(&host)
    } else {
        AsyncSmtpTransport::<Tokio1Executor>::starttls_relay(&host)
    }
    .map_err(|_| MAIL)?
    .port(port);
    let user = env("SOLYANKA_SMTP_USER");
    if !user.is_empty() {
        builder = builder.credentials(Credentials::new(user, env("SOLYANKA_SMTP_PASSWORD")))
    }
    let subject = if purpose == "verify" {
        "Подтверждение почты"
    } else {
        "Восстановление пароля"
    };
    let text = format!(
        "{subject} — THERE YOU ARE\n{link}\nЕсли вы не запрашивали это письмо, проигнорируйте его."
    );
    let message = Message::builder()
        .from(env("SOLYANKA_SMTP_FROM").parse().map_err(|_| MAIL)?)
        .to(email.parse().map_err(|_| MAIL)?)
        .subject(subject)
        .body(text)
        .map_err(|_| MAIL)?;
    builder.build().send(message).await.map_err(|_| MAIL)?;
    Ok(msg("Проверь почту."))
}

pub async fn limit(db: &mut Db, key: &str, max: i64, window: i64) -> Result<()> {
    let timestamp = Utc::now().timestamp();
    let count: i64 = sqlx::query_scalar(
        "INSERT INTO rate_limits VALUES($1,$2,1)
         ON CONFLICT(key) DO UPDATE SET
            attempts=CASE WHEN rate_limits.window_start<=$3 THEN 1 ELSE rate_limits.attempts+1 END,
            window_start=CASE WHEN rate_limits.window_start<=$3 THEN $2 ELSE rate_limits.window_start END
         RETURNING attempts"
    )
    .bind(hash(key)).bind(timestamp).bind(timestamp-window).fetch_one(db).await?;
    if count > max {
        return Err(Error(429, "Слишком много попыток. Попробуй позже."));
    }
    Ok(())
}

pub async fn public(pool: &PgPool, r: &Input, action: &str) -> Result<Response> {
    let b = &r.body;
    let pass = b["password"].as_str().unwrap_or("");
    if pass.chars().count() > 128
        || matches!(action, "reset-password" | "register" | "register-username")
            && pass.chars().count() < 12
    {
        return Err(INVALID);
    }
    if matches!(action, "reset-password" | "verify") {
        let key = hash(required(&b["token"], 200)?);
        let purpose = if action == "verify" {
            "verify"
        } else {
            "reset"
        };
        let mut db = pool.begin().await?;
        let statement = "UPDATE email_tokens SET used_at=$1 WHERE token_hash=$2 AND purpose=$3 AND used_at IS NULL AND expires_at>extract(epoch FROM now()) RETURNING user_id";
        let uid: i64 = sqlx::query_scalar(statement)
            .bind(now())
            .bind(key)
            .bind(purpose)
            .fetch_optional(&mut *db)
            .await?
            .ok_or(EXPIRED)?;
        if action == "verify" {
            run!(db, "UPDATE users SET email_verified=1 WHERE id=$1", uid);
        } else {
            let encoded = password(pass, None).await?;
            run!(
                db,
                "UPDATE users SET password_hash=$1 WHERE id=$2",
                encoded,
                uid
            );
            run!(db, "DELETE FROM sessions WHERE user_id=$1", uid);
        }
        db.commit().await?;
        return Ok(Json(msg(if action == "verify" {
            "Почта подтверждена."
        } else {
            "Пароль изменён. Войди снова."
        }))
        .into_response());
    }
    let username = action == "register-username";
    let mut email = required(&b[if username { "username" } else { "email" }], 254)?.to_lowercase();
    let (max, window) = if action == "login" {
        (30, 600)
    } else {
        (10, 3600)
    };
    {
        let mut db = pool.acquire().await?;
        limit(&mut db, &format!("{action}:ip:{}", r.ip), max, window).await?;
        limit(
            &mut db,
            &format!("{action}:identity:{email}"),
            max / 2,
            window,
        )
        .await?;
    }
    let raw = token();
    if action == "login" {
        if email == "admin" {
            email = LOCAL.into()
        }
        if email.ends_with(RESERVED) || email == LOCAL && !r.local {
            return Err(LOGIN);
        }
        let statement = "SELECT u.id,password_hash FROM users u LEFT JOIN account_logins l ON u.id=l.user_id WHERE coalesce(l.username,u.email)=$1";
        let row = sqlx::query_as::<_, (i64, String)>(statement)
            .bind(&email)
            .fetch_optional(pool)
            .await?;
        let encoded = password(
            pass,
            Some(row.as_ref().map(|x| x.1.clone()).unwrap_or_default()),
        )
        .await?;
        let uid = row.ok_or(LOGIN)?.0;
        let mut tx = pool.begin().await?;
        if one!(
            tx,
            "SELECT id FROM users WHERE id=$1 AND password_hash=$2 FOR UPDATE",
            uid,
            encoded
        )
        .is_null()
        {
            return Err(LOGIN);
        }
        if !one!(
            tx,
            "SELECT user_id FROM account_blocks WHERE user_id=$1",
            uid
        )
        .is_null()
        {
            return Err(Error(403, "Аккаунт заблокирован."));
        }
        create_session(&mut tx, uid, &raw).await?;
        tx.commit().await?;
        return Ok(cookie(msg("Вход выполнен"), &raw, 200));
    }
    if !username
        && (!regex::Regex::new(r"^[^\s@]+@[^\s@]+\.[^\s@]+$")
            .unwrap()
            .is_match(&email)
            || email == LOCAL
            || email.ends_with(RESERVED))
    {
        return Err(INVALID);
    }
    if action == "forgot-password" {
        let mut tx = pool.begin().await?;
        let u = one!(
            tx,
            "SELECT id FROM users WHERE email=$1 AND NOT EXISTS(SELECT 1 FROM account_blocks WHERE user_id=users.id) FOR UPDATE",
            &email
        );
        let mut result = msg("Если аккаунт существует, письмо будет отправлено.");
        if !u.is_null() {
            let link = issue(&mut tx, id(&u["id"])?, "reset", r).await?;
            tx.commit().await?;
            if let Ok(mail) = send(&email, link, "reset").await {
                result["debug_link"] = mail["debug_link"].clone()
            }
        }
        return Ok(Json(result).into_response());
    }
    let name = required(&b["name"], 80)?
        .split_whitespace()
        .collect::<Vec<_>>()
        .join(" ");
    if name.chars().count() < 2
        || username
            && (!regex::Regex::new("^[a-z0-9_]{3,24}$")
                .unwrap()
                .is_match(&email)
                || matches!(email.as_str(), "admin" | "administrator"))
    {
        return Err(INVALID);
    }
    let addr = if username {
        format!("{}{RESERVED}", token())
    } else {
        email.clone()
    };
    let encoded = password(pass, None).await?;
    let mut tx = pool.begin().await?;
    let uid: i64 = sqlx::query_scalar(
        "INSERT INTO users(name,email,password_hash,created_at) VALUES($1,$2,$3,$4) RETURNING id",
    )
    .bind(name)
    .bind(addr)
    .bind(encoded)
    .bind(now())
    .fetch_one(&mut *tx)
    .await?;
    if username {
        run!(tx, "INSERT INTO account_logins VALUES($1,$2)", uid, &email);
    }
    create_session(&mut tx, uid, &raw).await?;
    let mut data = msg("Аккаунт создан.");
    if username {
        tx.commit().await?
    } else {
        let link = issue(&mut tx, uid, "verify", r).await?;
        tx.commit().await?;
        data = send(&email, link, "verify")
            .await
            .unwrap_or_else(|_| msg("Запроси письмо повторно в кабинете."))
    }
    Ok(cookie(data, &raw, 201))
}

async fn create_session(db: &mut Db, uid: i64, raw: &str) -> Result<()> {
    run!(
        db,
        "DELETE FROM sessions WHERE expires_at<=extract(epoch FROM now())"
    );
    run!(
        db,
        "INSERT INTO sessions VALUES($1,$2,$3,$4,$5)",
        hash(raw),
        uid,
        token(),
        Utc::now().timestamp() + 604800,
        now()
    );
    Ok(())
}
