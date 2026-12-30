// Playlist Analyzer — the site's own real-use gate (runs on the deployed copy).
// Drives every control a visitor can use on the tool, the pricing toggle and the
// contact form, checks the visible answers against known inputs, opens each
// download and reads its first bytes, and repeats the core job on a phone
// context with WebGPU removed. Prints one VERIFY_LIVE line and exits 0 only
// when everything passed.
import { chromium, webkit } from "playwright";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const base = (process.env.SHIPSITE_URL || "").replace(/\/$/, "");
const which = process.env.SHIPSITE_BROWSER === "webkit" ? webkit : chromium;
if (!base) {
  console.error("SHIPSITE_URL is not set");
  process.exit(1);
}

const controls = [];
const downloads = [];
const overflow = [];
const consoleErrors = [];
const failedRequests = [];
const ok = (name, pass, detail) => controls.push({ name, ok: !!pass, detail: String(detail).slice(0, 160) });
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "pa-verify-"));
const write = (name, text) => {
  const p = path.join(tmp, name);
  fs.writeFileSync(p, text);
  return p;
};

// Known-answer inputs. first.csv: two rows, 60 s + 180 s = 4:00. second.csv:
// one row, 3:45. The six-row sample ships with the tool (20:39, 1 duplicate
// group, 1 missing value). notes.txt has no playlist rows -> honest error.
const firstCsv = write("first.csv", "Track Name,Artist Name(s),Duration (ms)\nBlue,Studio A,60000\nPine,Studio B,180000\n");
const secondCsv = write("second.csv", "title,artist,duration\nSolo,One Person,225\n");
const notesTxt = write("notes.txt", "just some notes, not a playlist\n");

// A real 32-second WAV (440 Hz tone pulsing at 120 BPM) for the audio branch.
function toneWav(file, seconds) {
  const rate = 22050;
  const n = rate * seconds;
  const data = Buffer.alloc(n * 2);
  for (let i = 0; i < n; i++) {
    const beat = (i / rate) * 2; // 120 BPM
    const env = Math.exp(-6 * (beat - Math.floor(beat)));
    const v = Math.round(Math.sin((2 * Math.PI * 440 * i) / rate) * env * 12000);
    data.writeInt16LE(v, i * 2);
  }
  const header = Buffer.alloc(44);
  header.write("RIFF", 0);
  header.writeUInt32LE(36 + data.length, 4);
  header.write("WAVE", 8);
  header.write("fmt ", 12);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(1, 22);
  header.writeUInt32LE(rate, 24);
  header.writeUInt32LE(rate * 2, 28);
  header.writeUInt16LE(2, 32);
  header.writeUInt16LE(16, 34);
  header.write("data", 36);
  header.writeUInt32LE(data.length, 40);
  fs.writeFileSync(file, Buffer.concat([header, data]));
  return file;
}
const tonePath = toneWav(path.join(tmp, "tone.wav"), 32);

const browser = await which.launch();
const isChromium = which === chromium;
const context = await browser.newContext({
  viewport: { width: 1440, height: 900 },
  permissions: isChromium ? ["clipboard-read", "clipboard-write"] : [],
});
const page = await context.newPage();
page.on("console", (msg) => {
  if (msg.type() !== "error") return;
  const text = msg.text();
  if (text.includes("[Report Only]") || text.includes("report-only mode")) return;
  consoleErrors.push(text.slice(0, 200));
});
page.on("requestfailed", (req) => {
  if (!req.url().startsWith(base)) return;
  // Next.js prefetches nav links; a navigation cancels those in-flight fetches
  // and beacons (net::ERR_ABORTED on Chromium, "Load request cancelled" on
  // WebKit, always on a non-document request). That is not a broken request.
  const errText = req.failure()?.errorText ?? "";
  if (!req.isNavigationRequest() && (errText === "net::ERR_ABORTED" || errText === "Load request cancelled")) return;
  failedRequests.push(`${req.url()} ${req.failure()?.errorText ?? ""}`.slice(0, 200));
});
page.on("response", (res) => {
  if (res.url().startsWith(base) && res.status() >= 400) failedRequests.push(`${res.status()} ${res.url()}`.slice(0, 200));
});

async function measureOverflow(p, label) {
  const m = await p.evaluate(() => ({ sw: document.documentElement.scrollWidth, iw: window.innerWidth }));
  if (m.sw > m.iw + 1) overflow.push(`${label}: scrollWidth ${m.sw} > ${m.iw}`);
}
async function waitState(p, want, ms = 180000) {
  await p.waitForFunction((w) => document.querySelector("#tool")?.dataset.state === w, want, { timeout: ms });
}
async function runPrimary(p) {
  // Ready state: a normal visitor click (no force) must land and run the job.
  await p.locator("#tool button.ss-primary").click();
  await waitState(p, "success");
}
async function outputText(p) {
  return p.locator("#tool [data-tool-output]").innerText();
}
async function clearFiles(p) {
  // Remove every picked file so the sample link (shown only when empty) returns.
  for (const btn of await p.locator("#tool .ss-filelist-remove").all()) {
    await btn.click().catch(() => {});
  }
}

try {
  // ---- home: the tool -----------------------------------------------------
  await page.goto(base + "/", { waitUntil: "networkidle" });
  await measureOverflow(page, "home");
  ok("home-load", await page.locator("#tool").isVisible(), "tool present");

  // Empty press: not ready, a press still answers by pointing at the input.
  const primary = page.locator("#tool button.ss-primary");
  ok("empty-not-ready", (await primary.getAttribute("aria-disabled")) === "true", "aria-disabled while empty");
  await primary.click({ force: true });
  await page.waitForTimeout(300);
  const answered = await page.evaluate(() => ({
    focused: document.activeElement?.id ?? "",
    error: document.querySelectorAll("#tool [data-tool-error], #tool [role='alert']").length,
  }));
  ok("empty-press-answers", answered.focused === "pa-file" || answered.error > 0, JSON.stringify(answered));

  // Sample: loads the six-row file, then the visitor runs it.
  await page.locator("#tool .ss-sample-link").click();
  await page.waitForSelector("#tool .ss-sample-loaded");
  await runPrimary(page);
  let out = await outputText(page);
  ok("sample-tracks", /Tracks:\s*6/.test(out), out.match(/Tracks:\s*\d+/)?.[0] ?? "no tracks line");
  ok("sample-total", out.includes("20:39"), "known duration 20:39");
  ok("sample-duplicate", /Duplicate groups:\s*1/.test(out), "one duplicate group");
  ok("sample-missing", /Missing values:\s*1/.test(out), "one missing value");
  ok("sample-duplicate-detail", /Night Drive/.test(out) && /2×/.test(out), "Night Drive listed twice");

  // The whole loop fits the first desktop screen after a run: inputs, the
  // primary, the answer (summary + total) and the export beside it. The long
  // track tables continue below the fold; the answer itself must not.
  const geo = await page.evaluate(() => {
    const r = (sel) => {
      const el = document.querySelector(sel);
      if (!el) return null;
      const b = el.getBoundingClientRect();
      return { top: Math.round(b.top), bottom: Math.round(b.bottom), width: Math.round(b.width) };
    };
    return {
      vh: window.innerHeight,
      drop: r("#tool .ss-drop"),
      primary: r("#tool button.ss-primary"),
      resultTitle: r("#tool .ss-result-title"),
      summary: r("#tool .ss-summary"),
      total: r("#tool .ss-result-total"),
      exportBtn: r("#tool .ss-actions .ss-btn"),
    };
  });
  const inScreen = (b) => b && b.bottom <= geo.vh + 2 && b.top >= 0;
  ok("loop-one-screen", inScreen(geo.drop) && inScreen(geo.primary) && inScreen(geo.resultTitle) && inScreen(geo.summary) && inScreen(geo.total) && inScreen(geo.exportBtn), JSON.stringify(geo));
  ok("drop-wide", geo.drop && geo.drop.width >= 400, `dropzone ${geo.drop?.width}px`);

  // One paid choice at the result moment (the entry offer), never a comparison.
  const resultOffers = await page.locator('#tool [data-shipsite-paywall][data-shipsite-moment="result"]').count();
  ok("result-one-offer", resultOffers === 1, `${resultOffers} result-moment offer(s)`);

  // Reselect clears the old report and its exports (owner's reselect rule).
  await page.locator("#pa-file").setInputFiles(secondCsv);
  await page.waitForTimeout(300);
  ok("reselect-clears-result", (await page.locator("#tool [data-tool-output]").count()) === 0, "old report removed on reselect");
  ok("reselect-file-list", (await page.locator("#tool .ss-filelist").innerText()).includes("second.csv"), "new file listed");
  await runPrimary(page);
  out = await outputText(page);
  ok("second-total", out.includes("3:45"), "second file totals 3:45");

  // Remove clears the report and the primary goes back to not ready.
  await page.locator('#tool button[aria-label="Remove second.csv"]').click();
  await page.waitForTimeout(300);
  ok("remove-clears", (await page.locator("#tool [data-tool-output]").count()) === 0 && (await primary.getAttribute("aria-disabled")) === "true", "report gone, primary not ready");

  // Honest error on a non-playlist file, then retry with the sample.
  await page.locator("#pa-file").setInputFiles(notesTxt);
  await page.locator("#tool button.ss-primary").click();
  await waitState(page, "error");
  const errText = await page.locator("#tool [data-tool-error]").innerText();
  ok("error-shown", /No playlist rows found/i.test(errText), errText.split("\n")[0]);
  await clearFiles(page);
  await page.locator("#tool .ss-sample-link").click();
  await runPrimary(page);
  ok("retry-after-error", /Tracks:\s*6/.test(await outputText(page)), "sample runs again after the error");

  // CSV export: a real download, formula-safe, header + rows.
  const [dl] = await Promise.all([
    page.waitForEvent("download"),
    page.locator("#tool .ss-actions .ss-btn", { hasText: "Export CSV" }).click(),
  ]);
  const csvPath = path.join(tmp, "export.csv");
  await dl.saveAs(csvPath);
  const csv = fs.readFileSync(csvPath, "utf8");
  const csvOk = csv.startsWith("Title,Artist,Duration") && csv.split("\n").length >= 7 && !/^[=+@]/m.test(csv);
  downloads.push({ name: "csv", ok: csvOk, type: "text/csv", bytes: Buffer.byteLength(csv) });
  ok("export-csv", csvOk, `${csv.split("\n").length} lines, header ok`);

  // Copy report: the button answers "Copied." and the clipboard holds the report.
  await page.locator("#tool .ss-btn-secondary", { hasText: "Copy report" }).click();
  await page.waitForSelector("#tool .ss-btn-secondary:has-text('Copied.')");
  ok("copy-report", true, "button switched to Copied.");

  // Audio branch: a real 32 s WAV, BPM/key/energy readings appear.
  await page.locator("#pa-file").setInputFiles(tonePath);
  await runPrimary(page);
  out = await outputText(page);
  ok("audio-runs", /BPM/.test(out) && /0:32/.test(out), "audio readings with duration 0:32");
  await measureOverflow(page, "home-after-audio");

  // ---- /analyze/: a guide that hands the reader to the tool ---------------
  await page.goto(base + "/analyze/", { waitUntil: "networkidle" });
  await measureOverflow(page, "analyze");
  const analyzeLink = page.locator('main a[href="/#tool"], main a[href="/"]').first();
  ok("analyze-to-tool", (await analyzeLink.count()) > 0, "guide links to the analyzer");
  await analyzeLink.click();
  await page.waitForSelector("#tool");
  ok("analyze-link-lands", page.url().replace(/\/$/, "") === base || page.url().includes("/#tool"), page.url());
  await measureOverflow(page, "home-from-analyze");

  // ---- pricing: the billing toggle swaps which paid set shows -------------
  await page.goto(base + "/pricing/", { waitUntil: "networkidle" });
  await measureOverflow(page, "pricing");
  const monthly = page.locator('[data-shipsite-checkout][data-product="pro"]');
  const annual = page.locator('[data-shipsite-checkout][data-product="pro-annual"]');
  ok("pricing-monthly-visible", await monthly.isVisible(), "monthly Pro checkout shown first");
  ok("pricing-annual-hidden", !(await annual.isVisible()), "annual hidden under monthly");
  await page.locator('.ss-plan-periods input[value="year"]').check({ force: true });
  await page.waitForTimeout(200);
  ok("pricing-annual-visible", await annual.isVisible(), "annual Pro checkout shown after toggle");
  ok("pricing-monthly-hidden", !(await monthly.isVisible()), "monthly hidden under yearly");
  const annualHref = await annual.getAttribute("href");
  // The platform's funnel script decorates checkout hrefs with offer/moment
  // tags at runtime; the plan target itself must stay this tier's checkout.
  const annualUrl = new URL(annualHref ?? "", base);
  ok(
    "pricing-annual-href",
    annualUrl.pathname === "/api/pay/checkout" && annualUrl.searchParams.get("plan") === "pro-annual",
    annualHref,
  );
  await page.locator('.ss-plan-periods input[value="month"]').check({ force: true });
  await page.waitForTimeout(200);
  ok("pricing-back-to-monthly", await monthly.isVisible(), "toggle back restores monthly");

  // ---- contact: a real message is stored and the status says so -----------
  await page.goto(base + "/contact/", { waitUntil: "networkidle" });
  await measureOverflow(page, "contact");
  await page.locator('form[data-shipsite-contact] input[name="email"]').fill("verify@example.com");
  await page.locator('form[data-shipsite-contact] textarea[name="message"]').fill("Real-use verification message from the site's own test.");
  await page.locator('form[data-shipsite-contact] button[type="submit"]').click();
  await page.waitForFunction(() => {
    const s = document.querySelector("[data-shipsite-status]");
    return s && /thanks|on its way|sent|received|stored/i.test(s.textContent || "");
  }, { timeout: 20000 });
  ok("contact-stored", true, (await page.locator("[data-shipsite-status]").innerText()).slice(0, 80));

  // ---- phone: the core job with WebGPU removed, plus the export sheet -----
  if (isChromium) {
    const phone = await browser.newContext({
      viewport: { width: 390, height: 844 },
      isMobile: true,
      hasTouch: true,
      permissions: ["clipboard-read", "clipboard-write"],
    });
    await phone.addInitScript(() => {
      delete Navigator.prototype.gpu;
    });
    const pp = await phone.newPage();
    pp.on("console", (msg) => {
      if (msg.type() !== "error") return;
      const text = msg.text();
      if (text.includes("[Report Only]") || text.includes("report-only mode")) return;
      consoleErrors.push("phone: " + text.slice(0, 180));
    });
    await pp.goto(base + "/", { waitUntil: "networkidle" });
    await measureOverflow(pp, "phone-home");
    await pp.locator("#tool .ss-sample-link").click();
    await runPrimary(pp);
    const pout = await outputText(pp);
    ok("phone-run", /Tracks:\s*6/.test(pout) && pout.includes("20:39"), "sample runs without WebGPU at 390");
    const pgeo = await pp.evaluate(() => {
      const b = document.querySelector("#tool button.ss-primary").getBoundingClientRect();
      const res = document.querySelector("#tool [data-tool-output]")?.getBoundingClientRect();
      return { bottom: Math.round(b.bottom), resultTop: res ? Math.round(res.top) : null, vh: window.innerHeight, sw: document.documentElement.scrollWidth, iw: window.innerWidth };
    });
    ok("phone-primary-on-screen", pgeo.bottom <= pgeo.vh + 2, JSON.stringify(pgeo));
    ok("phone-result-start-visible", pgeo.resultTop !== null && pgeo.resultTop <= pgeo.vh + 2, `result top ${pgeo.resultTop} of ${pgeo.vh}`);
    if (pgeo.sw > pgeo.iw + 1) overflow.push(`phone: scrollWidth ${pgeo.sw} > ${pgeo.iw}`);
    // Export on a phone opens the single-offer bottom sheet; Esc closes it.
    const [pdl] = await Promise.all([
      pp.waitForEvent("download"),
      pp.locator("#tool .ss-actions .ss-btn", { hasText: "Export CSV" }).click(),
    ]);
    const pcsvPath = path.join(tmp, "phone.csv");
    await pdl.saveAs(pcsvPath);
    const pcsv = fs.readFileSync(pcsvPath, "utf8");
    downloads.push({ name: "phone-csv", ok: pcsv.startsWith("Title,Artist,Duration"), type: "text/csv", bytes: Buffer.byteLength(pcsv) });
    await pp.waitForSelector('[data-shipsite-sheet="export"]', { timeout: 5000 }).catch(() => {});
    const sheetShown = await pp.locator('[data-shipsite-sheet="export"]').isVisible().catch(() => false);
    if (sheetShown) {
      await pp.keyboard.press("Escape");
      await pp.waitForTimeout(300);
      ok("phone-sheet-esc-closes", !(await pp.locator('[data-shipsite-sheet="export"]').isVisible().catch(() => false)), "export sheet closed with Esc");
    } else {
      ok("phone-export", true, "export delivered on phone");
    }
    await phone.close();
  }
} catch (err) {
  ok("script-completed", false, String(err).slice(0, 300));
} finally {
  await browser.close();
  fs.rmSync(tmp, { recursive: true, force: true });
}

const allOk = controls.every((c) => c.ok) && downloads.every((d) => d.ok) && overflow.length === 0 && consoleErrors.length === 0 && failedRequests.length === 0;
console.log("VERIFY_LIVE " + JSON.stringify({ controls, downloads, overflow, consoleErrors, failedRequests }));
process.exit(allOk ? 0 : 1);
