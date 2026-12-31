// Platform-owned, read-only modules (rewritten by every build; never edited
// here). handleShipsiteAuth owns Google sign-in config/start/callback;
// handleShipsiteRelay owns POST /api/pay/relay.
import { handleShipsiteAuth } from "./lib/shipsite-auth.mjs";
import { handleShipsiteRelay } from "./lib/shipsite-relay.mjs";
import { checkoutHandoff } from "./lib/shipsite-checkout.mjs";
import { SERVER_ONLY_EVENT_NAMES } from "./backend/trial-task.mjs";

// CSP script-src (CSP_SCRIPT_SRC wrangler var):
//   unset / anything else -> no script-src of either kind (the default). The
//                            enforced header still carries base-uri,
//                            object-src, frame-src, frame-ancestors and
//                            form-action on every response.
//   "enforce"             -> script-src joins the enforced header, by an
//                            explicit per-site decision.
// The default used to be Content-Security-Policy-Report-Only with no report
// endpoint: it enforced nothing, reported nowhere, and every browser logged a
// console error about it on every page, which the QA tester reported as the
// site's defect (Mashup Creator run_0a7bd2d5-2e9-infra-qa, 2026-11-14).
// Enforcing by default is not safe yet: the sites' ad and analytics tags load
// scripts the allowlist cannot foresee, and a blocked script is a broken tool
// or lost revenue that nothing on the page reports.
// The enforce allowlist comes from dist/__shipsite/csp.json (written by the
// postbuild generate-csp-manifest.mjs): per-route sha256 hashes for inline
// scripts plus the sanctioned external script hosts, with 'wasm-unsafe-eval'
// and blob: for the in-browser tools (WebAssembly decoders, blob-URL workers
// and audio worklets). A missing manifest or an unmapped route fails open: no
// script-src is sent for that response, with a console note so the gap is
// observable.
const cspManifestCache = new WeakMap();

// The site's analytics report through its own Content-Security-Policy. A
// feature that reaches another host (sign-in, payments, a model download)
// adds that host to the header's connect-src or script-src; the measurement
// hosts stay beside it, whatever else the header names. Pitch Changer
// (2026-12-10): the build that turned sign-in on wrote `connect-src 'self'`
// plus Google's sign-in hosts, and every GA4 and Plausible hit was refused
// while the page still carried both tags. withMeasurementHosts runs on the
// final header, so the header can grow anywhere above it. A directive the
// header leaves out allows everything already; with default-src only, the
// directive is spelled out from it. Must stay a superset of what
// shared/measurement-csp.ts reads on the live page.
const MEASUREMENT_SCRIPT_HOSTS = [
  "https://www.googletagmanager.com", "https://*.googletagmanager.com",
  "https://www.google-analytics.com", "https://*.google-analytics.com",
  "https://www.clarity.ms", "https://*.clarity.ms",
  "https://static.cloudflareinsights.com",
  "https://plausible.io",
];
const MEASUREMENT_CONNECT_HOSTS = [
  ...MEASUREMENT_SCRIPT_HOSTS,
  "https://*.analytics.google.com", "https://www.google.com",
  "https://cloudflareinsights.com",
];

/** `policy` with the measurement hosts (plus `extraHosts`: the site's own Plausible and ad hosts from csp.json) in its connect-src and script-src. */
export function withMeasurementHosts(policy, extraHosts = []) {
  const parts = String(policy ?? "").split(";").map((part) => part.trim()).filter(Boolean);
  const named = (name) => parts.findIndex((part) => part.split(/\s+/)[0].toLowerCase() === name);
  const fallback = named("default-src");
  for (const [directive, hosts] of [["connect-src", MEASUREMENT_CONNECT_HOSTS], ["script-src", MEASUREMENT_SCRIPT_HOSTS]]) {
    let at = named(directive);
    if (at < 0) {
      if (fallback < 0) continue;
      parts.push(`${directive} ${parts[fallback].split(/\s+/).slice(1).join(" ")}`.trim());
      at = parts.length - 1;
    }
    const [name, ...sources] = parts[at].split(/\s+/);
    const kept = sources.filter((source) => source.toLowerCase() !== "'none'");
    const have = new Set(kept.map((source) => source.toLowerCase()));
    const added = [...hosts, ...extraHosts.filter((host) => /^https:\/\/[a-z0-9*.-]+$/i.test(String(host)))].filter((host) => !have.has(host.toLowerCase()) && have.add(host.toLowerCase()));
    if (!added.length && kept.length === sources.length) continue;
    parts[at] = [name, ...(kept.length || added.length ? [...kept, ...added] : ["'none'"])].join(" ");
  }
  return parts.join("; ");
}

function loadCspManifest(env, requestUrl) {
  let cached = cspManifestCache.get(env.ASSETS);
  if (!cached) {
    cached = env.ASSETS.fetch(new URL("/__shipsite/csp.json", requestUrl))
      .then(async (response) => {
        if (!response.ok) throw new Error(`status_${response.status}`);
        const manifest = await response.json();
        if (!manifest || typeof manifest !== "object" || typeof manifest.routes !== "object" || manifest.routes === null) {
          throw new Error("malformed_manifest");
        }
        return manifest;
      })
      .catch((error) => {
        console.warn(`csp-manifest-unavailable: withholding script-src (fail-open): ${error?.message ?? error}`);
        return null;
      });
    cspManifestCache.set(env.ASSETS, cached);
  }
  return cached;
}

// Request pathname -> manifest route key. Must stay behavior-identical to
// routeKeyForDistPath in scripts/generate-csp-manifest.mjs.
export function cspRouteKey(pathname) {
  let path = pathname;
  if (path.endsWith("/index.html")) path = path.slice(0, -"/index.html".length);
  else if (path.endsWith(".html")) path = path.slice(0, -".html".length);
  while (path.length > 1 && path.endsWith("/")) path = path.slice(0, -1);
  return path === "" ? "/" : path;
}

// huggingface.co answers a model download whose Referer is a *.workers.dev
// page with a 404 and no CORS header, while the same request with no Referer,
// or with a custom-domain or pages.dev Referer, gets its CDN redirect and
// Access-Control-Allow-Origin (measured 2026-11-17). Under
// strict-origin-when-cross-origin every preview's on-device model failed to
// load and the tool fell back silently (Mashup Creator HTDemucs). A page on
// workers.dev (previews, dev Workers, a site with no domain yet) therefore
// sends no Referer off its own origin; a site on its own domain keeps the
// default policy, so ad networks, partners' referral reports and API keys
// restricted by referrer still see where the visitor came from. Must stay
// behavior-identical to referrerPolicyFor in worker.backend.mjs.
export function referrerPolicyFor(requestUrl) {
  let host = "";
  try { host = new URL(requestUrl).hostname.toLowerCase(); } catch { /* unparsable: strictest */ return "same-origin"; }
  return host === "workers.dev" || host.endsWith(".workers.dev") ? "same-origin" : "strict-origin-when-cross-origin";
}

// Search hygiene the asset layer leaves out (claude-seo audit of Beat Maker,
// 2026-11-18). Must stay behavior-identical to the same functions in
// worker.backend.mjs.
// - A visitor or crawler on plain http is sent to https once, permanently.
//   HSTS only works after a first https visit, and http answered 200, so
//   every page also existed at a second, insecure URL. Local hosts
//   (wrangler dev, the local stack) keep http.
export function httpsRedirectFor(requestUrl) {
  let url;
  try { url = new URL(requestUrl); } catch { return null; }
  if (url.protocol !== "http:") return null;
  const host = url.hostname.toLowerCase();
  if (host === "localhost" || host.endsWith(".localhost") || /^[\d.]+$/.test(host) || host.startsWith("[")) return null;
  url.protocol = "https:";
  return url.toString();
}

// - A page or crawler request is moved with 301. Any other method (a
//   webhook or form POST sent to http) gets 308, because a 301 lets the
//   client resend it as a GET without its body.
export function httpsRedirectStatus(method) {
  return method === "GET" || method === "HEAD" ? 301 : 308;
}

// - The asset layer's trailing-slash redirect (/pricing -> /pricing/) is a
//   307, which says "temporary"; the slash URL is the canonical one for
//   good, so the redirect says so (308 keeps the method like 307 does).
export function permanentRedirectStatus(status) {
  return status === 307 ? 308 : status;
}

// - Next's hashed build output (/_next/static/), and the platform files
//   emit-static-assets.mjs names by their hash (/__shipsite/static/), never
//   change under their name, yet they were served max-age=0, so every page
//   view re-checked every script and stylesheet. Hashed files are cached for
//   a year, on a 304 too, since a revalidation answer replaces the cached
//   headers.
export function cacheControlFor(pathname, status) {
  return (status === 200 || status === 304) && (pathname.startsWith("/_next/static/") || pathname.startsWith("/__shipsite/static/")) ? "public, max-age=31536000, immutable" : null;
}

export function publicHostRedirect(request, env) {
  if (env.SHIPSITE_ENVIRONMENT !== "production" || !["GET", "HEAD"].includes(request.method)) return null;
  const url = new URL(request.url);
  let site;
  try { site = new URL(env.NEXT_PUBLIC_SITE_URL); } catch { return null; }
  if (site.protocol !== "https:" || site.port || site.pathname !== "/" || url.port || url.protocol !== "https:" ||
      !site.hostname.includes(".") || /(?:^|\.)(?:workers\.dev|pages\.dev|localhost)$/.test(site.hostname)) return null;
  const twin = site.hostname.startsWith("www.") ? site.hostname.slice(4) : "www." + site.hostname;
  if (url.hostname !== twin || !/^\/(?:[a-z0-9-]+\/)*[a-z0-9-]*$|^\/(?:robots\.txt|sitemap\.xml)$/i.test(url.pathname) ||
      /\/(?:api|auth|oauth|callback|login|logout|sign-?in|sign-?up|account|billing|checkout|pay|payment|webhook|admin)(?:\/|$)/i.test(url.pathname) ||
      /(?:^|[?&])(?:code|token|state|session_id)=/i.test(url.search)) return null;
  url.hostname = site.hostname;
  return url.href;
}

// Keep only public content-addressed styles at the edge. Never substitute a
// different version for a replay, or cache the HTML of a missing asset.
async function retainedStyle(request, response, env, ctx) {
  const url = new URL(request.url);
  if (env.SHIPSITE_ENVIRONMENT !== "production" || request.method !== "GET" || url.search ||
      request.headers.has("Authorization") || request.headers.has("Range") ||
      !/^\/(?:_next\/static\/(?:chunks|css)|__shipsite\/static)\/(?:recipe\.)?[a-z0-9_-]{8,}\.css$/i.test(url.pathname)) return response;
  try {
    const cache = globalThis.caches?.default;
    if (!cache) return response;
    if (response.status === 404) {
      const old = await cache.match(url.href);
      if (old?.status === 200 && old.headers.get("X-Shipsite-Style") === "1" && /^text\/css\b/i.test(old.headers.get("Content-Type"))) return old;
    }
    if (ctx?.waitUntil && response.status === 200 && /^text\/css\b/i.test(response.headers.get("Content-Type")) &&
        !response.headers.has("Set-Cookie") && !/private|no-store/i.test(response.headers.get("Cache-Control"))) {
      const copy = new Response(response.clone().body, { headers: {
        "Content-Type": "text/css; charset=utf-8", "Cache-Control": "public, max-age=2592000, immutable", "X-Shipsite-Style": "1",
      } });
      ctx.waitUntil(cache.put(url.href, copy).catch(() => {}));
    }
  } catch { /* Cache availability never blocks asset delivery. */ }
  return response;
}

export default {
  async fetch(request, env, ctx) {
    // Any host but production's is a preview: its pages and redirects are
    // never indexable (QA's preview-noindex).
    const noindexRedirect = env.SHIPSITE_ENVIRONMENT !== "production"
      ? { "X-Robots-Tag": "noindex, nofollow" }
      : {};
    const secureUrl = httpsRedirectFor(request.url);
    if (secureUrl) return new Response(null, { status: httpsRedirectStatus(request.method), headers: { Location: secureUrl, "Cache-Control": "public, max-age=3600", ...noindexRedirect } });
    const canonical = publicHostRedirect(request, env);
    if (canonical) return Response.redirect(canonical, 308);
    // Platform mounts, before every site handler and the static fallback:
    // sign-in config/start/callback to handleShipsiteAuth, the Stripe relay
    // to handleShipsiteRelay (fulfillment shared with the site's own
    // /api/pay/webhook below). Both return null on every other route, so
    // /api/auth/me, /api/auth/logout and /api/pay/webhook still reach the
    // site's own handlers in handleApi.
    const authResponse = await handleShipsiteAuth(request, env, { projectId: "prj_4ebac79f-756" });
    if (authResponse) return authResponse;
    const relayResponse = await handleShipsiteRelay(request, env, { projectId: "prj_4ebac79f-756", fulfill: (event, e) => fulfillStripeEvent(event, e) });
    if (relayResponse) return relayResponse;
    // The site's own API (backend-contract.md): every declared route answers
    // here, before the static assets ever see the request.
    // The checkout handoff wraps the site's own API: /api/pay/status gains
    // the X-Shipsite-Checkout inline header and a GET /api/pay/checkout sent
    // with that header gets its hosted redirect as { redirect } JSON
    // (lib/shipsite-funnel.js), keeping the session cookies on the way.
    const api = await checkoutHandoff(handleApi)(request, env);
    const response = api ?? await retainedStyle(request, await env.ASSETS.fetch(request), env, ctx);
    const headers = new Headers(response.headers);
    const cacheControl = cacheControlFor(new URL(request.url).pathname, response.status);
    if (cacheControl) headers.set("Cache-Control", cacheControl);
    // The assets layer answers a miss (404) with no Content-Type header at
    // all. Paired with the nosniff header this worker always sets, firefox
    // reports any such script/style miss as `blocked due to MIME type ("")
    // mismatch` — which reads like a serving bug and buried a propagation
    // 404 behind a MIME mystery (run_2873ca24-9c0-infra, 2026-08-12). A body
    // without a declared type is served as plain text, so the block message
    // names an honest type and the 404 stays diagnosable as a 404.
    if (!headers.has("Content-Type")) headers.set("Content-Type", "text/plain; charset=utf-8");
    const preview = env.SHIPSITE_ENVIRONMENT === "preview";
    headers.set("Content-Security-Policy", `base-uri 'self'; object-src 'none'; frame-src 'self' https://www.youtube-nocookie.com; frame-ancestors ${preview ? "https://shipsite.ai https://www.shipsite.ai" : "'none'"}; form-action 'self' https://accounts.google.com https://connect.stripe.com`);
    headers.set("Strict-Transport-Security", "max-age=31536000; includeSubDomains; preload");
    headers.set("X-Content-Type-Options", "nosniff");
    if (!preview) headers.set("X-Frame-Options", "DENY");
    else headers.delete("X-Frame-Options");
    if (env.SHIPSITE_ENVIRONMENT !== "production") headers.set("X-Robots-Tag", "noindex, nofollow");
    headers.set("Referrer-Policy", referrerPolicyFor(request.url));
    headers.set("Permissions-Policy", "camera=(), microphone=(self), geolocation=()");
    if (env.CF_VERSION_METADATA?.id) headers.set("X-Shipsite-Worker-Version", env.CF_VERSION_METADATA.id);
    const enforceScriptSrc = String(env.CSP_SCRIPT_SRC ?? "").toLowerCase() === "enforce";
    if (enforceScriptSrc && (headers.get("Content-Type") ?? "").toLowerCase().includes("text/html")) {
      const manifest = await loadCspManifest(env, request.url);
      // Unknown paths serve the exported 404 page, so its hashes are the
      // right ones for every 404 response regardless of the requested path.
      const routeKey = response.status === 404 ? "/404" : cspRouteKey(new URL(request.url).pathname);
      const hashes = manifest?.routes?.[routeKey];
      if (Array.isArray(hashes)) {
        const hosts = Array.isArray(manifest.hosts) ? manifest.hosts : [];
        const scriptSrc = ["script-src 'self' 'wasm-unsafe-eval' blob:", ...hosts, ...hashes.map((hash) => `'${hash}'`)].join(" ");
        headers.set("Content-Security-Policy", `${headers.get("Content-Security-Policy")}; ${scriptSrc}; worker-src 'self' blob:`);
      } else if (manifest) {
        console.warn(`csp-route-unmapped:${routeKey} — withholding script-src (fail-open)`);
      }
    }
    const policy = headers.get("Content-Security-Policy") ?? "";
    if (/(^|;)\s*(connect-src|script-src|default-src)\s/i.test(policy) && (headers.get("Content-Type") ?? "").toLowerCase().includes("text/html")) {
      const manifest = await loadCspManifest(env, request.url);
      headers.set("Content-Security-Policy", withMeasurementHosts(policy, Array.isArray(manifest?.hosts) ? manifest.hosts : []));
    }
    const status = permanentRedirectStatus(response.status);
    return new Response(response.body, { status, statusText: status === response.status ? response.statusText : "Permanent Redirect", headers });
  },
};

// ---- The site's own API (backend-contract.md) ----
// Every route the contract declares answers here. With the owner's keys
// missing the contract's own answer stands — sign_in_ready false, a 409 for
// a script on the sign-in start, stripe_not_connected on a billing route, a
// 400 on an unverifiable webhook — never a 500 and never an HTML error page.

function apiJson(data, status, extra) {
  return new Response(JSON.stringify(data), {
    status: status || 200,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
      ...(extra || {}),
    },
  });
}

function apiRedirect(location, extra) {
  return new Response(null, { status: 302, headers: { location, ...(extra || {}) } });
}

// Per-isolate counters: the contract's rate limits, enough for one
// visitor's requests answered in one isolate.
const rateBuckets = new Map();
function rateLimited(key, limit, windowMs) {
  const now = Date.now();
  const bucket = rateBuckets.get(key);
  if (!bucket || now - bucket.start >= windowMs) {
    rateBuckets.set(key, { start: now, count: 1 });
    return false;
  }
  bucket.count += 1;
  if (rateBuckets.size > 4000) {
    for (const [other, entry] of rateBuckets) {
      if (now - entry.start >= windowMs) rateBuckets.delete(other);
    }
  }
  return bucket.count > limit;
}

function clientIp(request) {
  const cf = request.headers.get("CF-Connecting-IP");
  if (cf) return cf;
  const forwarded = request.headers.get("X-Forwarded-For");
  if (forwarded) return forwarded.split(",")[0].trim();
  return "unknown";
}

function readCookie(request, name) {
  const cookie = request.headers.get("Cookie") || "";
  const match = new RegExp(`(?:^|;\\s*)${name}=([^;]*)`).exec(cookie);
  return match ? decodeURIComponent(match[1]) : null;
}

const SESSION_COOKIE = "shipsite_session";

async function sha256Hex(value) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

// handleShipsiteAuth (lib/shipsite-auth.mjs) writes each session keyed by the
// SHA-256 of the token it sets in the shipsite_session cookie, with an ISO
// expires_at; lookup and expiry go through that schema.
async function currentSession(env, request) {
  const token = readCookie(request, SESSION_COOKIE);
  if (!token || !env.DB) return null;
  try {
    const tokenHash = await sha256Hex(token);
    const row = await env.DB
      .prepare("SELECT id, user_sub, user_email, expires_at FROM shipsite_sessions WHERE token_hash = ?")
      .bind(tokenHash)
      .first();
    if (!row) return null;
    const expiry = Date.parse(row.expires_at);
    if (!Number.isFinite(expiry) || expiry <= Date.now()) return null;
    return { id: row.id, sub: row.user_sub || null, email: row.user_email || null };
  } catch {
    return null;
  }
}

// A same-site path to return to: the control's `from`, else the Referer's
// path and query, else "/". Kept only when it starts with one "/" and holds
// no "\", whitespace or control character (owner-accounts.md).
function keptPath(request, from) {
  const url = new URL(request.url);
  const candidates = [from, url.searchParams.get("from")];
  const referer = request.headers.get("Referer");
  if (referer) {
    try {
      const ref = new URL(referer);
      candidates.push(ref.pathname + ref.search);
    } catch { /* not a URL we can read */ }
  }
  for (const candidate of candidates) {
    if (typeof candidate !== "string" || candidate.length === 0 || candidate.length > 1024) continue;
    if (!candidate.startsWith("/") || candidate.startsWith("//") || candidate.includes("\\")) continue;
    if (/[\s\u0000-\u001f\u007f]/.test(candidate)) continue;
    return candidate;
  }
  return "/";
}

function randomHex(bytes) {
  const buffer = new Uint8Array(bytes);
  crypto.getRandomValues(buffer);
  return Array.from(buffer, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

// A browser navigation asks for text/html; a script caller does not.
function wantsJson(request) {
  const accept = request.headers.get("Accept") || "";
  if (request.headers.get("X-Requested-With") === "fetch") return true;
  if (accept.includes("application/json")) return true;
  return !accept.includes("text/html");
}

function plainToken(value) {
  return typeof value === "string" && /^[\w:-]{1,64}$/.test(value) ? value : "";
}

// The pricing contract's sold plans: plan id → billing interval. The price id
// for each comes from the environment (PAYMENT_PRICE_<PLAN>), never a literal.
const PLANS = { pro: "month", "pro-annual": "year", lifetime: "once" };

// The tier's current active price on this project's own tagged products, read
// with the environment's own key (never another environment's). Used only
// when the configured price id is refused by the provider.
async function activePriceForTier(env, secret, plan) {
  try {
    const response = await fetch("https://api.stripe.com/v1/prices?active=true&limit=100&expand[]=data.product", {
      headers: { authorization: `Bearer ${secret}` },
    });
    if (!response.ok) return "";
    const data = await response.json();
    const wanted = PLANS[plan] === "once" ? "one_time" : PLANS[plan];
    const matches = (data.data || []).filter((price) => {
      const meta = price && price.product && price.product.metadata;
      if (!meta || meta.shipsite_project_id !== (env.SHIPSITE_PROJECT_ID || "")) return false;
      if (meta.shipsite_tier_id !== plan) return false;
      if (String(price.currency || "").toLowerCase() !== "usd") return false;
      const interval = price.recurring && price.recurring.interval ? price.recurring.interval : "one_time";
      return interval === wanted;
    });
    if (matches.length === 0) return "";
    // Several active prices for one tier only happen while a price change is
    // being rolled out: the newest is the one that replaced the others.
    matches.sort((a, b) => (b.created || 0) - (a.created || 0));
    return matches[0].id || "";
  } catch {
    return "";
  }
}

// The pricing contract's limits and prices, per tier. The free tier's numbers
// are what the tool enforces and shows; the paid tiers' are what Pro unlocks,
// exactly as /api/pay/plan and the pricing page state them.
const PLAN_LIMITS = {
  free: { tracks_per_audit: 1000, audio_files_per_audit: 10, audio_mb_per_audit: 200, analyses_per_month: 4, saved_workspaces: 0 },
  pro: { tracks_per_audit: 20000, audio_files_per_audit: 100, audio_mb_per_audit: 2000, analyses_per_month: 31, saved_workspaces: null },
  "pro-annual": { tracks_per_audit: 20000, audio_files_per_audit: 100, audio_mb_per_audit: 2000, analyses_per_month: 31, saved_workspaces: null },
  lifetime: { tracks_per_audit: 20000, audio_files_per_audit: 100, audio_mb_per_audit: 2000, analyses_per_month: 31, saved_workspaces: null },
};
const PLAN_PRICES = {
  pro: { amount_usd: 7, period: "month" },
  "pro-annual": { amount_usd: 70, period: "year" },
  lifetime: { amount_usd: 29, period: "none" },
};

async function stripeSignatureValid(secret, header, payload) {
  const timestamp = Number(/^t=(\d+)/.exec(header || "")?.[1] || 0);
  const signatures = String(header || "").split(",").filter((piece) => piece.startsWith("v1=")).map((piece) => piece.slice(3));
  if (!timestamp || signatures.length === 0) return false;
  if (Math.abs(Date.now() / 1000 - timestamp) > 5 * 60) return false;
  try {
    const key = await crypto.subtle.importKey(
      "raw",
      new TextEncoder().encode(secret),
      { name: "HMAC", hash: "SHA-256" },
      false,
      ["sign"],
    );
    const mac = new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(`${timestamp}.${payload}`)));
    const expected = Array.from(mac, (byte) => byte.toString(16).padStart(2, "0")).join("");
    return signatures.some((signature) => {
      if (signature.length !== expected.length) return false;
      let difference = 0;
      for (let index = 0; index < signature.length; index += 1) {
        difference |= signature.charCodeAt(index) ^ expected.charCodeAt(index);
      }
      return difference === 0;
    });
  } catch {
    return false;
  }
}

// Shared Stripe fulfillment for an ALREADY VERIFIED event: called by the
// site's /api/pay/webhook (after Stripe-Signature verification) and by the
// platform relay mount (after OWNER_RELAY_SECRET verification). It never
// checks a signature or secret, dedupes by Stripe event id and order across
// both callers, and returns true only after the DB writes commit — throwing
// (the relay maps it to fulfillment_exception) or returning false on failure.
// Order, buyer, plan, price, currency, amount, livemode, refund and
// subscription rules follow owner-accounts.md: a foreign project's event is
// acknowledged without side effects; a grant needs the project's tier and
// customer; a cancellation keeps the plan to its paid period; a refund ends
// the plan it paid for; unhandled types are acknowledged, never granted.
async function fulfillStripeEvent(event, env) {
  if (!event || typeof event.type !== "string") return false;
  const db = env.DB;
  if (!db) throw new Error("fulfill_db_missing");
  const object = event.data && typeof event.data === "object" ? event.data.object : null;
  if (!object || typeof object !== "object") return true;
  const metadata = object.metadata && typeof object.metadata === "object" ? object.metadata : {};
  const project = String(metadata.shipsite_project_id || "");
  if (project && project !== String(env.SHIPSITE_PROJECT_ID || "")) return true;
  const orderId = String(metadata.order_id || "").slice(0, 128) || null;
  let seen = null;
  try {
    seen = await db.prepare("SELECT event_id FROM shipsite_fulfilled_events WHERE event_id = ?").bind(String(event.id)).first();
  } catch { seen = null; }
  if (seen) return true;

  const writes = [];
  if (event.type === "checkout.session.completed" || event.type === "checkout.session.async_payment_succeeded") {
    // A grant needs the full receipt (owner-accounts.md): an explicit
    // payment_status=paid — an absent or unpaid status never grants, the
    // event is only acknowledged — plus our project's metadata, the tier,
    // the buyer, a local order reference, the provider mode, the amount and
    // the currency. Anything missing stays ungranted (throwing = retry).
    if (object.payment_status !== "paid") return true;
    if (String(metadata.shipsite_project_id || "") !== String(env.SHIPSITE_PROJECT_ID || "")) return true;
    const tier = String(metadata.shipsite_tier_id || metadata.shipsite_plan || "").slice(0, 64);
    const customerId = String(object.customer || "").slice(0, 128);
    const mode = object.mode === "subscription" || object.mode === "payment" ? object.mode : null;
    const amountUsd = typeof object.amount_total === "number" ? object.amount_total / 100 : null;
    const currency = object.currency ? String(object.currency).slice(0, 16) : null;
    if (!tier || !customerId || !orderId || !mode || amountUsd === null || amountUsd < 0 || !currency) {
      throw new Error("fulfill_grant_incomplete");
    }
    const subscriptionId = String(object.subscription || "").slice(0, 128) || null;
    const clientRef = String(object.client_reference_id || orderId || "").slice(0, 128) || null;
    const livemode = event.livemode === true || object.livemode === true ? 1 : 0;
    // A one-time (lifetime) grant has no period to end; the entitlement runs
    // ten years, re-granted by the same idempotent write on each receipt.
    const once = !object.subscription;
    const periodEnd =
      object.subscription_details && Number(object.subscription_details.current_period_end) > 0
        ? Number(object.subscription_details.current_period_end)
        : Math.floor(Date.now() / 1000) + (once ? 3650 : 30) * 24 * 60 * 60;
    writes.push(
      db.prepare(
        "INSERT INTO shipsite_plans (stripe_customer_id, stripe_subscription_id, tier, status, current_period_end, client_ref, order_id, amount_usd, currency, livemode) " +
          "VALUES (?, ?, ?, 'active', ?, ?, ?, ?, ?, ?) " +
          "ON CONFLICT(stripe_customer_id) DO UPDATE SET stripe_subscription_id = excluded.stripe_subscription_id, " +
          "tier = excluded.tier, status = 'active', current_period_end = excluded.current_period_end, " +
          "client_ref = excluded.client_ref, order_id = excluded.order_id, amount_usd = excluded.amount_usd, " +
          "currency = excluded.currency, livemode = excluded.livemode",
      ).bind(customerId, subscriptionId, tier, periodEnd, clientRef, orderId, amountUsd, currency, livemode),
    );
  } else if (event.type === "customer.subscription.deleted") {
    writes.push(
      db.prepare("UPDATE shipsite_plans SET status = 'canceled' WHERE stripe_customer_id = ? OR stripe_subscription_id = ?")
        .bind(String(object.customer || "").slice(0, 128), String(object.id || "").slice(0, 128)),
    );
  } else if (event.type === "customer.subscription.updated") {
    const status =
      object.status === "canceled" || object.status === "unpaid" || object.status === "incomplete_expired"
        ? "canceled"
        : object.status === "trialing"
          ? "trialing"
          : "active";
    const periodEnd = Number(object.current_period_end) > 0 ? Number(object.current_period_end) : null;
    writes.push(
      db.prepare("UPDATE shipsite_plans SET status = ?, current_period_end = COALESCE(?, current_period_end) " +
        "WHERE stripe_customer_id = ? OR stripe_subscription_id = ?")
        .bind(status, periodEnd, String(object.customer || "").slice(0, 128), String(object.id || "").slice(0, 128)),
    );
  } else if (event.type === "charge.refunded") {
    const refundedUsd = typeof object.amount_refunded === "number" ? object.amount_refunded / 100 : null;
    writes.push(
      db.prepare("UPDATE shipsite_plans SET status = 'refunded', refunded_amount_usd = COALESCE(?, refunded_amount_usd) " +
        "WHERE stripe_customer_id = ? OR order_id = ?")
        .bind(refundedUsd, String(object.customer || "").slice(0, 128), orderId),
    );
  }
  // Unhandled types are acknowledged without business side effects; the
  // receipt row (written with the writes, atomically) is the log — including
  // of a refund that matched nothing.
  writes.push(
    db.prepare("INSERT OR IGNORE INTO shipsite_fulfilled_events (event_id, order_id, effect) VALUES (?, ?, ?)")
      .bind(String(event.id), orderId, String(event.type).slice(0, 64)),
  );
  await db.batch(writes);
  return true;
}

async function handleApi(request, env) {
  const url = new URL(request.url);
  const path = url.pathname;
  if (!path.startsWith("/api/")) return null;
  const method = request.method;
  const origin = url.origin;
  const ip = clientIp(request);

  // ---- health ----
  if (path === "/api/health" && method === "GET") {
    return apiJson({ ok: true }, 200);
  }

  // ---- auth ----
  // /api/auth/config, /api/auth/google/start and /api/auth/google/callback
  // are owned by handleShipsiteAuth (mounted in fetch above) whenever the
  // broker secrets are bound. While they are not, this site answers them
  // itself with the contract's not-ready answers (backend-manifest.json), so
  // the page and the API agree: config carries readiness flags only, and the
  // start route sends a browser to a page of this site that says sign-in is
  // not set up yet while a script gets the 409 it can read.
  if (path === "/api/auth/config" && method === "GET") {
    return apiJson({ sign_in_ready: false }, 200);
  }
  if (path === "/api/auth/google/start" && method === "GET") {
    if (wantsJson(request)) return apiJson({ error: "google_auth_not_configured" }, 409);
    return apiRedirect(`${origin}/?sign_in=google_auth_not_configured`);
  }


  if (path === "/api/auth/me" && method === "GET") {
    if (rateLimited(`auth-me:${ip}`, 60, 60_000)) return apiJson({ error: "rate_limited" }, 429);
    const session = await currentSession(env, request);
    // Anonymous visitors are a normal state, not an error: a 401 here logs a
    // console error on every first load, so the probe answers 200 signedIn:false
    // and only real session failures stay non-2xx.
    if (!session) return apiJson({ signedIn: false }, 200);
    let name = null;
    let picture = null;
    let plan = "free";
    let subscription = false;
    try {
      if (session.sub) {
        const identity = await env.DB
          .prepare("SELECT name, picture FROM shipsite_auth_identities WHERE user_sub = ? LIMIT 1")
          .bind(session.sub)
          .first();
        if (identity) {
          name = identity.name || null;
          picture = identity.picture || null;
        }
      }
      // The entitlement granted at checkout is bound to the checkout's
      // client_reference_id, which is this session's id.
      const entitlement = await env.DB
        .prepare(
          "SELECT tier, status FROM shipsite_plans WHERE client_ref = ? AND status = 'active' " +
            "ORDER BY current_period_end DESC LIMIT 1",
        )
        .bind(session.id)
        .first();
      if (entitlement && entitlement.tier) {
        plan = entitlement.tier;
        subscription = true;
      }
    } catch { /* the free defaults stand */ }
    return apiJson({ signedIn: true, user: { email: session.email, name, picture }, plan, subscription });
  }

  if (path === "/api/auth/logout" && (method === "GET" || method === "POST")) {
    // Revoke the session row, then clear both session cookies. A browser
    // navigation gets the 303 back home; a fetch gets JSON.
    const token = readCookie(request, SESSION_COOKIE);
    if (token && env.DB) {
      try {
        const tokenHash = await sha256Hex(token);
        await env.DB.prepare("DELETE FROM shipsite_sessions WHERE token_hash = ?").bind(tokenHash).run();
      } catch { /* the cookies are cleared regardless */ }
    }
    const clearCookies = [
      `${SESSION_COOKIE}=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Lax`,
      "shipsite_session_hint=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Lax",
    ].join("; ");
    if (!wantsJson(request)) {
      return new Response(null, {
        status: 303,
        headers: { location: "/", "set-cookie": clearCookies, "cache-control": "no-store" },
      });
    }
    return apiJson({ ok: true }, 200, { "set-cookie": clearCookies });
  }

  // ---- pay ----
  if (path === "/api/pay/plan" && method === "GET") {
    if (rateLimited(`pay-plan:${ip}`, 60, 60_000)) return apiJson({ error: "rate_limited" }, 429);
    // owner-accounts.md: a buyer asks GET /api/pay/plan?session_id=… about
    // their own purchase's state; anyone else gets their own session's.
    const sessionId = (url.searchParams.get("session_id") || "").slice(0, 200);
    if (sessionId) {
      const answer = { status: "pending", plan: null, paid: false };
      const secret = env.PAYMENT_SECRET_KEY || env.PAYMENT_TEST_SECRET_KEY || "";
      if (secret && env.DB) {
        try {
          const resp = await fetch(
            `https://api.stripe.com/v1/checkout/sessions/${encodeURIComponent(sessionId)}`,
            { headers: { authorization: `Bearer ${secret}` } },
          );
          if (resp.ok) {
            const s = await resp.json();
            if (s && s.metadata && s.metadata.shipsite_project_id === (env.SHIPSITE_PROJECT_ID || "")) {
              const paid = s.payment_status === "paid";
              answer.paid = paid;
              answer.plan = paid ? s.metadata.shipsite_tier_id || null : null;
              const granted = await env.DB
                .prepare(
                  "SELECT tier FROM shipsite_plans WHERE client_ref = ? AND status IN ('active','trialing') " +
                    "ORDER BY current_period_end DESC LIMIT 1",
                )
                .bind(String(s.client_reference_id || ""))
                .first();
              if (paid && granted && granted.tier) answer.status = "active";
            }
          }
        } catch { /* the answer stays pending */ }
      }
      return apiJson(answer, 200);
    }
    // The pricing contract's tiers, per plan; each paid tier differs from
    // free, and the amounts match what checkout charges.
    return apiJson({
      tier: "free",
      ...PLAN_LIMITS.free,
      plans: PLAN_LIMITS,
      prices: PLAN_PRICES,
    });
  }

  if (path === "/api/pay/status" && method === "GET") {
    const secret = env.PAYMENT_SECRET_KEY || env.PAYMENT_TEST_SECRET_KEY || "";
    const live = /^s[kc]_live_|^rk_live_/.test(secret);
    let products = [];
    if (secret) {
      // The ids checkout charges with: this project's tagged prices on the
      // payment platform. Owner-accounts.md has Shipsite read them here.
      try {
        const resp = await fetch("https://api.stripe.com/v1/prices?active=true&limit=100&expand[]=data.product", {
          headers: { authorization: `Bearer ${secret}` },
        });
        if (resp.ok) {
          const data = await resp.json();
          products = (data.data || [])
            .filter((p) => p && p.product && p.product.metadata && p.product.metadata.shipsite_project_id === (env.SHIPSITE_PROJECT_ID || ""))
            .map((p) => ({
              id: p.id,
              tier: (p.product.metadata && p.product.metadata.shipsite_tier_id) || null,
              amount_usd: typeof p.unit_amount === "number" ? p.unit_amount / 100 : null,
              currency: p.currency || null,
              period: p.recurring && p.recurring.interval ? p.recurring.interval : "one_time",
            }));
        }
      } catch { /* products stay empty while the provider is unreachable */ }
    }
    return apiJson({
      keysBound: Boolean(secret),
      mode: secret ? (live ? "live" : "test") : "setup",
      ready: Boolean(secret),
      project: env.SHIPSITE_PROJECT_ID || null,
      products,
    });
  }

  if (path === "/api/pay/checkout" && (method === "GET" || method === "POST")) {
    if (rateLimited(`pay-checkout:${ip}`, 10, 60_000)) return apiJson({ error: "rate_limited" }, 429);
    let plan = url.searchParams.get("plan");
    if (method === "POST") {
      try {
        const body = await request.json();
        if (body && typeof body.plan === "string") plan = body.plan;
      } catch { /* the query value stands */ }
    }
    if (!PLANS[plan]) return apiJson({ error: "plan_not_found" }, 404);
    const secret = env.PAYMENT_SECRET_KEY || env.PAYMENT_TEST_SECRET_KEY || "";
    // The contract's missing-key answer for every billing route.
    if (!secret) return apiJson({ error: "stripe_not_connected" }, 503);
    const session = await currentSession(env, request);
    if (!session) {
      // A signed-out visitor goes to sign-in (the contract's route order).
      return apiRedirect(`/api/auth/google/start?from=${encodeURIComponent(keptPath(request))}`);
    }
    const priceId = env[`PAYMENT_PRICE_${String(plan).toUpperCase().replace(/-/g, "_")}`] || "";
    if (!priceId) return apiJson({ error: "plan_not_found" }, 404);
    const from = keptPath(request);
    // The pricing contract's order reference, carried on the checkout session
    // and the subscription it creates so fulfillment can bind them.
    const orderId = `ord_${randomHex(12)}`;
    const metadata = {
      shipsite_project_id: env.SHIPSITE_PROJECT_ID || "",
      shipsite_tier_id: plan,
      shipsite_plan: plan,
      order_id: orderId,
      shipsite_ref: plainToken(url.searchParams.get("sfr") || ""),
      shipsite_offer: plainToken(url.searchParams.get("offer") || ""),
      shipsite_variant: plainToken(url.searchParams.get("variant") || ""),
      shipsite_moment: plainToken(url.searchParams.get("moment") || ""),
    };
    const once = PLANS[plan] === "once";
    const form = new URLSearchParams({
      mode: once ? "payment" : "subscription",
      client_reference_id: session.id,
      // owner-accounts.md: the success URL is the site's own return route; it
      // verifies the checkout server-side (never trusting the redirect
      // alone), grants on the same path as the webhook, then sends the buyer
      // back to the page they bought from.
      success_url: `${origin}/api/pay/return?session_id={CHECKOUT_SESSION_ID}&from=${encodeURIComponent(from)}`,
      cancel_url: `${origin}${from}?checkout=canceled&plan=${encodeURIComponent(plan)}`,
    });
    // Stripe's form encoding for line items is flattened, never JSON: a
    // JSON-encoded `line_items` value answers 400 Invalid array and the
    // checkout reports checkout_unavailable (QA round run_653d535a, 2026-12-27).
    form.set("line_items[0][price]", priceId);
    form.set("line_items[0][quantity]", "1");
    // The same tagged metadata on the checkout session and on what it
    // creates: the subscription in subscription mode, the payment intent in
    // one-off (lifetime) mode.
    for (const [key, value] of Object.entries(metadata)) {
      if (!value) continue;
      form.append(`metadata[${key}]`, value);
      form.append(once ? `payment_intent_data[metadata][${key}]` : `subscription_data[metadata][${key}]`, value);
    }
    if (session.email) form.set("customer_email", session.email);
    let checkout = null;
    try {
      const response = await fetch("https://api.stripe.com/v1/checkout/sessions", {
        method: "POST",
        headers: { authorization: `Bearer ${secret}`, "content-type": "application/x-www-form-urlencoded" },
        body: form,
      });
      if (response.ok) checkout = await response.json();
      else {
        // The provider's own reason (an archived price, a bad key) stays in the
        // Worker's log: a 502 without it costs a round to diagnose.
        console.error("stripe_checkout_failed", response.status, (await response.text()).slice(0, 400));
        // A configured price id goes stale whenever the provider archives a
        // superseded price, and one mistyped character does the same. Rather
        // than answer 502 for a tier that is still sold, charge the tier's
        // current active price on this project's own tagged products
        // (the same lookup /api/pay/status reports) and try once more.
        const current = await activePriceForTier(env, secret, plan);
        if (current && current !== priceId) {
          form.set("line_items[0][price]", current);
          const retry = await fetch("https://api.stripe.com/v1/checkout/sessions", {
            method: "POST",
            headers: { authorization: `Bearer ${secret}`, "content-type": "application/x-www-form-urlencoded" },
            body: form,
          });
          if (retry.ok) {
            checkout = await retry.json();
            console.warn("stripe_checkout_price_recovered", plan, priceId, current);
          } else console.error("stripe_checkout_failed", retry.status, (await retry.text()).slice(0, 400));
        }
      }
    } catch (error) { console.error("stripe_checkout_unreachable", String(error)); }
    if (!checkout || !checkout.url) return apiJson({ error: "checkout_unavailable" }, 502);
    return apiRedirect(checkout.url);
  }

  if (path === "/api/pay/return" && method === "GET") {
    // The checkout's success_url: verify the session server-side against the
    // provider, grant on the same fulfillment path as the webhook (deduped
    // inside), then send the buyer back to the page they bought from. A
    // probe (JSON) gets the state; a browser always gets a redirect.
    const sessionId = (url.searchParams.get("session_id") || "").slice(0, 200);
    const fromParam = url.searchParams.get("from") || "/pricing/";
    const safeFrom = fromParam.startsWith("/") && !fromParam.startsWith("//") ? fromParam : "/pricing/";
    const secret = env.PAYMENT_SECRET_KEY || env.PAYMENT_TEST_SECRET_KEY || "";
    let granted = false;
    if (secret && sessionId && env.DB) {
      try {
        const resp = await fetch(`https://api.stripe.com/v1/checkout/sessions/${encodeURIComponent(sessionId)}`, {
          headers: { authorization: `Bearer ${secret}` },
        });
        if (resp.ok) {
          const s = await resp.json();
          const ours = s && s.metadata && s.metadata.shipsite_project_id === (env.SHIPSITE_PROJECT_ID || "");
          // Only an explicit payment_status=paid grants — an absent or unpaid
          // status stays pending; the signed webhook completes the grant when
          // the payment settles (fulfillStripeEvent enforces the same rule).
          const paid = s && s.payment_status === "paid";
          if (ours && paid) {
            granted = await fulfillStripeEvent(
              { id: `return_${s.id}`, type: "checkout.session.completed", livemode: s.livemode === true, data: { object: s } },
              env,
            );
          }
        }
      } catch { granted = false; }
    }
    const separator = safeFrom.includes("?") ? "&" : "?";
    if (!wantsJson(request)) return apiRedirect(`${safeFrom}${separator}checkout=success`);
    return apiJson({ status: granted ? "active" : "pending_webhook" }, 200);
  }

  if (path === "/api/pay/portal" && (method === "GET" || method === "POST")) {
    // The signed-in buyer's Stripe billing portal (cancel, invoices, cycle).
    // The buyer's own session finds the entitlement; anyone else is sent to
    // sign in or back to the pricing page — never an error page.
    if (rateLimited(`pay-portal:${ip}`, 10, 60_000)) {
      return wantsJson(request) ? apiJson({ error: "rate_limited" }, 429) : apiRedirect("/pricing/?portal=unavailable");
    }
    const secret = env.PAYMENT_SECRET_KEY || env.PAYMENT_TEST_SECRET_KEY || "";
    if (!secret) {
      return wantsJson(request) ? apiJson({ error: "stripe_not_connected" }, 503) : apiRedirect("/pricing/?portal=unavailable");
    }
    const session = await currentSession(env, request);
    if (!session) {
      return wantsJson(request)
        ? apiJson({ error: "sign_in_required" }, 401)
        : apiRedirect(`/api/auth/google/start?from=${encodeURIComponent(keptPath(request))}`);
    }
    const entitlement = env.DB
      ? await env.DB
          .prepare("SELECT stripe_customer_id, status FROM shipsite_plans WHERE client_ref = ? ORDER BY current_period_end DESC LIMIT 1")
          .bind(session.id)
          .first()
      : null;
    if (!entitlement || !entitlement.stripe_customer_id || entitlement.status === "refunded" || entitlement.status === "canceled") {
      return wantsJson(request) ? apiJson({ error: "no_subscription" }, 404) : apiRedirect("/pricing/?portal=none");
    }
    let portal = null;
    try {
      const form = new URLSearchParams({
        customer: String(entitlement.stripe_customer_id),
        return_url: `${url.origin}/pricing/?portal=done`,
      });
      const response = await fetch("https://api.stripe.com/v1/billing_portal/sessions", {
        method: "POST",
        headers: { authorization: `Bearer ${secret}`, "content-type": "application/x-www-form-urlencoded" },
        body: form,
      });
      if (response.ok) portal = await response.json();
    } catch { /* the redirect below explains */ }
    if (!portal || !portal.url) {
      return wantsJson(request) ? apiJson({ error: "stripe_error" }, 502) : apiRedirect("/pricing/?portal=unavailable");
    }
    return wantsJson(request) ? apiJson({ url: portal.url }, 200) : apiRedirect(portal.url);
  }

  if (path === "/api/pay/webhook" && method === "POST") {
    const secret = env.STRIPE_WEBHOOK_SECRET || "";
    const signature = request.headers.get("Stripe-Signature") || "";
    const payload = await request.text();
    // The contract: the signature is verified first, and a bad or absent
    // signature is always a 400.
    if (!secret || !(await stripeSignatureValid(secret, signature, payload))) {
      return apiJson({ error: "invalid_signature" }, 400);
    }
    let event = null;
    try {
      event = JSON.parse(payload);
    } catch {
      return apiJson({ error: "invalid_payload" }, 400);
    }
    // The event is verified above; fulfillment is shared with the platform
    // relay (handleShipsiteRelay -> fulfillStripeEvent), deduped inside.
    let fulfilled = false;
    try {
      fulfilled = await fulfillStripeEvent(event, env);
    } catch {
      fulfilled = false;
    }
    if (!fulfilled) return apiJson({ error: "fulfillment_unconfirmed" }, 503);
    return apiJson({ received: true }, 200);
  }

  // ---- the site's own routes ----
  if (path === "/api/_site/contact" && method === "POST") {
    if (rateLimited(`contact:${ip}`, 5, 10 * 60_000)) return apiJson({ error: "rate_limited" }, 429);
    let body = null;
    try {
      body = await request.json();
    } catch {
      return apiJson({ error: "bad_request" }, 400);
    }
    const message = typeof body?.message === "string" ? body.message.trim().slice(0, 5000) : "";
    const email = typeof body?.email === "string" ? body.email.trim().slice(0, 320) : null;
    const name = typeof body?.name === "string" ? body.name.trim().slice(0, 200) : null;
    if (!message) return apiJson({ error: "message_required" }, 400);
    if (!env.DB) return apiJson({ error: "storage_unavailable" }, 503);
    // The owner's inbox row (owner-accounts.md): id "msg_" + 16 hex, the
    // page path, the form's payload JSON and a timestamp, always into
    // shipsite_contact_messages — not the legacy contact_messages table.
    const contactId = `msg_${randomHex(8)}`;
    const now = new Date().toISOString();
    const sentPath = url.searchParams.get("path") || "/";
    const payload = { name, email, message };
    try {
      await env.DB.prepare(
        "INSERT INTO shipsite_contact_messages (id, path, payload, created_at) VALUES (?, ?, ?, ?)",
      )
        .bind(contactId, sentPath, JSON.stringify(payload), now)
        .run();
    } catch {
      return apiJson({ error: "storage_unavailable" }, 503);
    }
    return apiJson({ ok: true }, 200);
  }

  if (path === "/api/_site/events" && method === "POST") {
    if (rateLimited(`events:${ip}`, 300, 60_000)) return apiJson({ error: "rate_limited" }, 429);
    let body = null;
    try {
      body = await request.json();
    } catch {
      return apiJson({ error: "bad_request" }, 400);
    }
    const name = typeof body?.name === "string" ? body.name.slice(0, 64) : "";
    if (!name) return apiJson({ error: "bad_request" }, 400);
    // Server-only events (owner-accounts.md) — checkout_started,
    // checkout_completed, checkout_expired, payment_failed, purchase, refund,
    // paid_task and trial_task — carry server evidence a browser claim cannot
    // supply, so a posted one is refused, never stored.
    if (SERVER_ONLY_EVENT_NAMES.has(name)) return apiJson({ error: "bad_request" }, 400);
    if (!env.DB) return apiJson({ error: "storage_unavailable" }, 503);
    try {
      await env.DB.prepare("INSERT INTO analytics_events (name, props, route, session) VALUES (?, ?, ?, ?)")
        .bind(
          name,
          body.props && typeof body.props === "object" ? JSON.stringify(body.props).slice(0, 4000) : null,
          typeof body.path === "string" ? body.path.slice(0, 512) : null,
          typeof body.sid === "string" ? body.sid.slice(0, 64) : null,
        )
        .run();
    } catch {
      return apiJson({ error: "storage_unavailable" }, 503);
    }
    return apiJson({ ok: true }, 202);
  }

  // An /api address the site does not declare stays a JSON 404, never the
  // built 404 page.
  return apiJson({ error: "not_found" }, 404);
}

// Exported so offline fixture tests can exercise fulfillment without live
// calls or signature setup; the runtime ignores extra named exports.
export { fulfillStripeEvent };
