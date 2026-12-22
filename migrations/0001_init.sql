-- Contact messages: one row per message a visitor sends from /contact/.
CREATE TABLE IF NOT EXISTS contact_messages (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  email TEXT,
  message TEXT NOT NULL,
  received_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  user_agent TEXT,
  referer TEXT,
  ip TEXT,
  country TEXT
);

-- Analytics events: one row per recorded event, written by POST /api/_site/events.
CREATE TABLE IF NOT EXISTS analytics_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  props TEXT,
  route TEXT,
  session TEXT,
  received_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE INDEX IF NOT EXISTS idx_contact_messages_received_at ON contact_messages (received_at);
CREATE INDEX IF NOT EXISTS idx_analytics_events_received_at ON analytics_events (received_at);
