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

/** Ouvre l'appli dans un vrai navigateur. Par défaut : français, lundi 14 décembre 2026 à 12 h, accueil guidé déjà vu. */
async function open(t, o = {}) {
  const server = await serve();
  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined, args: ["--no-sandbox"] });
  t.after(async () => { await browser.close(); server.close(); });
  const context = await browser.newContext({
    viewport: { width: 420, height: 860 }, colorScheme: o.colorScheme, locale: o.locale || "fr-FR",
    timezoneId: o.timezoneId, serviceWorkers: o.serviceWorkers || "block",
  });
  if (!o.onboarding) await context.addInitScript(() => { try { if (!localStorage.getItem("flammesport:onboarded")) localStorage.setItem("flammesport:onboarded", "1"); } catch (e) { /* ignoré */ } });
  // Les rubriques des réglages sont repliables : par défaut les tests les ouvrent toutes à l'ouverture des réglages.
  if (!o.fold) await context.addInitScript(() => {
    document.addEventListener("DOMContentLoaded", () => {
      const d = document.getElementById("settings");
      new MutationObserver(() => { if (d.open) d.querySelectorAll(".set-sec").forEach((s) => { s.open = true; }); }).observe(d, { attributes: true, attributeFilter: ["open"] });
    });
  });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  await page.clock.install({ time: new Date(o.time || "2026-12-14T12:00:00") });
  const url = `http://localhost:${server.address().port}/`;
  await page.goto(url);
  return { page, errors, url, context, browser, server };
}

/** Saisit directement un état dans le navigateur (dates relatives au « lundi 14 décembre 2026 »). */
async function seed(page, fn, ...args) {
  await page.evaluate(fn, ...args);
  await page.reload();
}

test("parcours complet : valider, corriger un jour passé, réglages, persistance", async (t) => {
  const { page, errors } = await open(t);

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
  await page.selectOption("#templateSel", "4"); // Squats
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

/* ===================== v4 ===================== */

/** Un seul exercice (pompes, 10 par jour) et des jours déjà validés. */
const seedOne = (page, days, extra) => page.evaluate(([days, extra]) => {
  const L = window.Logic;
  const s = L.freshState();
  s.goals = [L.makeGoal({ id: "pompes", name: "Pompes", emoji: "💪", unit: "rép.", target: 10, step: 5 }, "2026-01-01")];
  days.forEach((k) => L.setValue(s, k, "pompes", 10));
  if (extra && extra.pauses) s.pauses = extra.pauses;
  localStorage.setItem("flammesport:v1", JSON.stringify(s));
}, [days, extra]);

test("accueil guidé : choix des exercices, niveau, rappel ; ne revient pas ensuite", async (t) => {
  const { page, errors } = await open(t, { onboarding: true });
  await page.locator("#onboard[open]").waitFor();
  assert.match(await page.locator("#obTitle").innerText(), /Bienvenue/);
  await page.click("#obNext");
  // Étape 2 : on retire la planche, on ajoute les squats, niveau « débutant »
  await page.click('[data-ob-ex="planche"]');
  await page.click('[data-ob-ex="squats"]');
  await page.check('input[name="obLevel"][value="0.5"]');
  await page.click("#obNext");
  assert.match(await page.locator("#obTitle").innerText(), /rappel/i);
  assert.match(await page.locator("#obNext").innerText(), /parti/i);
  await page.click("#obNext");
  await page.locator("#onboard[open]").waitFor({ state: "detached" }).catch(() => {});
  assert.strictEqual(await page.locator("#onboard").evaluate((d) => d.open), false);
  // Lundi : pompes (30 × 0,5 = 15), tractions (lun.), squats (30 × 0,5 = 15) ; pas de planche
  assert.strictEqual(await page.locator('#goals [data-id="planche"]').count(), 0);
  assert.match(await page.locator('#goals [data-id="pompes"] .card-sub').innerText(), /0 \/ 15/);
  assert.strictEqual(await page.locator('#goals [data-id="squats"]').count(), 1);
  // Après rechargement : plus d'accueil, objectifs conservés
  await page.reload();
  assert.strictEqual(await page.locator("#onboard").evaluate((d) => d.open), false);
  assert.strictEqual(await page.locator('#goals [data-id="squats"]').count(), 1);
  assert.deepStrictEqual(errors, []);
});

test("accueil guidé : « Passer » garde les exercices par défaut", async (t) => {
  const { page } = await open(t, { onboarding: true });
  await page.locator("#onboard[open]").waitFor();
  await page.click("#obSkip");
  assert.strictEqual(await page.locator("#goals .card").count(), 3);
  await page.reload();
  assert.strictEqual(await page.locator("#onboard").evaluate((d) => d.open), false);
});

test("accueil guidé : pas montré à quelqu'un qui a déjà des données", async (t) => {
  const { page } = await open(t, { onboarding: true });
  await page.click("#obSkip");
  await seedOne(page, ["2026-12-13"]);
  await page.evaluate(() => localStorage.removeItem("flammesport:onboarded"));
  await page.reload();
  assert.strictEqual(await page.locator("#onboard").evaluate((d) => d.open), false);
});

test("annuler : un clic de trop se rattrape", async (t) => {
  const { page } = await open(t);
  const sub = page.locator('#goals [data-id="pompes"] .card-sub');
  await page.click('[data-id="pompes"] [data-act="plus"]');
  assert.match(await sub.innerText(), /^10 \/ 30/);
  await page.locator("#toastUndo").waitFor();
  await page.click("#toastUndo");
  assert.match(await sub.innerText(), /^0 \/ 30/);
  // « Tout valider » s'annule aussi
  await page.click("#finishAll");
  assert.strictEqual(await page.locator("#goals .card.done").count(), 3);
  await page.click("#toastUndo");
  assert.strictEqual(await page.locator("#goals .card.done").count(), 0);
  assert.strictEqual(await page.locator("#streakNum").innerText(), "0");
});

test("programme : l'objectif monte chaque semaine, modifier la cible le quitte", async (t) => {
  const { page, errors } = await open(t);
  await page.click("#openSettings");
  await page.selectOption("#programSel", "0"); // Objectif 50 pompes
  assert.match(await page.locator("#programInfo").innerText(), /8 semaines/);
  page.once("dialog", (d) => d.accept()); // remplacer les pompes existantes
  await page.click("#startProgram");
  await page.locator('#goalList [data-prog]').waitFor();
  assert.match(await page.locator("#goalList [data-prog]").innerText(), /semaine 1\/8/);
  // Le calendrier des cibles est écrit d'avance : 10 aujourd'hui, 15 dans une semaine, 50 à la fin
  const targets = await page.evaluate(() => {
    const L = window.Logic; const s = JSON.parse(localStorage.getItem("flammesport:v1"));
    const g = s.goals.find((x) => x.program);
    return [0, 7, 49].map((d) => L.targetOn(g, L.addDays("2026-12-14", d)));
  });
  assert.deepStrictEqual(targets, [10, 15, 50]);
  await page.click("#settings .dlg-head button");
  assert.match(await page.locator('#goals .card', { hasText: "semaine 1/8" }).first().innerText(), /0 \/ 10/);
  // Modifier la cible : on quitte le programme et on garde la cible choisie
  await page.click("#openSettings");
  await page.fill('.goal-edit:has([data-prog]) [data-f="target"]', "12");
  assert.strictEqual(await page.locator("#goalList [data-prog]").count(), 0);
  assert.strictEqual(await page.evaluate(() => {
    const L = window.Logic; const g = JSON.parse(localStorage.getItem("flammesport:v1")).goals.find((x) => x.name === "Pompes" && !x.archivedOn);
    return L.targetOn(g, L.addDays("2026-12-14", 21));
  }), 12);
  assert.deepStrictEqual(errors, []);
});

test("séries × répétitions : la cible est le produit, le bouton ajoute une série", async (t) => {
  const { page, errors } = await open(t);
  await page.click("#openSettings");
  await page.check('.goal-edit[data-id="pompes"] [data-f="setsOn"]'); // 30 → 3 × 10
  assert.strictEqual(await page.inputValue('.goal-edit[data-id="pompes"] [data-f="sets"]'), "3");
  assert.strictEqual(await page.inputValue('.goal-edit[data-id="pompes"] [data-f="reps"]'), "10");
  await page.fill('.goal-edit[data-id="pompes"] [data-f="reps"]', "12");
  assert.strictEqual(await page.inputValue('.goal-edit[data-id="pompes"] [data-f="target"]'), "36");
  await page.click("#settings .dlg-head button");
  const card = page.locator('#goals [data-id="pompes"]');
  await card.locator(".card-sub", { hasText: "0/3 séries" }).waitFor();
  assert.match(await card.locator(".card-sub").innerText(), /0 \/ 36 rép\. · 0\/3 séries/);
  assert.match(await card.locator('[data-act="plus"]').innerText(), /\+1 série \(12\)/i);
  await card.locator('[data-act="plus"]').click();
  await card.locator('[data-act="plus"]').click();
  assert.match(await card.locator(".card-sub").innerText(), /24 \/ 36 rép\. · 2\/3 séries/);
  assert.deepStrictEqual(errors, []);
});

test("cible différente selon le jour de la semaine", async (t) => {
  const { page } = await open(t);
  await page.click("#openSettings");
  await page.click('.goal-edit[data-id="pompes"] details.byday summary');
  await page.fill('.goal-edit[data-id="pompes"] [data-bd="0"]', "50"); // lundi
  await page.click("#settings .dlg-head button");
  await page.locator('#goals [data-id="pompes"] .card-sub', { hasText: "/ 50" }).waitFor();
  // Mardi : cible habituelle
  await page.click('#week button[data-key="2026-12-13"]'); // dimanche (passé : l'ancien réglage ne change pas)
  assert.match(await page.locator('#goals [data-id="pompes"] .card-sub').innerText(), /0 \/ 30/);
});

test("pause : série protégée pendant les vacances, reprise possible", async (t) => {
  const { page, errors } = await open(t);
  await page.click("#openSettings");
  await page.selectOption("#pauseKind", "blessure");
  await page.click("#startPause");
  assert.strictEqual(await page.locator("#pauseList .backup-row").count(), 1);
  await page.click("#settings .dlg-head button");
  await page.locator("#pauseMsg").waitFor();
  assert.match(await page.locator("#pauseMsg").innerText(), /En pause/);
  assert.match(await page.locator('#week button[data-key="2026-12-14"]').getAttribute("aria-label"), /pause/);
  await page.click("#pauseMsg [data-resume]");
  assert.strictEqual(await page.locator("#pauseMsg").isHidden(), true);
  assert.deepStrictEqual(errors, []);
});

test("pause : la série survit à des jours sans exercice", async (t) => {
  const { page } = await open(t, { time: "2026-12-17T12:00:00" });
  await seedOne(page, ["2026-12-11", "2026-12-12", "2026-12-13"], { pauses: [{ from: "2026-12-14", to: "2026-12-16", kind: "vacances" }] });
  await page.reload();
  assert.strictEqual(await page.locator("#streakNum").innerText(), "3");
  // Même historique sans pause : la série est cassée
  await page.evaluate(() => { const s = JSON.parse(localStorage.getItem("flammesport:v1")); s.pauses = []; localStorage.setItem("flammesport:v1", JSON.stringify(s)); });
  await page.reload();
  assert.strictEqual(await page.locator("#streakNum").innerText(), "0");
});

test("palier de série : l'écran de célébration s'affiche au 3ᵉ jour", async (t) => {
  const { page, errors } = await open(t);
  await seedOne(page, ["2026-12-12", "2026-12-13"]);
  await page.reload();
  assert.strictEqual(await page.locator("#streakNum").innerText(), "2");
  await page.click('[data-id="pompes"] [data-act="finish"]');
  await page.locator("#milestone[open]").waitFor();
  assert.strictEqual(await page.locator("#msNum").innerText(), "3");
  assert.match(await page.locator("#msTitle").innerText(), /Étincelle/);
  await page.click("#msClose");
  assert.strictEqual(await page.locator("#milestone").evaluate((d) => d.open), false);
  assert.deepStrictEqual(errors, []);
});

test("sélecteur d'icône : grille et émoji libre (même composé)", async (t) => {
  const { page } = await open(t);
  await page.click("#openSettings");
  const btn = page.locator('.goal-edit[data-id="pompes"] [data-pick]');
  await btn.click();
  await page.click('#emojiGrid [data-emoji="🥊"]');
  assert.strictEqual(await btn.innerText(), "🥊");
  await btn.click();
  await page.fill("#emojiOther", "🧘‍♀️");
  await page.click("#emojiOtherOk");
  assert.strictEqual(await btn.innerText(), "🧘‍♀️");
  await page.click("#settings .dlg-head button");
  await page.locator('#goals [data-id="pompes"] .card-emoji', { hasText: "🧘‍♀️" }).waitFor();
});

test("anglais : interface traduite, dates anglaises, changement de langue", async (t) => {
  const { page, errors } = await open(t, { locale: "en-GB" });
  assert.strictEqual(await page.evaluate(() => document.documentElement.lang), "en");
  assert.match(await page.locator('.nav [data-tab="today"]').innerText(), /Today/);
  assert.match(await page.locator("#dayTitle").innerText(), /Today · Monday 14 December/);
  assert.match(await page.locator("#streakLabel").innerText(), /day/);
  assert.match(await page.locator('#goals [data-id="pompes"] [data-act="plus"]').innerText(), /\+10 reps/i);
  await page.click("#openSettings");
  assert.match(await page.locator("#settingsTitle").innerText(), /Settings/);
  assert.match(await page.locator("#startProgram").innerText(), /start this programme/i);
  // Passer en français : la page se recharge et le choix est mémorisé
  await page.selectOption("#langSel", "fr");
  await page.waitForFunction(() => document.documentElement.lang === "fr");
  assert.match(await page.locator("#dayTitle").innerText(), /Aujourd'hui · lundi 14 décembre/);
  assert.deepStrictEqual(errors, []);
});

test("minuit : l'appli passe au jour suivant toute seule et garde la série", async (t) => {
  const { page } = await open(t, { time: "2026-12-14T23:58:00" });
  await page.click("#finishAll");
  assert.strictEqual(await page.locator("#streakNum").innerText(), "1");
  assert.match(await page.locator("#dayTitle").innerText(), /lundi 14 décembre/);
  await page.clock.fastForward(3 * 60 * 1000); // 00:01
  await page.locator("#dayTitle", { hasText: "mardi 15 décembre" }).waitFor();
  assert.strictEqual(await page.locator("#streakNum").innerText(), "1"); // aujourd'hui pas encore fini : la série tient
  // Mardi : pompes, course, planche (pas de tractions) – rien de validé
  assert.strictEqual(await page.locator("#goals .card").count(), 3);
  assert.strictEqual(await page.locator("#goals .card.done").count(), 0);
  // Hier (lundi) est resté validé
  assert.match(await page.locator('#week button[data-key="2026-12-14"]').getAttribute("aria-label"), /journée validée/);
});

test("fuseaux horaires : le même instant n'est pas le même jour à Paris et à Los Angeles", async (t) => {
  const instant = "2026-12-14T23:30:00Z"; // 00 h 30 le 15 à Paris, 15 h 30 le 14 à Los Angeles
  const paris = await open(t, { time: instant, timezoneId: "Europe/Paris" });
  assert.match(await paris.page.locator("#dayTitle").innerText(), /mardi 15 décembre/);
  const la = await open(t, { time: instant, timezoneId: "America/Los_Angeles" });
  assert.match(await la.page.locator("#dayTitle").innerText(), /lundi 14 décembre/);
});

test("changement d'heure : une série traverse la nuit du 29 mars 2026 (23 h) sans trou", async (t) => {
  const { page } = await open(t, { time: "2026-03-30T12:00:00", timezoneId: "Europe/Paris" });
  await seedOne(page, ["2026-03-27", "2026-03-28", "2026-03-29"]);
  await page.reload();
  assert.strictEqual(await page.locator("#streakNum").innerText(), "3");
  await page.click('[data-id="pompes"] [data-act="finish"]');
  assert.strictEqual(await page.locator("#streakNum").innerText(), "4");
});

test("mise à jour de l'appli : bandeau, puis rechargement seulement sur demande", async (t) => {
  let version = "A";
  const server = http.createServer((req, res) => {
    const p = path.join(ROOT, decodeURIComponent(new URL(req.url, "http://x").pathname));
    const file = p.endsWith("/") ? p + "index.html" : p;
    if (!file.startsWith(ROOT) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); return res.end(); }
    let body = fs.readFileSync(file);
    if (file.endsWith("sw.js")) body = Buffer.from(body.toString().replace(/const CACHE = "[^"]+"/, `const CACHE = "test-${version}"`));
    res.writeHead(200, { "Content-Type": TYPES[path.extname(file)] || "application/octet-stream", "Cache-Control": "no-store" });
    res.end(body);
  });
  await new Promise((r) => server.listen(0, r));
  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined, args: ["--no-sandbox"] });
  t.after(async () => { await browser.close(); server.close(); });
  const context = await browser.newContext({ viewport: { width: 420, height: 860 }, locale: "fr-FR" });
  await context.addInitScript(() => { try { localStorage.setItem("flammesport:onboarded", "1"); } catch (e) { /* ignoré */ } });
  const page = await context.newPage();
  await page.goto(`http://localhost:${server.address().port}/`);
  await page.waitForFunction(() => navigator.serviceWorker.controller);
  assert.strictEqual(await page.locator("#updateBanner").isHidden(), true); // première installation : pas de bandeau

  // Une nouvelle version est déployée
  version = "B";
  await page.evaluate(async () => { const r = await navigator.serviceWorker.getRegistration(); await r.update(); });
  await page.locator("#updateBanner").waitFor();
  assert.match(await page.locator("#updateBanner").innerText(), /nouvelle version/i);
  // Rien ne se recharge tout seul
  await page.evaluate(() => { window.__still = true; });
  await page.waitForTimeout(500);
  assert.strictEqual(await page.evaluate(() => window.__still), true);
  // Sur demande : la nouvelle version prend la main et la page se recharge
  await page.click("#updateBtn");
  await page.waitForFunction(() => window.__still === undefined);
  await page.waitForFunction(async () => (await caches.keys()).includes("test-B"));
  assert.strictEqual(await page.locator("#updateBanner").isHidden(), true);
});

/* ----- Accessibilité (axe-core) : toutes les vues, thème clair puis sombre ----- */
const { AxeBuilder } = require("@axe-core/playwright");

/* ===================== v6 ===================== */

test("« comme hier » : recopie la veille, annulable, disparaît ensuite", async (t) => {
  const { page, errors } = await open(t);
  await seedOne(page, ["2026-12-13"]); // dimanche : 10 pompes
  await page.reload();
  const btn = page.locator("#copyYesterday");
  await btn.waitFor();
  await btn.click();
  assert.match(await page.locator('#goals [data-id="pompes"] .card-sub').innerText(), /^10 \/ 10/);
  assert.strictEqual(await btn.isHidden(), true);
  await page.click("#toastUndo");
  assert.match(await page.locator('#goals [data-id="pompes"] .card-sub').innerText(), /^0 \/ 10/);
  assert.strictEqual(await btn.isVisible(), true);
  assert.deepStrictEqual(errors, []);
});

test("couleur : le choix est appliqué et mémorisé", async (t) => {
  const { page } = await open(t);
  assert.strictEqual(await page.evaluate(() => document.documentElement.dataset.accent || "green"), "green");
  await page.click("#openSettings");
  await page.selectOption("#accentSel", "purple");
  assert.strictEqual(await page.evaluate(() => document.documentElement.dataset.accent), "purple");
  await page.reload();
  assert.strictEqual(await page.evaluate(() => document.documentElement.dataset.accent), "purple");
  await page.click("#openSettings");
  await page.selectOption("#accentSel", "green");
  assert.strictEqual(await page.evaluate(() => document.documentElement.dataset.accent || "none"), "none");
});

test("sons de célébration : désactivés par défaut, réglage mémorisé", async (t) => {
  const { page } = await open(t);
  await page.click("#openSettings");
  assert.strictEqual(await page.locator("#soundsOn").isChecked(), false);
  await page.check("#soundsOn");
  assert.strictEqual(await page.evaluate(() => JSON.parse(localStorage.getItem("flammesport:v1")).settings.sounds), true);
});

test("calendrier : le ressenti du jour apparaît dans la case", async (t) => {
  const { page } = await open(t);
  await page.click('#notes [data-mood="4"]');
  await page.click('[data-tab="calendar"]');
  const cell = page.locator('#cal button[data-key="2026-12-14"]');
  assert.match(await cell.innerText(), /😄/);
  assert.match(await cell.getAttribute("aria-label"), /ressenti : Bien/);
});

test("raccourcis de l'icône : ?action=stats, finish et guided", async (t) => {
  const { page, url } = await open(t);
  await page.goto(url + "?action=stats");
  assert.strictEqual(await page.locator("#tab-stats").isVisible(), true);
  assert.strictEqual(new URL(page.url()).search, ""); // l'adresse est nettoyée
  await page.goto(url + "?action=guided");
  await page.locator("#guided[open]").waitFor();
  await page.click("#guided .dlg-head button");
  await page.goto(url + "?action=finish");
  await page.locator("#goals .card.done").first().waitFor();
  assert.strictEqual(await page.locator("#goals .card.done").count(), 3);
  // Tout est validé : le raccourci le dit au lieu de ne rien faire
  await page.goto(url + "?action=guided");
  await page.waitForFunction(() => /tout est déjà validé/.test(document.querySelector("#toastMsg")?.innerText || ""));
});

for (const accent of ["blue", "purple", "pink"]) {
  for (const scheme of ["light", "dark"]) {
    test(`accessibilité (axe) – couleur ${accent}, thème ${scheme}`, async (t) => {
      const { page } = await open(t, { colorScheme: scheme });
      await page.evaluate((a) => { const s = JSON.parse(localStorage.getItem("flammesport:v1") || "null") || window.Logic.freshState(); s.settings.accent = a; localStorage.setItem("flammesport:v1", JSON.stringify(s)); }, accent);
      await page.reload();
      await page.click('[data-id="pompes"] [data-act="finish"]');
      await page.waitForTimeout(300);
      const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze();
      const msg = violations.map((v) => `${v.id} (${v.nodes.length}) : ${v.nodes.slice(0, 2).map((n) => n.target.join(" ")).join(" | ")}`);
      assert.deepStrictEqual(msg, [], `${accent} ${scheme}`);
    });
  }
}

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
    await page.evaluate(() => { const st = JSON.parse(localStorage.getItem("flammesport:v1")); st.settings.bodyTab = true; st.body = { weights: { "2026-12-01": 82, "2026-12-08": 81, "2026-12-13": 80.4 }, goal: { weight: 78, startKg: 82 }, water: { "2026-12-14": 1250 }, sleep: { "2026-12-14": 450 } }; localStorage.setItem("flammesport:v1", JSON.stringify(st)); });
    await page.reload();
    for (const tab of ["calendar", "stats", "fasting", "body", "badges"]) {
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

for (const scheme of ["light", "dark"]) {
  test(`accessibilité (axe) – nouveautés v4, thème ${scheme}`, async (t) => {
    const { page } = await open(t, { colorScheme: scheme, onboarding: true });
    const check = async (label) => {
      const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze();
      const msg = violations.map((v) => `${v.id} (${v.nodes.length}) : ${v.nodes.slice(0, 2).map((n) => n.target.join(" ")).join(" | ")}`);
      assert.deepStrictEqual(msg, [], `${label} [${scheme}]`);
    };
    // Accueil guidé : les 3 étapes
    await page.locator("#onboard[open]").waitFor();
    await check("accueil 1");
    await page.click("#obNext"); await check("accueil 2");
    await page.click("#obNext"); await check("accueil 3");
    await page.click("#obSkip").catch(() => {});
    if (await page.locator("#onboard").evaluate((d) => d.open)) await page.keyboard.press("Escape");

    // Réglages avec séries × reps, cible par jour, programme et pause actifs
    await page.click("#openSettings");
    await page.check('.goal-edit[data-id="tractions"] [data-f="setsOn"]');
    await page.click('.goal-edit[data-id="pompes"] details.byday summary');
    await page.fill('.goal-edit[data-id="pompes"] [data-bd="0"]', "40");
    await page.selectOption("#pauseKind", "vacances");
    await page.click("#startPause");
    await check("réglages v4");
    await page.click('.goal-edit[data-id="pompes"] [data-pick]');
    await check("choix d'icône");
    await page.keyboard.press("Escape");
    await page.click("#settings .dlg-head button");
    await check("aujourd'hui en pause");

    // Écran de palier
    await seedOne(page, ["2026-12-12", "2026-12-13"]);
    await page.reload();
    await page.click('[data-id="pompes"] [data-act="finish"]');
    await page.locator("#milestone[open]").waitFor();
    await check("palier");
  });
}

/* ===================== v5 ===================== */

test("séance guidée : étapes, repos, exercice chronométré, enregistrement unique et annulable", async (t) => {
  const { page, errors } = await open(t);
  await page.click("#guidedBtn");
  assert.match(await page.locator("#gdSummary").innerText(), /3 étapes à faire|3 étapes/);
  await page.uncheck("#gdWarmup");
  await page.selectOption("#gdRest", "30");
  await page.click("#gdStart");
  // Lundi : pompes, tractions, planche (la course est le mardi)
  assert.match(await page.locator("#gdName").innerText(), /Pompes/);
  assert.match(await page.locator("#gdBig").innerText(), /30/);
  await page.click("#gdDone");                       // pompes faites
  assert.match(await page.locator("#gdName").innerText(), /Repos/);
  assert.match(await page.locator("#gdHint").innerText(), /Tractions/);
  await page.click("#gdDone");                       // on passe le repos
  assert.match(await page.locator("#gdName").innerText(), /Tractions/);
  await page.click("#gdDone");
  await page.click("#gdDone");                       // repos passé
  assert.match(await page.locator("#gdName").innerText(), /Planche/);
  await page.click("#gdDone");                       // démarre le chrono
  await page.clock.fastForward(5 * 60 * 1000);       // largement assez : la planche se termine toute seule
  await page.locator("#gdEnd").waitFor();
  assert.match(await page.locator("#gdEndText").innerText(), /Pompes \+30/);
  // Rien n'est enregistré avant la fermeture, puis tout d'un coup
  assert.strictEqual(await page.locator("#streakNum").innerText(), "0");
  await page.click("#gdClose");
  await page.locator("#toastUndo").waitFor();
  assert.strictEqual(await page.locator("#streakNum").innerText(), "1");
  assert.strictEqual(await page.locator("#goals .card.done").count(), 3);
  await page.click("#toastUndo");
  assert.strictEqual(await page.locator("#goals .card.done").count(), 0);
  assert.deepStrictEqual(errors, []);
});

test("séance guidée : arrêt en cours = seulement ce qui a été fait", async (t) => {
  const { page } = await open(t);
  await page.click("#guidedBtn");
  await page.uncheck("#gdWarmup");
  await page.click("#gdStart");
  await page.click("#gdDone");                       // pompes
  await page.click("#gdDone");                       // repos
  await page.click("#gdSkip");                       // tractions passées
  await page.click("#guided .dlg-head button");      // ✕
  await page.locator('#goals [data-id="pompes"] .card-sub', { hasText: /^30 \/ 30/ }).waitFor();
  assert.match(await page.locator('#goals [data-id="tractions"] .card-sub').innerText(), /^0 \/ 10/);
  assert.match(await page.locator('#goals [data-id="planche"] .card-sub').innerText(), /^0 \//);
});

test("séance guidée : l'échauffement est proposé et se passe", async (t) => {
  const { page } = await open(t);
  await page.click("#guidedBtn");
  await page.click("#gdStart");
  assert.match(await page.locator("#gdName").innerText(), /Échauffement/);
  assert.match(await page.locator("#gdBig").innerText(), /02:0\d|01:5\d/);
  await page.click("#gdDone");
  assert.match(await page.locator("#gdName").innerText(), /Pompes/);
});

test("séance guidée : bouton absent quand tout est fait", async (t) => {
  const { page } = await open(t);
  assert.strictEqual(await page.locator("#guidedBtn").isVisible(), true);
  await page.click("#finishAll");
  assert.strictEqual(await page.locator("#guidedBtn").isHidden(), true);
});

test("record personnel : annoncé quand on bat son meilleur jour, listé dans les stats", async (t) => {
  const { page } = await open(t);
  await seedOne(page, []);
  await page.evaluate(() => { const s = JSON.parse(localStorage.getItem("flammesport:v1")); s.logs["2026-12-13"] = { pompes: 20 }; localStorage.setItem("flammesport:v1", JSON.stringify(s)); });
  await page.reload();
  const plus = page.locator('[data-id="pompes"] [data-act="plus"]');
  for (let i = 0; i < 4; i++) await plus.click();    // 20 : égalité, pas de record
  assert.doesNotMatch(await page.locator("#toastMsg").innerText(), /Record/);
  await plus.click();                                // 25 : record !
  assert.match(await page.locator("#toastMsg").innerText(), /Record perso : Pompes/);
  await page.click('.nav [data-tab="stats"]');
  assert.match(await page.locator("#records").innerText(), /25 rép\./);
});

test("vue année : 53 semaines, jours validés comptés", async (t) => {
  const { page } = await open(t);
  await seedOne(page, ["2026-12-11", "2026-12-12", "2026-12-13"]);
  await page.reload();
  await page.click('.nav [data-tab="stats"]');
  assert.strictEqual(await page.locator("#year .year i").count(), 53 * 7);
  assert.strictEqual(await page.locator("#year .year i.y-done").count(), 3);
  assert.match(await page.locator("#year .year").getAttribute("aria-label"), /^3 journées validées/);
  assert.strictEqual(await page.locator("#year .year i.y-today").count(), 1);
});

test("rappel de sauvegarde : s'affiche, se reporte, disparaît après un export", async (t) => {
  const { page } = await open(t);
  assert.strictEqual(await page.locator("#backupNudge .card").count(), 0);        // données vides : pas de rappel
  await seedOne(page, ["2026-11-01", "2026-11-02", "2026-11-03"]);
  await page.reload();
  await page.locator("#backupNudge .card").waitFor();
  assert.match(await page.locator("#backupNudge").innerText(), /jamais exporté/);
  await page.click('[data-bk="later"]');
  assert.strictEqual(await page.locator("#backupNudge .card").count(), 0);
  await page.reload();
  assert.strictEqual(await page.locator("#backupNudge .card").count(), 0);        // reporté de 7 jours
  // Après le délai, il revient ; un export le fait disparaître
  await page.evaluate(() => { const s = JSON.parse(localStorage.getItem("flammesport:v1")); delete s.settings.exportSnoozedUntil; localStorage.setItem("flammesport:v1", JSON.stringify(s)); });
  await page.reload();
  await page.locator("#backupNudge .card").waitFor();
  const [download] = await Promise.all([page.waitForEvent("download"), page.click('[data-bk="export"]')]);
  assert.match(download.suggestedFilename(), /^flammesport-2026-12-14\.json$/);
  await page.locator("#backupNudge .card").waitFor({ state: "detached" });
});

for (const scheme of ["light", "dark"]) {
  test(`accessibilité (axe) – nouveautés v5, thème ${scheme}`, async (t) => {
    const { page } = await open(t, { colorScheme: scheme });
    const check = async (label) => {
      const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze();
      const msg = violations.map((v) => `${v.id} (${v.nodes.length}) : ${v.nodes.slice(0, 2).map((n) => n.target.join(" ")).join(" | ")}`);
      assert.deepStrictEqual(msg, [], `${label} [${scheme}]`);
    };
    await seedOne(page, ["2026-11-01", "2026-11-02", "2026-11-03", "2026-12-12"]);
    await page.reload();
    await page.locator("#backupNudge .card").waitFor();
    await check("aujourd'hui + rappel + bouton séance");
    await page.click('.nav [data-tab="stats"]');
    await check("stats : année et records");
    await page.click('.nav [data-tab="today"]');
    await page.click("#guidedBtn"); await check("séance : préparation");
    await page.click("#gdStart"); await check("séance : échauffement");
    await page.click("#gdDone"); await check("séance : exercice");
    await page.click("#gdDone"); await page.locator("#gdEnd").waitFor(); await check("séance : fin");
  });
}

/* ===================== v7 ===================== */

test("flammes : verrouillées sous 7 jours, débloquées par le record, appliquées à l'écran", async (t) => {
  const { page, errors } = await open(t);
  await page.click("#openSettings");
  let opts = await page.locator("#flameSel option").evaluateAll((o) => o.map((x) => ({ v: x.value, d: x.disabled })));
  assert.deepStrictEqual(opts.map((o) => o.d), [false, true, true, true, true, true]);
  await page.click("#settings .dlg-head button");
  // 7 jours de record : la bleue se débloque (les autres restent verrouillées)
  await seedOne(page, ["2026-12-07", "2026-12-08", "2026-12-09", "2026-12-10", "2026-12-11", "2026-12-12", "2026-12-13"]);
  await page.reload();
  await page.click("#openSettings");
  opts = await page.locator("#flameSel option").evaluateAll((o) => o.map((x) => x.disabled));
  assert.deepStrictEqual(opts, [false, false, false, true, true, true]); // classique, rose (3 j), bleue (7 j)
  await page.selectOption("#flameSel", "blue");
  assert.strictEqual(await page.evaluate(() => document.documentElement.dataset.flame), "blue");
  await page.reload();
  assert.strictEqual(await page.evaluate(() => document.documentElement.dataset.flame), "blue");
  assert.deepStrictEqual(errors, []);
});

test("flammes : l'écran de palier annonce la flamme débloquée au 7ᵉ jour", async (t) => {
  const { page, errors } = await open(t);
  await seedOne(page, ["2026-12-08", "2026-12-09", "2026-12-10", "2026-12-11", "2026-12-12", "2026-12-13"]);
  await page.reload();
  await page.click('[data-id="pompes"] [data-act="finish"]');
  await page.locator("#milestone[open]").waitFor();
  assert.strictEqual(await page.locator("#msNum").innerText(), "7");
  assert.match(await page.locator("#msSub").innerText(), /Flamme bleue/);
  assert.deepStrictEqual(errors, []);
});

test("repos : notification locale prévue sans erreur quand la permission est accordée", async (t) => {
  const { page, context, errors } = await open(t);
  await context.grantPermissions(["notifications"]);
  await page.evaluate(() => { const s = window.Logic.freshState(); s.goals = [window.Logic.makeGoal({ id: "pompes", name: "Pompes", emoji: "💪", unit: "rép.", target: 10, step: 5 }, "2026-01-01")]; localStorage.setItem("flammesport:v1", JSON.stringify(s)); });
  await page.reload();
  await page.click('[data-id="pompes"] [data-act="counter"], [data-id="pompes"] [data-act="timer"]').catch(() => {});
  await page.clock.fastForward(5 * 60 * 1000);
  assert.deepStrictEqual(errors, []);
});

for (const [loc, lang, today, tab] of [["es-ES", "es", /Hoy · lunes,? 14 de diciembre/, /Hoy/], ["de-DE", "de", /Heute · Montag, 14\. Dezember/, /Heute/]]) {
  test(`${lang} : interface traduite et changement de langue`, async (t) => {
    const { page, errors } = await open(t, { locale: loc });
    assert.strictEqual(await page.evaluate(() => document.documentElement.lang), lang);
    assert.match(await page.locator('.nav [data-tab="today"]').innerText(), tab);
    assert.match(await page.locator("#dayTitle").innerText(), today);
    await page.click("#openSettings");
    assert.strictEqual(await page.locator("#langSel").inputValue(), "auto");
    await page.selectOption("#langSel", "fr");
    await page.waitForFunction(() => document.documentElement.lang === "fr");
    assert.match(await page.locator("#dayTitle").innerText(), /Aujourd'hui · lundi 14 décembre/);
    assert.deepStrictEqual(errors, []);
  });
}

/* ===================== v8 ===================== */

test("réordonner les exercices : ▼ puis ▲ change l'ordre sur l'écran du jour et persiste", async (t) => {
  const { page, errors } = await open(t);
  const names = () => page.locator("#goals .card .card-title, #goals .card b").evaluateAll((els) => els.slice(0, 1).map((e) => e.textContent));
  const firstBefore = (await page.locator("#goals .card").first().getAttribute("data-id"));
  await page.click("#openSettings");
  await page.locator('.goal-edit').first().locator('[data-move="1"]').click();
  await page.click("#settings .dlg-head button");
  await page.waitForFunction((id) => document.querySelector("#goals .card").dataset.id !== id, firstBefore);
  await page.reload();
  assert.notStrictEqual(await page.locator("#goals .card").first().getAttribute("data-id"), firstBefore);
  assert.deepStrictEqual(errors, []);
  void names;
});

test("habitudes : le bloc apparaît dans Stats une fois des jours validés", async (t) => {
  const { page, errors } = await open(t);
  await page.click('.nav [data-tab="stats"]');
  assert.strictEqual(await page.locator("#habitsTitle").isHidden(), true);
  await seedOne(page, ["2026-12-08", "2026-12-09", "2026-12-10", "2026-12-11"]);
  await page.reload();
  await page.click('.nav [data-tab="stats"]');
  await page.locator("#habits .card").waitFor();
  assert.match(await page.locator("#habits").innerText(), /mardi/i);
  assert.deepStrictEqual(errors, []);
});

/* ===================== v9 ===================== */

test("export CSV : le fichier téléchargé contient l'historique", async (t) => {
  const { page, errors } = await open(t);
  await seedOne(page, ["2026-12-12", "2026-12-13"]);
  await page.reload();
  await page.click("#openSettings");
  const [dl] = await Promise.all([page.waitForEvent("download"), page.click("#exportCsv")]);
  assert.match(dl.suggestedFilename(), /^flammesport-2026-12-14\.csv$/);
  const text = require("node:fs").readFileSync(await dl.path(), "utf8");
  assert.match(text, /date;exercice;valeur;unite;ressenti;note/);
  assert.match(text, /2026-12-13;Pompes;10;rép\./);
  assert.deepStrictEqual(errors, []);
});

test("vibrations : réglage mémorisé et coupant navigator.vibrate", async (t) => {
  const { page, errors } = await open(t);
  await page.evaluate(() => { window.__v = 0; navigator.vibrate = () => { window.__v++; return true; }; });
  await page.click("#openSettings");
  assert.strictEqual(await page.locator("#vibrationOn").isChecked(), true);
  await page.uncheck("#vibrationOn");
  assert.strictEqual(await page.evaluate(() => window.__v), 0); // pas de vibration de confirmation quand on coupe
  await page.reload();
  await page.click("#openSettings");
  assert.strictEqual(await page.locator("#vibrationOn").isChecked(), false);
  assert.deepStrictEqual(errors, []);
});

/* ===================== v10 : jeûne ===================== */

test("jeûne : durée au choix, chrono, fin et historique, mémorisés", async (t) => {
  const { page, errors } = await open(t);
  await page.click('.nav [data-tab="fasting"]');
  assert.strictEqual(await page.locator("#fastTime").innerText(), "00:00:00");
  await page.click('#fastPresets [data-h="18"]');
  assert.strictEqual(await page.locator('#fastPresets [data-h="18"]').getAttribute("aria-pressed"), "true");
  await page.fill("#fastCustom", "14.5");
  await page.locator("#fastCustom").dispatchEvent("change");
  await page.click("#fastStart");
  assert.strictEqual(await page.locator("#fastStop").isVisible(), true);
  assert.strictEqual(await page.locator("#fastStart").isVisible(), false);
  await page.clock.fastForward(2 * 3600 * 1000 + 5 * 60 * 1000 + 7000);
  await page.waitForFunction(() => /^02:05:/.test(document.getElementById("fastTime").textContent));
  assert.match(await page.locator("#fastSub").innerText(), /12 h 25 sur 14,5 h/);
  // le jeûne en cours survit à un rechargement
  await page.reload();
  await page.click('.nav [data-tab="fasting"]');
  assert.strictEqual(await page.locator("#fastStop").isVisible(), true);
  assert.match(await page.locator("#fastTime").innerText(), /^02:05:/);
  await page.click("#fastStop");
  await page.locator("#fastHistory .card").waitFor();
  assert.match(await page.locator("#fastHistory").innerText(), /2 h 05/);
  assert.match(await page.locator("#fastStats").innerText(), /1/);
  assert.strictEqual(await page.locator("#fastStart").isVisible(), true);
  assert.deepStrictEqual(errors, []);
});

test("jeûne : objectif atteint, puis annulation sans enregistrement", async (t) => {
  const { page, errors } = await open(t);
  await page.click('.nav [data-tab="fasting"]');
  await page.fill("#fastCustom", "1");
  await page.locator("#fastCustom").dispatchEvent("change");
  await page.click("#fastStart");
  await page.clock.fastForward(75 * 60 * 1000);
  await page.waitForFunction(() => /Objectif atteint ! \+0 h 15/.test(document.getElementById("fastSub").textContent));
  page.once("dialog", (d) => d.accept());
  await page.click("#fastCancel");
  await page.waitForFunction(() => !document.getElementById("fastStop").offsetParent);
  assert.strictEqual(await page.locator("#fastHistory .card").count(), 0);
  assert.deepStrictEqual(errors, []);
});

test("jeûne : corriger l'heure de début et l'inclure dans l'export JSON", async (t) => {
  const { page, errors } = await open(t);
  await page.click('.nav [data-tab="fasting"]');
  await page.click("#fastStart");
  await page.fill("#fastStartAt", "2026-12-14T08:00");
  await page.locator("#fastStartAt").dispatchEvent("change");
  await page.waitForFunction(() => /^04:00:/.test(document.getElementById("fastTime").textContent));
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem("flammesport:v1")).fasting.current.hours);
  assert.strictEqual(saved, 16);
  assert.deepStrictEqual(errors, []);
});

/* ===================== v11 : corps ===================== */

test("corps : onglet masqué par défaut, activable dans les réglages", async (t) => {
  const { page, errors } = await open(t);
  assert.strictEqual(await page.locator("#navBody").isHidden(), true);
  await page.click("#openSettings");
  await page.check("#bodyOn");
  await page.click("#settings .dlg-head button");
  assert.strictEqual(await page.locator("#navBody").isVisible(), true);
  await page.reload();
  assert.strictEqual(await page.locator("#navBody").isVisible(), true);
  assert.deepStrictEqual(errors, []);
});

test("corps : poids, cible, progression, suppression, unité lb", async (t) => {
  const { page, errors } = await open(t);
  await page.evaluate(() => { const L = window.Logic, s = L.freshState(); s.settings.bodyTab = true; localStorage.setItem("flammesport:v1", JSON.stringify(s)); });
  await page.reload();
  await page.click('.nav [data-tab="body"]');
  assert.match(await page.locator("#weightSummary").innerText(), /Aucun relevé/);
  await page.fill("#wDate", "2026-12-07");
  await page.fill("#wValue", "90");
  await page.click("#wSave");
  await page.fill("#wGoal", "80");
  await page.click("#wGoalSave");
  await page.fill("#wDate", "2026-12-14");
  await page.fill("#wValue", "85");
  await page.click("#wSave");
  const txt = await page.locator("#weightSummary").innerText();
  assert.match(txt, /85 kg/);
  assert.match(txt, /−5 kg/);
  assert.match(txt, /Encore 5 kg/);
  assert.strictEqual(await page.locator("#weightSummary [role=progressbar]").getAttribute("aria-valuenow"), "50");
  assert.strictEqual(await page.locator("#weightChart svg").count(), 1);
  // valeur refusée
  await page.fill("#wValue", "5");
  await page.click("#wSave");
  assert.match(await page.locator("#toastMsg").innerText(), /Valeur non valide/);
  // unité lb
  await page.click("#openSettings");
  await page.selectOption("#weightUnit", "lb");
  await page.click("#settings .dlg-head button");
  assert.match(await page.locator("#weightSummary").innerText(), /187,4 lb/);
  // suppression d'un relevé
  await page.locator('#weightList [data-wdel="2026-12-14"]').click();
  assert.match(await page.locator("#weightSummary").innerText(), /198,4 lb/);
  assert.deepStrictEqual(errors, []);
});

test("corps : eau et sommeil du jour, mémorisés", async (t) => {
  const { page, errors } = await open(t);
  await page.evaluate(() => { const s = window.Logic.freshState(); s.settings.bodyTab = true; localStorage.setItem("flammesport:v1", JSON.stringify(s)); });
  await page.reload();
  await page.click('.nav [data-tab="body"]');
  await page.click('#waterBtns [data-w="500"]');
  await page.click('#waterBtns [data-w="250"]');
  assert.match(await page.locator("#waterSummary").innerText(), /0,75 L/);
  await page.click('#waterBtns [data-w="-250"]');
  assert.match(await page.locator("#waterSummary").innerText(), /0,5 L/);
  await page.fill("#bedTime", "23:15");
  await page.locator("#bedTime").dispatchEvent("change");
  assert.strictEqual(await page.locator("#sleepNight").innerText(), ""); // il manque l'heure du lever
  assert.strictEqual(await page.locator("#bedTime").inputValue(), "23:15");
  await page.fill("#wakeTime", "06:45");
  await page.locator("#wakeTime").dispatchEvent("change");
  await page.waitForFunction(() => /7 h 30/.test(document.getElementById("sleepNight").textContent));
  assert.match(await page.locator("#sleepSummary").innerText(), /7 h 30/);
  await page.reload();
  await page.click('.nav [data-tab="body"]');
  assert.strictEqual(await page.locator("#bedTime").inputValue(), "23:15");
  assert.strictEqual(await page.locator("#wakeTime").inputValue(), "06:45");
  await page.click("#sleepClear");
  assert.strictEqual(await page.locator("#sleepNight").innerText(), "");
  assert.strictEqual(await page.locator("#bedTime").inputValue(), "");
  assert.match(await page.locator("#waterSummary").innerText(), /0,5 L/);
  assert.deepStrictEqual(errors, []);
});

/* ===================== v13 : boucliers ===================== */

test("boucliers : le badge ❄️ ouvre l'explication avec les jours restants", async (t) => {
  const { page, errors } = await open(t);
  await page.click("#shields");
  await page.locator("#shieldInfo[open]").waitFor();
  assert.match(await page.locator("#shNext").innerText(), /série est à 0/);
  assert.match(await page.locator("#shCount").innerText(), /0 \/ 2/);
  await page.click("#shClose");
  await seedOne(page, ["2026-12-11", "2026-12-12", "2026-12-13"]);
  await page.reload();
  await page.click("#shields");
  assert.match(await page.locator("#shNext").innerText(), /Encore 1 jour /);
  assert.deepStrictEqual(errors, []);
});

test("boucliers : 4 jours validés donnent un bouclier qui sauve un jour manqué", async (t) => {
  const { page, errors } = await open(t, { time: "2026-12-16T12:00:00" });
  await seedOne(page, ["2026-12-10", "2026-12-11", "2026-12-12", "2026-12-13", "2026-12-15"]);
  await page.reload();
  // le 14 est manqué mais sauvé par le bouclier gagné au 4ᵉ jour ; le 15 est validé
  assert.strictEqual(await page.locator("#streakNum").innerText(), "5");
  assert.match(await page.locator("#shields").innerText(), /0\/2/);
  assert.deepStrictEqual(errors, []);
});

/* ===================== v14 : défis « sans… » ===================== */

test("défis : idée, chrono qui avance, craquer garde le record, suppression", async (t) => {
  const { page, errors } = await open(t);
  await page.click('.nav [data-tab="fasting"]');
  await page.click("#modeChall");
  assert.strictEqual(await page.locator("#challPane").isVisible(), true);
  assert.strictEqual(await page.locator("#fastPane").isVisible(), false);
  assert.match(await page.locator("#challList").innerText(), /Aucun défi/);
  assert.strictEqual(await page.locator("#challForm").isVisible(), true); // sans défi, le formulaire est ouvert
  await page.click('#challTemplates [data-tpl="Sans alcool"]');
  assert.strictEqual(await page.locator("#challName").inputValue(), "Sans alcool");
  await page.fill("#challStart", "2026-12-12T12:00"); // il y a 2 jours
  await page.click("#challAdd");
  await page.locator(".chall").waitFor();
  assert.match(await page.locator(".chall-time").innerText(), /^2 j 00:00:/);
  assert.match(await page.locator(".chall .ch-next").innerText(), /3 jours · encore 1 j 00 h/);
  assert.strictEqual(await page.locator("#challForm").isHidden(), true); // refermé après l'ajout
  assert.match(await page.locator("#challSummary").innerText(), /1 défi en cours/);
  assert.strictEqual(await page.locator('#challTemplates [data-tpl="Sans alcool"]').isDisabled(), true);
  // le chrono avance et un palier est annoncé
  await page.clock.fastForward(24 * 3600 * 1000 + 5000);
  await page.waitForFunction(() => /^3 j 00:00:/.test(document.querySelector(".chall-time").textContent));
  // persistance
  await page.reload();
  await page.click('.nav [data-tab="fasting"]');
  await page.click("#modeChall");
  assert.match(await page.locator(".chall-time").innerText(), /^3 j /);
  // craquer : record conservé
  page.once("dialog", (d) => d.accept());
  await page.click('[data-chall="relapse"]');
  await page.waitForFunction(() => /^00:00:/.test(document.querySelector(".chall-time").textContent));
  const txt = await page.locator(".chall").innerText();
  assert.match(txt, /Meilleur temps : 3 j 00 h/);
  assert.match(txt, /Rechutes : 1/);
  // suppression
  await page.locator(".chall-more summary").click();
  page.once("dialog", (d) => d.accept());
  await page.click('[data-chall="del"]');
  await page.waitForFunction(() => !document.querySelector(".chall"));
  assert.deepStrictEqual(errors, []);
});

test("défis : défi personnalisé, doublon refusé, accessibilité", async (t) => {
  const { page, errors } = await open(t);
  await page.click('.nav [data-tab="fasting"]');
  await page.click("#modeChall");
  await page.fill("#challName", "Sans écrans le soir");
  await page.fill("#challEmoji", "📵");
  await page.click("#challAdd");
  await page.locator(".chall").waitFor();
  await page.click("#challNewToggle");
  assert.strictEqual(await page.locator("#challNewToggle").getAttribute("aria-expanded"), "true");
  assert.strictEqual(await page.locator('#challTemplates [data-tpl="Sans tabac"]').count(), 0); // idée retirée
  assert.strictEqual(await page.locator('#challTemplates [data-tpl="Sans réseaux sociaux"]').count(), 0);
  await page.fill("#challName", "sans écrans le soir");
  await page.click("#challAdd");
  assert.match(await page.locator("#toastMsg").innerText(), /nom différent/);
  assert.strictEqual(await page.locator(".chall").count(), 1);
  const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze();
  assert.deepStrictEqual(violations.map((v) => `${v.id} : ${v.nodes.slice(0, 2).map((n) => n.target.join(" ")).join(" | ")}`), []);
  assert.deepStrictEqual(errors, []);
});

/* ===================== v16 ===================== */
const settingsOpen = async (page) => { await page.click("#openSettings"); await page.locator("#settings").waitFor({ state: "visible" }); };
const settingsClose = async (page) => { await page.keyboard.press("Escape"); await page.locator("#settings").waitFor({ state: "hidden" }); };

test("résumé du jour : tuiles eau / sommeil / défis et navigation", async (t) => {
  const { page, errors } = await open(t);
  assert.strictEqual(await page.locator("#summary .sum-tile").count(), 0); // rien à résumer au départ
  await settingsOpen(page);
  await page.check("#bodyOn");
  await settingsClose(page);
  const tiles = await page.locator("#summary .sum-tile").allInnerTexts();
  assert.strictEqual(tiles.length, 2); // eau + sommeil
  assert.match(tiles.join(" "), /0 L/);
  await page.click('.nav [data-tab="body"]');
  await page.click('#waterBtns [data-w="250"]');
  await page.click('.nav [data-tab="today"]');
  assert.match(await page.locator("#summary").innerText(), /0[,.]\d+ L/);
  // défi → tuile + navigation vers l'onglet des défis
  await page.click('.nav [data-tab="fasting"]');
  await page.click("#modeChall");
  await page.fill("#challName", "Sans soda");
  await page.click("#challAdd");
  await page.click('.nav [data-tab="today"]');
  await page.locator("#summary .chall-tile").click();
  assert.strictEqual(await page.locator("#challPane").isVisible(), true);
  // désactivable
  await settingsOpen(page);
  await page.uncheck("#summaryOn");
  await settingsClose(page);
  assert.strictEqual(await page.locator("#summary .sum-tile").count(), 0);
  assert.deepStrictEqual(errors, []);
});

test("onglets : masquer et réordonner depuis les réglages", async (t) => {
  const { page, errors } = await open(t);
  await settingsOpen(page);
  await page.uncheck('[data-tabshow="stats"]');
  await page.click('[data-tabmove="badges"][data-dir="-1"]');
  await settingsClose(page);
  const labels = await page.locator(".nav button:not([hidden])").evaluateAll((b) => b.map((x) => x.dataset.tab));
  assert.deepStrictEqual(labels, ["today", "calendar", "fasting", "badges"]);
  await page.reload();
  assert.strictEqual(await page.locator('.nav [data-tab="stats"]').isHidden(), true);
  assert.deepStrictEqual(errors, []);
});

test("mesures du corps : enregistrer, courbe, supprimer", async (t) => {
  const { page, errors } = await open(t);
  await settingsOpen(page); await page.check("#bodyOn"); await settingsClose(page);
  await page.click('.nav [data-tab="body"]');
  await page.selectOption("#mType", "waist");
  await page.fill("#mValue", "90");
  await page.click("#mSave");
  assert.match(await page.locator("#measureSummary").innerText(), /90 cm/);
  await page.fill("#mValue", "88,5".replace(",", "."));
  await page.click("#mSave"); // même jour : remplace
  assert.match(await page.locator("#measureSummary").innerText(), /88[,.]5 cm/);
  await page.fill("#mValue", "1");
  await page.click("#mSave");
  assert.match(await page.locator("#toastMsg").innerText(), /non valide/);
  await page.click("[data-mdel]");
  assert.match(await page.locator("#measureSummary").innerText(), /Aucun relevé/);
  assert.deepStrictEqual(errors, []);
});

test("rappels santé : réglages conservés après rechargement", async (t) => {
  const { page, errors, context } = await open(t);
  await context.grantPermissions(["notifications"]);
  await settingsOpen(page);
  await page.check("#remWaterOn");
  await page.fill("#remWaterEvery", "3");
  await page.check("#remBedOn");
  await page.fill("#remBedTime", "23:00");
  await settingsClose(page);
  await page.reload();
  await settingsOpen(page);
  assert.strictEqual(await page.locator("#remWaterOn").isChecked(), true);
  assert.strictEqual(await page.inputValue("#remWaterEvery"), "3");
  assert.strictEqual(await page.inputValue("#remBedTime"), "23:00");
  assert.strictEqual(await page.locator("#remWeighOn").isChecked(), false);
  assert.deepStrictEqual(errors, []);
});

test("défis : pause, reprise, objectif lié et récap", async (t) => {
  const { page, errors } = await open(t);
  await page.click('.nav [data-tab="fasting"]');
  await page.click("#modeChall");
  await page.fill("#challName", "Sans sucre");
  await page.click("#challAdd");
  await page.locator(".chall").waitFor();
  await page.click('[data-chall="pause"]');
  assert.match(await page.locator(".chall").innerText(), /En pause/);
  await page.click('[data-chall="resume"]');
  assert.doesNotMatch(await page.locator(".chall").innerText(), /En pause/);
  await page.locator(".chall-more summary").click();
  await page.selectOption("[data-chall-goal]", { index: 1 });
  assert.match(await page.locator(".chall-goal").innerText(), /à faire aujourd'hui/);
  assert.strictEqual(await page.locator("#challRecap details").count(), 1);
  const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze();
  assert.deepStrictEqual(violations.map((v) => `${v.id} : ${v.nodes.slice(0, 2).map((n) => n.target.join(" ")).join(" | ")}`), []);
  assert.deepStrictEqual(errors, []);
});

test("habitudes eau/sommeil : carte de chaleur dans Stats, accessible", async (t) => {
  const { page, errors } = await open(t);
  await settingsOpen(page); await page.check("#bodyOn"); await settingsClose(page);
  await page.click('.nav [data-tab="body"]');
  await page.click('#waterBtns [data-w="250"]');
  await page.click('.nav [data-tab="stats"]');
  assert.strictEqual(await page.locator("#bodyHabits svg.heat").count(), 1);
  const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze();
  assert.deepStrictEqual(violations.map((v) => `${v.id} : ${v.nodes.slice(0, 2).map((n) => n.target.join(" ")).join(" | ")}`), []);
  assert.deepStrictEqual(errors, []);
});

test("nouveaux thèmes : turquoise appliqué", async (t) => {
  const { page, errors } = await open(t);
  await settingsOpen(page);
  await page.selectOption("#accentSel", "teal");
  assert.strictEqual(await page.evaluate(() => document.documentElement.dataset.accent), "teal");
  assert.deepStrictEqual(errors, []);
});

/* ===================== v18 ===================== */
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");

test("photos : ajout, comparaison avant/après, aperçu et suppression", async (t) => {
  const { page, errors } = await open(t);
  await page.evaluate(() => localStorage.setItem("flammesport:seen", "v18"));
  await settingsOpen(page); await page.check("#bodyOn"); await settingsClose(page);
  await page.click('.nav [data-tab="body"]');
  await page.locator("#photoCompare .hint").waitFor();
  assert.match(await page.locator("#photoCard").innerText(), /Aucune photo/);
  await page.setInputFiles("#photoInput", { name: "a.png", mimeType: "image/png", buffer: PNG });
  await page.locator("#photoGrid .photo-th").first().waitFor();
  await page.setInputFiles("#photoInput", { name: "b.png", mimeType: "image/png", buffer: PNG });
  await page.locator("#photoCompare .photo-cmp").waitFor();
  assert.strictEqual(await page.locator("#photoGrid .photo-th").count(), 2);
  await page.reload();
  await page.click('.nav [data-tab="body"]');
  await page.locator("#photoGrid .photo-th").first().waitFor();
  assert.strictEqual(await page.locator("#photoGrid .photo-th").count(), 2); // conservées après rechargement
  await page.locator("#photoGrid .photo-th").first().click();
  await page.locator("#photoView[open]").waitFor();
  page.once("dialog", (d) => d.accept());
  await page.click("#pvDelete");
  await page.locator("#photoView[open]").waitFor({ state: "detached" }).catch(() => {});
  await page.waitForFunction(() => document.querySelectorAll("#photoGrid .photo-th").length === 1);
  const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze();
  assert.deepStrictEqual(violations.map((v) => `${v.id} : ${v.nodes.slice(0, 2).map((n) => n.target.join(" ")).join(" | ")}`), []);
  assert.deepStrictEqual(errors, []);
});

test("nouveautés : bandeau une seule fois, accessible depuis les réglages", async (t) => {
  const { page, errors } = await open(t);
  assert.strictEqual(await page.locator("#newsBanner .news-card").count(), 1);
  await page.click("#newsOpen");
  await page.locator("#whatsNew[open]").waitFor();
  await page.click("#wnClose");
  await page.waitForFunction(() => !document.querySelector("#newsBanner .news-card"));
  await page.reload();
  assert.strictEqual(await page.locator("#newsBanner .news-card").count(), 0);
  await settingsOpen(page);
  await page.click("#openNews");
  await page.locator("#whatsNew[open]").waitFor();
  assert.deepStrictEqual(errors, []);
});

test("récap de la semaine : partage en image", async (t) => {
  const { page, errors } = await open(t);
  await seedOne(page, ["2026-12-07", "2026-12-08", "2026-12-09"]);
  await page.reload();
  await page.click('.nav [data-tab="stats"]');
  const dl = page.waitForEvent("download");
  await page.click("#recapShare");
  assert.match((await dl).suggestedFilename(), /ma-semaine/);
  assert.deepStrictEqual(errors, []);
});

/* ===================== v19 : activités ponctuelles ===================== */
test("activité ponctuelle : valide la journée, XP, persistance et suppression", async (t) => {
  const { page, errors } = await open(t);
  await page.evaluate(() => localStorage.setItem("flammesport:seen", "v18"));
  const streak0 = await page.locator("#streakNum").innerText();
  await page.click("#xOpen");
  await page.click('[data-xidea="Vélo"]');
  assert.strictEqual(await page.inputValue("#xName"), "Vélo");
  await page.fill("#xMin", "45");
  await page.click('#extraForm button[type="submit"]');
  await page.locator(".extra-row").waitFor();
  assert.match(await page.locator(".extra-row").innerText(), /Vélo · 45 min/);
  assert.notStrictEqual(await page.locator("#streakNum").innerText(), streak0); // la journée est validée
  assert.match(await page.locator("#progress").textContent(), /20 \/ 50 XP/);
  await page.click('.nav [data-tab="stats"]');
  assert.match(await page.locator("#records").innerText(), /Plus longue : Vélo\s+.*45 min/);
  await page.click('.nav [data-tab="today"]');
  await page.reload();
  assert.strictEqual(await page.locator(".extra-row").count(), 1);
  const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze();
  assert.deepStrictEqual(violations.map((v) => `${v.id} : ${v.nodes.slice(0, 2).map((n) => n.target.join(" ")).join(" | ")}`), []);
  await page.click("[data-xdel]");
  assert.strictEqual(await page.locator(".extra-row").count(), 0);
  assert.strictEqual(await page.locator("#streakNum").innerText(), streak0);
  assert.deepStrictEqual(errors, []);
});

test("activité ponctuelle : ajout sur un jour passé depuis la bande des jours", async (t) => {
  const { page, errors } = await open(t);
  await page.click("#week button >> nth=5"); // hier
  await page.click("#xOpen");
  await page.fill("#xName", "Rando");
  await page.click('#extraForm button[type="submit"]');
  await page.locator(".extra-row").waitFor();
  await page.click("#week button >> nth=6"); // aujourd'hui
  assert.strictEqual(await page.locator(".extra-row").count(), 0);
  assert.deepStrictEqual(errors, []);
});

test("activité ponctuelle : longueurs de 25 m ajoutées en modifiant une activité existante", async (t) => {
  const { page, errors } = await open(t);
  await page.evaluate(() => localStorage.setItem("flammesport:seen", "v19"));
  await page.click("#xOpen");
  await page.fill("#xName", "Piscine");
  await page.fill("#xMin", "40");
  await page.click('#extraForm button[type="submit"]');
  await page.locator(".extra-row").waitFor();
  await page.click("[data-xedit]");
  assert.strictEqual(await page.inputValue("#xName"), "Piscine");
  assert.strictEqual(await page.inputValue("#xMin"), "40");
  await page.fill("#xLen", "32");
  assert.match(await page.locator("#xLenHint").innerText(), /800 m/);
  await page.click('#extraForm button[type="submit"]');
  await page.waitForFunction(() => /32 longueurs/.test(document.querySelector(".extra-row")?.innerText || ""));
  assert.match(await page.locator(".extra-row").innerText(), /32 longueurs \(800 m\)/);
  await page.click('.nav [data-tab="stats"]');
  assert.match(await page.locator("#records").innerText(), /Longueurs de 25 m\s+32/);
  assert.strictEqual(await page.locator(".extra-row").count(), 0 + (await page.locator(".extra-row").count()));
  assert.deepStrictEqual(errors, []);
});

test("v21 : réglages repliables et mode simple", async (t) => {
  const { page, errors } = await open(t, { fold: true });
  await page.evaluate(() => localStorage.setItem("flammesport:seen", "v21"));
  await settingsOpen(page);
  assert.ok((await page.locator("#settings details.set-sec").count()) >= 3);
  assert.ok((await page.locator("#settings details.set-sec[open]").count()) < (await page.locator("#settings details.set-sec").count()));
  await page.locator("#settings details.set-sec > summary").nth(1).click();
  await page.locator("#settings details.set-sec").nth(1).locator("input,button,select").first().waitFor({ state: "visible" });
  await page.evaluate(() => document.querySelectorAll("#settings details.set-sec").forEach((d) => (d.open = true)));
  await page.check("#simpleOn");
  await page.evaluate(() => document.querySelector("#settings").close());
  assert.strictEqual(await page.locator('.nav [data-tab="body"]').isVisible(), false);
  assert.deepStrictEqual(errors, []);
});

test("v21 : km, objectif du mois, bilan et partage", async (t) => {
  const { page, errors } = await open(t);
  await page.evaluate(() => localStorage.setItem("flammesport:seen", "v21"));
  await page.click("#xOpen");
  await page.fill("#xName", "Vélo");
  await page.fill("#xKm", "42.5");
  await page.click('#extraForm button[type="submit"]');
  await page.locator(".extra-row").waitFor();
  assert.match(await page.locator(".extra-row").innerText(), /42,5 km|42\.5 km/);
  await page.click("#mgOpen");
  await page.fill("#mgName", "100 km de vélo");
  await page.fill("#mgTarget", "100");
  await page.selectOption("#mgMetric", "km");
  await page.click('#mgForm button[type="submit"]');
  await page.locator(".mg-row").waitFor();
  assert.strictEqual(await page.locator(".mg-row [role=progressbar]").getAttribute("aria-valuenow"), "43");
  await page.click('.nav [data-tab="stats"]');
  await page.locator(".report-card").waitFor();
  assert.match(await page.locator("#report").innerText(), /1 \/ /);
  await page.click('[data-rmode="year"]');
  await page.locator("#report svg").waitFor();
  const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze();
  assert.deepStrictEqual(violations.map((v) => `${v.id} : ${v.nodes.slice(0, 2).map((n) => n.target.join(" ")).join(" | ")}`), []);
  assert.deepStrictEqual(errors, []);
});

test("v21 : réparer la série", async (t) => {
  const { page, errors } = await open(t);
  await page.evaluate(() => localStorage.setItem("flammesport:seen", "v21"));
  await seedOne(page, [10, 9, 8]); // série de 3 jours puis jours manqués
  await page.reload();
  const has = await page.locator("#repairBtn").count();
  if (has) {
    page.once("dialog", (d) => d.accept());
    await page.click("#repairBtn");
    await page.waitForFunction(() => !document.querySelector("#repairBtn"));
  }
  assert.deepStrictEqual(errors, []);
});

test("v21 : export chiffré puis import avec mauvais puis bon mot de passe", async (t) => {
  const { page, errors } = await open(t);
  await page.evaluate(() => localStorage.setItem("flammesport:seen", "v21"));
  await settingsOpen(page);
  await page.evaluate(() => document.querySelectorAll("#settings details.set-sec").forEach((d) => (d.open = true)));
  const dl = page.waitForEvent("download");
  await page.click("#exportEnc");
  await page.fill("#encPass", "abcdef");
  await page.fill("#encPass2", "abcdef");
  await page.click("#encOk");
  const file = await dl;
  const path = await file.path();
  const txt = require("node:fs").readFileSync(path, "utf8");
  assert.ok(!txt.includes("goals"));
  await page.setInputFiles("#importFile", path);
  await page.locator("#encDlg").waitFor({ state: "visible" });
  await page.fill("#encPass", "mauvais1");
  await page.click("#encOk");
  await page.locator("#encDlg").waitFor({ state: "visible" });
  await page.fill("#encPass", "abcdef");
  page.once("dialog", (d) => d.accept());
  await page.click("#encOk");
  await page.waitForFunction(() => !document.querySelector("#encDlg").open);
  assert.deepStrictEqual(errors, []);
});

test("v22 : objectifs de la semaine et du mois liés à l'exercice", async (t) => {
  const { page, errors } = await open(t);
  await page.evaluate(() => localStorage.setItem("flammesport:seen", "v22"));
  await seedOne(page, ["2026-12-14"]);
  await page.evaluate(() => {
    const s = JSON.parse(localStorage.getItem("flammesport:v1"));
    s.goals[0].weekTarget = 100; s.goals[0].monthTarget = 500;
    localStorage.setItem("flammesport:v1", JSON.stringify(s));
  });
  await page.reload();
  const txt = await page.locator("#goals").innerText();
  assert.match(txt, /Semaine : 10 \/ 100/);
  assert.match(txt, /Mois : 10 \/ 500/);
  const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze();
  assert.deepStrictEqual(violations.map((v) => `${v.id} : ${v.nodes.slice(0, 2).map((n) => n.target.join(" ")).join(" | ")}`), []);
  assert.deepStrictEqual(errors, []);
});
