-- Kairos schema. Idempotent: it runs on every start (server/migrate.js) and
-- also upgrades databases created by the older "Week Planner" version.

CREATE TABLE IF NOT EXISTS users (
  id          SERIAL PRIMARY KEY,
  name        TEXT NOT NULL,
  email       TEXT NOT NULL,
  username    TEXT,
  pass_hash   TEXT NOT NULL,
  role        TEXT NOT NULL DEFAULT 'member' CHECK (role IN ('admin', 'member')),
  active      BOOLEAN NOT NULL DEFAULT true,
  must_change BOOLEAN NOT NULL DEFAULT false,
  tz          TEXT NOT NULL DEFAULT 'UTC',
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  last_login  TIMESTAMPTZ,
  last_seen   TIMESTAMPTZ
);
CREATE UNIQUE INDEX IF NOT EXISTS users_email_uidx ON users (lower(email));
CREATE UNIQUE INDEX IF NOT EXISTS users_username_uidx ON users (lower(username)) WHERE username IS NOT NULL;

CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  expires_at TIMESTAMPTZ NOT NULL
);
CREATE INDEX IF NOT EXISTS sessions_user_idx ON sessions (user_id);

-- Tasks: one row per calendar block. week_id is the ISO date of that week's Monday.
CREATE TABLE IF NOT EXISTS tasks (
  id            TEXT NOT NULL,
  week_id       DATE      NOT NULL,
  day_index     SMALLINT  NOT NULL CHECK (day_index BETWEEN 0 AND 6),
  start_min     INTEGER   NOT NULL CHECK (start_min >= 0 AND start_min < 1440),
  duration_min  INTEGER   NOT NULL CHECK (duration_min > 0),
  title         TEXT      NOT NULL DEFAULT '',
  notes         TEXT      NOT NULL DEFAULT '',
  priority      BOOLEAN   NOT NULL DEFAULT false,
  category      TEXT      NOT NULL DEFAULT 'work',
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE tasks ADD COLUMN IF NOT EXISTS priority   BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE tasks ADD COLUMN IF NOT EXISTS category   TEXT NOT NULL DEFAULT 'work';
ALTER TABLE tasks ADD COLUMN IF NOT EXISTS user_id    INTEGER REFERENCES users(id) ON DELETE CASCADE;
ALTER TABLE tasks ADD COLUMN IF NOT EXISTS area       TEXT;
ALTER TABLE tasks ADD COLUMN IF NOT EXISTS status     TEXT NOT NULL DEFAULT 'planned';
ALTER TABLE tasks ADD COLUMN IF NOT EXISTS actual_min INTEGER;
ALTER TABLE tasks ADD COLUMN IF NOT EXISTS source     TEXT NOT NULL DEFAULT 'user';
ALTER TABLE tasks DROP CONSTRAINT IF EXISTS tasks_pkey;
CREATE UNIQUE INDEX IF NOT EXISTS tasks_user_id_uidx ON tasks (COALESCE(user_id, 0), id);
CREATE INDEX IF NOT EXISTS tasks_week_id_idx ON tasks (week_id);
CREATE INDEX IF NOT EXISTS tasks_user_week_idx ON tasks (user_id, week_id);

-- Old single-user preferences (kept only so the first account can inherit them).
CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value JSONB NOT NULL);

CREATE TABLE IF NOT EXISTS user_settings (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  key     TEXT NOT NULL,
  value   JSONB NOT NULL,
  PRIMARY KEY (user_id, key)
);

CREATE TABLE IF NOT EXISTS app_settings (key TEXT PRIMARY KEY, value JSONB NOT NULL);

-- Growth areas and their weekly targets (per person).
CREATE TABLE IF NOT EXISTS user_areas (
  user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  id         TEXT NOT NULL,
  name       TEXT NOT NULL,
  domain     TEXT NOT NULL CHECK (domain IN ('pro', 'per', 'spi', 'soc')),
  kind       TEXT NOT NULL DEFAULT 'hours' CHECK (kind IN ('hours', 'days', 'count')),
  unit       TEXT NOT NULL DEFAULT 'h',
  target     NUMERIC NOT NULL DEFAULT 1,
  importance NUMERIC NOT NULL DEFAULT 2,
  hpu        NUMERIC NOT NULL DEFAULT 1,
  active     BOOLEAN NOT NULL DEFAULT true,
  sort       INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (user_id, id)
);

CREATE TABLE IF NOT EXISTS habits (
  id         SERIAL PRIMARY KEY,
  user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name       TEXT NOT NULL,
  area_id    TEXT,
  per_day    INTEGER NOT NULL DEFAULT 1,
  active     BOOLEAN NOT NULL DEFAULT true,
  sort       INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS habit_logs (
  habit_id INTEGER NOT NULL REFERENCES habits(id) ON DELETE CASCADE,
  day      DATE NOT NULL,
  count    INTEGER NOT NULL DEFAULT 1,
  source   TEXT NOT NULL DEFAULT 'user',
  PRIMARY KEY (habit_id, day)
);

CREATE TABLE IF NOT EXISTS weekly_priorities (
  user_id   INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  week_id   DATE NOT NULL,
  data      JSONB NOT NULL DEFAULT '{}'::jsonb,
  skipped   BOOLEAN NOT NULL DEFAULT false,
  set_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, week_id)
);

CREATE TABLE IF NOT EXISTS week_plans (
  user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  week_id    DATE NOT NULL,
  status     TEXT NOT NULL DEFAULT 'draft',
  payload    JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, week_id)
);

CREATE TABLE IF NOT EXISTS meal_ticks (
  user_id   INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  week_id   DATE NOT NULL,
  day_index SMALLINT NOT NULL,
  slot      TEXT NOT NULL,
  source    TEXT NOT NULL DEFAULT 'user',
  PRIMARY KEY (user_id, week_id, day_index, slot)
);

CREATE TABLE IF NOT EXISTS profiles (
  user_id  INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  diet     JSONB NOT NULL DEFAULT '{}'::jsonb,
  exercise JSONB NOT NULL DEFAULT '{}'::jsonb
);

CREATE TABLE IF NOT EXISTS tracker_templates (
  id          SERIAL PRIMARY KEY,
  key         TEXT NOT NULL UNIQUE,
  name        TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  fields      JSONB NOT NULL,
  board_field TEXT,
  area_id     TEXT,
  follow_field TEXT,
  builtin     BOOLEAN NOT NULL DEFAULT false
);

CREATE TABLE IF NOT EXISTS trackers (
  id           SERIAL PRIMARY KEY,
  user_id      INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name         TEXT NOT NULL,
  template_key TEXT,
  fields       JSONB NOT NULL,
  board_field  TEXT,
  area_id      TEXT,
  follow_field TEXT,
  alber        BOOLEAN NOT NULL DEFAULT true,
  planner      BOOLEAN NOT NULL DEFAULT true,
  sort         INTEGER NOT NULL DEFAULT 0,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS tracker_rows (
  id         SERIAL PRIMARY KEY,
  tracker_id INTEGER NOT NULL REFERENCES trackers(id) ON DELETE CASCADE,
  user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  data       JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS tracker_rows_tracker_idx ON tracker_rows (tracker_id);

CREATE TABLE IF NOT EXISTS reminders_log (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  week_id DATE NOT NULL,
  kind    TEXT NOT NULL,
  sent_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, week_id, kind)
);

CREATE TABLE IF NOT EXISTS audit_log (
  id       SERIAL PRIMARY KEY,
  at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  actor_id INTEGER,
  actor    TEXT,
  action   TEXT NOT NULL,
  detail   TEXT NOT NULL DEFAULT ''
);

-- ---------------------------------------------------------------------
-- v2.1: email verification, optional 2-step sign-in, profile set-up flag,
-- results (outcomes) next to effort.
-- ---------------------------------------------------------------------
-- Existing accounts count as verified; new member accounts are created unverified.
ALTER TABLE users ADD COLUMN IF NOT EXISTS email_verified BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE users ADD COLUMN IF NOT EXISTS twofa BOOLEAN NOT NULL DEFAULT false;

CREATE TABLE IF NOT EXISTS auth_codes (
  user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  purpose    TEXT NOT NULL CHECK (purpose IN ('verify', 'login')),
  code_hash  TEXT NOT NULL,
  token_hash TEXT,
  attempts   INTEGER NOT NULL DEFAULT 0,
  expires_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, purpose)
);

-- NULL until the person has filled in their diet and exercise preferences.
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS set_at TIMESTAMPTZ;

-- Results a person tracks for their own areas: marks, interview rate, a mood or health rating...
CREATE TABLE IF NOT EXISTS outcomes (
  user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  id         TEXT NOT NULL,
  domain     TEXT NOT NULL CHECK (domain IN ('pro', 'per', 'spi', 'soc')),
  area_id    TEXT,
  name       TEXT NOT NULL,
  kind       TEXT NOT NULL DEFAULT 'rating' CHECK (kind IN ('rating', 'percent', 'number')),
  unit       TEXT NOT NULL DEFAULT '',
  target     NUMERIC NOT NULL DEFAULT 4,
  lower_better BOOLEAN NOT NULL DEFAULT false,
  auto       TEXT,
  active     BOOLEAN NOT NULL DEFAULT true,
  sort       INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (user_id, id)
);
CREATE TABLE IF NOT EXISTS outcome_logs (
  user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  outcome_id TEXT NOT NULL,
  week_id    DATE NOT NULL,
  value      NUMERIC NOT NULL,
  note       TEXT NOT NULL DEFAULT '',
  logged_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, outcome_id, week_id)
);

-- ---------------------------------------------------------------------
-- v2.2: priorities are boxes that stay until the person deletes them; the weekly
-- check-in is built from those boxes; notes are read for themes.
-- ---------------------------------------------------------------------
ALTER TABLE user_areas ADD COLUMN IF NOT EXISTS from_box BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE outcomes ADD COLUMN IF NOT EXISTS source   TEXT NOT NULL DEFAULT 'user';   -- user | bank | drafted
ALTER TABLE outcomes ADD COLUMN IF NOT EXISTS approved BOOLEAN NOT NULL DEFAULT true;  -- drafted questions wait for a yes
ALTER TABLE outcomes ADD COLUMN IF NOT EXISTS question TEXT;
ALTER TABLE outcomes ADD COLUMN IF NOT EXISTS hint     TEXT;
ALTER TABLE outcomes ADD COLUMN IF NOT EXISTS box_id   TEXT;
ALTER TABLE outcomes ADD COLUMN IF NOT EXISTS bank_id  TEXT;

CREATE TABLE IF NOT EXISTS priority_boxes (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  id      TEXT NOT NULL,
  title   TEXT NOT NULL,
  sub     TEXT NOT NULL DEFAULT '',
  area_id TEXT,
  hours   NUMERIC,
  sort    INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (user_id, id)
);
-- True once a person has finished the first-time set-up (so an empty list stays empty).
INSERT INTO app_settings (key, value) VALUES ('schema_v22', 'true'::jsonb) ON CONFLICT DO NOTHING;

CREATE TABLE IF NOT EXISTS week_notes (
  user_id   INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  week_id   DATE NOT NULL,
  note      TEXT NOT NULL DEFAULT '',
  themes    JSONB NOT NULL DEFAULT '[]'::jsonb,
  sentiment NUMERIC,
  PRIMARY KEY (user_id, week_id)
);

-- ============================================================================
-- v3: roles (dietitian, psychologist), terms & consents, practitioner profiles,
--     care links, reviews, and the separate plan schema. All idempotent.
-- ============================================================================

-- Widen the role set. Old rows use 'member'; new individuals use 'individual' (same rights).
ALTER TABLE users DROP CONSTRAINT IF EXISTS users_role_check;
ALTER TABLE users ADD CONSTRAINT users_role_check CHECK (role IN ('admin','member','individual','dietitian','psychologist'));
ALTER TABLE users ADD COLUMN IF NOT EXISTS twofa          BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE users ADD COLUMN IF NOT EXISTS email_verified BOOLEAN NOT NULL DEFAULT true;

-- Terms of Use / Privacy notice, versioned. The newest row of each kind is the live one.
CREATE TABLE IF NOT EXISTS policies (
  id         SERIAL PRIMARY KEY,
  kind       TEXT NOT NULL CHECK (kind IN ('terms','privacy')),
  version    TEXT NOT NULL,
  summary    TEXT NOT NULL DEFAULT '',   -- the "in brief" bullet text (one point per line: "Heading :: body")
  body       TEXT NOT NULL DEFAULT '',   -- the full text (markdown-ish)
  effective  DATE NOT NULL DEFAULT current_date,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (kind, version)
);

-- What each person agreed to, and when. One row per (user, policy kind, version).
CREATE TABLE IF NOT EXISTS consents (
  user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind       TEXT NOT NULL,              -- terms | privacy | health_storage | disclaimer
  version    TEXT NOT NULL DEFAULT '',
  agreed     BOOLEAN NOT NULL DEFAULT true,
  agreed_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, kind, version)
);

-- A practitioner's registration details and public profile.
CREATE TABLE IF NOT EXISTS practitioners (
  user_id       INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  profession    TEXT NOT NULL,                 -- dietitian | nutritionist | psychologist | counsellor
  country       TEXT NOT NULL DEFAULT 'AU',    -- AU | IN (starting registers)
  register      TEXT NOT NULL DEFAULT '',      -- which official register
  reg_number    TEXT NOT NULL DEFAULT '',
  reg_name      TEXT NOT NULL DEFAULT '',      -- name as it appears on the register
  status        TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','verified','rejected','suspended')),
  headline      TEXT NOT NULL DEFAULT '',
  bio           TEXT NOT NULL DEFAULT '',
  specialties   JSONB NOT NULL DEFAULT '[]'::jsonb,
  languages     JSONB NOT NULL DEFAULT '[]'::jsonb,
  location      TEXT NOT NULL DEFAULT '',
  fee_note      TEXT NOT NULL DEFAULT '',
  accepting     BOOLEAN NOT NULL DEFAULT true,
  verified_at   TIMESTAMPTZ,
  verified_by   INTEGER,
  review_note   TEXT NOT NULL DEFAULT '',      -- admin's note on approval/rejection
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- A care link between an individual and a practitioner, with the data the person chose to share.
CREATE TABLE IF NOT EXISTS care_links (
  id            SERIAL PRIMARY KEY,
  client_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  pro_id        INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  status        TEXT NOT NULL DEFAULT 'requested' CHECK (status IN ('requested','active','declined','ended')),
  message       TEXT NOT NULL DEFAULT '',       -- what the person wrote when requesting
  shares        JSONB NOT NULL DEFAULT '{}'::jsonb, -- {profile,growth,plan,notes:bool}
  requested_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  decided_at    TIMESTAMPTZ,
  ended_at      TIMESTAMPTZ,
  UNIQUE (client_id, pro_id)
);
CREATE INDEX IF NOT EXISTS care_links_pro_idx ON care_links (pro_id, status);
CREATE INDEX IF NOT EXISTS care_links_client_idx ON care_links (client_id, status);

-- A practitioner's private notes about a client (never seen by the client or admin).
CREATE TABLE IF NOT EXISTS care_notes (
  id         SERIAL PRIMARY KEY,
  link_id    INTEGER NOT NULL REFERENCES care_links(id) ON DELETE CASCADE,
  pro_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  body       TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS care_notes_link_idx ON care_notes (link_id);

-- A client's review of a practitioner (powers the public rating and success %).
CREATE TABLE IF NOT EXISTS reviews (
  id         SERIAL PRIMARY KEY,
  pro_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  client_id  INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  rating     INTEGER NOT NULL CHECK (rating BETWEEN 1 AND 5),
  reached    BOOLEAN,                 -- did you reach the goal you came with?
  body       TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (pro_id, client_id)
);
CREATE INDEX IF NOT EXISTS reviews_pro_idx ON reviews (pro_id);

-- A log of who looked at a person's shared data (for the "who viewed my data" page).
CREATE TABLE IF NOT EXISTS access_log (
  id         SERIAL PRIMARY KEY,
  client_id  INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  pro_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  what       TEXT NOT NULL,           -- profile | growth | plan | notes-added
  at         TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS access_log_client_idx ON access_log (client_id, at DESC);

-- Extra profile fields an individual fills in for practitioners (body goals, hard-work periods, location...).
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS body_goal     TEXT NOT NULL DEFAULT '';
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS body_detail   JSONB NOT NULL DEFAULT '{}'::jsonb; -- {height,weight,target,activity}
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS hard_periods  JSONB NOT NULL DEFAULT '[]'::jsonb; -- [{label,from,to}]
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS location      TEXT NOT NULL DEFAULT '';
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS region        TEXT NOT NULL DEFAULT ''; -- country/region for local suggestions
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS health_notes  TEXT NOT NULL DEFAULT '';

INSERT INTO app_settings (key, value) VALUES ('schema_v3', 'true'::jsonb) ON CONFLICT DO NOTHING;

-- The separate plan schema: plans an individual buys or imports, kept apart from the planner.
CREATE SCHEMA IF NOT EXISTS plan;

CREATE TABLE IF NOT EXISTS plan.plans (
  id          SERIAL PRIMARY KEY,
  owner_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  pro_id      INTEGER REFERENCES users(id) ON DELETE SET NULL, -- the practitioner, if any
  kind        TEXT NOT NULL CHECK (kind IN ('diet','exercise','mixed')),
  source      TEXT NOT NULL CHECK (source IN ('alber','practitioner','imported')),
  title       TEXT NOT NULL DEFAULT 'My plan',
  status      TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('draft','active','archived')),
  body        JSONB NOT NULL DEFAULT '{}'::jsonb, -- the plan content (days, meals, sessions)
  success     JSONB NOT NULL DEFAULT '{}'::jsonb, -- model result for the plan
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS plans_owner_idx ON plan.plans (owner_id);

-- A practitioner's reusable plan templates.
CREATE TABLE IF NOT EXISTS plan.templates (
  id          SERIAL PRIMARY KEY,
  pro_id      INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind        TEXT NOT NULL CHECK (kind IN ('diet','exercise','mixed')),
  title       TEXT NOT NULL,
  body        JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS plan_templates_pro_idx ON plan.templates (pro_id);

-- An uploaded PDF (diet/exercise) and what Alber read out of it, pending the person's review.
CREATE TABLE IF NOT EXISTS plan.imports (
  id          SERIAL PRIMARY KEY,
  owner_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  filename    TEXT NOT NULL DEFAULT '',
  kind        TEXT NOT NULL DEFAULT 'diet',
  extracted   JSONB NOT NULL DEFAULT '{}'::jsonb,
  status      TEXT NOT NULL DEFAULT 'review' CHECK (status IN ('review','accepted','discarded')),
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- v3 security: remember a little about each session (for the "signed-in devices" list) and log sign-in attempts.
ALTER TABLE sessions ADD COLUMN IF NOT EXISTS device    TEXT NOT NULL DEFAULT '';
ALTER TABLE sessions ADD COLUMN IF NOT EXISTS ip        TEXT NOT NULL DEFAULT '';
ALTER TABLE sessions ADD COLUMN IF NOT EXISTS last_used TIMESTAMPTZ NOT NULL DEFAULT now();

CREATE TABLE IF NOT EXISTS login_events (
  id       SERIAL PRIMARY KEY,
  user_id  INTEGER REFERENCES users(id) ON DELETE CASCADE,
  email    TEXT NOT NULL DEFAULT '',
  device   TEXT NOT NULL DEFAULT '',
  ip       TEXT NOT NULL DEFAULT '',
  result   TEXT NOT NULL DEFAULT 'ok',   -- ok | blocked | wrong
  at       TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS login_events_user_idx ON login_events (user_id, at DESC);

-- v3: the richer care profile (food cuisines/allergies/budget, training location, injuries) kept apart from
-- the planner's diet/exercise settings so the auto-plan is unaffected.
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS prefs JSONB NOT NULL DEFAULT '{}'::jsonb;

-- v3 admin: registration expiry, reported reviews, and official registers list.
ALTER TABLE practitioners ADD COLUMN IF NOT EXISTS expiry DATE;
ALTER TABLE reviews ADD COLUMN IF NOT EXISTS reported     BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE reviews ADD COLUMN IF NOT EXISTS report_reason TEXT NOT NULL DEFAULT '';
ALTER TABLE reviews ADD COLUMN IF NOT EXISTS hidden       BOOLEAN NOT NULL DEFAULT false;

CREATE TABLE IF NOT EXISTS registers (
  id       SERIAL PRIMARY KEY,
  country  TEXT NOT NULL,
  note     TEXT NOT NULL DEFAULT '',
  UNIQUE (country)
);
INSERT INTO registers (country, note) VALUES
  ('India', 'State and national registers'),
  ('Australia', 'National and college registers')
ON CONFLICT (country) DO NOTHING;

-- v3: a practitioner's public reply to a review, and reporting.
ALTER TABLE reviews ADD COLUMN IF NOT EXISTS reply TEXT NOT NULL DEFAULT '';

-- ---- Messages between a client and their linked practitioner (one thread per care link) ----
CREATE TABLE IF NOT EXISTS messages (
  id         BIGSERIAL PRIMARY KEY,
  link_id    INTEGER NOT NULL REFERENCES care_links(id) ON DELETE CASCADE,
  sender_id  INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  body       TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  read_at    TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS messages_link_idx ON messages (link_id, id);

-- ---- Messages hub (v3.1): info notices, per-user thread delete, retention flag, avatars ----
ALTER TABLE messages ADD COLUMN IF NOT EXISTS flagged BOOLEAN NOT NULL DEFAULT false; -- admin keeps permanently

CREATE TABLE IF NOT EXISTS notices (
  id         BIGSERIAL PRIMARY KEY,
  user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind       TEXT NOT NULL,                 -- 'verification' | 'plan' | 'system'
  title      TEXT NOT NULL,
  body       TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  read_at    TIMESTAMPTZ,
  deleted_at TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS notices_user_idx ON notices (user_id, id);

-- Per-user soft delete of a care thread. Messages up to up_to_id are hidden from that user.
CREATE TABLE IF NOT EXISTS thread_deletes (
  link_id    INTEGER NOT NULL REFERENCES care_links(id) ON DELETE CASCADE,
  user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  deleted_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  up_to_id   BIGINT NOT NULL DEFAULT 0,
  PRIMARY KEY (link_id, user_id)
);

-- Profile picture lives on the user, so the nav, admin and directory can read it. Visibility is the person's choice.
ALTER TABLE users ADD COLUMN IF NOT EXISTS avatar TEXT;
ALTER TABLE users ADD COLUMN IF NOT EXISTS avatar_vis TEXT NOT NULL DEFAULT 'care'; -- 'everyone' | 'care' | 'nobody'
