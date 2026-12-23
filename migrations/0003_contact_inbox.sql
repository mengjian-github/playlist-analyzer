-- The contact inbox the owner reads (owner-accounts.md): one row per
-- message a visitor sends from /contact/. The Worker writes id, path,
-- payload and created_at; legacy rows keep the columns they already have.
CREATE TABLE IF NOT EXISTS shipsite_contact_messages (
  id TEXT PRIMARY KEY,
  path TEXT,
  payload TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_shipsite_contact_messages_created_at
  ON shipsite_contact_messages (created_at);
