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

async function open(t, { colorScheme } = {}) {
  const server = await serve();
  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined, args: ["--no-sandbox"] });
  t.after(async () => { await browser.close(); server.close(); });
  const context = await browser.newContext({ viewport: { width: 420, height: 860 }, colorScheme });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  // Lundi 14 décembre 2026, 12h : pompes, tractions et planche sont prévus
  await page.clock.install({ time: new Date("2026-12-14T12:00:00") });
  await page.goto(`http://localhost:${server.address().port}/`);
  return { page, errors, url: `http://localhost:${server.address().port}/` };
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

test("chrono (planche), compteur (pompes) et repos", async (t) => {
  const { page, errors } = await open(t);

  // Compteur : 5 pompes
  await page.click('[data-id="pompes"] [data-act="session"]');
  for (let i = 0; i < 5; i++) await page.click("#countPlus");
  assert.strictEqual(await page.locator("#countDisplay").innerText(), "5");
  await page.click("#sessAdd");
  await page.locator('#goals [data-id="pompes"] .card-sub', { hasText: "5 / 30" }).waitFor();

  // Chrono : 61 secondes de planche -> objectif (60 s) atteint
  await page.click('[data-id="planche"] [data-act="session"]');
  await page.click("#chronoToggle");
  await page.clock.fastForward(61000);
  assert.strictEqual(await page.locator("#chronoDisplay").innerText(), "01:01");
  await page.click("#chronoToggle"); // pause
  await page.click("#sessAdd");
  await page.locator('#goals [data-id="planche"].done').waitFor();

  // Repos : le compte à rebours démarre et se termine
  await page.click('[data-id="pompes"] [data-act="session"]');
  await page.click('[data-rest="30"]');
  assert.match(await page.locator("#restDisplay").innerText(), /00:(30|29)/);
  await page.clock.fastForward(31000);
  assert.match(await page.locator("#restDisplay").innerText(), /terminé/);
  assert.deepStrictEqual(errors, []);
});

test("notes du jour, thème sombre, modèles, sauvegardes", async (t) => {
  const { page, errors } = await open(t);

  // Ressenti + note
  await page.click('#notes [data-mood="4"]');
  await page.fill("#noteText", "Belle séance");
  assert.strictEqual(await page.locator('#notes [data-mood="4"]').getAttribute("aria-pressed"), "true");

  // Thème sombre et modèle d'exercice
  await page.click("#openSettings");
  await page.selectOption("#themeSel", "dark");
  assert.strictEqual(await page.evaluate(() => document.documentElement.dataset.theme), "dark");
  await page.selectOption("#templateSel", "0"); // Squats
  await page.click("#addTemplate");
  assert.strictEqual(await page.locator('#goalList .goal-edit input[data-f="name"][value="Squats"]').count(), 1);
  await page.click("#settings .dlg-head button");

  // Valider une journée pour avoir de l'historique, puis recharger
  await page.click("#finishAll");
  await page.reload();
  assert.strictEqual(await page.evaluate(() => document.documentElement.dataset.theme), "dark"); // persiste
  assert.strictEqual(await page.locator("#noteText").inputValue(), "Belle séance");
  assert.strictEqual(await page.locator('#goals [data-id]').count() >= 4, true); // Squats présent

  // Une sauvegarde automatique existe et se restaure
  await page.click("#openSettings");
  assert.strictEqual(await page.locator("#backups button[data-restore]").count(), 1);
  page.once("dialog", (d) => d.accept());
  await page.click("#backups button[data-restore]");
  await page.locator("#toast.show").waitFor();
  assert.deepStrictEqual(errors, []);
});

test("niveau, défi de la semaine et récap s'affichent", async (t) => {
  const { page } = await open(t);
  assert.match(await page.locator("#progress summary").innerText(), /Niveau 1/);
  await page.click("#progress summary"); // déplier : niveau + défi
  assert.match(await page.locator("#progress").innerText(), /Défi de la semaine/);
  assert.strictEqual(await page.locator("#recapNudge .card").count(), 1); // lundi : récap prêt
  await page.click("#recapNudge [data-goto]");
  assert.match(await page.locator("#recap").innerText(), /semaine/);
  await page.click("#finishAll").catch(() => {});
});

/* ----- Accessibilité (axe-core) : toutes les vues, thème clair puis sombre ----- */
const { AxeBuilder } = require("@axe-core/playwright");

for (const scheme of ["light", "dark"]) {
  test(`accessibilité (axe) – thème ${scheme}`, async (t) => {
    const { page } = await open(t, { colorScheme: scheme });
    // Un peu d'historique pour afficher flammes, graphiques, succès…
    await page.evaluate(() => {
      const L = window.Logic;
      const s = L.freshState();
      for (let i = 1; i <= 9; i++) {
        const k = L.addDays("2026-12-14", -i);
        s.goals.forEach((g) => { if (L.cfg(g, k).days.includes(L.weekday(k))) L.setValue(s, k, g.id, L.targetOn(g, k)); });
      }
      s.goals.push(L.makeGoal({ name: "Course de la semaine", emoji: "🏃", unit: "km", target: 10, step: 1, mode: "weekly" }, "2026-11-01"));
      L.setNote(s, "2026-12-14", { mood: 3, text: "RAS" });
      localStorage.setItem("flammesport:v1", JSON.stringify(s));
    });
    await page.reload();

    const check = async (label) => {
      const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze();
      const msg = violations.map((v) => `${v.id} (${v.nodes.length}) : ${v.nodes.slice(0, 2).map((n) => n.target.join(" ")).join(" | ")}`);
      assert.deepStrictEqual(msg, [], `${label} [${scheme}]`);
    };

    await check("aujourd'hui");
    for (const tab of ["calendar", "stats", "badges"]) {
      await page.click(`[data-tab="${tab}"]`);
      await check(tab);
    }
    await page.click("#openSettings");
    await check("réglages");
    await page.click("#settings .dlg-head button");
    await page.click('[data-tab="today"]');
    await page.click('[data-id="pompes"] [data-act="session"]');
    await check("séance");
  });
}
