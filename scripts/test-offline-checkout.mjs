// Offline test harness for the Worker: no network, no credentials.
// Injects a mock Stripe provider and a mock D1/KV env, then asserts
// 1. /api/auth/me answers a standard shipsite_sessions row (and 401 without one),
// 2. /api/auth/logout revokes the row and clears the cookies,
// 3. checkout rejects unknown plans, wrong periods and missing prices,
// 4. fulfillStripeEvent dedupes by event id and by order/effect.
// Usage: node scripts/test-offline-checkout.mjs
import worker, { fulfillStripeEvent } from "../worker.mjs";

const plans = {
  pro: { id: "pro", tier: "pro", period: "month", amount_usd: 6, price_id: "price_pro_month" },
  "pro-annual": { id: "pro-annual", tier: "pro", period: "year", amount_usd: 60, price_id: "price_pro_year" },
};

// Apply a write to the mock tables so later SELECTs see it (dedupe and
// revocation are then real, not vacuous).
function applyRun(rows, sql, args) {
  const s = sql.replace(/\s+/g, " ").trim();
  const up = s.toUpperCase();
  // Table names keep their original case: the rows map is keyed by the
  // spelling the queries themselves use.
  let m = s.match(/^INSERT(?: OR IGNORE| OR REPLACE)? INTO (\w+)/i);
  if (m) {
    const table = m[1];
    const cols = (s.match(/\(([^)]+)\)/) || [])[1]?.split(",").map((c) => c.trim());
    if (!cols || cols.length !== args.length) return;
    const row = Object.fromEntries(cols.map((c, i) => [c, args[i]]));
    const list = rows.get(table) || [];
    const conflict = up.includes("ON CONFLICT(STRIPE_CUSTOMER_ID)");
    if (conflict) {
      const i = list.findIndex((r) => r.stripe_customer_id === row.stripe_customer_id);
      if (i >= 0) list[i] = { ...list[i], ...row };
      else list.push(row);
    } else if (up.includes("OR IGNORE")) {
      if (!list.some((r) => r.event_id === row.event_id)) list.push(row);
    } else list.push(row);
    rows.set(table, list);
    return;
  }
  m = s.match(/^DELETE FROM (\w+)/i);
  if (m) {
    const list = rows.get(m[1]) || [];
    const w = s.match(/WHERE (\w+) = \?/i);
    rows.set(m[1], w ? list.filter((r) => r[w[1]] !== args[0]) : []);
    return;
  }
  m = up.match(/^UPDATE (\w+)/);
  if (m) {
    const list = rows.get(m[1]) || [];
    const sets = s.slice(up.indexOf("SET") + 3, up.indexOf(" WHERE "));
    const w = s.match(/WHERE (.+)$/i)?.[1] || "";
    const conds = [...w.matchAll(/(\w+) = \?/g)].map((mm) => mm[1]);
    for (const r of list) {
      if (conds.length && !conds.some((c, i) => r[c] === args[args.length - conds.length + i])) continue;
      // set clause: "col = ?, col2 = COALESCE(?, col2)" — take first ? per set
      let i = 0;
      for (const part of sets.split(",")) {
        const col = part.trim().split(/\s|=/)[0];
        if (part.includes("?")) r[col] = args[i++];
      }
    }
  }
}

function makeEnv() {
  const kv = new Map();
  const statements = [];
  const tables = ["shipsite_sessions", "shipsite_plans", "shipsite_auth_identities", "shipsite_fulfilled_events"];
  const rows = new Map(); // table -> array of row objects
  for (const t of tables) rows.set(t, []);
  const db = {
    prepare(sql) {
      return {
        sql,
        _args: [],
        bind(...args) { this._args = args; return this; },
        async first() {
          const up = sql.replace(/\s+/g, " ").trim().toUpperCase();
          if (!up.startsWith("SELECT")) return null;
          const table = (sql.match(/FROM\s+(\w+)/i) || [])[1];
          const list = rows.get(table) || [];
          const where = sql.match(/WHERE\s+(\w+)\s*=\s*\?/i);
          if (!where) return list[0] || null;
          const idx = sql.slice(0, sql.indexOf(where[0])).split("?").length - 1;
          const hit = list.find((r) => r[where[1]] === this._args[idx]);
          return hit ? Object.assign({}, hit) : null;
        },
        async run() { statements.push([sql, this._args]); applyRun(rows, sql, this._args); return { success: true }; },
        async all() { return { results: [] }; },
      };
    },
    async exec(sql) { statements.push([sql, []]); },
    async batch(list) { for (const s of list) await s.run(); return []; },
  };
  const stripeCalls = [];
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    const body = new URLSearchParams(init.body);
    let plan = null;
  try { const li = JSON.parse(body.get("line_items") || "[]"); plan = [...plans.values()].find((p) => p.price_id === li[0] && li[0].price); } catch { plan = null; }
  if (!plan) { const li = (() => { try { return JSON.parse(body.get("line_items") || "[]"); } catch { return []; } })();
    plan = [...plans.values()].find((p) => li[0] && li[0].price === p.price_id); }
    stripeCalls.push({ url: String(url), body: Object.fromEntries(body) });
    if (String(url).includes("checkout/sessions") && plan) {
      return {
        ok: true, status: 200,
        json: async () => ({ id: "cs_test_1", url: "https://checkout.stripe.com/c/pay/cs_test_1" }),
      };
    }
    return { ok: false, status: 400, json: async () => ({}) };
  };
  return {
    env: {
      SHIPSITE_PROJECT_ID: "prj-test",
      PAYMENT_TEST_SECRET_KEY: "sk_test_harness",
      STRIPE_WEBHOOK_SECRET: "whsec_test_harness",
      DB: db,
      KV: { get: async (k) => kv.get(k) ?? null, put: async (k, v) => kv.set(k, v), delete: async (k) => kv.delete(k) },
      _rows: rows,
      _stripeCalls: stripeCalls,
      _statements: statements,
    },
    restore: () => { globalThis.fetch = realFetch; },
  };
}

const B64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64");
let failures = 0;
const ok = (cond, name) => { console.log((cond ? "PASS" : "FAIL") + " " + name); if (!cond) failures++; };

async function sessionRow(token, email = "buyer@example.com") {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  return {
    id: "sess_1", token_hash: Buffer.from(digest).toString("hex"),
    user_sub: "sub_123", user_email: email, expires_at: new Date(Date.now() + 3.6e6).toISOString(),
  };
}

const { env, restore } = makeEnv();
try {
  // --- /api/auth/me with a standard session row
  const token = "tok_abc123";
  env._rows.get("shipsite_sessions").push(await sessionRow(token));
  const meRes = await worker.fetch(
    new Request("https://site.test/api/auth/me", { headers: { cookie: `shipsite_session=${token}` } }),
    env,
    {},
  );
  const me = await meRes.json();
  ok(meRes.status === 200, "auth/me 200");
  ok(me.signedIn === true && me.user.email === "buyer@example.com", "auth/me signedIn + user");
  ok(typeof me.plan === "string" && typeof me.subscription === "boolean", "auth/me plan + subscription");

  // --- /api/auth/me without a session
  const meAnon = await worker.fetch(new Request("https://site.test/api/auth/me"), env, {});
  ok(meAnon.status === 401 && (await meAnon.json()).signedIn === false, "auth/me 401 anonymous");

  // --- /api/auth/logout as browser navigation (303, clears cookies, revokes row)
  const loRes = await worker.fetch(
    new Request("https://site.test/api/auth/logout", {
      headers: { cookie: `shipsite_session=${token}`, accept: "text/html" },
    }),
    env, {},
  );
  ok(loRes.status === 303, "logout 303 browser");
  const setCookies = [...loRes.headers.getSetCookie ? loRes.headers.getSetCookie() : []].join("; ");
  ok(setCookies.includes("shipsite_session=") && setCookies.includes("shipsite_session_hint="), "logout clears cookies");
  const rowGone = !env._rows.get("shipsite_sessions").some((r) => r.id === "sess_1");
  ok(rowGone, "logout revokes row");

  // --- checkout validation. A price the env has not been given is a missing
  // price (404 plan_not_found), an unknown plan id the same.
  const postCheckout = async (body, withCookie = false) =>
    worker.fetch(new Request("https://site.test/api/pay/checkout", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        ...(withCookie ? { cookie: `shipsite_session=${token}` } : {}),
      },
      body: JSON.stringify(body),
    }), env, {});

  env._rows.get("shipsite_sessions").push(await sessionRow(token));
  const unknown = await postCheckout({ plan: "unknown_plan" }, true);
  ok(unknown.status === 404, "checkout rejects unknown plan");
  const missing = await postCheckout({ plan: "pro-annual" }, true);
  ok(missing.status === 404, "checkout rejects missing price");
  env.PAYMENT_PRICE_PRO = plans.pro.price_id;
  env.PAYMENT_PRICE_PRO_ANNUAL = plans["pro-annual"].price_id;
  const wrong = await postCheckout({ plan: "pro", interval: "year" }, true);
  ok(wrong.status === 400, "checkout rejects wrong period for plan");

  // --- happy path checkout: with a price bound, a signed-in session and the
  // mock provider, checkout maps pro to the right Stripe price with the
  // project, order and tier metadata (subscription mode: the metadata rides
  // on the checkout session and on subscription_data; payment_intent_data is
  // not valid here and must not appear).
  const good = await postCheckout({ plan: "pro" }, true);
  const call = env._stripeCalls.find((c) => String(c.url).includes("checkout/sessions"));
  ok(good.status === 200, "checkout returns a session");
  ok(call && JSON.parse(call.body.line_items || "[]")[0].price === plans.pro.price_id, "checkout maps pro to month price");
  ok(call && call.body["metadata[shipsite_project_id]"] === env.SHIPSITE_PROJECT_ID, "checkout tags project id");
  ok(call && !!call.body["metadata[order_id]"] && call.body["metadata[shipsite_tier_id]"] === "pro", "checkout carries order_id + tier id");
  ok(
    call && !!call.body["subscription_data[metadata][shipsite_tier_id]"] &&
      !Object.keys(call.body).some((k) => k.startsWith("payment_intent_data")),
    "metadata on subscription_data, none on payment_intent_data",
  );

  // --- fulfillment dedupe (already-verified event, called directly twice).
  // The second call must find the receipt row written by the first and grant
  // nothing further.
  const evt = (id) => ({
    id,
    type: "checkout.session.completed",
    data: { object: {
      mode: "subscription", livemode: false, payment_status: "paid",
      metadata: { shipsite_project_id: env.SHIPSITE_PROJECT_ID, order_id: "ord_test_1", shipsite_tier_id: "pro" },
      customer: "cus_1", customer_details: { email: "buyer@example.com" },
      subscription: "sub_1", currency: "usd", amount_total: 600,
    } },
  });
  const f1 = await fulfillStripeEvent(evt("evt_dup_1"), env);
  const grantsAfterFirst = env._statements.filter(([sql]) => /INSERT INTO shipsite_plans/i.test(sql)).length;
  const f2 = await fulfillStripeEvent(evt("evt_dup_1"), env);
  ok(f1 === true && f2 === true, "duplicate event acknowledged once");
  const grantsAfterDup = env._statements.filter(([sql]) => /INSERT INTO shipsite_plans/i.test(sql)).length;
  ok(grantsAfterDup === grantsAfterFirst && grantsAfterFirst === 1, "no second grant for duplicate event");
  const otherEffect = await fulfillStripeEvent({
    id: "evt_dup_1", type: "invoice.paid",
    data: { object: { metadata: { shipsite_project_id: env.SHIPSITE_PROJECT_ID, order_id: "ord_test_1" }, subscription: "sub_1" } },
  }, env);
  ok(otherEffect === true, "same event id, different effect still processed");

  console.log(failures === 0 ? "ALL PASS" : `${failures} FAILURES`);
  process.exit(failures === 0 ? 0 : 1);
} finally {
  restore();
}
