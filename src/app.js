(function () {
  "use strict";
  const L = window.Logic;
  const STORAGE_KEY = "flammesport:v1";
  const DAY_LETTERS = ["L", "M", "M", "J", "V", "S", "D"];

  /* ---------- Stockage ---------- */
  function load() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) return L.sanitizeState(JSON.parse(raw));
    } catch (e) { /* données corrompues : on repart de zéro */ }
    return L.freshState();
  }
  function save() {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); } catch (e) { /* mode privé */ }
  }

  let state = load();
  let today = L.dateKey(new Date());

  /* ---------- Utilitaires ---------- */
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const fmt = (n) => (Math.round(n * 100) / 100).toString().replace(".", ",");

  let toastTimer;
  function toast(msg) {
    const t = $("toast");
    t.textContent = msg;
    t.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.classList.remove("show"), 2600);
  }

  /* ---------- Confettis ---------- */
  function confetti(count) {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const cv = $("confetti"), ctx = cv.getContext("2d");
    cv.width = innerWidth; cv.height = innerHeight;
    const colors = ["#58cc02", "#ff9600", "#1cb0f6", "#ff4b4b", "#ffc800"];
    const ps = Array.from({ length: count }, () => ({
      x: cv.width / 2, y: cv.height * 0.35,
      vx: (Math.random() - 0.5) * 14, vy: -Math.random() * 12 - 4,
      s: 5 + Math.random() * 6, c: colors[(Math.random() * colors.length) | 0],
      r: Math.random() * 6, vr: (Math.random() - 0.5) * 0.4,
    }));
    let frames = 0;
    (function tick() {
      ctx.clearRect(0, 0, cv.width, cv.height);
      ps.forEach((p) => {
        p.vy += 0.45; p.x += p.vx; p.y += p.vy; p.r += p.vr;
        ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.r);
        ctx.fillStyle = p.c; ctx.fillRect(-p.s / 2, -p.s / 2, p.s, p.s * 0.6);
        ctx.restore();
      });
      if (++frames < 110) requestAnimationFrame(tick);
      else ctx.clearRect(0, 0, cv.width, cv.height);
    })();
  }

  /* ---------- Rendu ---------- */
  function render() {
    renderStreak();
    renderWeek();
    renderStats();
    renderGoals();
  }

  function renderStreak() {
    const n = L.currentStreak(state, today);
    $("streakNum").textContent = n;
    $("streakLabel").textContent = n > 1 ? "jours de suite" : "jour de suite";
    $("streakFlame").classList.toggle("lit", n > 0 || L.dayStatus(state, today) === "done");
  }

  function renderWeek() {
    $("week").innerHTML = L.lastDays(state, today, 7).map((d) => {
      const icon = d.status === "done" ? "🔥" : d.status === "partial" ? "•" : d.status === "rest" ? "zz" : "";
      const cls = ["day", d.status, d.key === today ? "today" : ""].join(" ");
      const label = `${DAY_LETTERS[d.weekday]}`;
      return `<div class="${cls}">${label}<div class="dot" title="${d.key}">${icon}</div></div>`;
    }).join("");
  }

  function renderStats() {
    const best = L.bestStreak(state, today);
    const total = L.totalDoneDays(state, today);
    const doneToday = L.goalsFor(state, today).filter((g) => L.isGoalDone(state, today, g)).length;
    const planned = L.goalsFor(state, today).length;
    $("stats").innerHTML =
      `<div class="stat"><b>${doneToday}/${planned}</b><span>aujourd'hui</span></div>` +
      `<div class="stat"><b>${best}</b><span>record 🏆</span></div>` +
      `<div class="stat"><b>${total}</b><span>jours validés</span></div>`;
  }

  function renderGoals() {
    const d = L.parseKey(today);
    $("todayTitle").textContent = d.toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long" });
    const goals = L.goalsFor(state, today);
    $("restMsg").hidden = goals.length > 0;
    $("goals").innerHTML = goals.map((g) => {
      const v = L.getValue(state, today, g.id);
      const done = v >= g.target;
      const pct = Math.min(100, (v / g.target) * 100);
      return `
      <article class="card ${done ? "done" : ""}" data-id="${esc(g.id)}">
        <div class="card-head">
          <div class="card-emoji">${esc(g.emoji)}</div>
          <div class="card-title">${esc(g.name)}
            <div class="card-sub">${fmt(v)} / ${fmt(g.target)} ${esc(g.unit)}</div>
          </div>
          <div class="card-check">${done ? "✅" : ""}</div>
        </div>
        <div class="bar"><i style="width:${pct}%"></i></div>
        <div class="actions">
          <button class="btn btn-ghost" data-act="minus" aria-label="Retirer ${fmt(g.step)}">−${fmt(g.step)}</button>
          <button class="btn btn-orange" data-act="plus">+${fmt(g.step)} ${esc(g.unit)}</button>
          <button class="btn btn-secondary" data-act="custom" aria-label="Saisir une valeur">✎</button>
          ${done ? "" : `<button class="btn btn-primary" data-act="finish">Fait !</button>`}
        </div>
      </article>`;
    }).join("");
  }

  /* ---------- Actions sur les objectifs ---------- */
  function change(goalId, mutate) {
    const goal = state.goals.find((g) => g.id === goalId);
    const beforeGoal = L.isGoalDone(state, today, goal);
    const beforeDay = L.dayStatus(state, today) === "done";
    mutate(goal);
    save();
    render();
    const afterGoal = L.isGoalDone(state, today, goal);
    const afterDay = L.dayStatus(state, today) === "done";
    if (afterDay && !beforeDay) {
      confetti(160);
      const n = L.currentStreak(state, today);
      toast(`🔥 Journée validée ! ${n} jour${n > 1 ? "s" : ""} de suite`);
    } else if (afterGoal && !beforeGoal) {
      confetti(60);
      toast(`✅ ${goal.name} : objectif atteint !`);
    }
  }

  $("goals").addEventListener("click", (e) => {
    const btn = e.target.closest("button[data-act]");
    if (!btn) return;
    const id = btn.closest(".card").dataset.id;
    const act = btn.dataset.act;
    change(id, (g) => {
      if (act === "plus") L.addValue(state, today, g.id, g.step);
      else if (act === "minus") L.addValue(state, today, g.id, -g.step);
      else if (act === "finish") L.setValue(state, today, g.id, Math.max(g.target, L.getValue(state, today, g.id)));
      else if (act === "custom") {
        const input = prompt(`${g.name} aujourd'hui (${g.unit}) :`, String(L.getValue(state, today, g.id)));
        const val = parseFloat(String(input).replace(",", "."));
        if (input !== null && isFinite(val)) L.setValue(state, today, g.id, val);
      }
    });
  });

  /* ---------- Réglages ---------- */
  const dlg = $("settings");
  $("openSettings").addEventListener("click", () => { renderSettings(); dlg.showModal(); });
  dlg.addEventListener("close", render);

  function renderSettings() {
    $("goalList").innerHTML = state.goals.map((g) => `
      <div class="goal-edit" data-id="${esc(g.id)}">
        <div class="grid">
          <label>Icône<input data-f="emoji" value="${esc(g.emoji)}" maxlength="4"></label>
          <label>Nom<input data-f="name" value="${esc(g.name)}" maxlength="40"></label>
        </div>
        <div class="grid3">
          <label>Objectif<input data-f="target" type="number" min="0.1" step="any" value="${g.target}"></label>
          <label>Unité<input data-f="unit" value="${esc(g.unit)}" maxlength="10"></label>
          <label>Pas du bouton +<input data-f="step" type="number" min="0.1" step="any" value="${g.step}"></label>
        </div>
        <div class="hint">Jours prévus</div>
        <div class="days">
          ${DAY_LETTERS.map((l, i) => `<button type="button" data-day="${i}" class="${g.days.includes(i) ? "on" : ""}">${l}</button>`).join("")}
        </div>
        <button type="button" class="btn btn-ghost" data-del="1">Supprimer cet exercice</button>
      </div>`).join("");
  }

  $("goalList").addEventListener("input", (e) => {
    const f = e.target.dataset.f;
    if (!f) return;
    const g = state.goals.find((x) => x.id === e.target.closest(".goal-edit").dataset.id);
    if (f === "target" || f === "step") {
      const n = parseFloat(e.target.value);
      if (n > 0) g[f] = n;
    } else g[f] = e.target.value;
    save();
  });

  $("goalList").addEventListener("click", (e) => {
    const box = e.target.closest(".goal-edit");
    if (!box) return;
    const g = state.goals.find((x) => x.id === box.dataset.id);
    if (e.target.dataset.day !== undefined) {
      const d = Number(e.target.dataset.day);
      g.days = g.days.includes(d) ? g.days.filter((x) => x !== d) : g.days.concat(d).sort();
      e.target.classList.toggle("on");
      save();
    } else if (e.target.dataset.del) {
      if (confirm(`Supprimer « ${g.name} » ? Son historique sera conservé mais ne comptera plus.`)) {
        state.goals = state.goals.filter((x) => x !== g);
        save(); renderSettings();
      }
    }
  });

  $("addGoal").addEventListener("click", () => {
    state.goals.push({ id: "g" + Date.now(), name: "Nouvel exercice", emoji: "⭐", unit: "rép.", target: 10, step: 5, days: L.ALL_DAYS.slice() });
    save(); renderSettings();
  });

  $("exportBtn").addEventListener("click", () => {
    const blob = new Blob([JSON.stringify(state, null, 2)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `flammesport-${today}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
  });

  $("importFile").addEventListener("change", async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    try {
      const imported = L.sanitizeState(JSON.parse(await file.text()));
      if (confirm("Remplacer tes données actuelles par celles du fichier ?")) {
        state = imported; save(); renderSettings(); render(); toast("Données importées ✅");
      }
    } catch (err) { toast("Fichier invalide ❌"); }
    e.target.value = "";
  });

  $("resetBtn").addEventListener("click", () => {
    if (confirm("Tout effacer (objectifs et historique) ? Cette action est définitive.")) {
      state = L.freshState(); save(); renderSettings(); render();
    }
  });

  /* ---------- Changement de jour ---------- */
  function checkNewDay() {
    const now = L.dateKey(new Date());
    if (now !== today) { today = now; render(); }
  }
  document.addEventListener("visibilitychange", () => { if (!document.hidden) checkNewDay(); });
  setInterval(checkNewDay, 60 * 1000);

  render();
})();
