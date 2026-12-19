/* Dates : heure d'été, fin de mois/d'année, semaines. On force le fuseau AVANT de charger la logique. */
process.env.TZ = "Europe/Paris";
const test = require("node:test");
const assert = require("node:assert");
const L = require("../src/logic.js");

test("le fuseau de test est bien Europe/Paris", () => {
  assert.strictEqual(new Date("2026-07-01T12:00:00Z").getTimezoneOffset(), -120);
});

test("addDays autour du passage à l'heure d'été (29 mars 2026, jour de 23 h)", () => {
  assert.strictEqual(L.addDays("2026-03-28", 1), "2026-03-29");
  assert.strictEqual(L.addDays("2026-03-28", 2), "2026-03-30");
  assert.strictEqual(L.addDays("2026-03-30", -2), "2026-03-28");
  assert.strictEqual(L.daysBetween("2026-03-28", "2026-03-30"), 2);
});

test("addDays autour du passage à l'heure d'hiver (25 octobre 2026, jour de 25 h)", () => {
  assert.strictEqual(L.addDays("2026-10-24", 1), "2026-10-25");
  assert.strictEqual(L.addDays("2026-10-24", 2), "2026-10-26");
  assert.strictEqual(L.daysBetween("2026-10-24", "2026-10-26"), 2);
});

test("une série traverse le changement d'heure sans jour sauté ni doublé", () => {
  const s = { version: 2, goals: [L.makeGoal({ id: "a", name: "a", target: 1 })], logs: {}, settings: {} };
  for (let i = 0; i < 6; i++) L.setValue(s, L.addDays("2026-03-26", i), "a", 1); // 26 → 31 mars
  assert.strictEqual(L.currentStreak(s, "2026-03-31"), 6);
});

test("semaines : lundi → dimanche, y compris autour du 1er janvier", () => {
  assert.strictEqual(L.weekStart("2027-01-01"), "2026-12-28"); // vendredi
  assert.strictEqual(L.weekday("2026-12-28"), 0);
  assert.strictEqual(L.weekStart("2026-12-28"), "2026-12-28");
  assert.strictEqual(L.weekStart("2027-01-03"), "2026-12-28"); // dimanche
});

test("dateKey utilise la date LOCALE (et non UTC)", () => {
  // 23 h 30 à Paris le 19 décembre = 22 h 30 UTC : même jour ; 00 h 30 à Paris le 20 = 23 h 30 UTC le 19
  assert.strictEqual(L.dateKey(new Date("2026-12-19T22:30:00Z")), "2026-12-19");
  assert.strictEqual(L.dateKey(new Date("2026-12-19T23:30:00Z")), "2026-12-20");
});

test("année bissextile", () => {
  assert.strictEqual(L.addDays("2028-02-28", 1), "2028-02-29");
  assert.strictEqual(L.addDays("2028-02-28", 2), "2028-03-01");
});
