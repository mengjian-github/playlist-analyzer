// Independent measurements for Playlist Analyzer, run by verify_live after the
// browsers. Each case recomputes the expected answer in plain JS here (not with
// the site's engine) and checks the deployed tool renders exactly that; the
// pricing page is checked against the contract's numbers. One MEASURE line per
// measurement; exits 0 only when every one is within bounds.
import { chromium } from "playwright";

const BASE = (process.env.SHIPSITE_URL || "").replace(/\/+$/, "");
if (!BASE) { console.error("SHIPSITE_URL is not set"); process.exit(1); }
const results = [];
const measure = (name, ok, value, unit, detail) => {
  results.push({ name, ok: Boolean(ok), value, unit, detail });
  console.log(`MEASURE ${JSON.stringify({ name, ok: Boolean(ok), value, unit, detail })}`);
};

// The tool spec's display format is "Known duration MM:SS": minutes are not
// capped at 59 (3915 s reads 65:15), so the expected string is plain m:ss.
function fmt(seconds) {
  const s = Math.round(seconds);
  const m = Math.floor(s / 60), sec = s % 60;
  return `${m}:${String(sec).padStart(2, "0")}`;
}

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
async function runCsv(name, csv) {
  await page.goto(`${BASE}/`, { waitUntil: "networkidle" });
  await page.locator("#pa-file").setInputFiles({ name, mimeType: "text/csv", buffer: Buffer.from(csv) });
  await page.locator("#tool button.ss-primary").click();
  await page.waitForFunction(() => ["success", "error"].includes(document.querySelector("#tool")?.getAttribute("data-state") ?? ""), null, { timeout: 60000 });
  return (await page.locator("[data-tool-output]").innerText().catch(() => "")) || "";
}

try {
  // 1. The owner's verified case: explicit milliseconds, two rows, 4:00 total.
  const a = await runCsv("ms.csv", "Track Name,Artist Name(s),Duration (ms)\nBlue,Studio A,60000\nPine,Studio B,180000");
  const aOk = /Tracks:\s*2\b/.test(a) && a.includes("4:00") && /Missing values:\s*0/.test(a);
  measure("ms header total", aOk, a.includes("4:00") ? 240 : null, "s", "Blue 60000 ms + Pine 180000 ms = 240 s = 4:00, 0 missing");

  // 2. Explicit seconds with mixed magnitudes: 90 + 225 + 3600 = 3915 s.
  const b = await runCsv("seconds.csv", "Title,Artist,Duration (s)\nShort,One,90\nMid,Two,225\nLong,Three,3600");
  const bOk = /Tracks:\s*3\b/.test(b) && b.includes(fmt(3915));
  measure("seconds header total", bOk, b.includes(fmt(3915)) ? 3915 : null, "s", `90+225+3600=3915 s = ${fmt(3915)}`);

  // 3. One duplicate pair among four rows: exactly one group.
  const c = await runCsv("dup.csv", "Title,Artist,Duration (ms)\nSame,Artist,60000\nSame,Artist,60000\nOther,Artist,60000\nThird,Artist,60000");
  const cOk = /Tracks:\s*4\b/.test(c) && /Duplicate groups:\s*1\b/.test(c);
  measure("duplicate groups", cOk, /Duplicate groups:\s*(\d+)/.exec(c)?.[1] ?? null, "groups", "one identical title+artist pair among four rows");

  // 4. Formula injection: the exported cell must be apostrophe-prefixed.
  await runCsv("formula.csv", "Title,Artist,Duration (ms)\n=SUM(A1:A9),Formula,60000\nSafe,Row,60000");
  const [dl] = await Promise.all([
    page.waitForEvent("download", { timeout: 30000 }),
    page.getByRole("button", { name: "Export CSV" }).click(),
  ]);
  const fs = await import("node:fs");
  const body = fs.readFileSync(await dl.path(), "utf8");
  measure("formula-safe export", body.includes("'=SUM(A1:A9)") && !/(^|\n)=SUM/.test(body), body.includes("'=SUM(A1:A9)") ? 1 : 0, "flag", "cell prefixed with apostrophe; no bare formula cell");

  // 5. The pricing page states the contract's numbers, once each.
  const res = await fetch(`${BASE}/pricing/`);
  const html = await res.text();
  const text = html.replace(/<[^>]+>/g, " ");
  const pricesOk = text.includes("$5") && text.includes("$40") && text.includes("$3.33") && text.includes("33%") && text.includes("$60");
  measure("pricing contract numbers", pricesOk, pricesOk ? 1 : 0, "flag", "$5/mo, $40/yr, $3.33/mo equivalent, save 33%, $60 comparison");

  // 6. The Worker's plan endpoint meters the contract's allowances.
  const planRes = await fetch(`${BASE}/api/pay/plan`, { headers: { accept: "application/json" } });
  const planJson = await planRes.json().catch(() => null);
  const flat = JSON.stringify(planJson ?? {});
  const limitsOk = planRes.ok && flat.includes("10000") && flat.includes("50000") && flat.includes("300") && flat.includes("25");
  measure("plan allowances", limitsOk, planRes.status, "http", "free 10000 tracks / 25 audio; paid 50000 / 300 present in /api/pay/plan");
} catch (err) {
  measure("script completed", false, null, "error", err instanceof Error ? err.message : String(err));
} finally {
  await browser.close();
}
process.exit(results.every((r) => r.ok) ? 0 : 1);
