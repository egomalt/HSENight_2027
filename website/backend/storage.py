"""SQLite storage for accounts, sessions and event registrations."""

import os
import sqlite3
from pathlib import Path


DEFAULT_DB = Path(__file__).resolve().parents[1] / "data" / "accounts.sqlite3"


def db_path() -> Path:
    return Path(os.getenv("SOLYANKA_DB_PATH", str(DEFAULT_DB))).expanduser()


def connect() -> sqlite3.Connection:
    path = db_path()
    path.parent.mkdir(parents=True, exist_ok=True)
    connection = sqlite3.connect(path, timeout=10)
    if os.name == "posix":
        path.chmod(0o600)
    connection.row_factory = sqlite3.Row
    connection.execute("PRAGMA foreign_keys = ON")
    connection.execute("PRAGMA busy_timeout = 10000")
    return connection


def init_db() -> None:
    with connect() as db:
        db.execute("PRAGMA journal_mode = WAL")
        db.executescript("""
            CREATE TABLE IF NOT EXISTS users (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                name TEXT NOT NULL,
                email TEXT NOT NULL UNIQUE,
                password_hash TEXT NOT NULL,
                email_verified INTEGER NOT NULL DEFAULT 0,
                created_at TEXT NOT NULL
            );
            CREATE TABLE IF NOT EXISTS account_logins (
                user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
                username TEXT NOT NULL UNIQUE
            );
            CREATE TABLE IF NOT EXISTS sessions (
                token_hash TEXT PRIMARY KEY,
                user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                csrf_token TEXT NOT NULL,
                expires_at INTEGER NOT NULL,
                created_at TEXT NOT NULL
            );
            CREATE INDEX IF NOT EXISTS sessions_user_idx ON sessions(user_id);
            CREATE TABLE IF NOT EXISTS email_tokens (
                token_hash TEXT PRIMARY KEY,
                user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                purpose TEXT NOT NULL CHECK (purpose IN ('verify', 'reset')),
                expires_at INTEGER NOT NULL,
                used_at TEXT,
                created_at TEXT NOT NULL
            );
            CREATE INDEX IF NOT EXISTS email_tokens_user_idx ON email_tokens(user_id, purpose);
            CREATE TABLE IF NOT EXISTS event_registrations (
                user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
                status TEXT NOT NULL CHECK (status IN ('pending_email', 'confirmed', 'cancelled')),
                created_at TEXT NOT NULL,
                confirmed_at TEXT,
                cancelled_at TEXT
            );
            CREATE TABLE IF NOT EXISTS rate_limits (
                key TEXT PRIMARY KEY,
                window_start INTEGER NOT NULL,
                attempts INTEGER NOT NULL
            );
            CREATE TABLE IF NOT EXISTS activity_bookings (
                user_id INTEGER NOT NULL REFERENCES event_registrations(user_id) ON DELETE CASCADE,
                event_id TEXT NOT NULL,
                seat INTEGER NOT NULL CHECK (seat > 0),
                PRIMARY KEY (user_id, event_id),
                UNIQUE (event_id, seat)
            );
            CREATE TRIGGER IF NOT EXISTS clear_activity_bookings_on_cancellation
            AFTER UPDATE OF status ON event_registrations WHEN NEW.status != 'confirmed'
            BEGIN
                DELETE FROM activity_bookings WHERE user_id = NEW.user_id;
            END;
            CREATE TABLE IF NOT EXISTS published_schedule (
                id INTEGER PRIMARY KEY CHECK (id = 1),
                revision INTEGER NOT NULL,
                payload TEXT NOT NULL
            );
            CREATE TABLE IF NOT EXISTS applications (
                id TEXT PRIMARY KEY,
                user_id INTEGER UNIQUE NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                given_name TEXT NOT NULL,
                family_name TEXT NOT NULL,
                patronymic TEXT NOT NULL,
                telegram TEXT NOT NULL,
                essay_name TEXT NOT NULL,
                essay BLOB NOT NULL,
                submitted_at TEXT NOT NULL,
                reviewed INTEGER NOT NULL DEFAULT 0
            );
            CREATE INDEX IF NOT EXISTS applications_recency_idx ON applications(submitted_at DESC, id DESC);
            CREATE TABLE IF NOT EXISTS application_drafts (
                user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
                given_name TEXT NOT NULL,
                family_name TEXT NOT NULL,
                patronymic TEXT NOT NULL,
                telegram TEXT NOT NULL
            );
            CREATE TABLE IF NOT EXISTS application_reviews (
                application_id TEXT PRIMARY KEY REFERENCES applications(id) ON DELETE CASCADE,
                priority INTEGER CHECK(priority BETWEEN 1 AND 4),
                favorite INTEGER NOT NULL,
                recheck INTEGER NOT NULL,
                revision TEXT NOT NULL
            );
            CREATE TABLE IF NOT EXISTS application_decisions (
                application_id TEXT PRIMARY KEY REFERENCES applications(id) ON DELETE CASCADE,
                decision TEXT NOT NULL CHECK (decision IN ('approved', 'rejected')),
                decided_at TEXT NOT NULL
            );
            CREATE TABLE IF NOT EXISTS participant_tickets (
                application_id TEXT PRIMARY KEY REFERENCES applications(id) ON DELETE CASCADE,
                started_at TEXT NOT NULL,
                quote TEXT,
                track TEXT,
                artist TEXT,
                consent_name TEXT,
                consent BLOB
            );
            CREATE TABLE IF NOT EXISTS night_people (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                user_id INTEGER UNIQUE REFERENCES users(id) ON DELETE SET NULL,
                team_role TEXT NOT NULL DEFAULT '',
                name TEXT NOT NULL DEFAULT '',
                contact TEXT NOT NULL DEFAULT '',
                assignment TEXT NOT NULL DEFAULT '',
                arrived_at TEXT,
                revision INTEGER NOT NULL DEFAULT 1
            );
            CREATE TRIGGER IF NOT EXISTS roster_registration_created AFTER INSERT ON event_registrations
            WHEN EXISTS (SELECT 1 FROM applications a JOIN application_decisions d ON d.application_id = a.id
                         WHERE a.user_id = NEW.user_id AND d.decision = 'approved')
            BEGIN
                INSERT INTO night_people (user_id) VALUES (NEW.user_id)
                ON CONFLICT(user_id) DO UPDATE SET revision = revision + 1;
            END;
            CREATE TRIGGER IF NOT EXISTS roster_registration_changed AFTER UPDATE ON event_registrations
            WHEN EXISTS (SELECT 1 FROM applications a JOIN application_decisions d ON d.application_id = a.id
                         WHERE a.user_id = NEW.user_id AND d.decision = 'approved')
            BEGIN
                INSERT INTO night_people (user_id) VALUES (NEW.user_id)
                ON CONFLICT(user_id) DO UPDATE SET revision = revision + 1,
                    arrived_at = CASE WHEN team_role = '' AND NEW.status = 'cancelled' THEN NULL ELSE arrived_at END;
            END;
            CREATE TRIGGER IF NOT EXISTS roster_registration_removed AFTER DELETE ON event_registrations
            BEGIN
                DELETE FROM night_people WHERE user_id = OLD.user_id AND team_role = '';
                UPDATE night_people SET revision = revision + 1 WHERE user_id = OLD.user_id;
            END;
            CREATE TRIGGER IF NOT EXISTS roster_account_removed AFTER UPDATE OF user_id ON night_people
            WHEN NEW.user_id IS NULL AND NEW.team_role = ''
            BEGIN
                DELETE FROM night_people WHERE id = NEW.id;
            END;
            INSERT OR IGNORE INTO night_people (user_id)
                SELECT a.user_id FROM applications a JOIN application_decisions d ON d.application_id = a.id
                JOIN event_registrations r ON r.user_id = a.user_id
                WHERE d.decision = 'approved' AND r.status IN ('confirmed', 'cancelled');
            CREATE TABLE IF NOT EXISTS account_blocks (
                user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
                reason TEXT NOT NULL,
                blocked_at TEXT NOT NULL
            );
            CREATE TABLE IF NOT EXISTS account_admin_log (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                target_id INTEGER NOT NULL,
                actor_id INTEGER NOT NULL,
                action TEXT NOT NULL,
                created_at TEXT NOT NULL
            );
            CREATE INDEX IF NOT EXISTS account_admin_log_target_idx ON account_admin_log(target_id, id DESC);
        """)
