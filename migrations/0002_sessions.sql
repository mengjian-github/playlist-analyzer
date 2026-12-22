-- Sign-in sessions (backend-contract.md data_stores.shipsite_sessions).
CREATE TABLE IF NOT EXISTS shipsite_sessions (
  id TEXT PRIMARY KEY,
  google_sub TEXT,
  email TEXT,
  created_at INTEGER,
  expires_at INTEGER
);

-- Paid plans (backend-contract.md data_stores.shipsite_plans).
CREATE TABLE IF NOT EXISTS shipsite_plans (
  stripe_customer_id TEXT PRIMARY KEY,
  stripe_subscription_id TEXT,
  tier TEXT,
  status TEXT,
  current_period_end INTEGER
);

-- The contact inbox keeps its table; the name the form sends is stored too.
ALTER TABLE contact_messages ADD COLUMN name TEXT;
