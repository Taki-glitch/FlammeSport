/* Logique pure de l'application (sans DOM) : testable avec `node --test`.
 *
 * Jours de la semaine : 0 = lundi ... 6 = dimanche.
 *
 * Principe clé : tout ce qui est "dérivé" (série, boucliers, record, jours gelés)
 * est RECALCULÉ à partir de l'historique (logs + historique des objectifs).
 * Ainsi, corriger un jour passé met automatiquement la série à jour.
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.Logic = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  const EPOCH = "0000-00-00"; // "depuis toujours"
  const ALL_DAYS = [0, 1, 2, 3, 4, 5, 6];
  const MAX_FREEZES = 2; // boucliers de série conservables
  const FREEZE_EVERY = 7; // 1 bouclier gagné tous les 7 jours de suite
  const STATE_VERSION = 2;

  /* ---------- Dates ---------- */
  function pad(n) { return String(n).padStart(2, "0"); }
  function dateKey(d) { return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate()); }
  function parseKey(key) {
    const [y, m, d] = key.split("-").map(Number);
    return new Date(y, m - 1, d, 12, 0, 0); // midi : évite les soucis d'heure d'été
  }
  function addDays(key, n) {
    const d = parseKey(key);
    d.setDate(d.getDate() + n);
    return dateKey(d);
  }
  function weekday(key) { return (parseKey(key).getDay() + 6) % 7; }
  function weekStart(key) { return addDays(key, -weekday(key)); }

  /* ---------- Objectifs ---------- */
  let idCounter = 0;
  function newId() { return "g" + Date.now().toString(36) + (idCounter++).toString(36); }

  /**
   * Un objectif garde un HISTORIQUE de configuration (cible + jours prévus) :
   * modifier la cible aujourd'hui ne change pas le statut des jours passés.
   *  mode "daily"  : objectif à atteindre chaque jour prévu (compte pour la série)
   *  mode "weekly" : total à atteindre sur la semaine (ne compte pas pour la série)
   */
  function makeGoal(o, createdOn) {
    return {
      id: o.id || newId(),
      name: o.name || "Exercice",
      emoji: o.emoji || "⭐",
      unit: o.unit === undefined ? "rép." : o.unit,
      step: o.step || 1,
      mode: o.mode === "weekly" ? "weekly" : "daily",
      createdOn: createdOn || EPOCH,
      history: [{ from: EPOCH, target: o.target || 1, days: (o.days || ALL_DAYS).slice() }],
    };
  }

  function defaultGoals() {
    return [
      makeGoal({ id: "pompes", name: "Pompes", emoji: "💪", unit: "rép.", target: 30, step: 10 }),
      makeGoal({ id: "tractions", name: "Tractions", emoji: "🧗", unit: "rép.", target: 10, step: 5, days: [0, 2, 4] }),
      makeGoal({ id: "course", name: "Course", emoji: "🏃", unit: "km", target: 3, step: 1, days: [1, 3, 5] }),
      makeGoal({ id: "planche", name: "Planche", emoji: "🧘", unit: "s", target: 60, step: 15 }),
    ];
  }

  /** Configuration (cible, jours) en vigueur à une date. */
  function cfg(goal, key) {
    let c = goal.history[0];
    for (const h of goal.history) { if (h.from <= key) c = h; else break; }
    return c;
  }
  function targetOn(goal, key) { return cfg(goal, key).target; }

  /** Modifie la configuration à partir de `key` (sans toucher au passé). */
  function setGoalConfig(goal, key, patch) {
    const cur = cfg(goal, key);
    const next = {
      from: key,
      target: patch.target !== undefined ? patch.target : cur.target,
      days: patch.days !== undefined ? patch.days.slice().sort() : cur.days,
    };
    const i = goal.history.findIndex((h) => h.from === key);
    if (i >= 0) goal.history[i] = next;
    else { goal.history.push(next); goal.history.sort((a, b) => (a.from < b.from ? -1 : 1)); }
  }

  function isActive(goal, key) {
    return key >= goal.createdOn && (!goal.archivedOn || key < goal.archivedOn);
  }
  function archiveGoal(goal, key) { goal.archivedOn = key; }
  function activeGoals(state, key) { return state.goals.filter((g) => isActive(g, key)); }

  /** Objectifs quotidiens prévus ce jour-là. */
  function goalsFor(state, key) {
    const wd = weekday(key);
    return state.goals.filter((g) => g.mode === "daily" && isActive(g, key) && cfg(g, key).days.includes(wd));
  }
  function weeklyGoals(state, key) {
    return state.goals.filter((g) => g.mode === "weekly" && isActive(g, key));
  }

  /* ---------- Saisies ---------- */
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
    return getValue(state, key, goal.id) >= targetOn(goal, key);
  }

  /** Total d'un objectif sur la semaine (lundi → dimanche) contenant `key`. */
  function weekValue(state, key, goalId) {
    const start = weekStart(key);
    let sum = 0;
    for (let i = 0; i < 7; i++) sum += getValue(state, addDays(start, i), goalId);
    return Math.round(sum * 100) / 100;
  }
  function isWeeklyDone(state, key, goal) {
    return weekValue(state, key, goal.id) >= targetOn(goal, key);
  }
  function totalValue(state, goalId) {
    let sum = 0;
    for (const day of Object.values(state.logs)) sum += day[goalId] || 0;
    return Math.round(sum * 100) / 100;
  }
  /** Totaux hebdomadaires des n dernières semaines (la plus ancienne d'abord). */
  function weeklyTotals(state, goalId, todayKey, n) {
    const out = [];
    for (let i = n - 1; i >= 0; i--) {
      const start = addDays(weekStart(todayKey), -7 * i);
      out.push({ start, value: weekValue(state, start, goalId) });
    }
    return out;
  }

  /* ---------- Statut d'une journée ---------- */
  /**
   * "rest" aucun objectif prévu | "done" tout atteint | "partial" | "none"
   * (le statut "frozen" ❄️ est ajouté par dayStatusWith, à partir de la simulation)
   */
  function dayStatus(state, key) {
    const goals = goalsFor(state, key);
    if (goals.length === 0) return "rest";
    const done = goals.filter((g) => isGoalDone(state, key, g)).length;
    if (done === goals.length) return "done";
    return done > 0 ? "partial" : "none";
  }

  /**
   * Parcourt l'historique jour par jour et calcule série, record, boucliers…
   *  - jour de repos : neutre
   *  - jour validé : série +1 ; tous les 7 jours de suite, +1 bouclier (max 2)
   *  - jour manqué : un bouclier (s'il y en a et si une série est en cours) sauve la série
   *    sinon la série retombe à 0
   *  - aujourd'hui, non terminé : ne casse rien
   */
  function simulate(state, todayKey) {
    const res = { streak: 0, best: 0, total: 0, freezes: 0, frozen: new Set() };
    const keys = Object.keys(state.logs).sort();
    if (keys.length === 0) return res;
    let key = keys[0], run = 0, freezes = 0;
    while (key <= todayKey) {
      const s = dayStatus(state, key);
      if (s === "done") {
        run++; res.total++;
        if (run > res.best) res.best = run;
        if (run % FREEZE_EVERY === 0) freezes = Math.min(MAX_FREEZES, freezes + 1);
      } else if (s !== "rest" && key !== todayKey) {
        if (freezes > 0 && run > 0) { freezes--; res.frozen.add(key); }
        else run = 0;
      }
      key = addDays(key, 1);
    }
    res.streak = run;
    res.freezes = freezes;
    return res;
  }

  function currentStreak(state, todayKey) { return simulate(state, todayKey).streak; }
  function bestStreak(state, todayKey) { return simulate(state, todayKey).best; }
  function totalDoneDays(state, todayKey) { return simulate(state, todayKey).total; }

  function dayStatusWith(state, key, sim, todayKey) {
    if (key > todayKey) return "future";
    const s = dayStatus(state, key);
    if ((s === "none" || s === "partial") && sim.frozen.has(key)) return "frozen";
    return s;
  }

  function lastDays(state, todayKey, n) {
    const sim = simulate(state, todayKey);
    const out = [];
    for (let i = n - 1; i >= 0; i--) {
      const key = addDays(todayKey, -i);
      out.push({ key, weekday: weekday(key), status: dayStatusWith(state, key, sim, todayKey) });
    }
    return out;
  }

  /** Grille d'un mois (semaines de 7 cases, lundi en premier). month : 0-11. */
  function monthGrid(state, year, month, todayKey) {
    const sim = simulate(state, todayKey);
    const first = new Date(year, month, 1, 12);
    let key = addDays(dateKey(first), -((first.getDay() + 6) % 7));
    const weeks = [];
    do {
      const row = [];
      for (let i = 0; i < 7; i++) {
        row.push({
          key, inMonth: parseKey(key).getMonth() === month,
          status: dayStatusWith(state, key, sim, todayKey),
        });
        key = addDays(key, 1);
      }
      weeks.push(row);
    } while (parseKey(key).getMonth() === month);
    return weeks;
  }

  /* ---------- Objectifs évolutifs ---------- */
  function nextTarget(t) {
    if (t <= 5) return t + 0.5;
    if (t < 20) return t + Math.max(1, Math.round(t * 0.1));
    return Math.max(t + 5, Math.round((t * 1.1) / 5) * 5);
  }

  /**
   * Propose d'augmenter un objectif quotidien quand les 7 derniers jours (hier inclus)
   * ont tous été réussis avec la cible actuelle (au moins 2 séances).
   */
  function suggestions(state, todayKey) {
    const out = [];
    for (const g of state.goals) {
      if (g.mode !== "daily" || !isActive(g, todayKey)) continue;
      if (g.suggestAfter && todayKey < g.suggestAfter) continue;
      const c = cfg(g, todayKey);
      if (c.from !== EPOCH && c.from > addDays(todayKey, -7)) continue; // cible trop récente
      let n = 0, ok = true;
      for (let i = 1; i <= 7 && ok; i++) {
        const k = addDays(todayKey, -i);
        if (!isActive(g, k) || !cfg(g, k).days.includes(weekday(k))) continue;
        n++;
        if (!isGoalDone(state, k, g)) ok = false;
      }
      if (ok && n >= 2) out.push({ goalId: g.id, name: g.name, emoji: g.emoji, unit: g.unit, from: c.target, to: nextTarget(c.target) });
    }
    return out;
  }
  function acceptSuggestion(state, goalId, todayKey) {
    const g = state.goals.find((x) => x.id === goalId);
    setGoalConfig(g, todayKey, { target: nextTarget(cfg(g, todayKey).target) });
    g.suggestAfter = addDays(todayKey, 7);
  }
  function dismissSuggestion(state, goalId, todayKey) {
    const g = state.goals.find((x) => x.id === goalId);
    g.suggestAfter = addDays(todayKey, 7);
  }

  /* ---------- Succès ---------- */
  const STREAK_BADGES = [
    [3, "🌱", "Étincelle"], [7, "🔥", "Semaine de feu"], [14, "⚡", "Deux semaines"],
    [30, "🏆", "Un mois entier"], [100, "👑", "Légende"],
  ];
  const CUMUL_THRESHOLDS = { km: [10, 50, 100], s: [600, 3600, 18000] };
  const DEFAULT_CUMUL = [100, 500, 1000];

  function weeklyGoalWeeks(state, todayKey) {
    const keys = Object.keys(state.logs).sort();
    if (keys.length === 0) return 0;
    let n = 0;
    for (let ws = weekStart(keys[0]); ws <= todayKey; ws = addDays(ws, 7)) {
      if (weeklyGoals(state, ws).some((g) => isWeeklyDone(state, ws, g))) n++;
    }
    return n;
  }

  function badges(state, todayKey) {
    const sim = simulate(state, todayKey);
    const list = [];
    list.push({ id: "first", emoji: "🎉", title: "Premier pas", desc: "Valider une première journée", current: Math.min(sim.total, 1), goal: 1 });
    for (const [n, emoji, title] of STREAK_BADGES) {
      list.push({ id: "streak-" + n, emoji, title, desc: n + " jours de suite", current: Math.min(sim.best, n), goal: n });
    }
    for (const g of state.goals) {
      const total = totalValue(state, g.id);
      const thresholds = CUMUL_THRESHOLDS[g.unit] || DEFAULT_CUMUL;
      for (const n of thresholds) {
        list.push({
          id: "total-" + g.id + "-" + n, emoji: g.emoji,
          title: n.toLocaleString("fr-FR") + " " + g.unit + " de " + g.name,
          desc: "Cumulé depuis le début", current: Math.min(total, n), goal: n,
        });
      }
    }
    if (state.goals.some((g) => g.mode === "weekly")) {
      list.push({ id: "weekly", emoji: "📅", title: "Objectif de la semaine", desc: "Atteindre un objectif hebdomadaire", current: Math.min(weeklyGoalWeeks(state, todayKey), 1), goal: 1 });
    }
    return list.map((b) => ({ ...b, unlocked: b.current >= b.goal }));
  }

  /* ---------- Notes du jour ---------- */
  function setNote(state, key, patch) {
    if (!state.notes) state.notes = {};
    const cur = Object.assign({}, state.notes[key]);
    if ("mood" in patch) { if (patch.mood >= 1 && patch.mood <= 5) cur.mood = Math.round(patch.mood); else delete cur.mood; }
    if ("text" in patch) { const t = String(patch.text).slice(0, 280); if (t.trim()) cur.text = t; else delete cur.text; }
    if (Object.keys(cur).length) state.notes[key] = cur; else delete state.notes[key];
  }
  function getNote(state, key) { return (state.notes && state.notes[key]) || {}; }

  /* ---------- Défi de la semaine ---------- */
  /**
   * Un défi par semaine, choisi de façon déterministe (rotation sur 3) :
   *  « Valide 4 jours », « Valide 5 jours », « Semaine parfaite » (tous les jours prévus).
   * Le nombre de jours est plafonné au nombre de jours d'entraînement prévus.
   */
  function weekChallenge(state, key) {
    const ws = weekStart(key);
    let planned = 0, done = 0;
    for (let i = 0; i < 7; i++) {
      const s = dayStatus(state, addDays(ws, i));
      if (s !== "rest") planned++;
      if (s === "done") done++;
    }
    if (planned === 0) return null;
    const idx = Math.round((parseKey(ws) - parseKey("2024-01-01")) / (7 * 86400000));
    const kind = ((idx % 3) + 3) % 3;
    const target = kind === 0 ? Math.min(4, planned) : kind === 1 ? Math.min(5, planned) : planned;
    const title = kind === 2 ? "Semaine parfaite : valide tous tes jours prévus" : "Valide " + target + " jour" + (target > 1 ? "s" : "") + " cette semaine";
    return { start: ws, title, target, current: done, planned, done: done >= target };
  }

  /* ---------- XP et niveaux ---------- */
  const XP_GOAL = 10, XP_DAY = 20, XP_WEEKLY_GOAL = 50, XP_CHALLENGE = 50;

  /** XP recalculé depuis l'historique. Niveau L atteint à 50 × (L−1)² XP. */
  function xpInfo(state, todayKey) {
    const keys = Object.keys(state.logs).sort();
    let xp = 0;
    if (keys.length) {
      for (let k = keys[0]; k <= todayKey; k = addDays(k, 1)) {
        const goals = goalsFor(state, k);
        const n = goals.filter((g) => isGoalDone(state, k, g)).length;
        xp += n * XP_GOAL;
        if (goals.length && n === goals.length) xp += XP_DAY;
      }
      for (let ws = weekStart(keys[0]); ws <= todayKey; ws = addDays(ws, 7)) {
        weeklyGoals(state, ws).forEach((g) => { if (isWeeklyDone(state, ws, g)) xp += XP_WEEKLY_GOAL; });
        const ch = weekChallenge(state, ws);
        if (ch && ch.done) xp += XP_CHALLENGE;
      }
    }
    const level = Math.floor(Math.sqrt(xp / 50)) + 1;
    const base = 50 * (level - 1) * (level - 1), next = 50 * level * level;
    return { xp, level, into: xp - base, need: next - base };
  }

  /* ---------- Récap hebdomadaire ---------- */
  function weekSummary(state, ws) {
    let planned = 0, done = 0;
    for (let i = 0; i < 7; i++) {
      const s = dayStatus(state, addDays(ws, i));
      if (s !== "rest") planned++;
      if (s === "done") done++;
    }
    const end = addDays(ws, 6);
    const goals = state.goals
      .filter((g) => g.createdOn <= end && (!g.archivedOn || g.archivedOn > ws))
      .map((g) => ({ id: g.id, name: g.name, emoji: g.emoji, unit: g.unit, value: weekValue(state, ws, g.id) }));
    return { start: ws, end, planned, done, goals };
  }

  /** Semaine terminée la plus récente + celle d'avant, pour comparer. */
  function recap(state, todayKey) {
    const last = addDays(weekStart(todayKey), -7);
    return { current: weekSummary(state, last), previous: weekSummary(state, addDays(last, -7)) };
  }

  /* ---------- Modèles d'exercices ---------- */
  const TEMPLATES = [
    { name: "Squats", emoji: "🦵", unit: "rép.", target: 30, step: 10 },
    { name: "Abdominaux", emoji: "🔥", unit: "rép.", target: 30, step: 10 },
    { name: "Burpees", emoji: "⚡", unit: "rép.", target: 15, step: 5 },
    { name: "Fentes", emoji: "🏋️", unit: "rép.", target: 20, step: 10 },
    { name: "Gainage latéral", emoji: "🧘", unit: "s", target: 45, step: 15 },
    { name: "Corde à sauter", emoji: "🪢", unit: "sauts", target: 200, step: 50 },
    { name: "Marche", emoji: "🚶", unit: "km", target: 5, step: 1 },
    { name: "Vélo", emoji: "🚴", unit: "km", target: 10, step: 5 },
    { name: "Natation", emoji: "🏊", unit: "m", target: 500, step: 100 },
    { name: "Étirements", emoji: "🤸", unit: "min", target: 10, step: 5 },
    { name: "Yoga", emoji: "🧘‍♀️", unit: "min", target: 15, step: 5 },
    { name: "Pas", emoji: "👟", unit: "pas", target: 8000, step: 1000 },
  ];

  /* ---------- État ---------- */
  function freshState() {
    return { version: STATE_VERSION, goals: defaultGoals(), logs: {}, notes: {}, settings: { theme: "auto", reminder: { enabled: false, time: "19:00" } } };
  }

  function cleanKey(k, dflt) { return typeof k === "string" && /^\d{4}-\d{2}-\d{2}$/.test(k) ? k : dflt; }
  function cleanDays(d) {
    const a = (Array.isArray(d) ? d : ALL_DAYS).map(Number).filter((x) => Number.isInteger(x) && x >= 0 && x <= 6);
    return Array.from(new Set(a)).sort();
  }

  /** Valide un état importé/stocké (v1 ou v2) ; renvoie un état v2 propre ou lève une erreur. */
  function sanitizeState(raw) {
    if (!raw || typeof raw !== "object" || !Array.isArray(raw.goals) || !raw.logs || typeof raw.logs !== "object")
      throw new Error("Fichier invalide");
    const goals = raw.goals.map((g) => {
      const hist = Array.isArray(g.history) && g.history.length ? g.history : [{ from: EPOCH, target: g.target, days: g.days }];
      const history = hist
        .map((h) => ({ from: cleanKey(h.from, EPOCH), target: Math.max(0.01, Number(h.target) || 1), days: cleanDays(h.days) }))
        .sort((a, b) => (a.from < b.from ? -1 : 1));
      const out = {
        id: String(g.id),
        name: String(g.name || "Exercice").slice(0, 40),
        emoji: String(g.emoji || "⭐").slice(0, 4),
        unit: String(g.unit === undefined ? "" : g.unit).slice(0, 10),
        step: Math.max(0.01, Number(g.step) || 1),
        mode: g.mode === "weekly" ? "weekly" : "daily",
        createdOn: cleanKey(g.createdOn, EPOCH),
        history,
      };
      const arch = cleanKey(g.archivedOn, null);
      const sugg = cleanKey(g.suggestAfter, null);
      if (arch) out.archivedOn = arch;
      if (sugg) out.suggestAfter = sugg;
      return out;
    });
    const logs = {};
    for (const [k, day] of Object.entries(raw.logs)) {
      if (!cleanKey(k, null) || !day || typeof day !== "object") continue;
      const clean = {};
      for (const [id, v] of Object.entries(day)) if (Number(v) > 0) clean[id] = Number(v);
      if (Object.keys(clean).length) logs[k] = clean;
    }
    const notes = {};
    if (raw.notes && typeof raw.notes === "object") {
      for (const [k, n] of Object.entries(raw.notes)) {
        if (!cleanKey(k, null) || !n || typeof n !== "object") continue;
        const o = {};
        const mood = Math.round(Number(n.mood));
        if (mood >= 1 && mood <= 5) o.mood = mood;
        const text = String(n.text || "").slice(0, 280);
        if (text.trim()) o.text = text;
        if (Object.keys(o).length) notes[k] = o;
      }
    }
    const rs = raw.settings || {};
    const r = rs.reminder || {};
    const settings = {
      theme: ["auto", "light", "dark"].includes(rs.theme) ? rs.theme : "auto",
      reminder: {
        enabled: !!r.enabled,
        time: /^\d{2}:\d{2}$/.test(r.time) ? r.time : "19:00",
      },
    };
    const last = cleanKey(r.lastNotified, null);
    if (last) settings.reminder.lastNotified = last;
    const lastExport = cleanKey(rs.lastExport, null);
    if (lastExport) settings.lastExport = lastExport;
    return { version: STATE_VERSION, goals, logs, notes, settings };
  }

  return {
    EPOCH, ALL_DAYS, MAX_FREEZES, FREEZE_EVERY, STATE_VERSION,
    dateKey, parseKey, addDays, weekday, weekStart,
    makeGoal, defaultGoals, cfg, targetOn, setGoalConfig, isActive, archiveGoal, activeGoals,
    goalsFor, weeklyGoals,
    getValue, setValue, addValue, isGoalDone, weekValue, isWeeklyDone, totalValue, weeklyTotals,
    dayStatus, dayStatusWith, simulate, currentStreak, bestStreak, totalDoneDays, lastDays, monthGrid,
    nextTarget, suggestions, acceptSuggestion, dismissSuggestion, badges,
    setNote, getNote, weekChallenge, xpInfo, weekSummary, recap, TEMPLATES,
    freshState, sanitizeState,
  };
});
