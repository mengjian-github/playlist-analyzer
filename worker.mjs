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
    // The site's own API (backend-contract.md): every declared route answers
    // here, before the static assets ever see the request.
    const api = await handleApi(request, env);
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

function sessionCookie(id) {
  return `${SESSION_COOKIE}=${encodeURIComponent(id)}; Path=/; Max-Age=${60 * 60 * 24 * 30}; HttpOnly; Secure; SameSite=Lax`;
}

async function currentSession(env, request) {
  const id = readCookie(request, SESSION_COOKIE);
  if (!id || !env.DB) return null;
  try {
    const row = await env.DB.prepare("SELECT email, expires_at FROM shipsite_sessions WHERE id = ?").bind(id).first();
    if (!row) return null;
    if (typeof row.expires_at === "number" && row.expires_at * 1000 < Date.now()) return null;
    return { id, email: row.email || null };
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

function decodeIdToken(idToken) {
  try {
    const part = String(idToken).split(".")[1];
    if (!part) return null;
    const base64 = part.replace(/-/g, "+").replace(/_/g, "/");
    const bytes = Uint8Array.from(atob(base64), (character) => character.charCodeAt(0));
    return JSON.parse(new TextDecoder().decode(bytes));
  } catch {
    return null;
  }
}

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
  if (path === "/api/auth/config" && method === "GET") {
    if (rateLimited(`auth-config:${ip}`, 60, 60_000)) return apiJson({ error: "rate_limited" }, 429);
    // Probe-safe: no auth, no key needed, and it never claims a key it lacks.
    return apiJson({ sign_in_ready: Boolean(env.GOOGLE_CLIENT_ID) });
  }

  if (path === "/api/auth/me" && method === "GET") {
    if (rateLimited(`auth-me:${ip}`, 10, 60_000)) return apiJson({ error: "rate_limited" }, 429);
    const session = await currentSession(env, request);
    if (!session) return apiJson({ signed_in: false, email: null });
    return apiJson({ signed_in: true, email: session.email });
  }

  if (path === "/api/auth/google/start" && method === "GET") {
    if (!env.GOOGLE_CLIENT_ID) {
      // The contract's missing-key answer: a browser gets the redirect, a
      // script gets the 409 — never a 503 and never an HTML error page.
      if (wantsJson(request)) return apiJson({ error: "google_auth_not_configured" }, 409);
      return apiRedirect("/?sign_in=google_auth_not_configured");
    }
    const state = randomHex(16);
    const nonce = randomHex(16);
    const from = keptPath(request);
    const authUrl = new URL("https://accounts.google.com/o/oauth2/v2/auth");
    authUrl.searchParams.set("client_id", env.GOOGLE_CLIENT_ID);
    authUrl.searchParams.set("redirect_uri", `${origin}/api/auth/google/callback`);
    authUrl.searchParams.set("response_type", "code");
    authUrl.searchParams.set("scope", "openid email profile");
    authUrl.searchParams.set("state", state);
    authUrl.searchParams.set("nonce", nonce);
    authUrl.searchParams.set("prompt", "select_account");
    return apiRedirect(authUrl.toString(), {
      "set-cookie": `shipsite_state=${encodeURIComponent(`${state} ${nonce} ${from}`)}; Path=/; Max-Age=600; HttpOnly; Secure; SameSite=Lax`,
    });
  }

  if (path === "/api/auth/google/callback" && method === "GET") {
    const code = url.searchParams.get("code");
    const state = url.searchParams.get("state");
    const stored = readCookie(request, "shipsite_state") || "";
    const pieces = stored.split(" ");
    const expectedState = pieces[0] || "";
    const expectedNonce = pieces[1] || "";
    const storedFrom = pieces.slice(2).join(" ");
    if (!code || !state || !expectedNonce || state !== expectedState || !env.GOOGLE_CLIENT_ID || !env.GOOGLE_CLIENT_SECRET || !env.DB) {
      return apiRedirect("/?sign_in=google_auth_not_configured");
    }
    let tokens = null;
    try {
      const response = await fetch("https://oauth2.googleapis.com/token", {
        method: "POST",
        headers: { "content-type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
          code,
          client_id: env.GOOGLE_CLIENT_ID,
          client_secret: env.GOOGLE_CLIENT_SECRET,
          redirect_uri: `${origin}/api/auth/google/callback`,
          grant_type: "authorization_code",
        }),
      });
      if (response.ok) tokens = await response.json();
    } catch { /* the not-configured redirect below */ }
    const profile = tokens && tokens.id_token ? decodeIdToken(tokens.id_token) : null;
    // The id_token came straight from Google's token endpoint over https, so
    // the transport authenticates it; its claims still must all hold here:
    // issuer, audience (string or list), expiry and the nonce we sent.
    const audOk = typeof profile?.aud === "string"
      ? profile.aud === env.GOOGLE_CLIENT_ID
      : Array.isArray(profile?.aud) && profile.aud.includes(env.GOOGLE_CLIENT_ID);
    const issOk = profile?.iss === "https://accounts.google.com" || profile?.iss === "accounts.google.com";
    const expOk = typeof profile?.exp === "number" && profile.exp > Math.floor(Date.now() / 1000) - 60;
    const nonceOk = typeof profile?.nonce === "string" && profile.nonce === expectedNonce;
    if (!profile || !profile.sub || !audOk || !issOk || !expOk || !nonceOk) {
      return apiRedirect("/?sign_in=google_auth_not_configured");
    }
    const now = Math.floor(Date.now() / 1000);
    const id = randomHex(24);
    try {
      await env.DB.prepare(
        "INSERT OR REPLACE INTO shipsite_sessions (id, google_sub, email, created_at, expires_at) VALUES (?, ?, ?, ?, ?)",
      ).bind(id, profile.sub, profile.email || null, now, now + 60 * 60 * 24 * 30).run();
    } catch {
      return apiRedirect("/?sign_in=google_auth_not_configured");
    }
    return apiRedirect(keptPath(request, storedFrom), {
      "set-cookie": [sessionCookie(id), "shipsite_state=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Lax"].join("; "),
    });
  }

  if (path === "/api/auth/logout" && method === "GET") {
    return apiRedirect("/", { "set-cookie": `${SESSION_COOKIE}=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Lax` });
  }

  // ---- pay ----
  if (path === "/api/pay/plan" && method === "GET") {
    if (rateLimited(`pay-plan:${ip}`, 60, 60_000)) return apiJson({ error: "rate_limited" }, 429);
    // Free-first: every caller, signed in or not, gets the free tier's limits.
    return apiJson({
      tier: "free",
      tracks_per_audit: 500,
      audio_files_per_audit: 50,
      audio_mb_per_audit: 200,
      saved_workspaces: 0,
    });
  }

  if (path === "/api/pay/status" && method === "GET") {
    const secret = env.PAYMENT_SECRET_KEY || env.PAYMENT_TEST_SECRET_KEY || "";
    const live = /^s[kc]_live_|^rk_live_/.test(secret);
    return apiJson({
      keysBound: Boolean(secret),
      mode: secret ? (live ? "live" : "test") : "setup",
      ready: Boolean(secret),
      project: env.SHIPSITE_PROJECT_ID || null,
      products: [],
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
    if (!["free", "pro_monthly", "pro_yearly"].includes(plan)) return apiJson({ error: "plan_not_found" }, 404);
    const secret = env.PAYMENT_SECRET_KEY || env.PAYMENT_TEST_SECRET_KEY || "";
    // The contract's missing-key answer for every billing route.
    if (!secret) return apiJson({ error: "stripe_not_connected" }, 503);
    const session = await currentSession(env, request);
    if (!session) {
      // A signed-out visitor goes to sign-in (the contract's route order).
      return apiRedirect(`/api/auth/google/start?from=${encodeURIComponent(keptPath(request))}`);
    }
    const priceId = env[`PAYMENT_PRICE_${String(plan).toUpperCase()}`] || "";
    if (!priceId) return apiJson({ error: "plan_not_found" }, 404);
    const from = keptPath(request);
    const form = new URLSearchParams({
      mode: "subscription",
      line_items: JSON.stringify([{ price: priceId, quantity: 1 }]),
      client_reference_id: session.id,
      success_url: `${origin}${from}?checkout=success&plan=${encodeURIComponent(plan)}`,
      cancel_url: `${origin}${from}?checkout=canceled&plan=${encodeURIComponent(plan)}`,
      metadata: JSON.stringify({
        shipsite_project_id: env.SHIPSITE_PROJECT_ID || "",
        shipsite_tier_id: plan,
        shipsite_plan: plan,
        shipsite_ref: plainToken(url.searchParams.get("sfr") || ""),
        shipsite_offer: plainToken(url.searchParams.get("offer") || ""),
        shipsite_variant: plainToken(url.searchParams.get("variant") || ""),
        shipsite_moment: plainToken(url.searchParams.get("moment") || ""),
      }),
    });
    if (session.email) form.set("customer_email", session.email);
    let checkout = null;
    try {
      const response = await fetch("https://api.stripe.com/v1/checkout/sessions", {
        method: "POST",
        headers: { authorization: `Bearer ${secret}`, "content-type": "application/x-www-form-urlencoded" },
        body: form,
      });
      if (response.ok) checkout = await response.json();
    } catch { /* the 502 below */ }
    if (!checkout || !checkout.url) return apiJson({ error: "checkout_unavailable" }, 502);
    return apiRedirect(checkout.url);
  }

  if (path === "/api/pay/webhook" && method === "POST") {
    const secret = env.PAYMENT_WEBHOOK_SECRET || "";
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
    if (!event || event.type !== "checkout.session.completed") return apiJson({ ok: true }, 200);
    const object = event.data && event.data.object;
    const project = object && object.metadata && object.metadata.shipsite_project_id;
    // A foreign project's event is acknowledged and never granted.
    if (!object || !project || project !== (env.SHIPSITE_PROJECT_ID || "")) return apiJson({ ok: true }, 200);
    const tier = String(object.metadata.shipsite_tier_id || object.metadata.shipsite_plan || "").slice(0, 64);
    if (!tier) return apiJson({ ok: true }, 200);
    const customerId = String(object.customer || object.metadata.shipsite_customer_id || "").slice(0, 128);
    const subscriptionId = String(object.subscription || object.metadata.shipsite_subscription_id || "").slice(0, 128);
    const currentPeriodEnd =
      object.subscription_details && object.subscription_details.current_period_end
        ? Number(object.subscription_details.current_period_end)
        : Math.floor(Date.now() / 1000) + 30 * 24 * 60 * 60;
    if (env.DB && customerId) {
      try {
        await env.DB.prepare(
          "INSERT INTO shipsite_plans (stripe_customer_id, stripe_subscription_id, tier, status, current_period_end) VALUES (?, ?, ?, ?, ?) " +
            "ON CONFLICT(stripe_customer_id) DO UPDATE SET stripe_subscription_id = excluded.stripe_subscription_id, " +
            "tier = excluded.tier, status = excluded.status, current_period_end = excluded.current_period_end",
        ).bind(customerId, subscriptionId, tier, "active", currentPeriodEnd).run();
      } catch { /* acknowledged without the grant */ }
    }
    return apiJson({ ok: true }, 200);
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
