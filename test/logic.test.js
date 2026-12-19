const test = require("node:test");
const assert = require("node:assert");
const L = require("../src/logic.js");

// 2026-12-14 est un lundi
const MON = "2026-12-14";

function state(goals) {
  return { version: 2, goals, logs: {}, notes: {}, settings: { theme: "auto", reminder: { enabled: false, time: "19:00" } } };
}
const daily = (id, target, extra = {}) => L.makeGoal({ id, name: id, emoji: "x", unit: "", target, ...extra });
const doneOn = (s, keys, id = "a", v = 99) => keys.forEach((k) => L.setValue(s, k, id, v));
const range = (from, n) => Array.from({ length: n }, (_, i) => L.addDays(from, i));

test("weekday : lundi = 0 ; weekStart", () => {
  assert.strictEqual(L.weekday(MON), 0);
  assert.strictEqual(L.weekday("2026-12-20"), 6);
  assert.strictEqual(L.weekStart("2026-12-20"), MON);
});

test("addDays traverse les fins de mois", () => {
  assert.strictEqual(L.addDays("2026-12-31", 1), "2027-01-01");
  assert.strictEqual(L.addDays("2026-03-01", -1), "2026-02-28");
});

test("dayStatus : none / partial / done / rest", () => {
  const s = state([daily("a", 10), daily("b", 5)]);
  assert.strictEqual(L.dayStatus(s, MON), "none");
  L.setValue(s, MON, "a", 10);
  assert.strictEqual(L.dayStatus(s, MON), "partial");
  L.setValue(s, MON, "b", 5);
  assert.strictEqual(L.dayStatus(s, MON), "done");
  const rest = state([daily("a", 1, { days: [3] })]);
  assert.strictEqual(L.dayStatus(rest, MON), "rest");
});

test("série : 3 jours consécutifs", () => {
  const s = state([daily("a", 1)]);
  doneOn(s, ["2026-12-12", "2026-12-13", MON]);
  assert.strictEqual(L.currentStreak(s, MON), 3);
  assert.strictEqual(L.bestStreak(s, MON), 3);
});

test("série : aujourd'hui non terminé ne casse pas la série", () => {
  const s = state([daily("a", 1)]);
  doneOn(s, ["2026-12-12", "2026-12-13"]);
  assert.strictEqual(L.currentStreak(s, MON), 2);
});

test("série : un jour manqué la casse (sans bouclier)", () => {
  const s = state([daily("a", 1)]);
  doneOn(s, ["2026-12-11", "2026-12-13"]); // le 12 manqué
  assert.strictEqual(L.currentStreak(s, "2026-12-13"), 1);
});

test("série : les jours de repos ne cassent pas la série", () => {
  const s = state([daily("a", 1, { days: [0, 3] })]); // lundi et jeudi
  doneOn(s, ["2026-12-10", MON]);
  assert.strictEqual(L.currentStreak(s, MON), 2);
});

test("meilleure série conservée après une coupure", () => {
  const s = state([daily("a", 1)]);
  doneOn(s, ["2026-12-01", "2026-12-02", "2026-12-03", "2026-12-05"]);
  assert.strictEqual(L.bestStreak(s, "2026-12-05"), 3);
  assert.strictEqual(L.currentStreak(s, "2026-12-05"), 1);
});

test("setValue à 0 nettoie les logs ; pas de valeur négative", () => {
  const s = state([daily("a", 5)]);
  L.addValue(s, MON, "a", 3);
  L.addValue(s, MON, "a", -10);
  assert.deepStrictEqual(s.logs, {});
});

/* ----- Boucliers ----- */
test("bouclier : gagné après 7 jours, sauve la série d'un jour manqué", () => {
  const s = state([daily("a", 1)]);
  doneOn(s, range("2026-12-01", 7)); // 1→7 déc : bouclier gagné
  // 8 déc manqué, 9 déc validé
  doneOn(s, ["2026-12-09"]);
  const sim = L.simulate(s, "2026-12-09");
  assert.strictEqual(sim.streak, 8);
  assert.ok(sim.frozen.has("2026-12-08"));
  assert.strictEqual(sim.freezes, 0);
});

test("bouclier : épuisé, le jour manqué suivant casse la série", () => {
  const s = state([daily("a", 1)]);
  doneOn(s, range("2026-12-01", 7));
  doneOn(s, ["2026-12-10"]); // 8 et 9 manqués : 1 bouclier seulement
  assert.strictEqual(L.currentStreak(s, "2026-12-10"), 1);
});

test("bouclier : 2 maximum", () => {
  const s = state([daily("a", 1)]);
  doneOn(s, range("2026-11-01", 21)); // 3 semaines -> 3 boucliers gagnés, plafonné à 2
  assert.strictEqual(L.simulate(s, "2026-11-22").freezes, L.MAX_FREEZES);
});

test("corriger un jour passé recalcule la série", () => {
  const s = state([daily("a", 1)]);
  doneOn(s, ["2026-12-12", MON]);
  assert.strictEqual(L.currentStreak(s, MON), 1);
  doneOn(s, ["2026-12-13"]);
  assert.strictEqual(L.currentStreak(s, MON), 3);
});

test("dayStatusWith : jour gelé et futur", () => {
  const s = state([daily("a", 1)]);
  doneOn(s, range("2026-12-01", 7));
  doneOn(s, ["2026-12-09"]);
  const sim = L.simulate(s, "2026-12-09");
  assert.strictEqual(L.dayStatusWith(s, "2026-12-08", sim, "2026-12-09"), "frozen");
  assert.strictEqual(L.dayStatusWith(s, "2026-12-10", sim, "2026-12-09"), "future");
});

/* ----- Historique de configuration ----- */
test("changer la cible n'altère pas le passé", () => {
  const s = state([daily("a", 10)]);
  L.setValue(s, "2026-12-12", "a", 10); // réussi avec cible 10
  L.setGoalConfig(s.goals[0], MON, { target: 20 });
  assert.strictEqual(L.dayStatus(s, "2026-12-12"), "done");
  assert.strictEqual(L.targetOn(s.goals[0], MON), 20);
  assert.strictEqual(L.dayStatus(s, MON), "none");
});

test("changer les jours prévus n'altère pas le passé", () => {
  const s = state([daily("a", 1)]);
  doneOn(s, ["2026-12-12", "2026-12-13"]);
  L.setGoalConfig(s.goals[0], MON, { days: [0] });
  assert.strictEqual(L.currentStreak(s, "2026-12-13"), 2);
  assert.strictEqual(L.dayStatus(s, "2026-12-15"), "rest");
});

test("supprimer (archiver) un objectif conserve l'historique", () => {
  const s = state([daily("a", 1), daily("b", 1)]);
  doneOn(s, ["2026-12-13"], "a");
  L.archiveGoal(s.goals[1], MON);
  assert.strictEqual(L.dayStatus(s, "2026-12-13"), "partial"); // b compte encore avant l'archivage
  assert.deepStrictEqual(L.goalsFor(s, MON).map((g) => g.id), ["a"]);
});

test("un objectif créé aujourd'hui ne compte pas avant", () => {
  const s = state([daily("a", 1), L.makeGoal({ id: "n", name: "n", target: 5 }, MON)]);
  doneOn(s, ["2026-12-13"], "a");
  assert.strictEqual(L.dayStatus(s, "2026-12-13"), "done");
});

/* ----- Objectifs hebdo ----- */
test("objectif hebdomadaire : cumul sur la semaine, hors série", () => {
  const w = L.makeGoal({ id: "w", name: "Course", target: 10, unit: "km", mode: "weekly" });
  const s = state([w]);
  L.setValue(s, MON, "w", 4);
  L.setValue(s, "2026-12-17", "w", 6);
  assert.strictEqual(L.weekValue(s, "2026-12-18", "w"), 10);
  assert.ok(L.isWeeklyDone(s, "2026-12-18", w));
  assert.strictEqual(L.weekValue(s, "2026-12-21", "w"), 0);
  assert.strictEqual(L.dayStatus(s, MON), "rest");
  assert.deepStrictEqual(L.weeklyGoals(s, MON).map((g) => g.id), ["w"]);
});

/* ----- Objectifs évolutifs ----- */
test("nextTarget", () => {
  assert.strictEqual(L.nextTarget(3), 3.5);
  assert.strictEqual(L.nextTarget(10), 11);
  assert.strictEqual(L.nextTarget(30), 35);
  assert.strictEqual(L.nextTarget(60), 65);
});

test("suggestion après 7 jours réussis, puis report après acceptation", () => {
  const s = state([daily("a", 10)]);
  doneOn(s, range("2026-12-07", 7)); // 7 → 13 déc
  const sug = L.suggestions(s, MON);
  assert.strictEqual(sug.length, 1);
  assert.strictEqual(sug[0].to, 11);
  L.acceptSuggestion(s, "a", MON);
  assert.strictEqual(L.targetOn(s.goals[0], MON), 11);
  assert.strictEqual(L.suggestions(s, MON).length, 0);
  assert.strictEqual(L.targetOn(s.goals[0], "2026-12-13"), 10); // passé intact
});

test("pas de suggestion si un jour a été manqué ou si « plus tard »", () => {
  const s = state([daily("a", 10)]);
  doneOn(s, range("2026-12-07", 7));
  L.setValue(s, "2026-12-10", "a", 0);
  assert.strictEqual(L.suggestions(s, MON).length, 0);
  doneOn(s, ["2026-12-10"]);
  assert.strictEqual(L.suggestions(s, MON).length, 1);
  L.dismissSuggestion(s, "a", MON);
  assert.strictEqual(L.suggestions(s, MON).length, 0);
  assert.strictEqual(L.suggestions(s, L.addDays(MON, 7)).length, 0); // jours récents non réussis
});

/* ----- Calendrier, stats, succès ----- */
test("monthGrid : décembre 2026 commence un mardi, semaines complètes", () => {
  const s = state([daily("a", 1)]);
  doneOn(s, ["2026-12-02"]);
  const grid = L.monthGrid(s, 2026, 11, "2026-12-19");
  assert.ok(grid.every((w) => w.length === 7));
  assert.strictEqual(grid[0][0].key, "2026-11-30");
  assert.strictEqual(grid[0][0].inMonth, false);
  assert.strictEqual(grid[0][1].key, "2026-12-01");
  const dec2 = grid[0][2];
  assert.strictEqual(dec2.status, "done");
  assert.strictEqual(grid.flat().find((c) => c.key === "2026-12-25").status, "future");
});

test("weeklyTotals et totalValue", () => {
  const s = state([daily("a", 1)]);
  L.setValue(s, MON, "a", 5);
  L.setValue(s, "2026-12-08", "a", 7);
  const t = L.weeklyTotals(s, "a", "2026-12-19", 3);
  assert.deepStrictEqual(t.map((x) => x.value), [0, 7, 5]);
  assert.strictEqual(L.totalValue(s, "a"), 12);
});

test("succès : série et cumul", () => {
  const s = state([daily("a", 1, { unit: "rép." })]);
  doneOn(s, range("2026-12-01", 7), "a", 20);
  const b = L.badges(s, "2026-12-07");
  const by = (id) => b.find((x) => x.id === id);
  assert.ok(by("first").unlocked);
  assert.ok(by("streak-3").unlocked && by("streak-7").unlocked);
  assert.ok(!by("streak-14").unlocked);
  assert.ok(by("total-a-100").unlocked); // 7 × 20 = 140
  assert.ok(!by("total-a-500").unlocked);
});

/* ----- Migration / validation ----- */
test("migration v1 → v2 : cible et jours passent dans l'historique", () => {
  const v1 = { version: 1, goals: [{ id: "x", name: "X", emoji: "x", unit: "km", target: 3, step: 1, days: [1, 3] }], logs: { "2026-12-14": { x: 3 } } };
  const s = L.sanitizeState(v1);
  assert.strictEqual(s.version, 2);
  assert.strictEqual(L.targetOn(s.goals[0], MON), 3);
  assert.deepStrictEqual(L.cfg(s.goals[0], MON).days, [1, 3]);
  assert.strictEqual(s.goals[0].mode, "daily");
  assert.strictEqual(s.settings.reminder.time, "19:00");
});

test("sanitizeState rejette les fichiers invalides et nettoie les valeurs", () => {
  assert.throws(() => L.sanitizeState({}));
  const ok = L.sanitizeState({ goals: [{ id: "x", target: -3, days: [0, 9] }], logs: { "2026-12-14": { x: 2, y: -1 }, bad: {} } });
  assert.ok(L.targetOn(ok.goals[0], MON) > 0);
  assert.deepStrictEqual(L.cfg(ok.goals[0], MON).days, [0]);
  assert.deepStrictEqual(ok.logs, { "2026-12-14": { x: 2 } });
});

test("aller-retour : un état v2 sanitizé reste identique", () => {
  const s = L.freshState();
  L.setValue(s, MON, "pompes", 30);
  L.setGoalConfig(s.goals[0], MON, { target: 35 });
  const again = L.sanitizeState(JSON.parse(JSON.stringify(s)));
  assert.deepStrictEqual(again, s);
});

/* ----- Notes ----- */
test("notes : humeur et texte, nettoyage quand vide", () => {
  const s = state([daily("a", 1)]);
  L.setNote(s, MON, { mood: 4, text: "Bonne séance" });
  assert.deepStrictEqual(L.getNote(s, MON), { mood: 4, text: "Bonne séance" });
  L.setNote(s, MON, { text: "   " });
  assert.deepStrictEqual(L.getNote(s, MON), { mood: 4 });
  L.setNote(s, MON, { mood: 0 });
  assert.deepStrictEqual(s.notes, {});
});

test("notes : texte limité à 280 caractères et validé à l'import", () => {
  const s = state([daily("a", 1)]);
  L.setNote(s, MON, { text: "x".repeat(400) });
  assert.strictEqual(L.getNote(s, MON).text.length, 280);
  const clean = L.sanitizeState({ goals: [], logs: {}, notes: { "2026-12-14": { mood: 9, text: "ok" }, bad: { mood: 3 } } });
  assert.deepStrictEqual(clean.notes, { "2026-12-14": { text: "ok" } });
});

/* ----- Défi de la semaine ----- */
test("défi de la semaine : rotation, plafonné aux jours prévus", () => {
  const s = state([daily("a", 1)]);
  const kinds = [0, 7, 14].map((n) => L.weekChallenge(s, L.addDays(MON, n)).title);
  assert.strictEqual(new Set(kinds).size, 3); // 3 défis différents sur 3 semaines
  const few = state([daily("a", 1, { days: [0, 2] })]); // 2 jours prévus seulement
  assert.ok(L.weekChallenge(few, MON).target <= 2);
  assert.strictEqual(L.weekChallenge(state([daily("a", 1, { days: [] })]), MON), null);
});

test("défi de la semaine : progression et réussite", () => {
  const s = state([daily("a", 1)]);
  const ch0 = L.weekChallenge(s, MON);
  assert.strictEqual(ch0.current, 0);
  doneOn(s, range(MON, ch0.target));
  assert.ok(L.weekChallenge(s, MON).done);
});

/* ----- XP ----- */
test("XP : 10 par objectif, 20 par journée, niveaux croissants", () => {
  const s = state([daily("a", 1), daily("b", 1)]);
  assert.deepStrictEqual(L.xpInfo(s, MON), { xp: 0, level: 1, into: 0, need: 50 });
  doneOn(s, [MON], "a"); // 1 objectif sur 2 : +10
  assert.strictEqual(L.xpInfo(s, MON).xp, 10);
  doneOn(s, [MON], "b"); // journée complète : 20 + 20 + défi éventuel (pas atteint)
  assert.strictEqual(L.xpInfo(s, MON).xp, 40);
  doneOn(s, range("2026-12-01", 13), "a");
  doneOn(s, range("2026-12-01", 13), "b");
  const info = L.xpInfo(s, MON);
  assert.ok(info.xp > 300 && info.level >= 3);
  assert.ok(info.into >= 0 && info.into < info.need);
});

test("XP : le niveau suit 50 × (L−1)²", () => {
  // simulate un état avec beaucoup d'XP via objectifs quotidiens
  const s = state([daily("a", 1)]);
  doneOn(s, range("2026-01-01", 100), "a");
  const info = L.xpInfo(s, "2026-04-10");
  assert.strictEqual(info.level, Math.floor(Math.sqrt(info.xp / 50)) + 1);
  assert.strictEqual(info.into, info.xp - 50 * (info.level - 1) ** 2);
});

/* ----- Récap ----- */
test("récap : semaine dernière vs celle d'avant", () => {
  const s = state([daily("a", 1)]);
  doneOn(s, ["2026-12-07", "2026-12-08", "2026-12-09"], "a", 5); // semaine du 7
  doneOn(s, ["2026-11-30"], "a", 2);                              // semaine du 30 nov
  const r = L.recap(s, "2026-12-16");                               // mercredi suivant
  assert.strictEqual(r.current.start, "2026-12-07");
  assert.strictEqual(r.current.done, 3);
  assert.strictEqual(r.current.goals[0].value, 15);
  assert.strictEqual(r.previous.done, 1);
  assert.strictEqual(r.previous.goals[0].value, 2);
});

/* ----- Modèles ----- */
test("modèles d'exercices valides et utilisables", () => {
  const names = new Set(L.TEMPLATES.map((t) => t.name));
  assert.strictEqual(names.size, L.TEMPLATES.length);
  const g = L.makeGoal(L.TEMPLATES[0], MON);
  assert.ok(L.targetOn(g, MON) > 0 && g.step > 0);
});

test("migration : un état v2 sans notes ni thème reste valide", () => {
  const s = L.sanitizeState({ version: 2, goals: [], logs: {}, settings: { reminder: { enabled: true, time: "08:30" } } });
  assert.deepStrictEqual(s.notes, {});
  assert.strictEqual(s.settings.theme, "auto");
  assert.strictEqual(s.settings.reminder.time, "08:30");
});
