const test = require("node:test");
const assert = require("node:assert");
const L = require("../src/logic.js");

// 2026-12-14 est un lundi
const MON = "2026-12-14";

function state(goals) {
  return { version: 1, goals, logs: {} };
}
const daily = (id, target) => ({ id, name: id, emoji: "x", unit: "", target, step: 1, days: L.ALL_DAYS });

test("weekday : lundi = 0", () => {
  assert.strictEqual(L.weekday(MON), 0);
  assert.strictEqual(L.weekday("2026-12-20"), 6);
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
  const rest = state([{ ...daily("a", 1), days: [3] }]);
  assert.strictEqual(L.dayStatus(rest, MON), "rest");
});

test("série : 3 jours consécutifs", () => {
  const s = state([daily("a", 1)]);
  ["2026-12-12", "2026-12-13", "2026-12-14"].forEach((k) => L.setValue(s, k, "a", 1));
  assert.strictEqual(L.currentStreak(s, MON), 3);
  assert.strictEqual(L.bestStreak(s, MON), 3);
});

test("série : aujourd'hui non terminé ne casse pas la série", () => {
  const s = state([daily("a", 1)]);
  ["2026-12-12", "2026-12-13"].forEach((k) => L.setValue(s, k, "a", 1));
  assert.strictEqual(L.currentStreak(s, MON), 2);
});

test("série : un jour manqué la casse", () => {
  const s = state([daily("a", 1)]);
  ["2026-12-11", "2026-12-13"].forEach((k) => L.setValue(s, k, "a", 1)); // le 12 manqué
  assert.strictEqual(L.currentStreak(s, "2026-12-13"), 1);
});

test("série : les jours de repos ne cassent pas la série", () => {
  // objectif seulement lundi (0) et jeudi (3)
  const s = state([{ ...daily("a", 1), days: [0, 3] }]);
  L.setValue(s, "2026-12-10", "a", 1); // jeudi
  L.setValue(s, "2026-12-14", "a", 1); // lundi
  assert.strictEqual(L.currentStreak(s, "2026-12-14"), 2);
});

test("meilleure série conservée après une coupure", () => {
  const s = state([daily("a", 1)]);
  ["2026-12-01", "2026-12-02", "2026-12-03", "2026-12-05"].forEach((k) => L.setValue(s, k, "a", 1));
  assert.strictEqual(L.bestStreak(s, "2026-12-05"), 3);
  assert.strictEqual(L.currentStreak(s, "2026-12-05"), 1);
});

test("setValue à 0 nettoie les logs ; pas de valeur négative", () => {
  const s = state([daily("a", 5)]);
  L.addValue(s, MON, "a", 3);
  L.addValue(s, MON, "a", -10);
  assert.deepStrictEqual(s.logs, {});
});

test("sanitizeState rejette les fichiers invalides et nettoie les valeurs", () => {
  assert.throws(() => L.sanitizeState({}));
  const ok = L.sanitizeState({ goals: [{ id: "x", target: -3, days: [0, 9] }], logs: { "2026-12-14": { x: 2, y: -1 }, bad: {} } });
  assert.strictEqual(ok.goals[0].target > 0, true);
  assert.deepStrictEqual(ok.goals[0].days, [0]);
  assert.deepStrictEqual(ok.logs, { "2026-12-14": { x: 2 } });
});
