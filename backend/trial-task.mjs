// Server-only trial_task settlement (owner-accounts.md, "Analytics").
//
// This site's product work (a playlist audit, audio BPM/key) runs entirely on
// the visitor's device; the Worker never sees a job. A trial_task row may
// therefore be written ONLY from server-side evidence: a caller that has
// actually reserved an entitlement and observed a delivery. This module never
// infers access, outcome, cost or allowance from the lane, page claims, a
// price or the current plan — every value comes in explicitly, unknowns stay
// null, and a settlement without the required evidence is refused without
// writing a row (no invented records).
//
// One row per logical job, deduplicated by a deterministic id:
//   id = "evs_" + first 16 lowercase hex of SHA-256 of the UTF-8 JSON array
//        ["trial_task", projectId, stableJobId]
// INSERT OR IGNORE makes a replay (the same job settled again, e.g. by a
// retried delivery or a duplicate callback) a no-op.

export const TRIAL_TASK_EVENT_NAME = "trial_task";

// Event names only the Worker may write. POST /api/_site/events refuses them
// from browsers with 400 (worker.mjs); they carry server evidence a browser
// claim cannot supply.
export const SERVER_ONLY_EVENT_NAMES = new Set([
  "checkout_started",
  "checkout_completed",
  "checkout_expired",
  "payment_failed",
  "purchase",
  "refund",
  "paid_task",
  TRIAL_TASK_EVENT_NAME,
]);

async function sha256Hex(value) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

export async function trialTaskEventId(projectId, stableJobId) {
  const payload = JSON.stringify([TRIAL_TASK_EVENT_NAME, projectId, stableJobId]);
  const hex = await sha256Hex(payload);
  return `evs_${hex.slice(0, 16)}`;
}

function isIsoDate(value) {
  if (typeof value !== "string" || !value) return false;
  const time = Date.parse(value);
  return Number.isFinite(time) && new Date(time).toISOString() === value;
}

function nonNegativeInt(value) {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0 ? value : null;
}

function ensureShipsiteEvents(db) {
  // The contract's events table (id TEXT PRIMARY KEY, name, path, props,
  // occurred_at, sid). Created only if absent, so a site that already keeps
  // shipsite_events is untouched.
  return db
    .prepare(
      "CREATE TABLE IF NOT EXISTS shipsite_events (" +
        "id TEXT PRIMARY KEY, name TEXT NOT NULL, path TEXT, props TEXT, occurred_at TEXT, sid TEXT)",
    )
    .run();
}

/**
 * Settle one logical job as a server-only trial_task row.
 *
 * `settlement` fields — all taken as given server evidence, never inferred:
 *   projectId        fixed project id (this site: prj_4ebac79f-756)
 *   stableJobId      the logical job's stable id (survives retries; a retried
 *                    delivery settles the same job, not a second one)
 *   access           "free" | "paid" — from the entitlement actually
 *                    reserved for the job, packs included
 *   outcome          "ok" only when the job delivered a usable result,
 *                    otherwise "error"
 *   costMicros       actual total USD millionths including retries, else null
 *   allowance        the free tier's limit per 30 days, else null
 *   hit              1 once this account has reached the allowance, else 0
 *   coveredFrom      ISO timestamp only when measurement has been continuous
 *                    and complete under this policy since it, else null
 *   occurredAt       ISO settlement time (default: now)
 *   path, sid        optional free text (path, session id), as with other rows
 *
 * Returns { settled: true, id } when a row was written, { settled: false,
 * replay: true, id } when the same job was already settled, and
 * { settled: false, reason } — with NO row written — when the settlement
 * lacks the evidence a truthful row needs.
 */
export async function settleTrialTask(db, settlement) {
  if (!db || !settlement || typeof settlement !== "object") {
    return { settled: false, reason: "no_db_or_settlement" };
  }
  const projectId = typeof settlement.projectId === "string" ? settlement.projectId : "";
  const stableJobId = typeof settlement.stableJobId === "string" ? settlement.stableJobId.trim().slice(0, 200) : "";
  const access = settlement.access === "free" || settlement.access === "paid" ? settlement.access : null;
  const outcome = settlement.outcome === "ok" || settlement.outcome === "error" ? settlement.outcome : null;
  // A settled job always carries an access and an outcome. Everything else may
  // be unknown — it stays null, never a guessed default.
  if (!projectId || !stableJobId || !access || !outcome) {
    return { settled: false, reason: "incomplete_settlement" };
  }
  const costMicros = nonNegativeInt(settlement.costMicros);
  const allowance = nonNegativeInt(settlement.allowance);
  const hit = settlement.hit === 1 || settlement.hit === 0 ? settlement.hit : null;
  const coveredFrom = isIsoDate(settlement.coveredFrom) ? settlement.coveredFrom : null;
  const occurredAt = isIsoDate(settlement.occurredAt) ? settlement.occurredAt : new Date().toISOString();
  const path = typeof settlement.path === "string" ? settlement.path.slice(0, 512) : null;
  const sid = typeof settlement.sid === "string" ? settlement.sid.slice(0, 64) : null;

  const id = await trialTaskEventId(projectId, stableJobId);
  const props = JSON.stringify({
    access,
    outcome,
    cost_micros: costMicros,
    allowance,
    hit,
    covered_from: coveredFrom,
  });

  await ensureShipsiteEvents(db);
  const result = await db
    .prepare("INSERT OR IGNORE INTO shipsite_events (id, name, path, props, occurred_at, sid) VALUES (?, ?, ?, ?, ?, ?)")
    .bind(id, TRIAL_TASK_EVENT_NAME, path, props, occurredAt, sid)
    .run();
  const written = Boolean(result && result.meta && result.meta.changes === 1);
  return written ? { settled: true, id } : { settled: false, replay: true, id };
}
