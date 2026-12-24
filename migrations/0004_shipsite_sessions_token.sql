-- The platform auth module (lib/shipsite-auth.mjs) writes shipsite_sessions
-- keyed by the SHA-256 hex of the shipsite_session cookie token, with the
-- Google identity and an ISO expires_at. The legacy table (0002) predates
-- that schema: add the columns, then drop the legacy rows, which carry no
-- token hash and can never be looked up again.
ALTER TABLE shipsite_sessions ADD COLUMN token_hash TEXT;
ALTER TABLE shipsite_sessions ADD COLUMN user_sub TEXT;
ALTER TABLE shipsite_sessions ADD COLUMN user_email TEXT;
DELETE FROM shipsite_sessions WHERE token_hash IS NULL;
CREATE INDEX IF NOT EXISTS idx_shipsite_sessions_token_hash ON shipsite_sessions (token_hash);

-- Fulfillment: the entitlement's order binding (client_reference_id), the
-- price facts kept on the grant, its refund state, and the Stripe event
-- receipts shared by /api/pay/webhook and the platform relay.
ALTER TABLE shipsite_plans ADD COLUMN client_ref TEXT;
ALTER TABLE shipsite_plans ADD COLUMN order_id TEXT;
ALTER TABLE shipsite_plans ADD COLUMN amount_usd REAL;
ALTER TABLE shipsite_plans ADD COLUMN currency TEXT;
ALTER TABLE shipsite_plans ADD COLUMN livemode INTEGER;
ALTER TABLE shipsite_plans ADD COLUMN refunded_amount_usd REAL;
CREATE INDEX IF NOT EXISTS idx_shipsite_plans_client_ref ON shipsite_plans (client_ref);
CREATE TABLE IF NOT EXISTS shipsite_fulfilled_events (
  event_id TEXT PRIMARY KEY,
  order_id TEXT,
  effect TEXT,
  processed_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
