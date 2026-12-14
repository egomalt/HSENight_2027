
CREATE TABLE IF NOT EXISTS users (
    id BIGSERIAL PRIMARY KEY,
    name TEXT NOT NULL,
    email TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    email_verified BIGINT NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS account_logins (
    user_id BIGINT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    username TEXT NOT NULL UNIQUE
);
CREATE TABLE IF NOT EXISTS sessions (
    token_hash TEXT PRIMARY KEY,
    user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    csrf_token TEXT NOT NULL,
    expires_at BIGINT NOT NULL,
    created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS sessions_user_idx ON sessions(user_id);
CREATE TABLE IF NOT EXISTS email_tokens (
    token_hash TEXT PRIMARY KEY,
    user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    purpose TEXT NOT NULL CHECK (purpose IN ('verify', 'reset')),
    expires_at BIGINT NOT NULL,
    used_at TEXT,
    created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS email_tokens_user_idx ON email_tokens(user_id, purpose);
CREATE TABLE IF NOT EXISTS event_registrations (
    user_id BIGINT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    status TEXT NOT NULL CHECK (status IN ('pending_email', 'confirmed', 'cancelled')),
    created_at TEXT NOT NULL,
    confirmed_at TEXT,
    cancelled_at TEXT
);
CREATE TABLE IF NOT EXISTS rate_limits (
    key TEXT PRIMARY KEY,
    window_start BIGINT NOT NULL,
    attempts BIGINT NOT NULL
);
CREATE TABLE IF NOT EXISTS activity_bookings (
    user_id BIGINT NOT NULL REFERENCES event_registrations(user_id) ON DELETE CASCADE,
    event_id TEXT NOT NULL,
    seat BIGINT NOT NULL CHECK (seat > 0),
    PRIMARY KEY (user_id, event_id),
    UNIQUE (event_id, seat)
);

CREATE TABLE IF NOT EXISTS published_schedule (
    id BIGINT PRIMARY KEY CHECK (id = 1),
    revision BIGINT NOT NULL,
    payload TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS applications (
    id TEXT PRIMARY KEY,
    user_id BIGINT UNIQUE NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    given_name TEXT NOT NULL,
    family_name TEXT NOT NULL,
    patronymic TEXT NOT NULL,
    telegram TEXT NOT NULL,
    essay_name TEXT NOT NULL,
    essay BYTEA NOT NULL,
    submitted_at TEXT NOT NULL,
    reviewed BIGINT NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS applications_recency_idx ON applications(submitted_at DESC, id DESC);
CREATE TABLE IF NOT EXISTS application_drafts (
    user_id BIGINT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    given_name TEXT NOT NULL,
    family_name TEXT NOT NULL,
    patronymic TEXT NOT NULL,
    telegram TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS application_reviews (
    application_id TEXT PRIMARY KEY REFERENCES applications(id) ON DELETE CASCADE,
    priority BIGINT CHECK(priority BETWEEN 1 AND 4),
    favorite BIGINT NOT NULL,
    recheck BIGINT NOT NULL,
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
    consent BYTEA
);
CREATE TABLE IF NOT EXISTS night_people (
    id BIGSERIAL PRIMARY KEY,
    user_id BIGINT UNIQUE REFERENCES users(id) ON DELETE SET NULL,
    team_role TEXT NOT NULL DEFAULT '',
    name TEXT NOT NULL DEFAULT '',
    contact TEXT NOT NULL DEFAULT '',
    assignment TEXT NOT NULL DEFAULT '',
    arrived_at TEXT,
    revision BIGINT NOT NULL DEFAULT 1
);





CREATE TABLE IF NOT EXISTS account_blocks (
    user_id BIGINT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    reason TEXT NOT NULL,
    blocked_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS account_admin_log (
    id BIGSERIAL PRIMARY KEY,
    target_id BIGINT NOT NULL,
    actor_id BIGINT NOT NULL,
    action TEXT NOT NULL,
    created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS account_admin_log_target_idx ON account_admin_log(target_id, id DESC);

CREATE FUNCTION sync_registration() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF TG_OP='DELETE' THEN
  DELETE FROM night_people WHERE user_id=OLD.user_id AND team_role='';
  UPDATE night_people SET revision=revision+1 WHERE user_id=OLD.user_id;
 ELSE
  IF NEW.status <> 'confirmed' THEN DELETE FROM activity_bookings WHERE user_id=NEW.user_id; END IF;
  INSERT INTO night_people(user_id) VALUES(NEW.user_id)
  ON CONFLICT(user_id) DO UPDATE SET revision=night_people.revision+1,
    arrived_at=CASE WHEN team_role='' AND NEW.status='cancelled' THEN NULL ELSE arrived_at END;
 END IF;
 RETURN NULL;
END $$;
CREATE TRIGGER registrations AFTER INSERT OR UPDATE OR DELETE ON event_registrations
 FOR EACH ROW EXECUTE FUNCTION sync_registration();
CREATE VIEW roster AS 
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
;
CREATE VIEW accounts AS 
    SELECT coalesce(a.telegram,p.telegram) as telegram,u.id, u.name, u.email, u.email_verified, l.username, u.created_at,
           b.blocked_at, b.reason AS block_reason,
           CASE WHEN d.decision = 'approved' THEN r.status ELSE NULL END AS registration_status,
           CASE WHEN a.id IS NOT NULL THEN coalesce(d.decision, 'pending') ELSE NULL END AS application_decision,
           a.id AS application_id, a.essay_name, a.submitted_at, a.reviewed,
           CASE WHEN p.user_id IS NOT NULL OR a.given_name != '' THEN 1 ELSE 0 END AS has_personal_details,
           (SELECT count(*) FROM sessions s WHERE s.user_id = u.id AND s.expires_at > extract(epoch from now())) AS active_sessions
    FROM users u
    LEFT JOIN account_logins l ON l.user_id = u.id
    LEFT JOIN account_blocks b ON b.user_id = u.id
    LEFT JOIN event_registrations r ON r.user_id = u.id
    LEFT JOIN applications a ON a.user_id = u.id
    LEFT JOIN application_drafts p ON p.user_id = u.id
    LEFT JOIN application_decisions d ON d.application_id = a.id
;
CREATE VIEW reviews AS 
    SELECT v.priority, coalesce(v.favorite, 0) AS favorite, coalesce(v.recheck, 0) AS recheck,
           coalesce(v.revision, '') AS revision, a.id, given_name, family_name, patronymic, telegram, essay_name, submitted_at, reviewed, coalesce(d.decision, 'pending') AS decision,
           (a.given_name = '')::int AS details_required, u.name AS account_name, CASE WHEN l.username IS NULL THEN u.email END AS email, l.username, u.id AS user_id,
           CASE WHEN d.decision = 'approved' THEN r.status END AS participation
    FROM applications a JOIN users u ON u.id = a.user_id
    LEFT JOIN application_reviews v ON v.application_id = a.id
    LEFT JOIN account_logins l ON l.user_id = u.id
    LEFT JOIN application_decisions d ON d.application_id = a.id
    LEFT JOIN event_registrations r ON r.user_id = u.id
;
