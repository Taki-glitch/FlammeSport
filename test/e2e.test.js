/* Test de bout en bout : lance un vrai navigateur sur l'appli.
 *   npm install && npx playwright install chromium && npm run test:e2e
 * Variable optionnelle : CHROME_PATH pour utiliser un Chrome déjà installé. */
const test = require("node:test");
const assert = require("node:assert");
const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const { chromium } = require("playwright");

const ROOT = path.join(__dirname, "..");
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".webmanifest": "application/manifest+json", ".svg": "image/svg+xml", ".png": "image/png" };

function serve() {
  const server = http.createServer((req, res) => {
    const p = path.join(ROOT, decodeURIComponent(new URL(req.url, "http://x").pathname));
    const file = p.endsWith("/") ? p + "index.html" : p;
    if (!file.startsWith(ROOT) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); return res.end(); }
    res.writeHead(200, { "Content-Type": TYPES[path.extname(file)] || "application/octet-stream" });
    fs.createReadStream(file).pipe(res);
  });
  return new Promise((r) => server.listen(0, () => r(server)));
}

test("parcours complet : valider, corriger un jour passé, réglages, persistance", async (t) => {
  const server = await serve();
  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined, args: ["--no-sandbox"] });
  t.after(async () => { await browser.close(); server.close(); });

  const page = await browser.newPage({ viewport: { width: 420, height: 860 } });
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  // Lundi 14 décembre 2026, 12h : pompes, tractions et planche sont prévus
  await page.clock.install({ time: new Date("2026-12-14T12:00:00") });
  await page.goto(`http://localhost:${server.address().port}/`);

  assert.strictEqual(await page.locator("#streakNum").innerText(), "0");
  assert.strictEqual(await page.locator("#goals .card").count(), 3);

  // Tout valider aujourd'hui -> série de 1
  await page.click("#finishAll");
  assert.strictEqual(await page.locator("#streakNum").innerText(), "1");
  assert.strictEqual(await page.locator("#goals .card.done").count(), 3);

  // Calendrier : corriger hier (dimanche 13) -> série de 2
  await page.click('[data-tab="calendar"]');
  await page.click('#cal button[data-key="2026-12-13"]');
  assert.match(await page.locator("#dayTitle").innerText(), /13 décembre/i);
  await page.click("#finishAll");
  assert.strictEqual(await page.locator("#streakNum").innerText(), "2");

  // Réglages : relever la cible des pompes à partir d'aujourd'hui
  await page.click("#backToday");
  await page.click("#openSettings");
  await page.fill('.goal-edit[data-id="pompes"] [data-f="target"]', "40");
  await page.click("#settings .dlg-head button");
  await page.locator('#goals [data-id="pompes"] .card-sub', { hasText: "/ 40" }).waitFor();
  // Aujourd'hui n'est plus validé (30 < 40) : la série tombe à 1 (dimanche), sans casser le passé
  assert.strictEqual(await page.locator("#streakNum").innerText(), "1");
  // …et dimanche reste validé
  await page.click('#week button[data-key="2026-12-13"]');
  assert.strictEqual(await page.locator("#goals .card.done").count(), 2);

  // Persistance après rechargement
  await page.reload();
  assert.strictEqual(await page.locator("#streakNum").innerText(), "1");
  assert.match(await page.locator('#goals [data-id="pompes"] .card-sub').innerText(), /40/);
  await page.click('[data-tab="badges"]');
  assert.ok((await page.locator(".badge.on").count()) >= 1); // « Premier pas »

  assert.deepStrictEqual(errors, []);
});
