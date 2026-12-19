/* Logique pure de l'application (sans DOM) : testable avec `node --test`.
 * Jours de la semaine : 0 = lundi ... 6 = dimanche.
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.Logic = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  const ALL_DAYS = [0, 1, 2, 3, 4, 5, 6];

  const DEFAULT_GOALS = [
    { id: "pompes", name: "Pompes", emoji: "💪", unit: "rép.", target: 30, step: 10, days: ALL_DAYS },
    { id: "tractions", name: "Tractions", emoji: "🧗", unit: "rép.", target: 10, step: 5, days: [0, 2, 4] },
    { id: "course", name: "Course", emoji: "🏃", unit: "km", target: 3, step: 1, days: [1, 3, 5] },
    { id: "planche", name: "Planche", emoji: "🧘", unit: "s", target: 60, step: 15, days: ALL_DAYS },
  ];

  function pad(n) { return String(n).padStart(2, "0"); }

  /** Date locale -> "YYYY-MM-DD" */
  function dateKey(d) {
    return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate());
  }

  /** "YYYY-MM-DD" -> Date locale à midi (évite les soucis d'heure d'été) */
  function parseKey(key) {
    const [y, m, d] = key.split("-").map(Number);
    return new Date(y, m - 1, d, 12, 0, 0);
  }

  function addDays(key, n) {
    const d = parseKey(key);
    d.setDate(d.getDate() + n);
    return dateKey(d);
  }

  /** Jour de la semaine, lundi = 0 */
  function weekday(key) {
    return (parseKey(key).getDay() + 6) % 7;
  }

  function goalsFor(state, key) {
    const wd = weekday(key);
    return state.goals.filter((g) => g.days.includes(wd));
  }

  function getValue(state, key, goalId) {
    const day = state.logs[key];
    return (day && day[goalId]) || 0;
  }

  function setValue(state, key, goalId, value) {
    const v = Math.max(0, Math.round(value * 100) / 100);
    if (!state.logs[key]) state.logs[key] = {};
    if (v === 0) delete state.logs[key][goalId];
    else state.logs[key][goalId] = v;
    if (Object.keys(state.logs[key]).length === 0) delete state.logs[key];
    return v;
  }

  function addValue(state, key, goalId, delta) {
    return setValue(state, key, goalId, getValue(state, key, goalId) + delta);
  }

  function isGoalDone(state, key, goal) {
    return getValue(state, key, goal.id) >= goal.target;
  }

  /**
   * Statut d'une journée :
   *  - "rest"    : aucun objectif prévu
   *  - "done"    : tous les objectifs prévus sont atteints
   *  - "partial" : au moins un objectif atteint, pas tous
   *  - "none"    : rien d'atteint
   */
  function dayStatus(state, key) {
    const goals = goalsFor(state, key);
    if (goals.length === 0) return "rest";
    const done = goals.filter((g) => isGoalDone(state, key, g)).length;
    if (done === goals.length) return "done";
    return done > 0 ? "partial" : "none";
  }

  /**
   * Série en cours. Les jours de repos ne cassent pas la série (et ne la font pas
   * grandir). Aujourd'hui, tant que ce n'est pas terminé, ne casse pas la série.
   */
  function currentStreak(state, todayKey) {
    let streak = 0;
    let key = todayKey;
    for (let i = 0; i < 3650; i++) {
      const s = dayStatus(state, key);
      if (s === "done") streak++;
      else if (s !== "rest" && key !== todayKey) break;
      key = addDays(key, -1);
    }
    return streak;
  }

  /** Meilleure série sur tout l'historique connu. */
  function bestStreak(state, todayKey) {
    const keys = Object.keys(state.logs).sort();
    if (keys.length === 0) return 0;
    let key = keys[0];
    let best = 0, run = 0;
    while (key <= todayKey) {
      const s = dayStatus(state, key);
      if (s === "done") { run++; best = Math.max(best, run); }
      else if (s !== "rest" && key !== todayKey) run = 0;
      key = addDays(key, 1);
    }
    return best;
  }

  /** Nombre total de journées validées. */
  function totalDoneDays(state, todayKey) {
    const keys = Object.keys(state.logs).sort();
    if (keys.length === 0) return 0;
    let key = keys[0], n = 0;
    while (key <= todayKey) {
      if (dayStatus(state, key) === "done") n++;
      key = addDays(key, 1);
    }
    return n;
  }

  /** Les n derniers jours (le plus ancien d'abord) avec leur statut. */
  function lastDays(state, todayKey, n) {
    const out = [];
    for (let i = n - 1; i >= 0; i--) {
      const key = addDays(todayKey, -i);
      out.push({ key, weekday: weekday(key), status: dayStatus(state, key) });
    }
    return out;
  }

  function freshState() {
    return { version: 1, goals: JSON.parse(JSON.stringify(DEFAULT_GOALS)), logs: {} };
  }

  /** Valide un état importé ; renvoie un état propre ou lève une erreur. */
  function sanitizeState(raw) {
    if (!raw || typeof raw !== "object" || !Array.isArray(raw.goals) || typeof raw.logs !== "object")
      throw new Error("Fichier invalide");
    const goals = raw.goals.map((g) => ({
      id: String(g.id),
      name: String(g.name || "Exercice").slice(0, 40),
      emoji: String(g.emoji || "⭐").slice(0, 4),
      unit: String(g.unit || "").slice(0, 10),
      target: Math.max(0.01, Number(g.target) || 1),
      step: Math.max(0.01, Number(g.step) || 1),
      days: (Array.isArray(g.days) ? g.days : ALL_DAYS).map(Number).filter((d) => d >= 0 && d <= 6),
    }));
    const logs = {};
    for (const [k, day] of Object.entries(raw.logs)) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(k) || !day || typeof day !== "object") continue;
      logs[k] = {};
      for (const [id, v] of Object.entries(day)) if (Number(v) > 0) logs[k][id] = Number(v);
    }
    return { version: 1, goals, logs };
  }

  return {
    ALL_DAYS, DEFAULT_GOALS, dateKey, parseKey, addDays, weekday, goalsFor, getValue, setValue,
    addValue, isGoalDone, dayStatus, currentStreak, bestStreak, totalDoneDays, lastDays,
    freshState, sanitizeState,
  };
});
