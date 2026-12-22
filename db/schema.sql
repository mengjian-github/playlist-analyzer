-- The site's D1 schema (applied through migrations/0001_init.sql).
CREATE TABLE IF NOT EXISTS contact_messages (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT,
  email TEXT,
  message TEXT NOT NULL,
  received_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  user_agent TEXT,
  referer TEXT,
  ip TEXT,
  country TEXT
);

CREATE TABLE IF NOT EXISTS analytics_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  props TEXT,
  route TEXT,
  session TEXT,
  received_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

-- Sign-in sessions (migrations/0002_sessions.sql).
CREATE TABLE IF NOT EXISTS shipsite_sessions (
  id TEXT PRIMARY KEY,
  google_sub TEXT,
  email TEXT,
  created_at INTEGER,
  expires_at INTEGER
);

-- Paid plans (migrations/0002_sessions.sql).
CREATE TABLE IF NOT EXISTS shipsite_plans (
  stripe_customer_id TEXT PRIMARY KEY,
  stripe_subscription_id TEXT,
  tier TEXT,
  status TEXT,
  current_period_end INTEGER
);

CREATE INDEX IF NOT EXISTS idx_contact_messages_received_at ON contact_messages (received_at);
CREATE INDEX IF NOT EXISTS idx_analytics_events_received_at ON analytics_events (received_at);
