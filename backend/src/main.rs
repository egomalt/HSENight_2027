use axum::{
    Json, Router,
    body::Bytes,
    extract::{ConnectInfo, DefaultBodyLimit, Query, State},
    http::{HeaderMap, Method, StatusCode, Uri},
    response::{IntoResponse, Response},
    routing::any,
};
use chrono::Utc;
use serde_json::{Value as V, json};
use sqlx::{PgConnection as Db, PgPool, postgres::PgPoolOptions};
use std::{collections::HashMap, net::SocketAddr};
use tower_http::services::{ServeDir, ServeFile};
use uuid::Uuid;
type Result<T = V> = std::result::Result<T, Error>;
#[derive(Debug)]
struct Error(u16, &'static str);

impl IntoResponse for Error {
    fn into_response(self) -> Response {
        (
            StatusCode::from_u16(self.0).unwrap(),
            Json(json!({"detail":self.1})),
        )
            .into_response()
    }
}
const INVALID: Error = Error(422, "Проверь заполненные поля.");
const DENIED: Error = Error(403, "Доступ закрыт.");
const MISSING: Error = Error(404, "Запись не найдена.");
const STALE: Error = Error(409, "Запись изменилась. Обнови страницу.");

impl From<sqlx::Error> for Error {
    fn from(e: sqlx::Error) -> Self {
        if let sqlx::Error::Database(ref d) = e {
            if d.is_unique_violation() {
                return Error(409, "Такая запись уже существует.");
            }
            if d.is_foreign_key_violation() {
                return STALE;
            }
        }
        eprintln!("database: {e}");
        Error(500, "Не удалось выполнить запрос.")
    }
}

fn now() -> String {
    Utc::now().to_rfc3339_opts(chrono::SecondsFormat::Secs, false)
}

fn env(k: &str) -> String {
    std::env::var(k).unwrap_or_default()
}

fn dev() -> bool {
    env("SOLYANKA_ENV") == "development"
}

fn s(v: &V) -> &str {
    v.as_str().unwrap_or("").trim()
}

fn id(v: &V) -> Result<i64> {
    v.as_i64().ok_or(INVALID)
}

fn number(v: &str) -> Result<i64> {
    v.parse().map_err(|_| INVALID)
}

fn required(v: &V, n: usize) -> Result<&str> {
    let t = s(v);
    if t.is_empty() || t.chars().count() > n {
        Err(INVALID)
    } else {
        Ok(t)
    }
}

fn msg(t: &str) -> V {
    json!({"message":t})
}
// Keep SQL parameters bound. The SELECT helpers return named JSON fields and
// represent missing optional rows with null, as expected by the existing UI.
macro_rules! run {
    ($db:expr, $query:expr $(, $value:expr)* $(,)?) => {
        sqlx::query($query)$(.bind($value))*.execute(&mut *$db).await?.rows_affected()
    };
}
macro_rules! one {
    ($db:expr, $query:literal $(, $value:expr)* $(,)?) => {
        sqlx::query_scalar::<_,V>(concat!("SELECT to_jsonb(x) FROM (", $query, ") x"))
            $(.bind($value))*.fetch_optional(&mut *$db).await?.unwrap_or(V::Null)
    };
}
macro_rules! rows {
    ($db:expr, $query:literal $(, $value:expr)* $(,)?) => {
        sqlx::query_scalar::<_,V>(concat!("SELECT to_jsonb(x) FROM (", $query, ") x"))
            $(.bind($value))*.fetch_all(&mut *$db).await?
    };
}
mod admin;
mod applications;
mod auth;
mod program;
struct Input {
    headers: HeaderMap,
    local: bool,
    ip: String,
    params: HashMap<String, String>,
    body: V,
    raw: Bytes,
}

impl Input {
    fn h(&self, k: &str) -> &str {
        self.headers
            .get(k)
            .and_then(|v| v.to_str().ok())
            .unwrap_or("")
    }
    fn param(&self, k: &str) -> &str {
        self.params.get(k).map(String::as_str).unwrap_or("")
    }
    fn offset(&self) -> Result<usize> {
        self.params
            .get("offset")
            .map_or(Ok(0), |v| v.parse().map_err(|_| INVALID))
    }
    fn cookie(&self) -> String {
        auth::hash(
            self.h("cookie")
                .split(';')
                .find_map(|x| x.trim().strip_prefix("solyanka_session="))
                .unwrap_or(""),
        )
    }
}

async fn handle(
    State(pool): State<PgPool>,
    ConnectInfo(peer): ConnectInfo<SocketAddr>,
    method: Method,
    uri: Uri,
    headers: HeaderMap,
    Query(params): Query<HashMap<String, String>>,
    raw: Bytes,
) -> Result<Response> {
    let path = uri
        .path()
        .trim_end_matches('/')
        .split('/')
        .skip(2)
        .collect::<Vec<_>>();
    let m = method.as_str();
    let upload = matches!(
        (m, path.as_slice()),
        ("POST", ["application"]) | ("PUT", ["ticket", _, "consent"])
    );
    let body = if upload || raw.is_empty() {
        V::Null
    } else {
        serde_json::from_slice(&raw).map_err(|_| INVALID)?
    };
    let host = headers
        .get("host")
        .and_then(|v| v.to_str().ok())
        .unwrap_or("");
    let local = dev()
        && peer.ip().is_loopback()
        && env("SOLYANKA_PUBLIC_URL").is_empty()
        && matches!(host.split(':').next(), Some("localhost" | "127.0.0.1"));
    if dev() && !local {
        return Err(DENIED);
    }
    // Only a configured reverse proxy that overwrites X-Real-IP may supply client addresses.
    let ip = if env("SOLYANKA_TRUSTED_PROXY").parse().ok() == Some(peer.ip()) {
        headers
            .get("x-real-ip")
            .and_then(|v| v.to_str().ok())
            .and_then(|s| s.parse().ok())
            .unwrap_or(peer.ip())
    } else {
        peer.ip()
    };
    let r = Input {
        headers,
        local,
        ip: ip.to_string(),
        params,
        body,
        raw,
    };
    if m != "GET" {
        let base = env("SOLYANKA_PUBLIC_URL");
        let origin = r.h("origin");
        if origin.is_empty()
            || !(origin == base.trim_end_matches('/')
                || local
                    && (origin == format!("http://{}", r.h("host"))
                        || matches!(origin, "http://localhost:3000" | "http://127.0.0.1:3000")))
        {
            return Err(DENIED);
        }
    }
    let p = path.as_slice();
    if let ["auth", action] = p
        && m == "POST"
        && matches!(
            *action,
            "register"
                | "register-username"
                | "login"
                | "forgot-password"
                | "reset-password"
                | "verify"
        )
    {
        return auth::public(&pool, &r, action).await;
    }
    if m == "GET" && p == ["schedule"] {
        let mut conn = pool.acquire().await?;
        return Ok(Json(program::public(&mut conn).await?).into_response());
    }
    let mut tx = pool.begin().await?;
    let db = &mut *tx;
    let u = auth::session(db, &r, m != "GET").await?;
    let uid = id(&u["id"])?;
    let role = auth::role(&u);
    if p.starts_with(&["admin"])
        && (role == "participant" || p.get(1) == Some(&"accounts") && role != "admin")
    {
        return Err(DENIED);
    }
    let mut status = StatusCode::OK;
    let value = match (m, p) {
        ("GET", ["auth", "me"]) => auth::profile(db, &u).await?,
        ("POST", ["auth", "logout"]) => {
            run!(db, "DELETE FROM sessions WHERE token_hash=$1", r.cookie());
            tx.commit().await?;
            return Ok(auth::cookie(msg("Вы вышли из аккаунта"), "", 200));
        }
        ("POST", ["auth", "resend-verification"]) => {
            auth::limit(db, &format!("resend:{uid}"), 3, 3600).await?;
            let link = auth::issue(db, uid, "verify", &r).await?;
            if u["email_verified"] == 1 || !u["username"].is_null() {
                return Err(STALE);
            }
            tx.commit().await?;
            return Ok(Json(auth::send(s(&u["email"]), link, "verify").await?).into_response());
        }
        ("POST" | "DELETE", ["registration"]) => {
            if m == "DELETE" {
                admin::registration(db, uid, false).await?;
                msg("Участие отменено.")
            } else {
                let a = auth::profile(db, &u).await?;
                if a["application_decision"] != "approved" {
                    return Err(DENIED);
                }
                if a["registration"]["status"] != "confirmed" {
                    return Err(STALE);
                }
                msg("Вы уже в списке участников.")
            }
        }
        ("GET", ["admin", "workspace"]) => json!({"manage_accounts":role=="admin"}),
        ("GET", ["admin", "applications", aid, kind @ ("essay" | "consent")]) => {
            return applications::download(db, aid, kind).await;
        }
        (_, ["admin", "schedule"] | ["activities", ..]) => {
            program::handle(db, m, p, &r, &u).await?
        }
        (_, ["admin", "people" | "accounts", ..]) => {
            if m == "POST" && p.len() == 2 {
                status = StatusCode::CREATED
            }
            admin::handle(db, m, p, &r, uid).await?
        }
        (_, ["application" | "ticket", ..] | ["admin", "applications", ..]) => {
            if m == "POST" && p == ["application"] {
                status = StatusCode::CREATED
            }
            applications::handle(db, m, p, &r, &u).await?
        }
        _ => return Err(MISSING),
    };
    tx.commit().await?;
    Ok((status, Json(value)).into_response())
}

#[tokio::main]
async fn main() {
    let pool = PgPoolOptions::new()
        .max_connections(24)
        .connect(&env("DATABASE_URL"))
        .await
        .expect("DATABASE_URL");
    sqlx::migrate!().run(&pool).await.expect("migrations");
    if std::env::args().nth(1).as_deref() == Some("migrate") {
        return;
    }
    let uploads = Router::new()
        .route("/api/application", any(handle))
        .route("/api/ticket/{id}/consent", any(handle))
        .layer(DefaultBodyLimit::max(10 * 1024 * 1024));
    let mut app = Router::new()
        .route("/api/{*path}", any(handle))
        .layer(DefaultBodyLimit::max(256 * 1024))
        .merge(uploads)
        .with_state(pool)
        .nest_service("/assets", ServeDir::new("dist/assets"));
    let pages: Vec<&str> = serde_json::from_str(include_str!("../../website/routes.json"))
        .expect("website/routes.json");
    for path in pages {
        app = app.route_service(path, ServeFile::new("dist/index.html"));
    }
    for path in ["/admin", "/admin/", "/admin.html"] {
        app = app.route_service(path, ServeFile::new("dist/admin.html"));
    }
    app = app.route_service("/favicon.svg", ServeFile::new("dist/favicon.svg"));
    let app = app.layer(axum::middleware::from_fn(
        |req: axum::extract::Request, next: axum::middleware::Next| async move {
            let api = req.uri().path().starts_with("/api/");
            static UPLOAD: tokio::sync::Semaphore = tokio::sync::Semaphore::const_new(6);
            let upload = match req.method().as_str() {
                "POST" => req.uri().path() == "/api/application",
                "PUT" => req.uri().path().ends_with("/consent"),
                _ => false,
            };
            let _permit = if upload {
                Some(UPLOAD.acquire().await.unwrap())
            } else {
                None
            };
            let mut response = next.run(req).await;
            if response.status() == StatusCode::PAYLOAD_TOO_LARGE {
                response = Error(
                    413,
                    if upload {
                        "Файл больше 10 МБ."
                    } else {
                        "Слишком большой запрос."
                    },
                )
                .into_response()
            }
            let h = response.headers_mut();
            h.insert("x-frame-options", "DENY".parse().unwrap());
            h.insert("referrer-policy", "no-referrer".parse().unwrap());
            h.insert("x-content-type-options", "nosniff".parse().unwrap());
            if api
                || h.get("content-type")
                    .is_some_and(|v| v.as_bytes().starts_with(b"text/html"))
            {
                h.insert("cache-control", "no-store".parse().unwrap());
            }
            response
        },
    ));
    let listener =
        tokio::net::TcpListener::bind(std::env::var("BIND").unwrap_or("127.0.0.1:3001".into()))
            .await
            .unwrap();
    axum::serve(
        listener,
        app.into_make_service_with_connect_info::<SocketAddr>(),
    )
    .await
    .unwrap();
}
