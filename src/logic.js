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
  const FREEZE_EVERY = 4; // 1 bouclier gagné tous les 4 jours de suite
  const STATE_VERSION = 2;

  /* ---------- Traduction ----------
   * Les textes sources sont en français ; l'appli branche son traducteur avec setTranslator().
   * Sans traducteur, on se contente de remplacer les {variables}. */
  function interpolate(str, params) {
    return params ? String(str).replace(/\{(\w+)\}/g, (m, k) => (k in params ? params[k] : m)) : String(str);
  }
  let T = interpolate;
  let LOCALE = "fr-FR";
  function setTranslator(fn) { T = typeof fn === "function" ? fn : interpolate; }
  function setLocale(loc) { LOCALE = loc || "fr-FR"; }
  const num = (n) => n.toLocaleString(LOCALE);

  /** Premier « caractère » visible (un émoji peut compter plusieurs unités JS). */
  function firstGrapheme(str, dflt) {
    const s = String(str || "").trim();
    if (!s) return dflt;
    if (typeof Intl !== "undefined" && Intl.Segmenter) {
      for (const seg of new Intl.Segmenter(undefined, { granularity: "grapheme" }).segment(s)) return seg.segment;
    }
    return Array.from(s)[0];
  }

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
  function daysBetween(a, b) { return Math.round((parseKey(b) - parseKey(a)) / 86400000); }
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
      weekTarget: 0,
      monthTarget: 0,
      createdOn: createdOn || EPOCH,
      history: [{ from: EPOCH, target: o.target || 1, days: (o.days || ALL_DAYS).slice() }],
    };
  }

  /** Modèles d'exercices (les 4 premiers sont les exercices proposés par défaut). */
  const TEMPLATES = [
    { id: "pompes", name: "Pompes", emoji: "💪", unit: "rép.", target: 30, step: 10, def: true },
    { id: "tractions", name: "Tractions", emoji: "🧗", unit: "rép.", target: 10, step: 5, days: [0, 2, 4], def: true },
    { id: "course", name: "Course", emoji: "🏃", unit: "km", target: 3, step: 1, days: [1, 3, 5], def: true },
    { id: "planche", name: "Planche", emoji: "🧘", unit: "s", target: 60, step: 15, def: true },
    { id: "squats", name: "Squats", emoji: "🦵", unit: "rép.", target: 30, step: 10 },
    { id: "abdos", name: "Abdominaux", emoji: "🔥", unit: "rép.", target: 30, step: 10 },
    { id: "burpees", name: "Burpees", emoji: "⚡", unit: "rép.", target: 15, step: 5 },
    { id: "fentes", name: "Fentes", emoji: "🏋️", unit: "rép.", target: 20, step: 10 },
    { id: "gainage", name: "Gainage latéral", emoji: "🧘", unit: "s", target: 45, step: 15 },
    { id: "corde", name: "Corde à sauter", emoji: "🪢", unit: "sauts", target: 200, step: 50 },
    { id: "marche", name: "Marche", emoji: "🚶", unit: "km", target: 5, step: 1 },
    { id: "velo", name: "Vélo", emoji: "🚴", unit: "km", target: 10, step: 5 },
    { id: "natation", name: "Natation", emoji: "🏊", unit: "m", target: 500, step: 100 },
    { id: "etirements", name: "Étirements", emoji: "🤸", unit: "min", target: 10, step: 5 },
    { id: "yoga", name: "Yoga", emoji: "🌿", unit: "min", target: 15, step: 5 },
    { id: "pas", name: "Pas", emoji: "👟", unit: "pas", target: 8000, step: 1000 },
  ];

  /** Crée un objectif depuis un modèle (nom et unité traduits). keepId : garde l'identifiant du modèle. */
  function goalFromTemplate(t, createdOn, opts) {
    const o = Object.assign({}, t, { name: T(t.name), unit: T(t.unit) }, opts || {});
    if (!(opts && opts.keepId)) delete o.id;
    return makeGoal(o, createdOn);
  }

  function defaultGoals() {
    return TEMPLATES.filter((t) => t.def).map((t) => goalFromTemplate(t, EPOCH, { keepId: true }));
  }

  /** Arrondit une cible mise à l'échelle à un multiple « propre » (jamais sous 1 pas). */
  function scaleTarget(target, step, factor) {
    const q = Math.max(0.5, step / 2);
    return Math.max(step, Math.round((target * factor) / q) * q);
  }

  /** Objectifs de l'accueil guidé : ids de modèles choisis + coefficient de niveau (0,5 / 1 / 1,5). */
  function onboardingGoals(ids, factor, createdOn) {
    return TEMPLATES.filter((t) => ids.includes(t.id))
      .map((t) => goalFromTemplate(t, createdOn || EPOCH, { keepId: true, target: scaleTarget(t.target, t.step, factor || 1) }));
  }

  /** Configuration (cible, jours, séries × rép., cibles par jour) en vigueur à une date. */
  function cfg(goal, key) {
    let c = goal.history[0];
    for (const h of goal.history) { if (h.from <= key) c = h; else break; }
    return c;
  }
  /** Cible du jour : séries × rép. > cible propre à ce jour de la semaine > cible générale. */
  function targetOn(goal, key) {
    const c = cfg(goal, key);
    if (goal.mode === "weekly") return c.target;
    if (c.sets) return c.sets * c.reps;
    const d = c.byDay && c.byDay[weekday(key)];
    return d || c.target;
  }
  /** Pas du bouton « + » : une série entière quand l'objectif est en séries × rép. */
  function stepFor(goal, key) {
    const c = cfg(goal, key);
    return c.sets ? c.reps : goal.step;
  }

  function cleanByDay(bd) {
    const out = {};
    if (bd && typeof bd === "object") {
      for (const [k, v] of Object.entries(bd)) {
        const d = Number(k), n = Number(v);
        if (Number.isInteger(d) && d >= 0 && d <= 6 && n > 0) out[d] = n;
      }
    }
    return out;
  }

  /**
   * Modifie la configuration à partir de `key` (sans toucher au passé).
   * patch : { target, days, sets, reps, byDay } — sets: 0 désactive les séries × rép.
   */
  function setGoalConfig(goal, key, patch) {
    const cur = cfg(goal, key);
    const next = { from: key, target: cur.target, days: cur.days.slice() };
    if (cur.sets) { next.sets = cur.sets; next.reps = cur.reps; }
    if (cur.byDay && Object.keys(cur.byDay).length) next.byDay = Object.assign({}, cur.byDay);
    if (patch.target !== undefined) next.target = patch.target;
    if (patch.days !== undefined) next.days = patch.days.slice().sort();
    if ("sets" in patch) {
      if (patch.sets > 0) {
        next.sets = Math.round(patch.sets);
        next.reps = patch.reps > 0 ? patch.reps : (cur.reps || 10);
        delete next.byDay;
      } else { delete next.sets; delete next.reps; }
    } else if ("reps" in patch && next.sets && patch.reps > 0) next.reps = patch.reps;
    if ("byDay" in patch && !next.sets) {
      const bd = cleanByDay(patch.byDay);
      if (Object.keys(bd).length) next.byDay = bd; else delete next.byDay;
    }
    if (next.sets) next.target = next.sets * next.reps;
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
  /** Lie automatiquement les objectifs hebdomadaires sans lien à l'exercice quotidien dont le nom est contenu dans le leur (ex. « Course de la semaine » → « Course »). */
  function autoLinkWeekly(state) {
    let changed = false;
    for (const w of state.goals) {
      if (w.mode !== "weekly" || w.linkId || w.linkAuto) continue;
      w.linkAuto = true;
      const n = w.name.toLowerCase();
      const d = state.goals.find((x) => x.mode !== "weekly" && !x.archivedOn && n.includes(x.name.trim().toLowerCase()) && x.name.trim().length >= 3);
      if (d) { w.linkId = d.id; changed = true; }
    }
    return changed;
  }
  /** Exercice quotidien auquel un objectif hebdomadaire est lié (ses saisies comptent aussi pour la semaine). */
  const linkedId = (state, goalId) => { const g = state.goals.find((x) => x.id === goalId); return g && g.mode === "weekly" && g.linkId && g.linkId !== goalId ? g.linkId : ""; };
  function weekValue(state, key, goalId) {
    const start = weekStart(key), lid = linkedId(state, goalId);
    let sum = 0;
    for (let i = 0; i < 7; i++) sum += getValue(state, addDays(start, i), goalId) + (lid ? getValue(state, addDays(start, i), lid) : 0);
    return Math.round(sum * 100) / 100;
  }
  /** Total d'un exercice sur le mois de `key` (toutes les saisies du mois comptent). */
  function monthValue(state, key, goalId) {
    const ym = key.slice(0, 7), lid = linkedId(state, goalId);
    let sum = 0;
    for (const [k, logs] of Object.entries(state.logs || {})) if (k.slice(0, 7) === ym) sum += (Number((logs || {})[goalId]) || 0) + (lid ? Number((logs || {})[lid]) || 0 : 0);
    return Math.round(sum * 100) / 100;
  }
  /** Objectifs liés d'un exercice quotidien : ce qui est saisi chaque jour compte aussi pour la semaine et le mois. */
  function linkedProgress(state, goal, key) {
    const out = [];
    if (goal.mode === "weekly") return out;
    const wl = state.goals.find((x) => x.mode === "weekly" && x.linkId === goal.id && isActive(x, key));
    const wt = goal.weekTarget > 0 ? goal.weekTarget : wl ? targetOn(wl, key) : 0;
    if (wt > 0) { const v = weekValue(state, key, goal.id); out.push({ kind: "week", value: v, target: wt, pct: Math.min(100, Math.round((v / wt) * 100)), done: v >= wt }); }
    if (goal.monthTarget > 0) { const v = monthValue(state, key, goal.id); out.push({ kind: "month", value: v, target: goal.monthTarget, pct: Math.min(100, Math.round((v / goal.monthTarget) * 100)), done: v >= goal.monthTarget }); }
    return out;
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

  /* ---------- Pauses (vacances, blessure) ---------- */
  function pauseOn(state, key) {
    return (state.pauses || []).find((p) => p.from <= key && (!p.to || key <= p.to));
  }
  /** Démarre une pause à partir de `from` (jusqu'à `to` inclus, ou jusqu'à la reprise si absent). */
  function startPause(state, from, kind, to) {
    if (!state.pauses) state.pauses = [];
    const p = { from, kind: kind === "blessure" ? "blessure" : "vacances" };
    if (to && to >= from) p.to = to;
    state.pauses.push(p);
    state.pauses.sort((a, b) => (a.from < b.from ? -1 : 1));
    return p;
  }
  /** Reprend à partir de `key` : la pause se termine la veille (ou disparaît si elle commençait ce jour). */
  function endPause(state, key) {
    const p = pauseOn(state, key);
    if (!p) return;
    if (p.from >= key) state.pauses.splice(state.pauses.indexOf(p), 1);
    else p.to = addDays(key, -1);
  }
  function removePause(state, pause) {
    const i = (state.pauses || []).indexOf(pause);
    if (i >= 0) state.pauses.splice(i, 1);
  }

  /* ---------- Statut d'une journée ---------- */
  /**
   * "rest" aucun objectif prévu | "done" tout atteint | "partial" | "none"
   * "pause" : jour en pause (vacances, blessure) non validé. Une journée validée reste "done".
   * (le statut "frozen" ❄️ est ajouté par dayStatusWith, à partir de la simulation)
   */
  /* ---------- v19 : activités ponctuelles ---------- */
  const EXTRA_MAX_PER_DAY = 10, EXTRA_XP = 20, EXTRA_XP_MAX_PER_DAY = 3;
  const POOL_M = 25;
  const cleanKm = (v) => { const n = Math.round(Number(v) * 10) / 10; return Number.isFinite(n) && n >= 0.1 && n <= 1000 ? n : null; };
  const cleanLengths = (v) => { const n = Math.round(Number(v)); return Number.isFinite(n) && n >= 1 && n <= 1000 ? n : null; };
  const cleanExtraList = (list) => {
    const out = [];
    for (const e of Array.isArray(list) ? list : []) {
      if (!e || typeof e !== "object") continue;
      const name = cleanText(e.name, 30);
      if (!name) continue;
      const m = Math.round(Number(e.minutes));
      out.push({ id: cleanText(e.id, 40) || "x" + out.length, name, emoji: cleanEmoji(e.emoji || "🏅"), minutes: Number.isFinite(m) && m >= 1 && m <= 1440 ? m : null, lengths: cleanLengths(e.lengths), km: cleanKm(e.km) });
      if (out.length >= EXTRA_MAX_PER_DAY) break;
    }
    return out;
  };
  function cleanExtras(raw) {
    const out = {};
    if (raw && typeof raw === "object") {
      for (const [k, list] of Object.entries(raw)) {
        if (!cleanKey(k, null)) continue;
        const l = cleanExtraList(list);
        if (l.length) out[k] = l;
      }
    }
    return out;
  }
  const extrasOn = (state, key) => (state.extras && state.extras[key]) || [];
  /** Ajoute une activité ponctuelle (hors exercices quotidiens ou hebdomadaires) ; elle valide la journée. */
  function addExtra(state, key, o) {
    const name = cleanText(o && o.name, 30);
    if (!name || !cleanKey(key, null)) return null;
    if (!state.extras) state.extras = {};
    const list = state.extras[key] || (state.extras[key] = []);
    if (list.length >= EXTRA_MAX_PER_DAY) return null;
    const m = Math.round(Number(o.minutes));
    const e = { id: "x" + Date.now().toString(36) + list.length, name, emoji: cleanEmoji(o.emoji || "🏅"), minutes: Number.isFinite(m) && m >= 1 && m <= 1440 ? m : null, lengths: cleanLengths(o.lengths), km: cleanKm(o.km) };
    list.push(e);
    return e;
  }
  /** Modifie une activité ponctuelle existante (nom, emoji, durée, longueurs de 25 m). */
  function updateExtra(state, key, id, o) {
    const e = extrasOn(state, key).find((x) => x.id === id);
    const name = cleanText(o && o.name, 30);
    if (!e || !name) return false;
    const m = Math.round(Number(o.minutes));
    e.name = name;
    e.emoji = cleanEmoji(o.emoji || "🏅");
    e.minutes = Number.isFinite(m) && m >= 1 && m <= 1440 ? m : null;
    e.lengths = cleanLengths(o.lengths);
    e.km = cleanKm(o.km);
    return true;
  }
  function removeExtra(state, key, id) {
    const list = extrasOn(state, key), i = list.findIndex((e) => e.id === id);
    if (i < 0) return false;
    list.splice(i, 1);
    if (!list.length) delete state.extras[key];
    return true;
  }
  /** Activités déjà saisies, les plus récentes d'abord, sans doublon (pour les proposer en un clic). */
  function recentExtras(state, n) {
    const seen = new Set(), out = [];
    for (const k of Object.keys(state.extras || {}).sort().reverse()) {
      for (const e of extrasOn(state, k).slice().reverse()) {
        const id = e.name.toLowerCase();
        if (seen.has(id)) continue;
        seen.add(id); out.push({ name: e.name, emoji: e.emoji });
        if (out.length >= n) return out;
      }
    }
    return out;
  }
  const activeKeys = (state) => Object.keys(state.logs).concat(Object.keys(state.extras || {})).sort();

  function dayStatus(state, key) {
    if (extrasOn(state, key).length) return "done";
    const goals = goalsFor(state, key);
    let s;
    if (goals.length === 0) s = "rest";
    else {
      const done = goals.filter((g) => isGoalDone(state, key, g)).length;
      s = done === goals.length ? "done" : done > 0 ? "partial" : "none";
    }
    if (s !== "done" && pauseOn(state, key)) return "pause";
    return s;
  }

  /**
   * Parcourt l'historique jour par jour et calcule série, record, boucliers…
   *  - jour de repos ou de pause : neutre
   *  - jour validé : série +1 ; tous les 4 jours de suite, +1 bouclier (max 2)
   *  - jour manqué : un bouclier (s'il y en a et si une série est en cours) sauve la série
   *    sinon la série retombe à 0
   *  - aujourd'hui, non terminé : ne casse rien
   */
  function simulate(state, todayKey) {
    const res = { streak: 0, best: 0, total: 0, freezes: 0, frozen: new Set(), toNextShield: FREEZE_EVERY, broken: null };
    const keys = activeKeys(state);
    if (keys.length === 0) return res;
    let key = keys[0], run = 0, freezes = 0;
    while (key <= todayKey) {
      const s = dayStatus(state, key);
      if (s === "done") {
        run++; res.total++;
        if (run > res.best) res.best = run;
        if (run % FREEZE_EVERY === 0) freezes = Math.min(MAX_FREEZES, freezes + 1);
      } else if (s !== "rest" && s !== "pause" && key !== todayKey) {
        if (state.repairs && state.repairs[key] && run > 0) res.frozen.add(key); // jour réparé : pas de bouclier consommé
        else if (freezes > 0 && run > 0) { freezes--; res.frozen.add(key); }
        else { if (run > 0) res.broken = { key, run }; run = 0; }
      }
      key = addDays(key, 1);
    }
    res.streak = run;
    res.freezes = freezes;
    res.toNextShield = freezes >= MAX_FREEZES ? null : FREEZE_EVERY - (run % FREEZE_EVERY);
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
      if (c.sets || (c.byDay && Object.keys(c.byDay).length)) continue; // cibles composées : on ne propose pas
      const pi = programInfo(g, todayKey);
      if (pi && !pi.finished) continue; // un programme gère déjà la progression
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

  /* ---------- Programmes progressifs ---------- */
  /** La cible monte chaque semaine de `from` à `to` (arrondie à `round`). */
  const PROGRAMS = [
    { id: "pompes-50", name: "Objectif 50 pompes", weeks: 8, from: 10, to: 50, round: 5, days: [0, 2, 4],
      goal: { name: "Pompes", emoji: "💪", unit: "rép.", step: 5 } },
    { id: "squats-100", name: "Objectif 100 squats", weeks: 6, from: 30, to: 100, round: 10, days: [1, 3, 5],
      goal: { name: "Squats", emoji: "🦵", unit: "rép.", step: 10 } },
    { id: "planche-2min", name: "Planche : tenir 2 minutes", weeks: 6, from: 30, to: 120, round: 10, days: [0, 2, 4, 5],
      goal: { name: "Planche", emoji: "🧘", unit: "s", step: 15 } },
    { id: "course-5k", name: "Courir 5 km", weeks: 8, from: 1, to: 5, round: 0.5, days: [1, 3, 5],
      goal: { name: "Course", emoji: "🏃", unit: "km", step: 0.5 } },
  ];

  /** Cible de chaque semaine du programme (croissante, la dernière = objectif final). */
  function programTargets(p) {
    const out = [];
    for (let i = 0; i < p.weeks; i++) {
      const raw = p.from + ((p.to - p.from) * i) / (p.weeks - 1);
      let t = Math.round(raw / p.round) * p.round;
      t = Math.round(t * 100) / 100;
      out.push(i > 0 ? Math.max(t, out[i - 1]) : t);
    }
    out[p.weeks - 1] = p.to;
    return out;
  }

  /**
   * Crée l'objectif d'un programme : tout le calendrier des cibles est écrit d'avance dans
   * l'historique de configuration (une entrée par semaine), rien d'autre à planifier.
   */
  function startProgram(state, programId, todayKey) {
    const p = PROGRAMS.find((x) => x.id === programId);
    if (!p) throw new Error("Programme inconnu");
    const targets = programTargets(p);
    const g = makeGoal({ name: T(p.goal.name), emoji: p.goal.emoji, unit: T(p.goal.unit), step: p.goal.step, target: targets[0], days: p.days }, todayKey);
    for (let i = 1; i < p.weeks; i++) g.history.push({ from: addDays(todayKey, 7 * i), target: targets[i], days: p.days.slice() });
    g.program = { id: p.id, name: p.name, weeks: p.weeks, start: todayKey };
    state.goals.push(g);
    return g;
  }

  function programInfo(goal, todayKey) {
    const p = goal.program;
    if (!p) return null;
    const week = Math.floor(daysBetween(p.start, todayKey) / 7) + 1;
    return { id: p.id, name: p.name, weeks: p.weeks, week: Math.max(1, Math.min(week, p.weeks)), finished: week > p.weeks };
  }

  /** Quitte le programme : les semaines futures sont supprimées, la cible actuelle est conservée. */
  function leaveProgram(goal, todayKey) {
    goal.history = goal.history.filter((h) => h.from <= todayKey);
    delete goal.program;
  }

  /* ---------- Succès ---------- */
  const STREAK_BADGES = [
    [3, "🌱", "Étincelle"], [7, "🔥", "Semaine de feu"], [14, "⚡", "Deux semaines"],
    [30, "🏆", "Un mois entier"], [100, "👑", "Légende"],
  ];
  const MILESTONES = STREAK_BADGES.map((b) => b[0]);
  /** Palier de série franchi entre deux valeurs de série (le plus haut), sinon null. */
  function milestoneCrossed(before, after) {
    const hit = STREAK_BADGES.filter(([n]) => before < n && after >= n).pop();
    return hit ? { days: hit[0], emoji: hit[1], title: T(hit[2]) } : null;
  }
  const CUMUL_THRESHOLDS = { km: [10, 50, 100], s: [600, 3600, 18000], m: [1000, 5000, 20000], min: [60, 300, 1200], pas: [50000, 250000, 1000000] };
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
    list.push({ id: "first", emoji: "🎉", title: T("Premier pas"), desc: T("Valider une première journée"), current: Math.min(sim.total, 1), goal: 1 });
    for (const [n, emoji, title] of STREAK_BADGES) {
      list.push({ id: "streak-" + n, emoji, title: T(title), desc: T("{n} jours de suite", { n }), current: Math.min(sim.best, n), goal: n });
    }
    for (const g of state.goals) {
      const total = totalValue(state, g.id);
      const thresholds = CUMUL_THRESHOLDS[g.unit] || DEFAULT_CUMUL;
      for (const n of thresholds) {
        list.push({
          id: "total-" + g.id + "-" + n, emoji: g.emoji,
          title: T("{n} {unit} de {name}", { n: num(n), unit: g.unit, name: g.name }),
          desc: T("Cumulé depuis le début"), current: Math.min(total, n), goal: n,
        });
      }
    }
    const nExtra = new Set(Object.values(state.extras || {}).flat().map((e) => e.name.toLowerCase())).size;
    list.push({ id: "extras", emoji: "🎒", title: T("Touche-à-tout"), desc: T("5 activités ponctuelles différentes"), current: Math.min(nExtra, 5), goal: 5 });
    if (state.goals.some((g) => g.mode === "weekly")) {
      list.push({ id: "weekly", emoji: "📅", title: T("Objectif de la semaine"), desc: T("Atteindre un objectif hebdomadaire"), current: Math.min(weeklyGoalWeeks(state, todayKey), 1), goal: 1 });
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
      if (s !== "rest" && s !== "pause") planned++;
      if (s === "done") done++;
    }
    if (planned === 0) return null;
    const idx = Math.round((parseKey(ws) - parseKey("2024-01-01")) / (7 * 86400000));
    const kind = ((idx % 3) + 3) % 3;
    const target = kind === 0 ? Math.min(4, planned) : kind === 1 ? Math.min(5, planned) : planned;
    const title = kind === 2 ? T("Semaine parfaite : valide tous tes jours prévus")
      : T(target > 1 ? "Valide {n} jours cette semaine" : "Valide {n} jour cette semaine", { n: target });
    return { start: ws, title, target, current: done, planned, done: done >= target };
  }

  /* ---------- XP et niveaux ---------- */
  const XP_GOAL = 10, XP_DAY = 20, XP_WEEKLY_GOAL = 50, XP_CHALLENGE = 50;

  /** XP recalculé depuis l'historique. Niveau L atteint à 50 × (L−1)² XP. */
  function xpInfo(state, todayKey) {
    const keys = activeKeys(state);
    let xp = 0;
    if (keys.length) {
      for (let k = keys[0]; k <= todayKey; k = addDays(k, 1)) {
        xp += Math.min(extrasOn(state, k).length, EXTRA_XP_MAX_PER_DAY) * EXTRA_XP;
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
      if (s !== "rest" && s !== "pause") planned++;
      if (s === "done") done++;
    }
    const end = addDays(ws, 6);
    const goals = state.goals
      .filter((g) => g.createdOn <= end && (!g.archivedOn || g.archivedOn > ws))
      .map((g) => ({ id: g.id, name: g.name, emoji: g.emoji, unit: g.unit, value: weekValue(state, ws, g.id) }));
    return { start: ws, end, planned, done, goals, extras: extrasInWeek(state, ws) };
  }

  /** Semaine terminée la plus récente + celle d'avant, pour comparer. */
  function recap(state, todayKey) {
    const last = addDays(weekStart(todayKey), -7);
    return { current: weekSummary(state, last), previous: weekSummary(state, addDays(last, -7)) };
  }

  /* ---------- État ---------- */
  function freshState() {
    return { version: STATE_VERSION, goals: defaultGoals(), logs: {}, notes: {}, pauses: [], extras: {}, monthGoals: [], repairs: {}, settings: { theme: "auto", accent: "green", flame: "classic", sounds: false, vibration: true, bodyTab: false, summary: true, simple: false, tabs: cleanTabs(null), reminders: cleanReminders(null), reminder: { enabled: false, time: "19:00" } }, fasting: { current: null, history: [], lastHours: 16 }, body: cleanBody(null), challenges: [] };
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
        .map((h) => {
          const e = { from: cleanKey(h.from, EPOCH), target: Math.max(0.01, Number(h.target) || 1), days: cleanDays(h.days) };
          const sets = Math.round(Number(h.sets)), reps = Number(h.reps);
          if (sets >= 1 && sets <= 99 && reps > 0) { e.sets = sets; e.reps = reps; e.target = sets * reps; }
          else {
            const bd = cleanByDay(h.byDay);
            if (Object.keys(bd).length) e.byDay = bd;
          }
          return e;
        })
        .sort((a, b) => (a.from < b.from ? -1 : 1));
      const cleanT = (x) => { const n = Number(x); return n > 0 && n <= 100000 ? Math.round(n * 100) / 100 : 0; };
      const out = {
        id: String(g.id),
        weekTarget: cleanT(g.weekTarget),
        monthTarget: cleanT(g.monthTarget),
        name: String(g.name || "Exercice").slice(0, 40),
        emoji: firstGrapheme(g.emoji, "⭐"),
        unit: String(g.unit === undefined ? "" : g.unit).slice(0, 10),
        step: Math.max(0.01, Number(g.step) || 1),
        mode: g.mode === "weekly" ? "weekly" : "daily",
        createdOn: cleanKey(g.createdOn, EPOCH),
        history,
      };
      if (out.mode === "weekly") { out.linkId = String(g.linkId || "").slice(0, 60); out.linkAuto = !!g.linkAuto; }
      const arch = cleanKey(g.archivedOn, null);
      const sugg = cleanKey(g.suggestAfter, null);
      if (arch) out.archivedOn = arch;
      if (sugg) out.suggestAfter = sugg;
      const pr = g.program;
      if (pr && typeof pr === "object" && cleanKey(pr.start, null) && Number(pr.weeks) >= 2) {
        out.program = { id: String(pr.id || "").slice(0, 40), name: String(pr.name || "").slice(0, 60), weeks: Math.min(52, Math.round(Number(pr.weeks))), start: pr.start };
      }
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
    const pauses = [];
    if (Array.isArray(raw.pauses)) {
      for (const p of raw.pauses) {
        const from = cleanKey(p && p.from, null);
        if (!from) continue;
        const e = { from, kind: p.kind === "blessure" ? "blessure" : "vacances" };
        const to = cleanKey(p.to, null);
        if (to && to >= from) e.to = to;
        pauses.push(e);
      }
      pauses.sort((a, b) => (a.from < b.from ? -1 : 1));
    }
    const rs = raw.settings || {};
    const r = rs.reminder || {};
    const settings = {
      theme: ["auto", "light", "dark"].includes(rs.theme) ? rs.theme : "auto",
      accent: ACCENTS.includes(rs.accent) ? rs.accent : "green",
      flame: FLAMES.some((f) => f.id === rs.flame) ? rs.flame : "classic",
      sounds: !!rs.sounds,
      vibration: rs.vibration !== false,
      bodyTab: !!rs.bodyTab,
      summary: rs.summary !== false,
      simple: !!rs.simple,
      tabs: cleanTabs(rs.tabs),
      reminders: cleanReminders(rs.reminders),
      reminder: {
        enabled: !!r.enabled,
        time: /^\d{2}:\d{2}$/.test(r.time) ? r.time : "19:00",
      },
    };
    const last = cleanKey(r.lastNotified, null);
    if (last) settings.reminder.lastNotified = last;
    const lastExport = cleanKey(rs.lastExport, null);
    if (lastExport) settings.lastExport = lastExport;
    const snooze = cleanKey(rs.exportSnoozedUntil, null);
    if (snooze) settings.exportSnoozedUntil = snooze;
    return { version: STATE_VERSION, goals, logs, notes, pauses, extras: cleanExtras(raw.extras), monthGoals: cleanMonthGoals(raw.monthGoals), repairs: cleanRepairs(raw.repairs), settings, fasting: cleanFasting(raw.fasting), body: cleanBody(raw.body), challenges: cleanChallenges(raw.challenges) };
  }

  /* ---------- v6 : « comme hier », couleurs ---------- */

  const ACCENTS = ["green", "blue", "purple", "pink", "teal", "red"];

  /** Flammes à débloquer avec le record de série (les seuils sont ceux de paliers existants). */
  const FLAMES = [
    { id: "classic", days: 0, name: "Flamme classique" },
    { id: "rose", days: 3, name: "Flamme rose" },
    { id: "blue", days: 7, name: "Flamme bleue" },
    { id: "gold", days: 14, name: "Flamme dorée" },
    { id: "violet", days: 30, name: "Flamme violette" },
    { id: "green", days: 100, name: "Flamme verte" },
  ];
  const flameUnlocked = (id, best) => FLAMES.some((f) => f.id === id && best >= f.days);
  /** Flamme affichée : le choix de l'utilisateur, ou la classique s'il n'est pas (ou plus) débloqué. */
  const activeFlame = (state, best) => (flameUnlocked(state.settings.flame, best) ? state.settings.flame : "classic");

  /** Valeurs d'un autre jour que l'on pourrait recopier sur `toKey` : { goalId: valeur } pour les objectifs quotidiens prévus ce jour-là. */
  function copyableFrom(state, fromKey, toKey) {
    const out = {};
    for (const g of goalsFor(state, toKey)) {
      const v = getValue(state, fromKey, g.id);
      if (v > 0) out[g.id] = v;
    }
    return out;
  }
  /** « Comme hier » : proposé seulement si le jour est encore vide et que la veille a des valeurs à recopier. */
  function canCopyYesterday(state, key) {
    const day = state.logs[key];
    if (day && Object.values(day).some((v) => v > 0)) return false;
    return Object.keys(copyableFrom(state, addDays(key, -1), key)).length > 0;
  }
  /** Recopie les valeurs de la veille sur `key`. Renvoie le nombre d'exercices recopiés. */
  function copyYesterday(state, key) {
    if (!canCopyYesterday(state, key)) return 0;
    const vals = copyableFrom(state, addDays(key, -1), key);
    Object.entries(vals).forEach(([id, v]) => setValue(state, key, id, v));
    return Object.keys(vals).length;
  }

  /* ---------- v5 : records, année, rappel d'export, séance guidée ---------- */

  /** Meilleur jour d'un exercice (valeur la plus haute sur une seule journée), en ignorant éventuellement un jour. */
  function bestDay(state, goalId, exceptKey) {
    let best = null;
    for (const [key, day] of Object.entries(state.logs)) {
      if (key === exceptKey) continue;
      const v = day[goalId] || 0;
      if (v > 0 && (!best || v > best.value || (v === best.value && key < best.key))) best = { key, value: v };
    }
    return best;
  }
  /** Le jour `key` bat-il le meilleur des autres jours ? (il faut un record précédent : la toute première fois n'en est pas un) */
  function isRecord(state, key, goalId) {
    const v = getValue(state, key, goalId);
    const prev = bestDay(state, goalId, key);
    return !!prev && v > prev.value;
  }
  /** Records de tous les exercices actifs, pour l'écran Stats. */
  function records(state, todayKey) {
    return state.goals.filter((g) => g.mode !== "weekly" && isActive(g, todayKey))
      .map((g) => ({ goalId: g.id, name: g.name, emoji: g.emoji, unit: g.unit, best: bestDay(state, g.id) }));
  }

  /** Records des activités ponctuelles : la plus longue, le nombre total, le temps cumulé, le plus d'activités en un jour. */
  function extraRecords(state) {
    let count = 0, minutes = 0, longest = null, mostInDay = null, lengths = 0, bestLengths = null, km = 0, bestKm = null;
    for (const [key, list] of Object.entries(state.extras || {})) {
      count += list.length;
      if (!mostInDay || list.length > mostInDay.n) mostInDay = { n: list.length, key };
      for (const e of list) {
        if (e.km) {
          km = Math.round((km + e.km) * 10) / 10;
          if (!bestKm || e.km > bestKm.km) bestKm = { km: e.km, name: e.name, emoji: e.emoji, key };
        }
        if (e.lengths) {
          lengths += e.lengths;
          if (!bestLengths || e.lengths > bestLengths.lengths) bestLengths = { lengths: e.lengths, name: e.name, emoji: e.emoji, key };
        }
        if (e.minutes) {
          minutes += e.minutes;
          if (!longest || e.minutes > longest.minutes) longest = { minutes: e.minutes, name: e.name, emoji: e.emoji, key };
        }
      }
    }
    return count ? { count, minutes, longest, mostInDay, lengths, bestLengths, meters: lengths * POOL_M, km, bestKm } : null;
  }
  /** Nombre d'activités ponctuelles sur une semaine (pour le récap). */
  const extrasInWeek = (state, ws) => { let n = 0; for (let i = 0; i < 7; i++) n += extrasOn(state, addDays(ws, i)).length; return n; };

  /* ---------- v8 : ordre des exercices, habitudes ---------- */

  /** Déplace un exercice d'un cran (dir = -1 vers le haut, +1 vers le bas) parmi les exercices actifs. Renvoie true si ça a bougé. */
  function moveGoal(state, id, dir, todayKey) {
    const act = state.goals.filter((g) => isActive(g, todayKey));
    const i = act.findIndex((g) => g.id === id);
    const j = i + (dir < 0 ? -1 : 1);
    if (i < 0 || j < 0 || j >= act.length) return false;
    const a = state.goals.indexOf(act[i]), b = state.goals.indexOf(act[j]);
    [state.goals[a], state.goals[b]] = [state.goals[b], state.goals[a]];
    return true;
  }

  /** Habitudes sur les 12 derniers mois : jour de la semaine le plus réussi, meilleure semaine, moyenne par semaine. */
  function habits(state, todayKey) {
    const cols = yearGrid(state, todayKey);
    const perDay = [0, 0, 0, 0, 0, 0, 0];
    let bestWeek = 0, done = 0, firstWeek = -1;
    cols.forEach((col, w) => {
      let n = 0;
      col.forEach((d, i) => { if (d.status === "done") { n++; perDay[i]++; } });
      done += n;
      if (n > bestWeek) bestWeek = n;
      if (n > 0 && firstWeek < 0) firstWeek = w;
    });
    let bestDayIdx = -1;
    perDay.forEach((n, i) => { if (n > 0 && (bestDayIdx < 0 || n > perDay[bestDayIdx])) bestDayIdx = i; });
    const weeks = firstWeek < 0 ? 0 : cols.length - firstWeek;
    return {
      done, bestWeek, perDay,
      bestWeekday: bestDayIdx >= 0 && done >= 3 ? bestDayIdx : null,
      perWeek: weeks ? Math.round((done / weeks) * 10) / 10 : 0,
    };
  }

  /* ---------- v9 : export CSV ---------- */
  const csvCell = (v) => {
    let s = String(v);
    if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; // évite l'exécution de formules dans un tableur
    return /[";\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  };
  /** Historique en CSV (séparateur « ; » pour Excel en français) : date;exercice;valeur;unité;ressenti;note. Une ligne par exercice et par jour. */
  function toCSV(state) {
    const names = {};
    state.goals.forEach((g) => { names[g.id] = { name: g.name, unit: g.unit }; });
    const keys = Array.from(new Set(Object.keys(state.logs).concat(Object.keys(state.notes || {}), Object.keys(state.extras || {})))).sort();
    const rows = [["date", "exercice", "valeur", "unite", "ressenti", "note"]];
    for (const k of keys) {
      const day = state.logs[k] || {}, n = getNote(state, k);
      const ids = Object.keys(day).filter((id) => day[id] > 0);
      const ex = extrasOn(state, k);
      ex.forEach((e) => {
        rows.push([k, e.name + " (ponctuel)", e.minutes || "", e.minutes ? "min" : "", "", ""]);
        if (e.lengths) rows.push([k, e.name + " (ponctuel)", e.lengths, "longueurs de 25 m", "", ""]);
        if (e.km) rows.push([k, e.name + " (ponctuel)", e.km, "km", "", ""]);
      });
      if (!ids.length && !ex.length && (n.mood || n.text)) rows.push([k, "", "", "", n.mood || "", n.text || ""]);
      ids.forEach((id, i) => {
        const g = names[id] || { name: id, unit: "" };
        rows.push([k, g.name, day[id], g.unit, i === 0 ? n.mood || "" : "", i === 0 ? n.text || "" : ""]);
      });
    }
    return rows.map((r) => r.map(csvCell).join(";")).join("\n") + "\n";
  }

  /* ---------- v10 : jeûne ---------- */
  const FAST_PRESETS = [12, 14, 16, 18, 20, 24, 36];
  const FAST_MIN_H = 1, FAST_MAX_H = 72, FAST_HISTORY_MAX = 200;
  const cleanHours = (h, dflt) => {
    const n = Number(h);
    if (!Number.isFinite(n)) return dflt;
    return Math.min(FAST_MAX_H, Math.max(FAST_MIN_H, Math.round(n * 2) / 2));
  };
  const cleanMs = (v) => (Number.isFinite(Number(v)) && Number(v) > 0 ? Math.round(Number(v)) : null);
  function cleanFasting(raw) {
    const f = raw && typeof raw === "object" ? raw : {};
    const cur = f.current && cleanMs(f.current.start) ? { start: cleanMs(f.current.start), hours: cleanHours(f.current.hours, 16) } : null;
    const history = (Array.isArray(f.history) ? f.history : [])
      .map((e) => (e && cleanMs(e.start) && cleanMs(e.end) && e.end > e.start ? { start: cleanMs(e.start), end: cleanMs(e.end), hours: cleanHours(e.hours, 16) } : null))
      .filter(Boolean)
      .slice(-FAST_HISTORY_MAX);
    return { current: cur, history, lastHours: cleanHours(f.lastHours, 16) };
  }
  function fasting(state) { if (!state.fasting) state.fasting = cleanFasting(null); return state.fasting; }

  /** Démarre un jeûne de `hours` heures (par pas de 0,5 h, entre 1 h et 72 h). Sans effet si un jeûne est déjà en cours. */
  function startFast(state, nowMs, hours) {
    const f = fasting(state);
    if (f.current) return false;
    f.lastHours = cleanHours(hours, f.lastHours || 16);
    f.current = { start: Math.round(nowMs), hours: f.lastHours };
    return true;
  }
  /** Change la durée visée du jeûne en cours. */
  function setFastHours(state, hours) {
    const f = fasting(state);
    f.lastHours = cleanHours(hours, f.lastHours || 16);
    if (f.current) f.current.hours = f.lastHours;
  }
  /** Corrige l'heure de début (jamais dans le futur). */
  function setFastStart(state, startMs, nowMs) {
    const f = fasting(state);
    if (!f.current || !cleanMs(startMs)) return false;
    f.current.start = Math.min(Math.round(startMs), Math.round(nowMs));
    return true;
  }
  /** Termine le jeûne en cours et l'ajoute à l'historique. Renvoie l'entrée, ou null. */
  function stopFast(state, nowMs) {
    const f = fasting(state);
    if (!f.current) return null;
    const entry = { start: f.current.start, end: Math.max(Math.round(nowMs), f.current.start + 1), hours: f.current.hours };
    f.history.push(entry);
    if (f.history.length > FAST_HISTORY_MAX) f.history.splice(0, f.history.length - FAST_HISTORY_MAX);
    f.current = null;
    return entry;
  }
  function cancelFast(state) { fasting(state).current = null; }
  /** État du jeûne en cours (null si aucun). */
  function fastInfo(state, nowMs) {
    const c = fasting(state).current;
    if (!c) return null;
    const elapsed = Math.max(0, nowMs - c.start), target = c.hours * 3600000;
    return { start: c.start, hours: c.hours, elapsed, target, remaining: Math.max(0, target - elapsed), over: Math.max(0, elapsed - target), pct: Math.min(1, elapsed / target), reached: elapsed >= target };
  }
  function fastStats(state) {
    const h = fasting(state).history;
    const reached = h.filter((e) => e.end - e.start >= e.hours * 3600000).length;
    const total = h.reduce((a, e) => a + (e.end - e.start), 0);
    return { count: h.length, reached, longest: h.reduce((m, e) => Math.max(m, e.end - e.start), 0), average: h.length ? total / h.length : 0 };
  }

  /* ---------- v11 : corps (poids, eau, sommeil) ---------- */
  const KG_MIN = 20, KG_MAX = 400, LB_PER_KG = 2.2046226218;
  const kgToUnit = (kg, unit) => (unit === "lb" ? kg * LB_PER_KG : kg);
  const unitToKg = (v, unit) => (unit === "lb" ? Number(v) / LB_PER_KG : Number(v));
  const round1 = (x) => Math.round(x * 10) / 10;
  const cleanKg = (v) => { const n = Number(v); return Number.isFinite(n) && n >= KG_MIN && n <= KG_MAX ? round1(n) : null; };
  function cleanSeries(raw, max, step) {
    const out = {};
    if (raw && typeof raw === "object") {
      for (const [k, v] of Object.entries(raw)) {
        const n = Number(v);
        if (cleanKey(k, null) && Number.isFinite(n) && n > 0) out[k] = Math.min(max, Math.round(n / step) * step);
      }
    }
    return out;
  }
  const cleanTime = (v) => (typeof v === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(v) ? v : null);
  function cleanSleepTimes(raw) {
    const out = {};
    if (raw && typeof raw === "object") {
      for (const [k, v] of Object.entries(raw)) {
        const bed = v && cleanTime(v.bed), wake = v && cleanTime(v.wake);
        if (cleanKey(k, null) && bed && wake && bed !== wake) out[k] = { bed, wake };
      }
    }
    return out;
  }
  /** Durée entre l'heure du coucher et celle du lever (le lever est le lendemain si l'heure est plus petite), en minutes. */
  function sleepDuration(bed, wake) {
    const b = cleanTime(bed), w = cleanTime(wake);
    if (!b || !w || b === w) return null;
    const m = (x) => Number(x.slice(0, 2)) * 60 + Number(x.slice(3));
    return (m(w) - m(b) + 1440) % 1440;
  }
  function cleanMeasures(raw) {
    const out = {};
    for (const id of ["waist", "hips", "chest", "arm", "thigh"]) {
      const src = raw && raw[id];
      if (!src || typeof src !== "object") continue;
      const m = {};
      for (const [k, v] of Object.entries(src)) { const n = Number(v); if (cleanKey(k, null) && Number.isFinite(n) && n >= 5 && n <= 300) m[k] = Math.round(n * 10) / 10; }
      if (Object.keys(m).length) out[id] = m;
    }
    return out;
  }
  function cleanBody(raw) {
    const b = raw && typeof raw === "object" ? raw : {};
    const weights = {};
    if (b.weights && typeof b.weights === "object") {
      for (const [k, v] of Object.entries(b.weights)) { const kg = cleanKg(v); if (cleanKey(k, null) && kg) weights[k] = kg; }
    }
    const g = b.goal && typeof b.goal === "object" ? b.goal : {};
    const waterMl = Math.min(8000, Math.max(250, Math.round(Number(g.waterMl) / 50) * 50 || 2000));
    const sleepMin = Math.min(960, Math.max(180, Math.round(Number(g.sleepMin) / 15) * 15 || 480));
    return {
      unit: b.unit === "lb" ? "lb" : "kg",
      weights,
      water: cleanSeries(b.water, 20000, 50),
      sleep: cleanSeries(b.sleep, 1440, 5),
      sleepTimes: cleanSleepTimes(b.sleepTimes),
      measures: cleanMeasures(b.measures),
      goal: { weight: cleanKg(g.weight), startKg: cleanKg(g.startKg), waterMl, sleepMin },
    };
  }
  function body(state) { if (!state.body) state.body = cleanBody(null); return state.body; }

  /** Enregistre (ou efface si kg est vide) le poids d'un jour. Renvoie false si la valeur est refusée. */
  function setWeight(state, key, kg) {
    const b = body(state);
    if (kg === null || kg === "" || kg === undefined) { delete b.weights[key]; return true; }
    const v = cleanKg(kg);
    if (!v || !cleanKey(key, null)) return false;
    b.weights[key] = v;
    return true;
  }
  /** Fixe le poids cible (null pour le retirer). Le poids de départ est celui du dernier relevé à ce moment-là. */
  function setWeightGoal(state, kg, todayKey) {
    const b = body(state);
    if (kg === null || kg === "" || kg === undefined) { b.goal.weight = null; b.goal.startKg = null; return true; }
    const v = cleanKg(kg);
    if (!v) return false;
    b.goal.weight = v;
    const last = latestWeight(state, todayKey);
    b.goal.startKg = last ? last.kg : null;
    return true;
  }
  function latestWeight(state, todayKey) {
    const w = body(state).weights;
    const k = Object.keys(w).filter((d) => !todayKey || d <= todayKey).sort().pop();
    return k ? { key: k, kg: w[k] } : null;
  }
  /** Résumé du suivi du poids : dernier relevé, départ, écart, progression vers la cible, tendance sur 7 jours. */
  function weightInfo(state, todayKey) {
    const b = body(state);
    const keys = Object.keys(b.weights).sort();
    const last = latestWeight(state, todayKey);
    if (!last) return { last: null, count: keys.length, goal: b.goal.weight };
    const first = { key: keys[0], kg: b.weights[keys[0]] };
    const start = b.goal.startKg || first.kg;
    const goal = b.goal.weight;
    let pct = null, reached = false, remaining = null, direction = null;
    if (goal) {
      remaining = round1(last.kg - goal);
      if (Math.abs(start - goal) < 0.05) { direction = "keep"; pct = 1; reached = Math.abs(remaining) <= 0.5; }
      else {
        direction = goal < start ? "lose" : "gain";
        pct = Math.max(0, Math.min(1, (start - last.kg) / (start - goal)));
        reached = direction === "lose" ? last.kg <= goal : last.kg >= goal;
      }
    }
    const avg = (from, to) => {
      const v = keys.filter((k) => k > addDays(todayKey, -to) && k <= addDays(todayKey, -from)).map((k) => b.weights[k]);
      return v.length ? v.reduce((a, c) => a + c, 0) / v.length : null;
    };
    const cur7 = avg(0, 7), prev7 = avg(7, 14);
    return { last, first, start, goal, remaining, pct, reached, direction, count: keys.length, change: round1(last.kg - start), trend: cur7 !== null && prev7 !== null ? round1(cur7 - prev7) : null };
  }
  /** Relevés de poids triés (pour la courbe), limités aux `days` derniers jours. */
  function weightSeries(state, todayKey, days) {
    const w = body(state).weights, from = addDays(todayKey, -(days - 1));
    return Object.keys(w).filter((k) => k >= from && k <= todayKey).sort().map((k) => ({ key: k, kg: w[k] }));
  }

  /** Ajoute (ou retire si négatif) de l'eau pour un jour, en ml. */
  function addWater(state, key, ml) {
    const b = body(state);
    const v = Math.max(0, Math.min(20000, Math.round(((b.water[key] || 0) + Number(ml)) / 50) * 50));
    if (v > 0) b.water[key] = v; else delete b.water[key];
    return v;
  }
  /** Durée de sommeil (en minutes) de la nuit qui précède le jour `key`. 0 ou vide : efface. */
  function setSleep(state, key, minutes) {
    const b = body(state);
    const n = Math.round(Number(minutes) / 5) * 5;
    if (!Number.isFinite(n) || n <= 0) { delete b.sleep[key]; delete b.sleepTimes[key]; return true; }
    if (n > 1440) return false;
    b.sleep[key] = n;
    delete b.sleepTimes[key]; // saisie directe de la durée : les horaires ne correspondent plus
    return true;
  }
  /** Enregistre le coucher et le lever (« HH:MM ») et calcule la durée. Renvoie la durée en minutes, ou null si les heures sont invalides. */
  function setSleepTimes(state, key, bed, wake) {
    const b = body(state);
    const d = sleepDuration(bed, wake);
    if (!d || !cleanKey(key, null)) return null;
    b.sleep[key] = d;
    b.sleepTimes[key] = { bed, wake };
    return d;
  }
  function setBodyGoals(state, patch) {
    const g = body(state).goal;
    if (patch.waterMl !== undefined) g.waterMl = cleanBody({ goal: { waterMl: patch.waterMl } }).goal.waterMl;
    if (patch.sleepMin !== undefined) g.sleepMin = cleanBody({ goal: { sleepMin: patch.sleepMin } }).goal.sleepMin;
  }
  /** Eau et sommeil sur les 7 derniers jours (aujourd'hui en dernier) avec les moyennes. */
  function bodyWeek(state, todayKey) {
    const b = body(state);
    const days = [];
    for (let i = 6; i >= 0; i--) { const key = addDays(todayKey, -i); days.push({ key, water: b.water[key] || 0, sleep: b.sleep[key] || 0 }); }
    const avg = (f) => { const v = days.map(f).filter((x) => x > 0); return v.length ? Math.round(v.reduce((a, c) => a + c, 0) / v.length) : 0; };
    return { days, waterAvg: avg((d) => d.water), sleepAvg: avg((d) => d.sleep), waterGoal: b.goal.waterMl, sleepGoal: b.goal.sleepMin };
  }

  /* ---------- v14 : défis « sans… » (chrono d'abstinence) ---------- */
  const DAY_MS = 86400000;
  const CHALLENGE_MAX = 12;
  const CHALLENGE_MILESTONES = [1, 3, 7, 14, 30, 60, 90, 180, 365]; // en jours
  const CHALLENGE_TEMPLATES = [
    { name: "Sans alcool", emoji: "🥃" },
    { name: "Sans bière", emoji: "🍺" },
    { name: "Sans vin", emoji: "🍷" },
    { name: "Sans sucre", emoji: "🍬" },
    { name: "Sans viande", emoji: "🥩" },
    { name: "Sans café", emoji: "☕" },
    { name: "Sans soda", emoji: "🥤" },
    { name: "Sans grignotage", emoji: "🍪" },
    { name: "Sans fast-food", emoji: "🍔" },
  ];
  const cleanText = (v, max) => String(v === undefined || v === null ? "" : v).replace(/\s+/g, " ").trim().slice(0, max);
  const cleanEmoji = (v) => Array.from(cleanText(v, 16)).slice(0, 2).join("") || "🚫";
  function cleanChallenges(raw) {
    const out = [];
    for (const c of Array.isArray(raw) ? raw : []) {
      const start = c && cleanMs(c.start), name = c && cleanText(c.name, 40);
      if (!start || !name || out.length >= CHALLENGE_MAX) continue;
      const id = cleanText(c.id, 24) || "c" + start;
      if (out.some((x) => x.id === id)) continue;
      out.push({ id, name, emoji: cleanEmoji(c.emoji), start, best: Math.max(0, Math.round(Number(c.best)) || 0), resets: Math.max(0, Math.min(9999, Math.round(Number(c.resets)) || 0)), since: cleanMs(c.since) || start, goalId: cleanText(c.goalId, 40) || null, pausedAt: cleanMs(c.pausedAt) || null, relapses: (Array.isArray(c.relapses) ? c.relapses : []).map(cleanMs).filter(Boolean).slice(-30) });
    }
    return out;
  }
  function challenges(state) { if (!state.challenges) state.challenges = []; return state.challenges; }

  /** Ajoute un défi qui démarre à `startMs` (maintenant par défaut). Renvoie son id, ou null (nom vide, doublon, trop de défis). */
  function addChallenge(state, name, emoji, nowMs, startMs) {
    const list = challenges(state), n = cleanText(name, 40);
    if (!n || list.length >= CHALLENGE_MAX) return null;
    if (list.some((c) => c.name.toLowerCase() === n.toLowerCase())) return null;
    const start = Math.min(Math.round(startMs || nowMs), Math.round(nowMs));
    let id = "c" + Math.round(nowMs).toString(36), i = 0;
    while (list.some((c) => c.id === id)) id = "c" + Math.round(nowMs).toString(36) + "-" + ++i;
    list.push({ id, name: n, emoji: cleanEmoji(emoji), start, best: 0, resets: 0, since: start, goalId: null, pausedAt: null, relapses: [] });
    return id;
  }
  function removeChallenge(state, id) {
    const list = challenges(state), i = list.findIndex((c) => c.id === id);
    if (i >= 0) list.splice(i, 1);
    return i >= 0;
  }
  /** Corrige l'heure de début du défi en cours (jamais dans le futur). */
  function setChallengeStart(state, id, startMs, nowMs) {
    const c = challenges(state).find((x) => x.id === id);
    if (!c || !cleanMs(startMs)) return false;
    c.start = Math.min(Math.round(startMs), Math.round(nowMs));
    return true;
  }
  /** « J'ai craqué » : le meilleur temps est conservé, le chrono repart de zéro. Renvoie la durée tenue. */
  function relapseChallenge(state, id, nowMs) {
    const c = challenges(state).find((x) => x.id === id);
    if (!c) return null;
    const held = Math.max(0, (c.pausedAt || Math.round(nowMs)) - c.start);
    c.best = Math.max(c.best, held);
    c.resets++;
    c.relapses.push(Math.round(nowMs));
    if (c.relapses.length > 30) c.relapses.splice(0, c.relapses.length - 30);
    c.start = Math.round(nowMs);
    c.pausedAt = null;
    return held;
  }
  /** Temps tenu, record, paliers atteints et progression vers le prochain palier. */
  function challengeInfo(c, nowMs) {
    const elapsed = Math.max(0, (c.pausedAt || nowMs) - c.start);
    const days = elapsed / DAY_MS;
    const reached = CHALLENGE_MILESTONES.filter((d) => days >= d);
    const next = CHALLENGE_MILESTONES.find((d) => days < d) || null;
    const prev = reached.length ? reached[reached.length - 1] : 0;
    return {
      elapsed, paused: !!c.pausedAt, best: Math.max(c.best, elapsed), resets: c.resets,
      isRecord: c.resets > 0 && elapsed >= c.best && elapsed > 0,
      reached, next, pct: next ? (days - prev) / (next - prev) : 1,
    };
  }

  /* ---------- v16 : onglets, rappels, mesures, habitudes, défis ---------- */
  const TAB_IDS = ["calendar", "stats", "fasting", "body", "badges"];
  function cleanTabs(raw) {
    const r = raw && typeof raw === "object" ? raw : {};
    const order = [];
    for (const id of Array.isArray(r.order) ? r.order : []) if (TAB_IDS.includes(id) && !order.includes(id)) order.push(id);
    for (const id of TAB_IDS) if (!order.includes(id)) order.push(id);
    const hidden = (Array.isArray(r.hidden) ? r.hidden : []).filter((id, i, a) => TAB_IDS.includes(id) && id !== "body" && a.indexOf(id) === i);
    return { order, hidden };
  }
  /** Onglets affichés, dans l'ordre choisi (« Aujourd'hui » est toujours en premier ; « Corps » suit son propre réglage). */
  function visibleTabs(settings) {
    const t = settings.tabs || cleanTabs(null);
    if (settings.simple) return ["today"].concat(t.order.filter((id) => id === "calendar" || id === "stats" || id === "badges"));
    return ["today"].concat(t.order.filter((id) => (id === "body" ? settings.bodyTab : !t.hidden.includes(id))));
  }
  function moveTab(settings, id, dir) {
    const o = settings.tabs.order, i = o.indexOf(id), j = i + (dir < 0 ? -1 : 1);
    if (i < 0 || j < 0 || j >= o.length) return false;
    [o[i], o[j]] = [o[j], o[i]];
    return true;
  }
  function setTabVisible(settings, id, visible) {
    if (!TAB_IDS.includes(id)) return false;
    if (id === "body") { settings.bodyTab = !!visible; return true; }
    const h = settings.tabs.hidden.filter((x) => x !== id);
    if (!visible) h.push(id);
    settings.tabs.hidden = h;
    return true;
  }

  const cleanHHMM = (v, d) => (typeof v === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(v) ? v : d);
  function cleanReminders(raw) {
    const r = raw && typeof raw === "object" ? raw : {};
    const w = r.water || {}, g = r.weigh || {}, b = r.bed || {};
    const from = cleanHHMM(w.from, "09:00"), to = cleanHHMM(w.to, "20:00");
    return {
      water: { enabled: !!w.enabled, from: from < to ? from : "09:00", to: from < to ? to : "20:00", everyH: Math.min(6, Math.max(1, Math.round(Number(w.everyH)) || 2)), last: cleanMs(w.last) || 0 },
      weigh: { enabled: !!g.enabled, day: Number.isInteger(g.day) && g.day >= 0 && g.day <= 6 ? g.day : 0, time: cleanHHMM(g.time, "08:00"), lastKey: cleanKey(g.lastKey, "") || "" },
      bed: { enabled: !!b.enabled, time: cleanHHMM(b.time, "22:30"), lastKey: cleanKey(b.lastKey, "") || "" },
    };
  }
  /**
   * Rappels à envoyer maintenant (liste de « water » | « weigh » | « bed »).
   *  - eau : dans la plage horaire, toutes les N heures, tant que l'objectif du jour n'est pas atteint
   *  - pesée : le jour choisi, à partir de l'heure choisie, si aucun poids n'est noté aujourd'hui
   *  - coucher : chaque soir à l'heure choisie
   */
  function dueReminders(state, now) {
    const rs = state.settings.reminders, key = dateKey(now), b = body(state);
    const hhmm = String(now.getHours()).padStart(2, "0") + ":" + String(now.getMinutes()).padStart(2, "0");
    const out = [];
    const w = rs.water;
    if (w.enabled && hhmm >= w.from && hhmm <= w.to && (b.water[key] || 0) < b.goal.waterMl && now.getTime() - w.last >= w.everyH * 3600000) out.push("water");
    const g = rs.weigh;
    if (g.enabled && (now.getDay() + 6) % 7 === g.day && hhmm >= g.time && g.lastKey !== key && !b.weights[key]) out.push("weigh");
    if (rs.bed.enabled && hhmm >= rs.bed.time && rs.bed.lastKey !== key) out.push("bed");
    return out;
  }
  function markReminder(state, kind, now) {
    const r = state.settings.reminders[kind];
    if (!r) return;
    if (kind === "water") r.last = now.getTime(); else r.lastKey = dateKey(now);
  }

  /* Mesures du corps (cm ; pouces si l'unité de poids est en lb) */
  const MEASURES = [
    { id: "waist", name: "Tour de taille" }, { id: "hips", name: "Tour de hanches" }, { id: "chest", name: "Tour de poitrine" },
    { id: "arm", name: "Tour de bras" }, { id: "thigh", name: "Tour de cuisse" },
  ];
  const cmToUnit = (cm, unit) => (unit === "lb" ? cm / 2.54 : cm);
  const unitToCm = (v, unit) => (unit === "lb" ? Number(v) * 2.54 : Number(v));
  const cleanCm = (v) => { const n = Number(v); return Number.isFinite(n) && n >= 5 && n <= 300 ? round1(n) : null; };
  function setMeasure(state, id, key, cm) {
    if (!MEASURES.some((m) => m.id === id)) return false;
    const b = body(state);
    if (!b.measures[id]) b.measures[id] = {};
    if (cm === null || cm === "" || cm === undefined) { delete b.measures[id][key]; return true; }
    const v = cleanCm(cm);
    if (!v || !cleanKey(key, null)) return false;
    b.measures[id][key] = v;
    return true;
  }
  function measureSeries(state, id, todayKey, days) {
    const m = body(state).measures[id] || {}, from = addDays(todayKey, -(days - 1));
    return Object.keys(m).filter((k) => k >= from && k <= todayKey).sort().map((k) => ({ key: k, cm: m[k] }));
  }
  function measureInfo(state, id, todayKey) {
    const m = body(state).measures[id] || {};
    const keys = Object.keys(m).sort();
    const lastKey = keys.filter((k) => k <= todayKey).pop();
    if (!lastKey) return { last: null, count: keys.length };
    return { last: { key: lastKey, cm: m[lastKey] }, first: { key: keys[0], cm: m[keys[0]] }, change: round1(m[lastKey] - m[keys[0]]), count: keys.length };
  }

  /* Habitudes : carte de chaleur et comparaison de réussite */
  /** `weeks` colonnes de 7 jours (lundi en premier) se terminant par la semaine en cours. level : 0 rien, 1 à 4 selon la part de l'objectif. */
  function heatmap(state, todayKey, kind, weeks) {
    const b = body(state), data = kind === "sleep" ? b.sleep : b.water, goal = kind === "sleep" ? b.goal.sleepMin : b.goal.waterMl;
    const monday = addDays(todayKey, -((parseKey(todayKey).getDay() + 6) % 7));
    const cols = [];
    for (let w = weeks - 1; w >= 0; w--) {
      const col = [];
      for (let d = 0; d < 7; d++) {
        const key = addDays(monday, -7 * w + d), v = data[key] || 0, p = v / goal;
        col.push({ key, value: v, future: key > todayKey, level: !v ? 0 : p < 0.5 ? 1 : p < 0.8 ? 2 : p < 1 ? 3 : 4 });
      }
      cols.push(col);
    }
    return cols;
  }
  /**
   * « Les jours où tu dors au moins X h, tu valides ta journée N % du temps contre M % sinon. »
   * Sur les `days` derniers jours (aujourd'hui exclu), jours avec objectifs prévus et donnée renseignée ; null si l'échantillon est trop petit.
   */
  function correlation(state, todayKey, kind, days) {
    const b = body(state), data = kind === "sleep" ? b.sleep : b.water;
    const threshold = kind === "sleep" ? 420 : b.goal.waterMl;
    const hi = { n: 0, done: 0 }, lo = { n: 0, done: 0 };
    for (let i = 1; i <= days; i++) {
      const key = addDays(todayKey, -i), v = data[key];
      if (!v) continue;
      const st = dayStatus(state, key);
      if (st !== "done" && st !== "partial" && st !== "none") continue;
      const g = v >= threshold ? hi : lo;
      g.n++; if (st === "done") g.done++;
    }
    if (hi.n < 3 || lo.n < 3) return null;
    return { threshold, hi: { n: hi.n, rate: Math.round((hi.done / hi.n) * 100) }, lo: { n: lo.n, rate: Math.round((lo.done / lo.n) * 100) } };
  }

  /* Défis : pause, lien avec un objectif, récapitulatif de la semaine */
  function pauseChallenge(state, id, nowMs) {
    const c = challenges(state).find((x) => x.id === id);
    if (!c || c.pausedAt) return false;
    c.pausedAt = Math.round(nowMs);
    return true;
  }
  function resumeChallenge(state, id, nowMs) {
    const c = challenges(state).find((x) => x.id === id);
    if (!c || !c.pausedAt) return false;
    c.start += Math.max(0, Math.round(nowMs) - c.pausedAt); // la pause n'est pas comptée
    c.pausedAt = null;
    return true;
  }
  function setChallengeGoal(state, id, goalId) {
    const c = challenges(state).find((x) => x.id === id);
    if (!c) return false;
    c.goalId = goalId && state.goals.some((g) => g.id === goalId) ? goalId : null;
    return true;
  }
  /** Récapitulatif des 7 derniers jours pour chaque défi. */
  function challengeRecap(state, nowMs) {
    return challenges(state).map((c) => {
      const eff = c.pausedAt || nowMs, elapsed = Math.max(0, eff - c.start);
      const weekAgo = nowMs - 7 * DAY_MS;
      return {
        id: c.id, name: c.name, emoji: c.emoji,
        days: Math.min(7, Math.floor(elapsed / DAY_MS)),
        relapses: c.relapses.filter((t) => t >= weekAgo).length,
        milestones: CHALLENGE_MILESTONES.filter((m) => { const at = c.start + m * DAY_MS; return at > weekAgo && at <= eff; }),
      };
    });
  }

  /* ---------- v21 : objectifs du mois, réparation de série, bilans ---------- */
  const MONTH_METRICS = ["km", "min", "lengths", "count"];
  const MONTH_GOAL_MAX = 6;
  function cleanMonthGoals(raw) {
    const out = [];
    for (const g of Array.isArray(raw) ? raw : []) {
      if (!g || typeof g !== "object") continue;
      const name = cleanText(g.name, 30), target = Number(g.target);
      const goalId = cleanText(g.goalId, 40) || "";
      if (!name || !(target > 0) || target > 100000 || (!goalId && !MONTH_METRICS.includes(g.metric))) continue;
      out.push({ id: cleanText(g.id, 40) || "m" + out.length, name, emoji: cleanEmoji(g.emoji || "🎯"), metric: MONTH_METRICS.includes(g.metric) ? g.metric : "km", goalId, target: Math.round(target * 10) / 10, match: cleanText(g.match, 30) || "" });
      if (out.length >= MONTH_GOAL_MAX) break;
    }
    return out;
  }
  function addMonthGoal(state, o) {
    const list = state.monthGoals || (state.monthGoals = []);
    if (list.length >= MONTH_GOAL_MAX) return null;
    const c = cleanMonthGoals([{ id: "m" + Date.now().toString(36) + list.length, ...o }]);
    if (!c.length) return null;
    list.push(c[0]);
    return c[0];
  }
  function removeMonthGoal(state, id) {
    const i = (state.monthGoals || []).findIndex((g) => g.id === id);
    if (i < 0) return false;
    state.monthGoals.splice(i, 1);
    return true;
  }
  /** Progression d'un objectif du mois (somme des activités ponctuelles du mois de `todayKey`, filtrées par nom si `match`). */
  function monthGoalProgress(state, g, todayKey) {
    const ym = todayKey.slice(0, 7), m = (g.match || "").toLowerCase();
    let value = 0;
    if (g.goalId) {
      for (const [k, logs] of Object.entries(state.logs || {})) if (k.slice(0, 7) === ym) value += Number((logs || {})[g.goalId]) || 0;
    } else for (const [k, list] of Object.entries(state.extras || {})) {
      if (k.slice(0, 7) !== ym) continue;
      for (const e of list) {
        if (m && !e.name.toLowerCase().includes(m)) continue;
        value += g.metric === "km" ? e.km || 0 : g.metric === "min" ? e.minutes || 0 : g.metric === "lengths" ? e.lengths || 0 : 1;
      }
    }
    value = Math.round(value * 10) / 10;
    return { value, target: g.target, pct: Math.min(100, Math.round((value / g.target) * 100)), done: value >= g.target };
  }

  /** Réparation de série : 1 par mois, pour le dernier jour manqué (il y a 3 jours au plus) qui a coupé une série d'au moins 2 jours. */
  function repairInfo(state, todayKey) {
    const sim = simulate(state, todayKey);
    const used = Object.values(state.repairs || {}).some((u) => u.slice(0, 7) === todayKey.slice(0, 7));
    const b = sim.broken;
    const candidate = b && b.run >= 2 && daysBetween(b.key, todayKey) <= 3 ? b : null;
    return { candidate, usedThisMonth: used, can: !!candidate && !used };
  }
  function repairStreak(state, todayKey) {
    const r = repairInfo(state, todayKey);
    if (!r.can) return false;
    if (!state.repairs) state.repairs = {};
    state.repairs[r.candidate.key] = todayKey;
    return true;
  }
  const cleanRepairs = (raw) => {
    const out = {};
    if (raw && typeof raw === "object") for (const [k, u] of Object.entries(raw)) if (cleanKey(k, null) && cleanKey(u, null)) out[k] = u;
    return out;
  };

  /** Bilan d'une période (mois ou année) : journées, totaux par objectif, activités ponctuelles, corps. */
  function periodReport(state, from, to) {
    let planned = 0, done = 0;
    const goals = new Map();
    for (let k = from; k <= to; k = addDays(k, 1)) {
      const s = dayStatus(state, k);
      if (s !== "rest" && s !== "pause") planned++;
      if (s === "done") done++;
      for (const [id, v] of Object.entries(state.logs[k] || {})) goals.set(id, (goals.get(id) || 0) + v);
    }
    const gl = state.goals.filter((g) => goals.has(g.id)).map((g) => ({ id: g.id, name: g.name, emoji: g.emoji, unit: g.unit, value: Math.round(goals.get(g.id) * 100) / 100 }));
    let xc = 0, xmin = 0, xkm = 0, xlen = 0;
    for (const [k, list] of Object.entries(state.extras || {})) {
      if (k < from || k > to) continue;
      for (const e of list) { xc++; xmin += e.minutes || 0; xkm += e.km || 0; xlen += e.lengths || 0; }
    }
    const b = body(state), inR = (d) => Object.keys(d).filter((k) => k >= from && k <= to).sort();
    const wk = inR(b.weights), wa = inR(b.water), sl = inR(b.sleep);
    const avg = (d, ks) => (ks.length ? Math.round(ks.reduce((a, k) => a + d[k], 0) / ks.length) : null);
    return {
      from, to, planned, done, goals: gl,
      extras: { count: xc, minutes: xmin, km: Math.round(xkm * 10) / 10, lengths: xlen },
      weight: wk.length ? { first: b.weights[wk[0]], last: b.weights[wk[wk.length - 1]], n: wk.length } : null,
      waterAvg: avg(b.water, wa), sleepAvg: avg(b.sleep, sl),
      fasts: state.fasting.history.filter((f) => dateKey(new Date(f.start)) >= from && dateKey(new Date(f.start)) <= to).length,
    };
  }
  const monthReport = (state, ym) => { const [y, m] = ym.split("-").map(Number); return periodReport(state, ym + "-01", ym + "-" + String(new Date(y, m, 0).getDate()).padStart(2, "0")); };
  /** 12 mois d'une année : nombre de journées validées par mois (pour le graphique du bilan annuel). */
  function yearMonths(state, year) {
    return Array.from({ length: 12 }, (_, i) => { const r = monthReport(state, year + "-" + String(i + 1).padStart(2, "0")); return { month: i + 1, done: r.done, planned: r.planned }; });
  }

  /** Grille des 12 derniers mois : colonnes = semaines (lundi → dimanche), la dernière contient aujourd'hui. */
  function yearGrid(state, todayKey, weeks) {
    const n = weeks || 53;
    const sim = simulate(state, todayKey);
    let key = addDays(weekStart(todayKey), -7 * (n - 1));
    const cols = [];
    for (let w = 0; w < n; w++) {
      const col = [];
      for (let i = 0; i < 7; i++) {
        col.push({ key, status: dayStatusWith(state, key, sim, todayKey) });
        key = addDays(key, 1);
      }
      cols.push(col);
    }
    return cols;
  }
  function yearSummary(cols) {
    let done = 0, frozen = 0;
    cols.forEach((c) => c.forEach((d) => { if (d.status === "done") done++; else if (d.status === "frozen") frozen++; }));
    return { done, frozen };
  }

  /** Faut-il rappeler d'exporter une sauvegarde ? (au moins 3 jours de données, dernier export > 14 jours ou jamais après 7 jours d'usage) */
  function backupDue(state, todayKey, everyDays) {
    const every = everyDays || 14;
    const days = Object.keys(state.logs).filter((k) => Object.keys(state.logs[k]).length).sort();
    if (days.length < 3) return { due: false, days: null };
    const snooze = state.settings.exportSnoozedUntil;
    if (snooze && snooze > todayKey) return { due: false, days: null };
    const last = state.settings.lastExport;
    if (last) {
      const d = daysBetween(last, todayKey);
      return { due: d >= every, days: d };
    }
    return { due: daysBetween(days[0], todayKey) >= 7, days: null };
  }
  function snoozeExport(state, todayKey, days) { state.settings.exportSnoozedUntil = addDays(todayKey, days || 7); }
  function markExported(state, todayKey) { state.settings.lastExport = todayKey; delete state.settings.exportSnoozedUntil; }

  /**
   * Séance guidée : enchaîne les objectifs du jour pas encore atteints, avec un repos entre chaque étape.
   * Étapes : { kind: "warmup"|"work"|"rest", ... }. Un exercice « séries × reps » donne une étape par série.
   */
  const WARMUP_SECONDS = 120;
  function buildSession(state, key, opts) {
    const o = Object.assign({ rest: 60, warmup: true }, opts || {});
    const work = [];
    for (const g of goalsFor(state, key)) {
      if (isGoalDone(state, key, g)) continue;
      const c = cfg(g, key), v = getValue(state, key, g.id);
      const base = { kind: "work", goalId: g.id, name: g.name, emoji: g.emoji, unit: g.unit, timed: g.unit === "s" };
      if (c.sets) {
        for (let i = Math.floor(v / c.reps); i < c.sets; i++) work.push(Object.assign({}, base, { amount: c.reps, set: i + 1, sets: c.sets }));
      } else {
        const left = Math.round((targetOn(g, key) - v) * 100) / 100;
        if (left > 0) work.push(Object.assign({}, base, { amount: left }));
      }
    }
    const steps = [];
    if (o.warmup && work.length) steps.push({ kind: "warmup", seconds: WARMUP_SECONDS });
    work.forEach((w, i) => {
      steps.push(w);
      if (i < work.length - 1 && o.rest > 0) steps.push({ kind: "rest", seconds: o.rest });
    });
    return steps;
  }
  /** Ce que la séance a accompli : { goalId: quantité }, à partir des quantités faites étape par étape. */
  function sessionTotals(done) {
    const out = {};
    (done || []).forEach((d) => { if (d.goalId && d.amount > 0) out[d.goalId] = Math.round(((out[d.goalId] || 0) + d.amount) * 100) / 100; });
    return out;
  }

  return {
    EPOCH, ALL_DAYS, MAX_FREEZES, FREEZE_EVERY, STATE_VERSION, MILESTONES, PROGRAMS, TEMPLATES,
    setTranslator, setLocale, firstGrapheme,
    dateKey, parseKey, addDays, daysBetween, weekday, weekStart,
    makeGoal, goalFromTemplate, defaultGoals, scaleTarget, onboardingGoals,
    cfg, targetOn, stepFor, setGoalConfig, isActive, archiveGoal, activeGoals,
    pauseOn, startPause, endPause, removePause,
    programTargets, startProgram, programInfo, leaveProgram, milestoneCrossed,
    goalsFor, weeklyGoals,
    getValue, setValue, addValue, isGoalDone, weekValue, monthValue, linkedProgress, autoLinkWeekly, isWeeklyDone, totalValue, weeklyTotals,
    dayStatus, dayStatusWith, simulate, currentStreak, bestStreak, totalDoneDays, lastDays, monthGrid,
    nextTarget, suggestions, acceptSuggestion, dismissSuggestion, badges,
    setNote, getNote, weekChallenge, xpInfo, weekSummary, recap,
    ACCENTS, FLAMES, flameUnlocked, activeFlame, copyableFrom, canCopyYesterday, copyYesterday,
    bestDay, isRecord, records, moveGoal, addMonthGoal, removeMonthGoal, monthGoalProgress, MONTH_METRICS, repairInfo, repairStreak, periodReport, monthReport, yearMonths, extraRecords, addExtra, updateExtra, POOL_M, removeExtra, extrasOn, recentExtras, EXTRA_XP, habits, toCSV,
    kgToUnit, unitToKg, setWeight, setWeightGoal, latestWeight, weightInfo, weightSeries, addWater, setSleep, setSleepTimes, sleepDuration, setBodyGoals, bodyWeek,
    TAB_IDS, visibleTabs, moveTab, setTabVisible, dueReminders, markReminder, MEASURES, cmToUnit, unitToCm, setMeasure, measureSeries, measureInfo, heatmap, correlation, pauseChallenge, resumeChallenge, setChallengeGoal, challengeRecap,
    CHALLENGE_TEMPLATES, CHALLENGE_MAX, CHALLENGE_MILESTONES, addChallenge, removeChallenge, setChallengeStart, relapseChallenge, challengeInfo,
    FAST_PRESETS, FAST_MIN_H, FAST_MAX_H, startFast, setFastHours, setFastStart, stopFast, cancelFast, fastInfo, fastStats, yearGrid, yearSummary, backupDue, snoozeExport, markExported,
    WARMUP_SECONDS, buildSession, sessionTotals,
    freshState, sanitizeState,
  };
});
