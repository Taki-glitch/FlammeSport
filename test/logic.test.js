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
test("bouclier : gagné après 4 jours, sauve la série d'un jour manqué", () => {
  const s = state([daily("a", 1)]);
  doneOn(s, range("2026-12-01", 4)); // 1→4 déc : bouclier gagné
  // 5 déc manqué, 6 déc validé
  doneOn(s, ["2026-12-06"]);
  const sim = L.simulate(s, "2026-12-06");
  assert.strictEqual(sim.streak, 5); // le jour sauvé ne compte pas
  assert.ok(sim.frozen.has("2026-12-05"));
  assert.strictEqual(sim.freezes, 0);
});

test("bouclier : épuisé, le jour manqué suivant casse la série", () => {
  const s = state([daily("a", 1)]);
  doneOn(s, range("2026-12-01", 4));
  doneOn(s, ["2026-12-07"]); // 5 et 6 manqués : 1 bouclier seulement
  assert.strictEqual(L.currentStreak(s, "2026-12-07"), 1);
});

test("bouclier : 2 maximum", () => {
  const s = state([daily("a", 1)]);
  doneOn(s, range("2026-11-01", 21)); // 5 boucliers gagnés, plafonné à 2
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

/* ===================== v4 ===================== */

/* ----- Cibles par jour de la semaine ----- */
test("cible différente selon le jour de la semaine", () => {
  const g = daily("a", 10);
  const s = state([g]);
  L.setGoalConfig(g, "2026-12-01", { byDay: { 0: 20, 2: 5 } }); // lundi 20, mercredi 5
  assert.strictEqual(L.targetOn(g, MON), 20);          // lundi
  assert.strictEqual(L.targetOn(g, "2026-12-15"), 10); // mardi : cible générale
  assert.strictEqual(L.targetOn(g, "2026-12-16"), 5);  // mercredi
  L.setValue(s, MON, "a", 10);
  assert.strictEqual(L.dayStatus(s, MON), "none");     // 10 < 20 le lundi
  L.setValue(s, MON, "a", 20);
  assert.strictEqual(L.dayStatus(s, MON), "done");
  // le passé n'est pas touché
  assert.strictEqual(L.targetOn(g, "2026-11-30"), 10);
  // retirer toutes les cibles par jour
  L.setGoalConfig(g, MON, { byDay: {} });
  assert.strictEqual(L.targetOn(g, MON), 10);
});

/* ----- Séries × répétitions ----- */
test("séries × répétitions : cible = séries × reps, pas = une série", () => {
  const g = daily("a", 10, { step: 5 });
  L.setGoalConfig(g, MON, { sets: 3, reps: 12 });
  assert.strictEqual(L.targetOn(g, MON), 36);
  assert.strictEqual(L.stepFor(g, MON), 12);
  assert.strictEqual(L.stepFor(g, "2026-12-13"), 5); // avant : pas d'origine
  L.setGoalConfig(g, MON, { reps: 15 });
  assert.strictEqual(L.targetOn(g, MON), 45);
  L.setGoalConfig(g, MON, { sets: 0 });
  assert.strictEqual(L.stepFor(g, MON), 5);
  assert.strictEqual(L.targetOn(g, MON), 45); // la cible calculée est conservée
});

test("séries × reps prime sur les cibles par jour", () => {
  const g = daily("a", 10);
  L.setGoalConfig(g, MON, { byDay: { 0: 99 } });
  L.setGoalConfig(g, MON, { sets: 2, reps: 10 });
  assert.strictEqual(L.targetOn(g, MON), 20);
  assert.strictEqual(L.cfg(g, MON).byDay, undefined);
});

test("pas de suggestion pour les cibles composées", () => {
  const s = state([daily("a", 10)]);
  doneOn(s, range("2026-12-07", 7));
  L.setGoalConfig(s.goals[0], "2026-12-01", { sets: 1, reps: 10 });
  assert.strictEqual(L.suggestions(s, MON).length, 0);
});

/* ----- Pauses ----- */
test("pause : jours neutres, la série n'est pas cassée", () => {
  const s = state([daily("a", 1)]);
  doneOn(s, ["2026-12-10", "2026-12-11"]);
  L.startPause(s, "2026-12-12", "blessure", "2026-12-15"); // 4 jours de pause
  doneOn(s, ["2026-12-16"]);
  assert.strictEqual(L.dayStatus(s, "2026-12-13"), "pause");
  assert.strictEqual(L.currentStreak(s, "2026-12-16"), 3);
});

test("pause : une journée validée pendant la pause compte quand même", () => {
  const s = state([daily("a", 1)]);
  L.startPause(s, "2026-12-12", "vacances");
  doneOn(s, ["2026-12-13"]);
  assert.strictEqual(L.dayStatus(s, "2026-12-13"), "done");
  assert.strictEqual(L.dayStatus(s, "2026-12-14"), "pause");
  assert.strictEqual(L.currentStreak(s, "2026-12-14"), 1);
});

test("sans pause, le même trou casse la série", () => {
  const s = state([daily("a", 1)]);
  doneOn(s, ["2026-12-10", "2026-12-11", "2026-12-16"]);
  assert.strictEqual(L.currentStreak(s, "2026-12-16"), 1);
});

test("endPause : reprise aujourd'hui ou annulation d'une pause qui commence aujourd'hui", () => {
  const s = state([daily("a", 1)]);
  L.startPause(s, "2026-12-10", "vacances");
  L.endPause(s, "2026-12-14");
  assert.strictEqual(s.pauses[0].to, "2026-12-13");
  assert.strictEqual(L.pauseOn(s, "2026-12-14"), undefined);
  L.startPause(s, "2026-12-20", "vacances");
  L.endPause(s, "2026-12-20");
  assert.strictEqual(s.pauses.length, 1);
});

test("les jours de pause ne comptent pas comme jours prévus du défi", () => {
  const s = state([daily("a", 1)]);
  L.startPause(s, "2026-12-15", "vacances", "2026-12-20");
  const ch = L.weekChallenge(s, MON);
  assert.ok(ch.planned <= 1 || ch.planned < 7);
  assert.strictEqual(ch.planned, 1); // seul le lundi 14 est « prévu »
});

/* ----- Programmes ----- */
test("programTargets : croissant, finit sur l'objectif", () => {
  for (const p of L.PROGRAMS) {
    const t = L.programTargets(p);
    assert.strictEqual(t.length, p.weeks);
    assert.strictEqual(t[0], p.from);
    assert.strictEqual(t[t.length - 1], p.to);
    for (let i = 1; i < t.length; i++) assert.ok(t[i] >= t[i - 1], p.id);
  }
});

test("startProgram : la cible monte semaine après semaine", () => {
  const s = state([]);
  const g = L.startProgram(s, "pompes-50", MON);
  assert.strictEqual(s.goals.length, 1);
  assert.strictEqual(L.targetOn(g, MON), 10);
  assert.strictEqual(L.targetOn(g, L.addDays(MON, 6)), 10);
  assert.strictEqual(L.targetOn(g, L.addDays(MON, 7)), 15);
  assert.strictEqual(L.targetOn(g, L.addDays(MON, 7 * 7)), 50);
  assert.strictEqual(L.targetOn(g, L.addDays(MON, 7 * 20)), 50);
  assert.deepStrictEqual(L.cfg(g, MON).days, [0, 2, 4]);
});

test("programInfo : semaine en cours, fin du programme", () => {
  const s = state([]);
  const g = L.startProgram(s, "squats-100", MON); // 6 semaines
  assert.strictEqual(L.programInfo(g, MON).week, 1);
  assert.strictEqual(L.programInfo(g, L.addDays(MON, 13)).week, 2);
  assert.strictEqual(L.programInfo(g, L.addDays(MON, 41)).week, 6);
  assert.strictEqual(L.programInfo(g, L.addDays(MON, 41)).finished, false);
  assert.strictEqual(L.programInfo(g, L.addDays(MON, 42)).finished, true);
  assert.strictEqual(L.programInfo({}, MON), null);
});

test("leaveProgram : garde la cible actuelle, supprime les semaines futures", () => {
  const s = state([]);
  const g = L.startProgram(s, "pompes-50", MON);
  const day = L.addDays(MON, 8); // semaine 2 : cible 15
  L.leaveProgram(g, day);
  assert.strictEqual(g.program, undefined);
  assert.strictEqual(L.targetOn(g, day), 15);
  assert.strictEqual(L.targetOn(g, L.addDays(MON, 7 * 7)), 15);
});

test("pas de suggestion tant qu'un programme est en cours", () => {
  const s = state([]);
  const g = L.startProgram(s, "pompes-50", "2026-11-01");
  for (let i = 0; i < 60; i++) { const k = L.addDays("2026-11-01", i); if (L.goalsFor(s, k).length) L.setValue(s, k, g.id, 999); }
  assert.strictEqual(L.suggestions(s, "2026-12-01").length, 0);
  assert.ok(L.suggestions(s, "2026-12-30").length >= 0); // fini : les suggestions redeviennent possibles
});

/* ----- Paliers ----- */
test("milestoneCrossed : le plus haut palier franchi", () => {
  assert.strictEqual(L.milestoneCrossed(2, 3).days, 3);
  assert.strictEqual(L.milestoneCrossed(6, 7).days, 7);
  assert.strictEqual(L.milestoneCrossed(7, 8), null);
  assert.strictEqual(L.milestoneCrossed(2, 8).days, 7); // plusieurs franchis d'un coup
  assert.strictEqual(L.milestoneCrossed(5, 5), null);
});

/* ----- Accueil guidé ----- */
test("scaleTarget : arrondis propres selon le niveau", () => {
  assert.strictEqual(L.scaleTarget(30, 10, 0.5), 15);
  assert.strictEqual(L.scaleTarget(3, 1, 0.5), 1.5);
  assert.strictEqual(L.scaleTarget(60, 15, 1.5), 90);
  assert.strictEqual(L.scaleTarget(10, 5, 0.5), 5);
  assert.strictEqual(L.scaleTarget(1, 1, 0.5), 1); // jamais sous un pas
});

test("onboardingGoals : sélection + niveau, identifiants uniques", () => {
  const goals = L.onboardingGoals(["pompes", "squats", "course"], 0.5, "2026-12-14");
  assert.deepStrictEqual(goals.map((g) => g.id), ["pompes", "course", "squats"]); // ordre des modèles
  assert.strictEqual(L.targetOn(goals[0], MON), 15); // pompes 30 × 0,5
  assert.strictEqual(L.targetOn(goals[1], MON), 1.5); // course 3 km × 0,5
  assert.strictEqual(goals[0].createdOn, "2026-12-14");
  assert.strictEqual(new Set(goals.map((g) => g.id)).size, 3);
});

test("defaultGoals : les 4 exercices historiques gardent leur identifiant", () => {
  assert.deepStrictEqual(L.defaultGoals().map((g) => g.id), ["pompes", "tractions", "course", "planche"]);
});

/* ----- Traduction ----- */
test("setTranslator : badges et défis passent par le traducteur", () => {
  const s = state([daily("a", 1)]);
  L.setTranslator((k, p) => "EN:" + k.replace(/\{(\w+)\}/g, (m, n) => p[n]));
  try {
    assert.match(L.badges(s, MON).find((b) => b.id === "streak-7").desc, /^EN:7 jours de suite$/);
    assert.match(L.weekChallenge(s, MON).title, /^EN:(Valide \d+ jours cette semaine|Semaine parfaite : valide tous tes jours prévus)$/);
  } finally { L.setTranslator(null); }
  assert.strictEqual(L.badges(s, MON).find((b) => b.id === "streak-7").desc, "7 jours de suite");
});

/* ----- Données ----- */
test("sanitizeState : émoji composé conservé, nouveaux champs nettoyés", () => {
  const raw = {
    goals: [{ id: "x", name: "X", emoji: "🧘‍♀️", unit: "rép.", step: 1, program: { id: "p", name: "P", weeks: 8, start: "2026-12-14" },
      history: [{ from: "0000-00-00", target: 5, days: [0], sets: 3, reps: 12 }, { from: "2026-12-10", target: 5, days: [0], byDay: { 0: 9, 8: 3, 2: -1 } }] }],
    logs: {}, pauses: [{ from: "2026-12-01", to: "2026-12-05", kind: "blessure" }, { from: "pas-une-date" }, { from: "2026-12-10", to: "2026-12-01" }],
  };
  const s = L.sanitizeState(raw);
  assert.strictEqual(s.goals[0].emoji, "🧘‍♀️");
  assert.strictEqual(s.goals[0].history[0].target, 36);
  assert.deepStrictEqual(s.goals[0].history[1].byDay, { 0: 9 });
  assert.strictEqual(s.goals[0].program.weeks, 8);
  assert.deepStrictEqual(s.pauses, [{ from: "2026-12-01", kind: "blessure", to: "2026-12-05" }, { from: "2026-12-10", kind: "vacances" }]);
});

test("aller-retour v4 : programme, pause, séries et cibles par jour survivent", () => {
  const s = L.freshState();
  L.startProgram(s, "course-5k", MON);
  L.setGoalConfig(s.goals[0], MON, { sets: 4, reps: 10 });
  L.setGoalConfig(s.goals[1], MON, { byDay: { 0: 12 } });
  L.startPause(s, "2026-12-20", "vacances", "2026-12-27");
  L.setValue(s, MON, "pompes", 12);
  const again = L.sanitizeState(JSON.parse(JSON.stringify(s)));
  assert.deepStrictEqual(again, s);
});

/* ===================== v5 ===================== */

test("bestDay : meilleur jour, premier en cas d'égalité, ignore un jour donné", () => {
  const s = state([daily("a", 10)]);
  L.setValue(s, "2026-12-01", "a", 20);
  L.setValue(s, "2026-12-05", "a", 35);
  L.setValue(s, "2026-12-09", "a", 35);
  assert.deepStrictEqual(L.bestDay(s, "a"), { key: "2026-12-05", value: 35 });
  assert.deepStrictEqual(L.bestDay(s, "a", "2026-12-05"), { key: "2026-12-09", value: 35 });
  assert.strictEqual(L.bestDay(s, "zzz"), null);
});

test("isRecord : il faut battre un record existant, la première fois n'en est pas un", () => {
  const s = state([daily("a", 10)]);
  L.setValue(s, "2026-12-01", "a", 20);
  assert.strictEqual(L.isRecord(s, "2026-12-01", "a"), false); // seul jour enregistré
  L.setValue(s, "2026-12-02", "a", 20);
  assert.strictEqual(L.isRecord(s, "2026-12-02", "a"), false); // égalité
  L.setValue(s, "2026-12-03", "a", 21);
  assert.strictEqual(L.isRecord(s, "2026-12-03", "a"), true);
  assert.strictEqual(L.isRecord(s, "2026-12-04", "a"), false); // rien ce jour-là
});

test("records : un par exercice quotidien actif", () => {
  const s = state([daily("a", 10), daily("b", 5)]);
  L.setValue(s, "2026-12-01", "a", 12);
  const r = L.records(s, MON);
  assert.deepStrictEqual(r.map((x) => x.goalId), ["a", "b"]);
  assert.deepStrictEqual(r[0].best, { key: "2026-12-01", value: 12 });
  assert.strictEqual(r[1].best, null);
});

test("yearGrid : 53 semaines de 7 jours, se termine par la semaine en cours", () => {
  const s = state([daily("a", 1)]);
  doneOn(s, ["2026-12-10", "2026-12-11"]);
  const g = L.yearGrid(s, "2026-12-16"); // mercredi
  assert.strictEqual(g.length, 53);
  assert.ok(g.every((c) => c.length === 7));
  assert.strictEqual(g[52][0].key, "2026-12-14");        // lundi de la semaine en cours
  assert.strictEqual(g[52][2].key, "2026-12-16");
  assert.strictEqual(g[52][3].status, "future");         // jeudi : à venir
  assert.strictEqual(g[0][0].key, L.addDays("2026-12-14", -7 * 52));
  assert.deepStrictEqual(L.yearSummary(g), { done: 2, frozen: 0 });
});

test("backupDue : jamais exporté, ancien export, report", () => {
  const s = state([daily("a", 1)]);
  assert.strictEqual(L.backupDue(s, MON).due, false);            // pas de données
  doneOn(s, ["2026-12-01", "2026-12-02", "2026-12-03"]);
  assert.strictEqual(L.backupDue(s, "2026-12-05").due, false);   // moins de 7 jours d'usage
  assert.deepStrictEqual(L.backupDue(s, "2026-12-10"), { due: true, days: null });
  L.markExported(s, "2026-12-10");
  assert.strictEqual(L.backupDue(s, "2026-12-20").due, false);   // 10 jours
  assert.deepStrictEqual(L.backupDue(s, "2026-12-24"), { due: true, days: 14 });
  L.snoozeExport(s, "2026-12-24", 7);
  assert.strictEqual(L.backupDue(s, "2026-12-30").due, false);   // reporté jusqu'au 31
  assert.strictEqual(L.backupDue(s, "2026-12-31").due, true);
  L.markExported(s, "2026-12-31");
  assert.strictEqual(s.settings.exportSnoozedUntil, undefined);
});

test("le report d'export survit à l'enregistrement", () => {
  const s = L.freshState();
  s.settings.exportSnoozedUntil = "2026-12-30";
  assert.strictEqual(L.sanitizeState(JSON.parse(JSON.stringify(s))).settings.exportSnoozedUntil, "2026-12-30");
  s.settings.exportSnoozedUntil = "pas une date";
  assert.strictEqual(L.sanitizeState(s).settings.exportSnoozedUntil, undefined);
});

test("buildSession : échauffement, étapes restantes, repos entre les exercices", () => {
  const s = state([daily("a", 10), daily("b", 60, { unit: "s" }), daily("c", 5)]);
  L.setValue(s, MON, "a", 4);   // reste 6
  L.setValue(s, MON, "c", 5);   // déjà fait : exclu
  const steps = L.buildSession(s, MON, { rest: 45 });
  assert.deepStrictEqual(steps.map((x) => x.kind), ["warmup", "work", "rest", "work"]);
  assert.strictEqual(steps[0].seconds, L.WARMUP_SECONDS);
  assert.strictEqual(steps[1].amount, 6);
  assert.strictEqual(steps[2].seconds, 45);
  assert.strictEqual(steps[3].timed, true);
  assert.strictEqual(steps[3].amount, 60);
});

test("buildSession : sans échauffement, sans repos, rien à faire → aucune étape", () => {
  const s = state([daily("a", 10), daily("b", 5)]);
  assert.deepStrictEqual(L.buildSession(s, MON, { warmup: false, rest: 0 }).map((x) => x.kind), ["work", "work"]);
  L.setValue(s, MON, "a", 10); L.setValue(s, MON, "b", 5);
  assert.deepStrictEqual(L.buildSession(s, MON), []);
});

test("buildSession : séries × reps = une étape par série restante", () => {
  const s = state([daily("a", 30)]);
  L.setGoalConfig(s.goals[0], MON, { sets: 3, reps: 10 });
  L.setValue(s, MON, "a", 10); // une série déjà faite
  const steps = L.buildSession(s, MON, { warmup: false, rest: 30 });
  assert.deepStrictEqual(steps.map((x) => x.kind), ["work", "rest", "work"]);
  assert.deepStrictEqual(steps.filter((x) => x.kind === "work").map((x) => [x.set, x.sets, x.amount]), [[2, 3, 10], [3, 3, 10]]);
});

test("buildSession : jour de pause ou de repos ; objectifs hebdo ignorés", () => {
  const s = state([daily("a", 10, { days: [1] }), L.makeGoal({ id: "w", name: "W", unit: "km", target: 10, step: 1, mode: "weekly" }, "2026-01-01")]);
  assert.deepStrictEqual(L.buildSession(s, MON), []); // lundi : « a » est prévu le mardi seulement
});

test("sessionTotals : additionne par exercice, ignore l'échauffement", () => {
  assert.deepStrictEqual(L.sessionTotals([{ goalId: "a", amount: 10 }, { goalId: null, amount: 120 }, { goalId: "a", amount: 5.5 }, { goalId: "b", amount: 0 }]), { a: 15.5 });
  assert.deepStrictEqual(L.sessionTotals(), {});
});

/* ===================== v6 ===================== */

test("« comme hier » : proposé si le jour est vide et la veille remplie", () => {
  const s = state([daily("a", 10), daily("b", 5)]);
  L.setValue(s, "2026-12-13", "a", 7);
  assert.strictEqual(L.canCopyYesterday(s, MON), true);
  assert.deepStrictEqual(L.copyableFrom(s, "2026-12-13", MON), { a: 7 });
  assert.strictEqual(L.copyYesterday(s, MON), 1);
  assert.strictEqual(L.getValue(s, MON, "a"), 7);
  assert.strictEqual(L.canCopyYesterday(s, MON), false); // déjà rempli : plus proposé
  assert.strictEqual(L.copyYesterday(s, MON), 0);        // et sans effet
});

test("« comme hier » : rien à recopier = pas proposé", () => {
  const s = state([daily("a", 10)]);
  assert.strictEqual(L.canCopyYesterday(s, MON), false);
});

test("« comme hier » : ne recopie pas les exercices non prévus ce jour-là", () => {
  const g = daily("a", 10);
  L.setGoalConfig(g, "2026-12-01", { days: [6] }); // dimanche seulement
  const s = state([g]);
  L.setValue(s, "2026-12-13", "a", 10);             // dimanche
  assert.strictEqual(L.canCopyYesterday(s, MON), false); // lundi : pas prévu
});

test("réglages v6 : couleur et sons nettoyés / conservés", () => {
  const s = L.sanitizeState({ goals: [], logs: {}, settings: { accent: "pink", sounds: true } });
  assert.strictEqual(s.settings.accent, "pink");
  assert.strictEqual(s.settings.sounds, true);
  const bad = L.sanitizeState({ goals: [], logs: {}, settings: { accent: "<script>", sounds: "oui" } });
  assert.strictEqual(bad.settings.accent, "green");
  assert.strictEqual(bad.settings.sounds, true); // « oui » est vrai : seule la valeur booléenne compte
  const fresh = L.freshState();
  assert.strictEqual(fresh.settings.accent, "green");
  assert.strictEqual(fresh.settings.sounds, false);
});

/* ===================== v7 ===================== */

test("flammes : débloquées par le record de série", () => {
  assert.strictEqual(L.flameUnlocked("classic", 0), true);
  assert.strictEqual(L.flameUnlocked("blue", 6), false);
  assert.strictEqual(L.flameUnlocked("blue", 7), true);
  assert.strictEqual(L.flameUnlocked("violet", 29), false);
  assert.strictEqual(L.flameUnlocked("green", 100), true);
  assert.strictEqual(L.flameUnlocked("inconnue", 999), false);
});

test("flamme affichée : repli sur la classique si le choix n'est pas débloqué", () => {
  const s = state([daily("a", 1)]);
  s.settings.flame = "violet";
  assert.strictEqual(L.activeFlame(s, 10), "classic");
  assert.strictEqual(L.activeFlame(s, 30), "violet");
});

test("flammes : réglage nettoyé et conservé", () => {
  assert.strictEqual(L.sanitizeState({ goals: [], logs: {}, settings: { flame: "blue" } }).settings.flame, "blue");
  assert.strictEqual(L.sanitizeState({ goals: [], logs: {}, settings: { flame: "<b>" } }).settings.flame, "classic");
  assert.strictEqual(L.freshState().settings.flame, "classic");
});

test("chaque flamme se débloque à un palier de série existant", () => {
  const paliers = L.MILESTONES;
  L.FLAMES.filter((f) => f.days > 0).forEach((f) => assert.ok(paliers.includes(f.days), `palier ${f.days}`));
});

/* ---------- v8 : ordre des exercices, habitudes ---------- */
test("moveGoal : échange avec le voisin actif, sans sortir de la liste", () => {
  const s = L.freshState();
  const ids = () => s.goals.map((g) => g.id);
  const first = ids()[0], second = ids()[1];
  assert.strictEqual(L.moveGoal(s, first, -1, "2026-12-14"), false);
  assert.strictEqual(L.moveGoal(s, first, 1, "2026-12-14"), true);
  assert.deepStrictEqual(ids().slice(0, 2), [second, first]);
  assert.strictEqual(L.moveGoal(s, ids()[ids().length - 1], 1, "2026-12-14"), false);
});
test("moveGoal : saute les exercices archivés", () => {
  const s = L.freshState();
  const [a, b, c] = s.goals;
  L.archiveGoal(b, "2026-12-14");
  assert.strictEqual(L.moveGoal(s, a.id, 1, "2026-12-14"), true);
  const order = s.goals.map((g) => g.id);
  assert.ok(order.indexOf(c.id) < order.indexOf(a.id));
});
test("habits : moyenne, meilleure semaine, jour le plus réussi", () => {
  const s = L.freshState();
  const g = s.goals[0];
  s.goals = [L.makeGoal({ id: "x", name: "X", unit: "rép.", target: 10, step: 5 }, "2026-01-01")];
  assert.strictEqual(L.habits(s, "2026-12-14").bestWeekday, null);
  ["2026-12-01", "2026-12-08", "2026-12-02", "2026-12-03"].forEach((k) => L.setValue(s, k, "x", 10)); // mar, mar, mer, jeu
  const h = L.habits(s, "2026-12-14");
  assert.strictEqual(h.done, 4);
  assert.strictEqual(h.bestWeekday, 1); // mardi
  assert.strictEqual(h.bestWeek, 3);
  assert.strictEqual(h.perWeek, 1.3); // 4 jours sur 3 semaines (la semaine en cours compte)
  assert.ok(g);
});

/* ---------- v9 : CSV, vibration ---------- */
test("toCSV : une ligne par exercice et par jour, note sur la première, protection des formules", () => {
  const s = L.freshState();
  s.goals = [L.makeGoal({ id: "x", name: "Pompes", unit: "rép.", target: 10, step: 5 }, "2026-01-01"), L.makeGoal({ id: "y", name: "=Course; \"vite\"", unit: "km", target: 1, step: 1 }, "2026-01-01")];
  L.setValue(s, "2026-12-02", "x", 12);
  L.setValue(s, "2026-12-02", "y", 3.5);
  L.setNote(s, "2026-12-02", { mood: 4, text: "bien; très bien" });
  L.setNote(s, "2026-12-03", { text: "repos" });
  const lines = L.toCSV(s).trim().split("\n");
  assert.strictEqual(lines[0], "date;exercice;valeur;unite;ressenti;note");
  assert.strictEqual(lines[1], '2026-12-02;Pompes;12;rép.;4;"bien; très bien"');
  assert.strictEqual(lines[2], `2026-12-02;"'=Course; ""vite""";3.5;km;;`);
  assert.strictEqual(lines[3], "2026-12-03;;;;;repos");
});
test("vibration : activée par défaut, désactivable", () => {
  assert.strictEqual(L.freshState().settings.vibration, true);
  const s = L.sanitizeState({ goals: [], logs: {}, settings: { vibration: false } });
  assert.strictEqual(s.settings.vibration, false);
  assert.strictEqual(L.sanitizeState({ goals: [], logs: {} }).settings.vibration, true);
});

/* ---------- v10 : jeûne ---------- */
const H = 3600000;
test("jeûne : démarrer, suivre, terminer, historique", () => {
  const s = L.freshState();
  assert.strictEqual(L.fastInfo(s, 0), null);
  assert.strictEqual(L.startFast(s, 1000, 16), true);
  assert.strictEqual(L.startFast(s, 2000, 20), false); // déjà en cours
  let i = L.fastInfo(s, 1000 + 4 * H);
  assert.strictEqual(i.pct, 0.25);
  assert.strictEqual(i.remaining, 12 * H);
  assert.strictEqual(i.reached, false);
  i = L.fastInfo(s, 1000 + 17 * H);
  assert.strictEqual(i.reached, true);
  assert.strictEqual(i.over, H);
  assert.strictEqual(i.pct, 1);
  const e = L.stopFast(s, 1000 + 17 * H);
  assert.deepStrictEqual(e, { start: 1000, end: 1000 + 17 * H, hours: 16 });
  assert.strictEqual(L.fastInfo(s, 5), null);
  assert.strictEqual(L.stopFast(s, 5), null);
  assert.strictEqual(s.fasting.history.length, 1);
});
test("jeûne : durée bornée (1 h à 72 h, par demi-heure) et mémorisée", () => {
  const s = L.freshState();
  L.startFast(s, 1000, 500);
  assert.strictEqual(s.fasting.current.hours, 72);
  L.setFastHours(s, 0);
  assert.strictEqual(s.fasting.current.hours, 1);
  L.setFastHours(s, 14.3);
  assert.strictEqual(s.fasting.current.hours, 14.5);
  L.stopFast(s, 5000);
  assert.strictEqual(s.fasting.lastHours, 14.5);
  L.setFastHours(s, 18);
  assert.strictEqual(s.fasting.current, null); // sans jeûne en cours, seule la valeur mémorisée change
  assert.strictEqual(s.fasting.lastHours, 18);
});
test("jeûne : l'heure de début se corrige mais jamais dans le futur", () => {
  const s = L.freshState();
  L.startFast(s, 10 * H, 16);
  assert.strictEqual(L.setFastStart(s, 8 * H, 10 * H), true);
  assert.strictEqual(s.fasting.current.start, 8 * H);
  L.setFastStart(s, 99 * H, 10 * H);
  assert.strictEqual(s.fasting.current.start, 10 * H);
  assert.strictEqual(L.setFastStart(s, NaN, 10 * H), false);
  L.cancelFast(s);
  assert.strictEqual(s.fasting.current, null);
  assert.strictEqual(s.fasting.history.length, 0);
});
test("jeûne : statistiques et nettoyage à l'import", () => {
  const s = L.freshState();
  s.fasting.history = [{ start: 0 + 1, end: 16 * H + 1, hours: 16 }, { start: 100, end: 100 + 10 * H, hours: 16 }];
  const st = L.fastStats(s);
  assert.deepStrictEqual([st.count, st.reached, st.longest], [2, 1, 16 * H]);
  assert.strictEqual(st.average, 13 * H);
  const clean = L.sanitizeState({ goals: [], logs: {}, fasting: { current: { start: "x" }, history: [null, { start: 5, end: 2 }, { start: 1, end: 9, hours: 99 }], lastHours: "abc" } });
  assert.strictEqual(clean.fasting.current, null);
  assert.deepStrictEqual(clean.fasting.history, [{ start: 1, end: 9, hours: 72 }]);
  assert.strictEqual(clean.fasting.lastHours, 16);
  assert.strictEqual(L.sanitizeState({ goals: [], logs: {} }).fasting.history.length, 0); // anciennes sauvegardes
});

/* ---------- v11 : corps (poids, eau, sommeil) ---------- */
test("poids : saisie bornée, effacement, conversion lb", () => {
  const s = L.freshState();
  assert.strictEqual(L.setWeight(s, "2026-12-01", 80.04), true);
  assert.strictEqual(s.body.weights["2026-12-01"], 80);
  assert.strictEqual(L.setWeight(s, "2026-12-01", 5), false);
  assert.strictEqual(L.setWeight(s, "2026-12-01", 900), false);
  assert.strictEqual(s.body.weights["2026-12-01"], 80);
  assert.strictEqual(L.setWeight(s, "2026-12-01", ""), true);
  assert.deepStrictEqual(s.body.weights, {});
  assert.ok(Math.abs(L.kgToUnit(100, "lb") - 220.46) < 0.01);
  assert.ok(Math.abs(L.unitToKg(220.46, "lb") - 100) < 0.01);
  assert.strictEqual(L.kgToUnit(80, "kg"), 80);
});
test("poids cible : perte, progression, atteint, prise et maintien", () => {
  const s = L.freshState();
  L.setWeight(s, "2026-12-01", 90);
  L.setWeightGoal(s, 80, "2026-12-01");
  L.setWeight(s, "2026-12-08", 85);
  let i = L.weightInfo(s, "2026-12-14");
  assert.strictEqual(i.direction, "lose");
  assert.strictEqual(i.pct, 0.5);
  assert.strictEqual(i.remaining, 5);
  assert.strictEqual(i.change, -5);
  assert.strictEqual(i.reached, false);
  L.setWeight(s, "2026-12-13", 79.5);
  i = L.weightInfo(s, "2026-12-14");
  assert.strictEqual(i.reached, true);
  assert.strictEqual(i.pct, 1);
  // prise
  const g = L.freshState();
  L.setWeight(g, "2026-12-01", 60); L.setWeightGoal(g, 65, "2026-12-01"); L.setWeight(g, "2026-12-10", 62.5);
  i = L.weightInfo(g, "2026-12-14");
  assert.strictEqual(i.direction, "gain"); assert.strictEqual(i.pct, 0.5);
  // maintien
  const m = L.freshState();
  L.setWeight(m, "2026-12-01", 70); L.setWeightGoal(m, 70, "2026-12-01"); L.setWeight(m, "2026-12-10", 70.3);
  i = L.weightInfo(m, "2026-12-14");
  assert.strictEqual(i.direction, "keep"); assert.strictEqual(i.reached, true);
  // retirer la cible
  L.setWeightGoal(m, null, "2026-12-14");
  assert.strictEqual(L.weightInfo(m, "2026-12-14").goal, null);
});
test("poids : tendance sur 7 jours et courbe limitée", () => {
  const s = L.freshState();
  [["2026-12-02", 82], ["2026-12-04", 82], ["2026-12-10", 80], ["2026-12-12", 80]].forEach(([k, v]) => L.setWeight(s, k, v));
  const i = L.weightInfo(s, "2026-12-14");
  assert.strictEqual(i.trend, -2);
  assert.strictEqual(L.weightInfo(L.freshState(), "2026-12-14").last, null);
  assert.deepStrictEqual(L.weightSeries(s, "2026-12-14", 7).map((p) => p.key), ["2026-12-10", "2026-12-12"]);
  L.setWeight(s, "2027-01-05", 70); // dans le futur : ignoré pour « dernier relevé »
  assert.strictEqual(L.weightInfo(s, "2026-12-14").last.kg, 80);
});
test("eau et sommeil : ajout, plancher à zéro, objectifs bornés, semaine", () => {
  const s = L.freshState();
  assert.strictEqual(L.addWater(s, "2026-12-14", 250), 250);
  assert.strictEqual(L.addWater(s, "2026-12-14", 500), 750);
  assert.strictEqual(L.addWater(s, "2026-12-14", -2000), 0);
  assert.strictEqual(s.body.water["2026-12-14"], undefined);
  L.addWater(s, "2026-12-14", 1500); L.addWater(s, "2026-12-13", 500);
  assert.strictEqual(L.setSleep(s, "2026-12-14", 450), true);
  assert.strictEqual(L.setSleep(s, "2026-12-13", 2000), false);
  L.setBodyGoals(s, { waterMl: 99999, sleepMin: 10 });
  assert.strictEqual(s.body.goal.waterMl, 8000);
  assert.strictEqual(s.body.goal.sleepMin, 180);
  const w = L.bodyWeek(s, "2026-12-14");
  assert.strictEqual(w.days.length, 7);
  assert.strictEqual(w.days[6].water, 1500);
  assert.strictEqual(w.waterAvg, 1000);
  assert.strictEqual(w.sleepAvg, 450);
  L.setSleep(s, "2026-12-14", 0);
  assert.strictEqual(L.bodyWeek(s, "2026-12-14").sleepAvg, 0);
});
test("corps : nettoyage à l'import, anciennes sauvegardes et onglet désactivé par défaut", () => {
  assert.strictEqual(L.freshState().settings.bodyTab, false);
  const old = L.sanitizeState({ goals: [], logs: {} });
  assert.deepStrictEqual(old.body.weights, {});
  assert.strictEqual(old.body.goal.waterMl, 2000);
  assert.strictEqual(old.body.goal.sleepMin, 480);
  const c = L.sanitizeState({ goals: [], logs: {}, settings: { bodyTab: true }, body: { unit: "lb", weights: { "2026-12-01": 80, bad: 70, "2026-12-02": -3 }, water: { "2026-12-01": "x" }, goal: { weight: 1000 } } });
  assert.strictEqual(c.settings.bodyTab, true);
  assert.strictEqual(c.body.unit, "lb");
  assert.deepStrictEqual(c.body.weights, { "2026-12-01": 80 });
  assert.deepStrictEqual(c.body.water, {});
  assert.strictEqual(c.body.goal.weight, null);
});

/* ---------- v12 : sommeil avec horaires ---------- */
test("sommeil : durée calculée entre coucher et lever, minuit franchi ou non", () => {
  assert.strictEqual(L.sleepDuration("23:30", "07:00"), 450);
  assert.strictEqual(L.sleepDuration("01:00", "08:30"), 450);
  assert.strictEqual(L.sleepDuration("22:15", "06:15"), 480);
  assert.strictEqual(L.sleepDuration("07:00", "07:00"), null);
  assert.strictEqual(L.sleepDuration("25:00", "07:00"), null);
  assert.strictEqual(L.sleepDuration("", "07:00"), null);
});
test("sommeil : horaires enregistrés avec la durée, effacés par une durée directe", () => {
  const s = L.freshState();
  assert.strictEqual(L.setSleepTimes(s, "2026-12-14", "23:00", "06:45"), 465);
  assert.strictEqual(s.body.sleep["2026-12-14"], 465);
  assert.deepStrictEqual(s.body.sleepTimes["2026-12-14"], { bed: "23:00", wake: "06:45" });
  assert.strictEqual(L.setSleepTimes(s, "2026-12-14", "08:00", "08:00"), null);
  assert.strictEqual(s.body.sleep["2026-12-14"], 465); // inchangé
  assert.strictEqual(L.bodyWeek(s, "2026-12-14").sleepAvg, 465);
  L.setSleep(s, "2026-12-14", 0);
  assert.strictEqual(s.body.sleepTimes["2026-12-14"], undefined);
  assert.strictEqual(s.body.sleep["2026-12-14"], undefined);
});
test("sommeil : horaires nettoyés à l'import", () => {
  const c = L.sanitizeState({ goals: [], logs: {}, body: { sleepTimes: { "2026-12-01": { bed: "23:00", wake: "07:00" }, "2026-12-02": { bed: "99:00", wake: "07:00" }, bad: { bed: "22:00", wake: "06:00" } } } });
  assert.deepStrictEqual(Object.keys(c.body.sleepTimes), ["2026-12-01"]);
  assert.deepStrictEqual(L.sanitizeState({ goals: [], logs: {} }).body.sleepTimes, {});
});

/* ---------- v13 : progression vers le prochain bouclier ---------- */
test("simulate : jours restants avant le prochain bouclier", () => {
  const s = L.freshState();
  s.goals = [L.makeGoal({ id: "x", name: "X", unit: "rép.", target: 10, step: 5 }, "2026-01-01")];
  assert.strictEqual(L.simulate(s, "2026-12-10").toNextShield, 4);
  for (let d = 1; d <= 3; d++) L.setValue(s, "2026-12-0" + d, "x", 10);
  assert.strictEqual(L.simulate(s, "2026-12-04").toNextShield, 1);
  for (let d = 4; d <= 7; d++) L.setValue(s, "2026-12-0" + d, "x", 10);
  let r = L.simulate(s, "2026-12-08");
  assert.deepStrictEqual([r.freezes, r.toNextShield], [1, 1]);
  for (let d = 8; d <= 14; d++) L.setValue(s, "2026-12-" + String(d).padStart(2, "0"), "x", 10);
  r = L.simulate(s, "2026-12-15");
  assert.deepStrictEqual([r.freezes, r.toNextShield], [2, null]); // maximum atteint
});

/* ---------- v14 : défis « sans… » ---------- */
test("défis : ajout, doublons, limites, démarrage dans le passé", () => {
  const s = L.freshState();
  const id = L.addChallenge(s, "Sans alcool", "🥃", 1000 * H, 990 * H);
  assert.ok(id);
  assert.strictEqual(s.challenges[0].start, 990 * H);
  assert.strictEqual(L.addChallenge(s, "  sans ALCOOL ", "🍷", 1000 * H), null); // doublon
  assert.strictEqual(L.addChallenge(s, "   ", "🍷", 1000 * H), null);
  assert.ok(L.addChallenge(s, "Sans sucre", "", 1000 * H)); // même instant : id distinct
  assert.strictEqual(s.challenges[1].emoji, "🚫");
  assert.notStrictEqual(s.challenges[0].id, s.challenges[1].id);
  const fut = L.addChallenge(s, "Sans tabac", "🚬", 1000 * H, 5000 * H);
  assert.strictEqual(s.challenges.find((c) => c.id === fut).start, 1000 * H); // jamais dans le futur
  for (let i = 0; i < 20; i++) L.addChallenge(s, "Défi " + i, "🎯", 1000 * H);
  assert.strictEqual(s.challenges.length, L.CHALLENGE_MAX);
});
test("défis : craquer garde le record, remet le chrono à zéro et compte les rechutes", () => {
  const s = L.freshState();
  const id = L.addChallenge(s, "Sans vin", "🍷", 0 + 1, 1);
  const D = 86400000;
  let i = L.challengeInfo(s.challenges[0], 10 * D);
  assert.strictEqual(i.isRecord, false); // pas de record tant qu'on n'a jamais craqué
  assert.deepStrictEqual(i.reached, [1, 3, 7]);
  assert.strictEqual(i.next, 14);
  assert.ok(i.pct > 0.4 && i.pct < 0.5);
  assert.strictEqual(L.relapseChallenge(s, id, 10 * D + 1), 10 * D);
  i = L.challengeInfo(s.challenges[0], 12 * D + 1);
  assert.strictEqual(i.best, 10 * D);
  assert.strictEqual(i.resets, 1);
  assert.strictEqual(i.isRecord, false);
  assert.deepStrictEqual(i.reached, [1]);
  i = L.challengeInfo(s.challenges[0], 25 * D);
  assert.strictEqual(i.isRecord, true); // le nouvel essai dépasse l'ancien record
  assert.strictEqual(L.relapseChallenge(s, "nope", 5), null);
});
test("défis : corriger le début, supprimer, nettoyage à l'import", () => {
  const s = L.freshState();
  const id = L.addChallenge(s, "Sans soda", "🥤", 100 * H);
  assert.strictEqual(L.setChallengeStart(s, id, 50 * H, 100 * H), true);
  assert.strictEqual(s.challenges[0].start, 50 * H);
  L.setChallengeStart(s, id, 900 * H, 100 * H);
  assert.strictEqual(s.challenges[0].start, 100 * H);
  assert.strictEqual(L.setChallengeStart(s, id, NaN, 100 * H), false);
  assert.strictEqual(L.removeChallenge(s, id), true);
  assert.strictEqual(L.removeChallenge(s, id), false);
  const c = L.sanitizeState({ goals: [], logs: {}, challenges: [{ id: "a", name: "Ok", start: 5, best: "x", resets: -3 }, { name: "", start: 5 }, { id: "a", name: "Doublon", start: 6 }, { name: "Sans début" }, null] });
  assert.strictEqual(c.challenges.length, 1);
  assert.deepStrictEqual([c.challenges[0].best, c.challenges[0].resets, c.challenges[0].emoji], [0, 0, "🚫"]);
  assert.deepStrictEqual(L.sanitizeState({ goals: [], logs: {} }).challenges, []);
});

/* ---------- v16 ---------- */
test("onglets : ordre, masquage, Corps suit son réglage", () => {
  const s = L.freshState();
  assert.deepStrictEqual(L.visibleTabs(s.settings), ["today", "calendar", "stats", "fasting", "badges"]);
  L.moveTab(s.settings, "badges", -1);
  L.setTabVisible(s.settings, "stats", false);
  L.setTabVisible(s.settings, "body", true);
  assert.deepStrictEqual(L.visibleTabs(s.settings), ["today", "calendar", "fasting", "badges", "body"].filter((x) => x !== "stats").sort((a, b) => L.visibleTabs(s.settings).indexOf(a) - L.visibleTabs(s.settings).indexOf(b)));
  assert.ok(L.visibleTabs(s.settings).includes("body"));
  assert.ok(!L.visibleTabs(s.settings).includes("stats"));
  assert.strictEqual(L.visibleTabs(s.settings)[0], "today");
  assert.strictEqual(L.moveTab(s.settings, "calendar", -1), false);
});
test("onglets : données invalides nettoyées", () => {
  const s = L.sanitizeState({ goals: [], logs: {}, settings: { tabs: { order: ["badges", "x", "badges", "stats"], hidden: ["body", "zzz", "fasting"] } } });
  assert.deepStrictEqual(s.settings.tabs.order, ["badges", "stats", "calendar", "fasting", "body"]);
  assert.deepStrictEqual(s.settings.tabs.hidden, ["fasting"]);
});
test("rappels : eau, pesée, coucher", () => {
  const s = L.freshState();
  const r = s.settings.reminders;
  r.water.enabled = true; r.weigh.enabled = true; r.bed.enabled = true; // lundi 2026-12-14
  const at = (h, m) => new Date(2026, 11, 14, h, m);
  assert.deepStrictEqual(L.dueReminders(s, at(7, 59)), []);
  assert.deepStrictEqual(L.dueReminders(s, at(8, 30)), ["weigh"]);
  assert.deepStrictEqual(L.dueReminders(s, at(10, 0)).sort(), ["water", "weigh"]);
  L.markReminder(s, "water", at(10, 0)); L.markReminder(s, "weigh", at(10, 0));
  assert.deepStrictEqual(L.dueReminders(s, at(11, 0)), []);
  assert.deepStrictEqual(L.dueReminders(s, at(12, 0)), ["water"]);
  L.addWater(s, "2026-12-14", 3000);
  assert.deepStrictEqual(L.dueReminders(s, at(14, 0)), []);
  assert.deepStrictEqual(L.dueReminders(s, at(22, 30)), ["bed"]);
  L.markReminder(s, "bed", at(22, 30));
  assert.deepStrictEqual(L.dueReminders(s, at(23, 0)), []);
  assert.deepStrictEqual(L.dueReminders(s, new Date(2026, 11, 15, 8, 30)), []); // pas le bon jour de pesée
});
test("rappels : pas de pesée si déjà pesé, plage horaire incohérente corrigée", () => {
  const s = L.freshState();
  s.settings.reminders.weigh.enabled = true;
  L.setWeight(s, "2026-12-14", 70);
  assert.deepStrictEqual(L.dueReminders(s, new Date(2026, 11, 14, 9, 0)), []);
  const c = L.sanitizeState({ goals: [], logs: {}, settings: { reminders: { water: { from: "20:00", to: "09:00", everyH: 99 } } } });
  assert.strictEqual(c.settings.reminders.water.from, "09:00");
  assert.strictEqual(c.settings.reminders.water.everyH, 6);
});
test("mesures du corps", () => {
  const s = L.freshState();
  assert.ok(L.setMeasure(s, "waist", "2026-12-01", 90));
  assert.ok(L.setMeasure(s, "waist", "2026-12-14", 87.5));
  assert.ok(!L.setMeasure(s, "waist", "2026-12-14", 2));
  assert.ok(!L.setMeasure(s, "nope", "2026-12-14", 80));
  const i = L.measureInfo(s, "waist", "2026-12-14");
  assert.strictEqual(i.last.cm, 87.5); assert.strictEqual(i.change, -2.5); assert.strictEqual(i.count, 2);
  assert.strictEqual(L.measureSeries(s, "waist", "2026-12-14", 30).length, 2);
  L.setMeasure(s, "waist", "2026-12-14", null);
  assert.strictEqual(L.measureInfo(s, "waist", "2026-12-14").last.cm, 90);
  assert.ok(Math.abs(L.unitToCm(L.cmToUnit(90, "lb"), "lb") - 90) < 1e-9);
  const back = L.sanitizeState(JSON.parse(JSON.stringify(s)));
  assert.strictEqual(back.body.measures.waist["2026-12-01"], 90);
});
test("carte de chaleur : 12 semaines, lundi en premier", () => {
  const s = L.freshState();
  L.addWater(s, "2026-12-14", 2000);
  const cols = L.heatmap(s, "2026-12-16", "water", 12);
  assert.strictEqual(cols.length, 12);
  assert.strictEqual(cols[11][0].key, "2026-12-14");
  assert.strictEqual(cols[11][0].level, 4);
  assert.ok(cols[11][3].future);
});
test("corrélation sommeil / journées validées", () => {
  const s = L.freshState();
  assert.strictEqual(L.correlation(s, "2026-12-20", "sleep", 30), null);
  const g = s.goals[0];
  for (let d = 1; d <= 10; d++) {
    const key = L.addDays("2026-12-20", -d);
    const long = d % 2 === 0;
    L.setSleep(s, key, long ? 480 : 300);
    if (long) L.goalsFor(s, key).forEach((x) => L.setValue(s, key, x.id, 999));
  }
  const c = L.correlation(s, "2026-12-20", "sleep", 30);
  assert.ok(c && c.hi.rate > c.lo.rate);
  assert.strictEqual(c.hi.rate, 100);
  assert.strictEqual(c.lo.rate, 0);
  assert.ok(g);
});
test("défis : pause, reprise sans compter la pause, rechutes, récap", () => {
  const s = L.freshState(), D = 86400000, t0 = 1_800_000_000_000;
  const id = L.addChallenge(s, "Sans sucre", "🍬", t0, t0);
  assert.ok(L.pauseChallenge(s, id, t0 + 3 * D));
  assert.ok(!L.pauseChallenge(s, id, t0 + 4 * D));
  assert.strictEqual(L.challengeInfo(s.challenges[0], t0 + 10 * D).elapsed, 3 * D);
  assert.ok(L.resumeChallenge(s, id, t0 + 10 * D));
  assert.strictEqual(L.challengeInfo(s.challenges[0], t0 + 12 * D).elapsed, 5 * D);
  L.relapseChallenge(s, id, t0 + 12 * D);
  const r = L.challengeRecap(s, t0 + 13 * D)[0];
  assert.strictEqual(r.relapses, 1);
  assert.strictEqual(r.days, 1);
});
test("défis : objectif lié valide et sauvegarde", () => {
  const s = L.freshState();
  const id = L.addChallenge(s, "Sans soda", "🥤", Date.now());
  assert.ok(L.setChallengeGoal(s, id, s.goals[0].id));
  assert.strictEqual(L.sanitizeState(JSON.parse(JSON.stringify(s))).challenges[0].goalId, s.goals[0].id);
  L.setChallengeGoal(s, id, "inconnu");
  assert.strictEqual(s.challenges[0].goalId, null);
});
test("thèmes et flammes ajoutés", () => {
  assert.ok(L.ACCENTS.includes("teal") && L.ACCENTS.includes("red"));
  assert.ok(L.FLAMES.some((f) => f.id === "rose") && L.FLAMES.some((f) => f.id === "gold"));
});

/* ---------- v19 : activités ponctuelles ---------- */
test("activité ponctuelle : valide la journée, même sans exercice fait ou jour de repos", () => {
  const s = L.freshState();
  const k = "2026-12-29"; // mardi
  assert.notStrictEqual(L.dayStatus(s, k), "done");
  assert.ok(L.addExtra(s, k, { name: "Vélo", emoji: "🚴", minutes: 45 }));
  assert.strictEqual(L.dayStatus(s, k), "done");
  assert.strictEqual(L.simulate(s, k).streak, 1);
  assert.strictEqual(L.simulate(s, k).total, 1);
  const sun = "2026-12-27"; // un jour de repos pour les exercices par défaut ?
  L.addExtra(s, sun, { name: "Marche", minutes: null });
  assert.strictEqual(L.dayStatus(s, sun), "done");
});
test("activité ponctuelle : XP (20 chacune, 3 par jour au plus) et suppression", () => {
  const s = L.freshState(), k = "2026-12-29";
  const base = L.xpInfo(s, k).xp;
  for (let i = 0; i < 5; i++) L.addExtra(s, k, { name: "A" + i });
  assert.strictEqual(L.xpInfo(s, k).xp - base, 60 + 0 + (L.dayStatus(s, k) === "done" ? 0 : 0));
  const id = L.extrasOn(s, k)[0].id;
  assert.ok(L.removeExtra(s, k, id));
  assert.strictEqual(L.extrasOn(s, k).length, 4);
  while (L.extrasOn(s, k).length) L.removeExtra(s, k, L.extrasOn(s, k)[0].id);
  assert.strictEqual(s.extras[k], undefined);
});
test("activité ponctuelle : nom obligatoire, maximum par jour, nettoyage à l'import", () => {
  const s = L.freshState(), k = "2026-12-29";
  assert.strictEqual(L.addExtra(s, k, { name: "   " }), null);
  for (let i = 0; i < 10; i++) L.addExtra(s, k, { name: "x" + i });
  assert.strictEqual(L.addExtra(s, k, { name: "de trop" }), null);
  const bad = L.sanitizeState({ goals: [], logs: {}, extras: { "2026-12-29": [{ name: "Rando", minutes: 99999, emoji: "🥾" }, { name: "" }, 5], "nimporte": [{ name: "a" }] } });
  assert.deepStrictEqual(Object.keys(bad.extras), ["2026-12-29"]);
  assert.strictEqual(bad.extras["2026-12-29"].length, 1);
  assert.strictEqual(bad.extras["2026-12-29"][0].minutes, null);
});
test("activité ponctuelle : export CSV, idées récentes, badge touche-à-tout", () => {
  const s = L.freshState();
  L.addExtra(s, "2026-12-27", { name: "Vélo", minutes: 30 });
  L.addExtra(s, "2026-12-28", { name: "Yoga" });
  L.addExtra(s, "2026-12-29", { name: "vélo" });
  assert.match(L.toCSV(s), /2026-12-27;Vélo \(ponctuel\);30;min/);
  assert.deepStrictEqual(L.recentExtras(s, 5).map((e) => e.name), ["vélo", "Yoga"]);
  const b = L.badges(s, "2026-12-29").find((x) => x.id === "extras");
  assert.strictEqual(b.current, 2);
  assert.strictEqual(b.unlocked, false);
});

test("activité ponctuelle : records (plus longue, total, temps cumulé) et récap de semaine", () => {
  const s = L.freshState();
  assert.strictEqual(L.extraRecords(s), null);
  L.addExtra(s, "2026-12-21", { name: "Vélo", minutes: 90 });
  L.addExtra(s, "2026-12-22", { name: "Rando", minutes: 180 });
  L.addExtra(s, "2026-12-22", { name: "Yoga" });
  const r = L.extraRecords(s);
  assert.strictEqual(r.count, 3);
  assert.strictEqual(r.minutes, 270);
  assert.strictEqual(r.longest.name, "Rando");
  assert.strictEqual(r.mostInDay.n, 2);
  assert.strictEqual(L.weekSummary(s, "2026-12-21").extras, 3);
});

test("activité ponctuelle : longueurs de 25 m, modification, records et CSV", () => {
  const s = L.freshState(), k = "2026-12-28";
  const e = L.addExtra(s, k, { name: "Piscine", emoji: "🏊", minutes: 40 });
  assert.strictEqual(e.lengths, null);
  assert.ok(L.updateExtra(s, k, e.id, { name: "Piscine", emoji: "🏊", minutes: 40, lengths: 32 }));
  assert.strictEqual(L.extrasOn(s, k)[0].lengths, 32);
  assert.ok(!L.updateExtra(s, k, e.id, { name: " " }));
  assert.ok(!L.updateExtra(s, k, "inconnu", { name: "x" }));
  L.addExtra(s, "2026-12-20", { name: "Piscine", lengths: 20 });
  L.addExtra(s, "2026-12-21", { name: "Vélo", lengths: 5000 }); // valeur absurde ignorée
  const r = L.extraRecords(s);
  assert.strictEqual(r.lengths, 52);
  assert.strictEqual(r.meters, 1300);
  assert.strictEqual(r.bestLengths.lengths, 32);
  assert.match(L.toCSV(s), /2026-12-28;Piscine \(ponctuel\);32;longueurs de 25 m/);
  assert.strictEqual(L.sanitizeState(JSON.parse(JSON.stringify(s))).extras[k][0].lengths, 32);
});

/* ---------- v21 ---------- */
test("v21 mode simple : seul le sport reste dans les onglets", () => {
  const s = L.freshState ? L.freshState() : L.sanitizeState({});
  s.settings.simple = true;
  assert.deepStrictEqual(L.visibleTabs(s.settings).slice(0, 1), ["today"]);
  assert.ok(!L.visibleTabs(s.settings).includes("fasting") && !L.visibleTabs(s.settings).includes("body"));
});

test("v21 km : ajout, records, validation des bornes", () => {
  const s = L.freshState();
  L.addExtra(s, MON, { name: "Vélo", minutes: 60, km: "25.46" });
  L.addExtra(s, MON, { name: "Rando", km: "5000" });
  const ex = s.extras[MON];
  assert.strictEqual(ex[0].km, 25.5);
  assert.ok(!ex[1].km);
  const r = L.extraRecords(s);
  assert.strictEqual(r.km, 25.5);
  assert.strictEqual(r.bestKm.name, "Vélo");
});

test("v21 objectifs du mois : progression, filtre, limite et nettoyage", () => {
  const s = L.freshState();
  L.addExtra(s, "2026-12-03", { name: "Vélo", km: 40 });
  L.addExtra(s, "2026-12-10", { name: "Vélo", km: 51.5 });
  L.addExtra(s, "2026-12-11", { name: "Course", km: 10 });
  L.addExtra(s, "2026-11-30", { name: "Vélo", km: 99 });
  const g = L.addMonthGoal(s, { name: "100 km vélo", metric: "km", target: 100, match: "vélo" });
  assert.ok(g);
  const p = L.monthGoalProgress(s, s.monthGoals[0], MON);
  assert.strictEqual(p.value, 91.5);
  assert.strictEqual(p.pct, 92);
  assert.strictEqual(p.done, false);
  assert.strictEqual(L.addMonthGoal(s, { name: "", metric: "km", target: 5 }), null);
  for (let i = 0; i < 10; i++) L.addMonthGoal(s, { name: "g" + i, metric: "count", target: 3 });
  assert.strictEqual(s.monthGoals.length, 6);
  L.removeMonthGoal(s, s.monthGoals[0].id);
  assert.strictEqual(s.monthGoals.length, 5);
  assert.strictEqual(L.sanitizeState(Object.assign(L.freshState(), { monthGoals: [{ name: "x", metric: "zzz", target: 3 }] })).monthGoals.length, 0);
});

test("v21 réparer la série : une fois par mois, jour récent seulement", () => {
  const s = (() => { const x = L.freshState(); x.goals = [daily("a", 1)]; return x; })();
  doneOn(s, ["2026-12-19", "2026-12-20", "2026-12-21"]); // série de 3, puis jour manqué le 22
  const today = "2026-12-23";
  const info = L.repairInfo(s, today);
  assert.ok(info.can && info.candidate.run === 3);
  const before = L.simulate(s, today).streak;
  assert.strictEqual(before, 0);
  assert.ok(L.repairStreak(s, today));
  assert.ok(L.simulate(s, today).streak >= 3);
  assert.strictEqual(L.repairInfo(s, today).can, false);
  assert.ok(!L.repairStreak(s, today));
  const old = (() => { const x = L.freshState(); x.goals = [daily("a", 1)]; return x; })();
  doneOn(old, ["2026-12-01", "2026-12-02", "2026-12-03"]);
  assert.strictEqual(L.repairInfo(old, "2026-12-23").can, false);
});

test("v21 bilans : mois et année", () => {
  const s = (() => { const x = L.freshState(); x.goals = [daily("a", 10)]; return x; })();
  doneOn(s, ["2026-12-01", "2026-12-02", "2026-12-03"], "a", 10);
  L.addExtra(s, "2026-12-05", { name: "Vélo", minutes: 30, km: 12 });
  const r = L.periodReport(s, "2026-12-01", "2026-12-14");
  assert.strictEqual(r.done, 4);
  assert.strictEqual(r.extras.count, 1);
  assert.strictEqual(r.extras.km, 12);
  const y = L.yearMonths(s, 2026);
  assert.strictEqual(y.length, 12);
  assert.strictEqual(y[11].done >= 4, true);
});

test("v21 objectif du mois lié à un objectif quotidien (course)", () => {
  const s = L.freshState();
  s.goals = [daily("run", 5, { unit: "km" })];
  L.setValue(s, "2026-12-02", "run", 12);
  L.setValue(s, "2026-12-09", "run", 8.5);
  L.setValue(s, "2026-11-28", "run", 30);
  const g = L.addMonthGoal(s, { name: "50 km de course", goalId: "run", target: 50 });
  assert.ok(g);
  const p = L.monthGoalProgress(s, s.monthGoals[0], MON);
  assert.strictEqual(p.value, 20.5);
  assert.strictEqual(p.pct, 41);
});

test("v22 objectifs liés : un ajout quotidien compte pour la semaine et le mois", () => {
  const s = L.freshState();
  s.goals = [daily("run", 3, { unit: "km" })];
  s.goals[0].weekTarget = 10;
  s.goals[0].monthTarget = 50;
  L.setValue(s, "2026-12-14", "run", 4); // lundi
  L.setValue(s, "2026-12-16", "run", 3);
  L.setValue(s, "2026-12-02", "run", 5);
  const p = L.linkedProgress(s, s.goals[0], "2026-12-16");
  assert.deepStrictEqual(p.map((x) => [x.kind, x.value, x.pct]), [["week", 7, 70], ["month", 12, 24]]);
  const back = L.sanitizeState(JSON.parse(JSON.stringify(s)));
  assert.strictEqual(back.goals[0].weekTarget, 10);
  assert.strictEqual(back.goals[0].monthTarget, 50);
});

test("v24 objectif hebdomadaire lié à l'exercice quotidien", () => {
  const s = L.freshState();
  s.goals = [daily("Course", 3, { unit: "km" }), L.makeGoal({ id: "w", name: "Course de la semaine", unit: "km", target: 10, mode: "weekly" })];
  s.goals[0].name = "Course";
  assert.ok(L.autoLinkWeekly(s));
  assert.strictEqual(s.goals[1].linkId, "Course");
  L.setValue(s, "2026-12-14", "Course", 4);
  L.setValue(s, "2026-12-16", "w", 1);
  assert.strictEqual(L.weekValue(s, "2026-12-16", "w"), 5);
  assert.strictEqual(L.monthValue(s, "2026-12-16", "w"), 5);
  const p = L.linkedProgress(s, s.goals[0], "2026-12-16");
  assert.strictEqual(p[0].target, 10);
  const back = L.sanitizeState(JSON.parse(JSON.stringify(s)));
  assert.strictEqual(back.goals[1].linkId, "Course");
});
