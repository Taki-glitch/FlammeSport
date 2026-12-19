(function () {
  "use strict";
  const L = window.Logic;
  const STORAGE_KEY = "flammesport:v1"; // même clé que la v1 : les données sont migrées automatiquement
  const DAY_LETTERS = ["L", "M", "M", "J", "V", "S", "D"];
  const ICONS = { done: "🔥", partial: "•", frozen: "❄️", rest: "zz", none: "", future: "" };
  const STATUS_LABEL = {
    done: "journée validée", partial: "en cours", frozen: "série sauvée par un bouclier",
    rest: "jour de repos", none: "rien de validé", future: "à venir",
  };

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
  let viewKey = today;                 // jour affiché / modifié
  let tab = "today";
  const nowD = new Date();
  let cal = { y: nowD.getFullYear(), m: nowD.getMonth() };
  let sim = L.simulate(state, today);

  /* ---------- Utilitaires ---------- */
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const fmt = (n) => (Math.round(n * 100) / 100).toLocaleString("fr-FR");
  const longDate = (key) => L.parseKey(key).toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long" });
  const plural = (n, one, many) => (n > 1 ? many : one);

  let toastTimer;
  function toast(msg) {
    const t = $("toast");
    t.textContent = msg;
    t.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.classList.remove("show"), 2800);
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
    sim = L.simulate(state, today);
    renderHeader();
    renderBanner();
    renderToday();
    renderCalendar();
    renderStatsTab();
    renderBadges();
  }

  function renderHeader() {
    const n = sim.streak;
    $("streakNum").textContent = n;
    $("streakLabel").textContent = plural(n, "jour de suite", "jours de suite");
    $("streakFlame").classList.toggle("lit", n > 0 || L.dayStatus(state, today) === "done");
    const sh = $("shields");
    sh.textContent = "❄️ " + sim.freezes + "/" + L.MAX_FREEZES;
    sh.setAttribute("aria-label", `${sim.freezes} bouclier${plural(sim.freezes, "", "s")} de série sur ${L.MAX_FREEZES}`);
    sh.title = `Bouclier : sauve ta série un jour manqué. +1 tous les ${L.FREEZE_EVERY} jours de suite (max ${L.MAX_FREEZES}).`;
  }

  function renderBanner() {
    const b = $("banner");
    const st = L.dayStatus(state, today);
    const left = L.goalsFor(state, today).filter((g) => !L.isGoalDone(state, today, g)).length;
    if ((st === "none" || st === "partial") && sim.streak > 0 && new Date().getHours() >= 17) {
      b.hidden = false;
      b.textContent = `🔥 Ta série de ${sim.streak} ${plural(sim.streak, "jour", "jours")} est en danger ! Encore ${left} objectif${plural(left, "", "s")} aujourd'hui.` +
        (sim.freezes > 0 ? " Un bouclier ❄️ la protégera si tu manques." : "");
    } else b.hidden = true;
  }

  function dayButton(key, status, extra) {
    const d = L.parseKey(key);
    const cls = ["day", "status-" + status, key === today ? "today" : "", key === viewKey ? "selected" : "", extra || ""].join(" ");
    const label = `${longDate(key)} : ${STATUS_LABEL[status]}`;
    return { cls, label, d };
  }

  function renderToday() {
    // Bande des 7 derniers jours
    $("week").innerHTML = L.lastDays(state, today, 7).map((x) => {
      const { cls, label } = dayButton(x.key, x.status);
      return `<button class="${cls}" data-key="${x.key}" aria-label="${esc(label)}" aria-pressed="${x.key === viewKey}">${DAY_LETTERS[x.weekday]}<div class="dot" aria-hidden="true">${ICONS[x.status]}</div></button>`;
    }).join("");

    // Stats rapides
    const planned = L.goalsFor(state, today);
    const doneToday = planned.filter((g) => L.isGoalDone(state, today, g)).length;
    $("stats").innerHTML =
      `<div class="stat"><b>${doneToday}/${planned.length}</b><span>aujourd'hui</span></div>` +
      `<div class="stat"><b>${sim.best}</b><span>record 🏆</span></div>` +
      `<div class="stat"><b>${sim.total}</b><span>jours validés</span></div>`;

    // Suggestions d'objectifs évolutifs
    const sugg = viewKey !== today ? [] : L.suggestions(state, today);
    $("suggestions").innerHTML = sugg.length ? `
      <div class="card suggest">
        <b>🎯 Prêt pour plus ?</b>
        <div class="hint">7 jours réussis d'affilée : tu peux relever ${sugg.length > 1 ? "ces objectifs" : "cet objectif"}.</div>
        ${sugg.map((x) => `
        <div class="sug-row" data-sid="${esc(x.goalId)}">
          <span>${esc(x.emoji)} ${esc(x.name)} : ${fmt(x.from)} → <b>${fmt(x.to)} ${esc(x.unit)}</b></span>
          <button class="btn btn-primary small" data-sact="accept" aria-label="Relever ${esc(x.name)} à ${fmt(x.to)} ${esc(x.unit)}">Relever</button>
          <button class="btn btn-ghost small" data-sact="later" aria-label="Plus tard pour ${esc(x.name)}">✕</button>
        </div>`).join("")}
      </div>` : "";

    // Titre du jour affiché
    $("dayTitle").textContent = viewKey === today ? "Aujourd'hui · " + longDate(today) : longDate(viewKey);
    $("backToday").hidden = viewKey === today;

    // Objectifs quotidiens
    const goals = L.goalsFor(state, viewKey);
    $("goals").innerHTML = goals.map((g) => cardHTML(g, viewKey, false)).join("");
    $("restMsg").hidden = goals.length > 0;
    $("finishAll").hidden = goals.filter((g) => !L.isGoalDone(state, viewKey, g)).length < 2;

    // Objectifs hebdomadaires
    const weekly = L.weeklyGoals(state, viewKey);
    $("weekly").innerHTML = weekly.length
      ? `<h3 class="sub-title">Objectifs de la semaine</h3><div class="goals">${weekly.map((g) => cardHTML(g, viewKey, true)).join("")}</div>`
      : "";
  }

  function cardHTML(g, key, weekly) {
    const target = L.targetOn(g, key);
    const dayV = L.getValue(state, key, g.id);
    const v = weekly ? L.weekValue(state, key, g.id) : dayV;
    const done = v >= target;
    const pct = Math.min(100, (v / target) * 100);
    const sub = weekly
      ? `${fmt(v)} / ${fmt(target)} ${esc(g.unit)} cette semaine · ce jour : ${fmt(dayV)}`
      : `${fmt(v)} / ${fmt(target)} ${esc(g.unit)}`;
    return `
    <article class="card ${done ? "done" : ""}" data-id="${esc(g.id)}">
      <div class="card-head">
        <div class="card-emoji" aria-hidden="true">${esc(g.emoji)}</div>
        <div class="card-title">${esc(g.name)}<div class="card-sub">${sub}</div></div>
        <div class="card-check" role="img" aria-label="${done ? "objectif atteint" : ""}">${done ? "✅" : ""}</div>
      </div>
      <div class="bar" role="progressbar" aria-label="${esc(g.name)}" aria-valuemin="0" aria-valuemax="${target}" aria-valuenow="${Math.min(v, target)}"><i style="width:${pct}%"></i></div>
      <div class="actions">
        <button class="btn btn-ghost" data-act="minus" aria-label="Retirer ${fmt(g.step)} ${esc(g.unit)} à ${esc(g.name)}">−${fmt(g.step)}</button>
        <button class="btn btn-orange" data-act="plus" aria-label="Ajouter ${fmt(g.step)} ${esc(g.unit)} à ${esc(g.name)}">+${fmt(g.step)} ${esc(g.unit)}</button>
        <button class="btn btn-secondary" data-act="custom" aria-label="Saisir une valeur pour ${esc(g.name)}">✎</button>
        ${!weekly && !done ? `<button class="btn btn-primary" data-act="finish">Fait !</button>` : ""}
      </div>
    </article>`;
  }

  /* ----- Calendrier ----- */
  function renderCalendar() {
    const first = new Date(cal.y, cal.m, 1);
    $("calTitle").textContent = first.toLocaleDateString("fr-FR", { month: "long", year: "numeric" });
    const t = L.parseKey(today);
    $("calNext").disabled = cal.y === t.getFullYear() && cal.m === t.getMonth();
    const head = DAY_LETTERS.map((l) => `<div class="wd" aria-hidden="true">${l}</div>`).join("");
    const cells = L.monthGrid(state, cal.y, cal.m, today).flat().map((c) => {
      const { cls, label, d } = dayButton(c.key, c.status, c.inMonth ? "" : "out");
      return `<button class="${cls}" data-key="${c.key}" aria-label="${esc(label)}" ${c.status === "future" ? "disabled" : ""}><div class="dot"><small aria-hidden="true">${d.getDate()}</small><span aria-hidden="true">${ICONS[c.status]}</span></div></button>`;
    }).join("");
    $("cal").innerHTML = head + cells;
  }

  /* ----- Stats ----- */
  function chartSVG(totals, name) {
    const W = 320, H = 104, top = 14, bottom = 16, n = totals.length;
    const max = Math.max(1, ...totals.map((t) => t.value));
    const bw = W / n;
    const bars = totals.map((t, i) => {
      const h = (t.value / max) * (H - top - bottom);
      const x = i * bw + 6, w = bw - 12, y = H - bottom - h;
      return `<rect class="${i === n - 1 ? "last" : ""}" x="${x}" y="${y}" width="${w}" height="${Math.max(h, t.value > 0 ? 2 : 0)}" rx="4"/>` +
        (t.value > 0 ? `<text x="${x + w / 2}" y="${y - 3}" text-anchor="middle">${fmt(t.value)}</text>` : "");
    }).join("");
    const summary = `${name}, total par semaine sur ${n} semaines : ${totals.map((t) => fmt(t.value)).join(", ")}`;
    return `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(summary)}">${bars}
      <text x="6" y="${H - 3}">il y a ${n - 1} sem.</text><text x="${W - 6}" y="${H - 3}" text-anchor="end">cette semaine</text></svg>`;
  }

  function renderStatsTab() {
    $("statsBig").innerHTML =
      `<div class="stat"><b>${sim.streak}</b><span>série en cours 🔥</span></div>` +
      `<div class="stat"><b>${sim.best}</b><span>record 🏆</span></div>` +
      `<div class="stat"><b>${sim.total}</b><span>jours validés</span></div>`;
    $("charts").innerHTML = state.goals.filter((g) => L.isActive(g, today)).map((g) => {
      const total = L.totalValue(state, g.id);
      const weeks = L.weeklyTotals(state, g.id, today, 8);
      return `<article class="card">
        <div class="chart-total"><b>${esc(g.emoji)} ${esc(g.name)}</b><span>Total : ${fmt(total)} ${esc(g.unit)}</span></div>
        ${chartSVG(weeks, g.name)}
      </article>`;
    }).join("") || `<p class="rest-msg">Aucun exercice pour le moment.</p>`;
  }

  /* ----- Succès ----- */
  function renderBadges() {
    const list = L.badges(state, today);
    $("badges").innerHTML = list.map((b) => `
      <div class="badge ${b.unlocked ? "on" : ""}">
        <div class="be" aria-hidden="true">${esc(b.emoji)}</div>
        <b>${esc(b.title)}</b>
        <span>${b.unlocked ? "Débloqué ✅" : "Verrouillé 🔒"} · ${esc(b.desc)}</span>
        ${b.unlocked ? "" : `<div class="mini" aria-hidden="true"><i style="width:${(b.current / b.goal) * 100}%"></i></div><span>${fmt(b.current)} / ${fmt(b.goal)}</span>`}
      </div>`).join("");
  }

  /* ---------- Navigation ---------- */
  function showTab(name) {
    tab = name;
    ["today", "calendar", "stats", "badges"].forEach((t) => { $("tab-" + t).hidden = t !== name; });
    document.querySelectorAll(".nav button").forEach((b) => {
      const on = b.dataset.tab === name;
      b.classList.toggle("on", on);
      if (on) b.setAttribute("aria-current", "page"); else b.removeAttribute("aria-current");
    });
    scrollTo(0, 0);
  }
  document.querySelector(".nav").addEventListener("click", (e) => {
    const b = e.target.closest("button[data-tab]");
    if (b) showTab(b.dataset.tab);
  });

  function selectDay(key) {
    if (!key || key > today) return;
    viewKey = key;
    render();
    showTab("today");
  }
  $("week").addEventListener("click", (e) => { const b = e.target.closest("button[data-key]"); if (b) selectDay(b.dataset.key); });
  $("cal").addEventListener("click", (e) => { const b = e.target.closest("button[data-key]"); if (b && !b.disabled) selectDay(b.dataset.key); });
  $("backToday").addEventListener("click", () => selectDay(today));
  $("calPrev").addEventListener("click", () => { cal.m--; if (cal.m < 0) { cal.m = 11; cal.y--; } renderCalendar(); });
  $("calNext").addEventListener("click", () => { cal.m++; if (cal.m > 11) { cal.m = 0; cal.y++; } renderCalendar(); });

  /* ---------- Saisies & célébrations ---------- */
  function snapshot() {
    const k = viewKey;
    return {
      day: L.goalsFor(state, k).length > 0 && L.dayStatus(state, k) === "done",
      goals: new Set(L.goalsFor(state, k).filter((g) => L.isGoalDone(state, k, g)).map((g) => g.id)),
      weekly: new Set(L.weeklyGoals(state, k).filter((g) => L.isWeeklyDone(state, k, g)).map((g) => g.id)),
    };
  }

  function change(mutate) {
    const before = snapshot();
    mutate();
    save();
    render();
    const after = snapshot();
    const byId = (id) => state.goals.find((g) => g.id === id);
    if (after.day && !before.day) {
      confetti(160);
      toast(viewKey === today
        ? `🔥 Journée validée ! ${sim.streak} ${plural(sim.streak, "jour", "jours")} de suite`
        : `🔥 Journée du ${longDate(viewKey)} validée !`);
      return;
    }
    const g = [...after.goals].find((id) => !before.goals.has(id));
    if (g) { confetti(60); toast(`✅ ${byId(g).name} : objectif atteint !`); return; }
    const w = [...after.weekly].find((id) => !before.weekly.has(id));
    if (w) { confetti(120); toast(`📅 ${byId(w).name} : objectif de la semaine atteint !`); }
  }

  $("goals").addEventListener("click", onCard);
  $("weekly").addEventListener("click", onCard);
  function onCard(e) {
    const btn = e.target.closest("button[data-act]");
    if (!btn) return;
    const g = state.goals.find((x) => x.id === btn.closest(".card").dataset.id);
    const act = btn.dataset.act;
    const key = viewKey;
    change(() => {
      if (act === "plus") L.addValue(state, key, g.id, g.step);
      else if (act === "minus") L.addValue(state, key, g.id, -g.step);
      else if (act === "finish") L.setValue(state, key, g.id, Math.max(L.targetOn(g, key), L.getValue(state, key, g.id)));
      else if (act === "custom") {
        const input = prompt(`${g.name} ce jour (${g.unit}) :`, String(L.getValue(state, key, g.id)));
        const val = parseFloat(String(input).replace(",", "."));
        if (input !== null && isFinite(val)) L.setValue(state, key, g.id, val);
      }
    });
  }

  $("finishAll").addEventListener("click", () => {
    const key = viewKey;
    change(() => {
      L.goalsFor(state, key).forEach((g) => L.setValue(state, key, g.id, Math.max(L.targetOn(g, key), L.getValue(state, key, g.id))));
    });
  });

  $("suggestions").addEventListener("click", (e) => {
    const btn = e.target.closest("button[data-sact]");
    if (!btn) return;
    const id = btn.closest("[data-sid]").dataset.sid;
    if (btn.dataset.sact === "accept") { L.acceptSuggestion(state, id, today); toast("💪 Nouvel objectif activé à partir d'aujourd'hui !"); }
    else L.dismissSuggestion(state, id, today);
    save(); render();
  });

  /* ---------- Réglages ---------- */
  const dlg = $("settings");
  $("openSettings").addEventListener("click", () => { renderSettings(); dlg.showModal(); });
  dlg.addEventListener("close", render);

  function renderSettings() {
    $("goalList").innerHTML = state.goals.filter((g) => L.isActive(g, today)).map((g) => {
      const c = L.cfg(g, today);
      const weekly = g.mode === "weekly";
      return `
      <div class="goal-edit" data-id="${esc(g.id)}">
        <div class="grid">
          <label>Icône<input data-f="emoji" value="${esc(g.emoji)}" maxlength="4"></label>
          <label>Nom ${weekly ? '<span class="tag">· hebdomadaire</span>' : ""}<input data-f="name" value="${esc(g.name)}" maxlength="40"></label>
        </div>
        <div class="grid3">
          <label>${weekly ? "Objectif / semaine" : "Objectif / jour"}<input data-f="target" type="number" inputmode="decimal" min="0.1" step="any" value="${c.target}"></label>
          <label>Unité<input data-f="unit" value="${esc(g.unit)}" maxlength="10"></label>
          <label>Pas du bouton +<input data-f="step" type="number" inputmode="decimal" min="0.1" step="any" value="${g.step}"></label>
        </div>
        ${weekly ? "" : `<div class="hint">Jours prévus</div>
        <div class="days">${DAY_LETTERS.map((l, i) => `<button type="button" data-day="${i}" aria-pressed="${c.days.includes(i)}" class="${c.days.includes(i) ? "on" : ""}">${l}</button>`).join("")}</div>`}
        <p class="hint">Un changement d'objectif ou de jours s'applique à partir d'aujourd'hui : ton historique reste intact.</p>
        <button type="button" class="btn btn-ghost" data-del="1">Supprimer cet exercice</button>
      </div>`;
    }).join("");

    const r = state.settings.reminder;
    $("remindOn").checked = r.enabled;
    $("remindTime").value = r.time;
  }

  $("goalList").addEventListener("input", (e) => {
    const f = e.target.dataset.f;
    if (!f) return;
    const g = state.goals.find((x) => x.id === e.target.closest(".goal-edit").dataset.id);
    if (f === "target") { const n = parseFloat(e.target.value); if (n > 0) L.setGoalConfig(g, today, { target: n }); }
    else if (f === "step") { const n = parseFloat(e.target.value); if (n > 0) g.step = n; }
    else g[f] = e.target.value;
    save();
  });

  $("goalList").addEventListener("click", (e) => {
    const box = e.target.closest(".goal-edit");
    if (!box) return;
    const g = state.goals.find((x) => x.id === box.dataset.id);
    if (e.target.dataset.day !== undefined) {
      const d = Number(e.target.dataset.day);
      const cur = L.cfg(g, today).days;
      L.setGoalConfig(g, today, { days: cur.includes(d) ? cur.filter((x) => x !== d) : cur.concat(d) });
      const on = L.cfg(g, today).days.includes(d);
      e.target.classList.toggle("on", on);
      e.target.setAttribute("aria-pressed", String(on));
      save();
    } else if (e.target.dataset.del) {
      if (confirm(`Supprimer « ${g.name} » ? Son historique passé est conservé.`)) {
        L.archiveGoal(g, today);
        save(); renderSettings();
      }
    }
  });

  $("addGoal").addEventListener("click", () => {
    state.goals.push(L.makeGoal({ name: "Nouvel exercice", emoji: "⭐", unit: "rép.", target: 10, step: 5 }, today));
    save(); renderSettings();
  });
  $("addWeekly").addEventListener("click", () => {
    state.goals.push(L.makeGoal({ name: "Course de la semaine", emoji: "🏃", unit: "km", target: 10, step: 1, mode: "weekly" }, today));
    save(); renderSettings();
  });

  /* ----- Export / import / reset ----- */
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
      state = L.freshState(); viewKey = today; save(); renderSettings(); render();
    }
  });

  /* ---------- Rappel ---------- */
  $("remindOn").addEventListener("change", async (e) => {
    const r = state.settings.reminder;
    if (e.target.checked) {
      if (!("Notification" in window)) { toast("Notifications non disponibles ici"); e.target.checked = false; return; }
      const perm = Notification.permission === "granted" ? "granted" : await Notification.requestPermission();
      if (perm !== "granted") { toast("Notifications refusées par le navigateur"); e.target.checked = false; return; }
    }
    r.enabled = e.target.checked;
    save();
  });
  $("remindTime").addEventListener("change", (e) => { if (e.target.value) { state.settings.reminder.time = e.target.value; save(); } });

  async function maybeNotify() {
    const r = state.settings.reminder;
    if (!r.enabled || !("Notification" in window) || Notification.permission !== "granted") return;
    const d = new Date();
    const hhmm = String(d.getHours()).padStart(2, "0") + ":" + String(d.getMinutes()).padStart(2, "0");
    if (hhmm < r.time || r.lastNotified === today) return;
    const st = L.dayStatus(state, today);
    if (st !== "none" && st !== "partial") return;
    r.lastNotified = today; save();
    const title = sim.streak > 0 ? `🔥 Ta série de ${sim.streak} ${plural(sim.streak, "jour", "jours")} t'attend !` : "🔥 C'est l'heure de bouger !";
    const opts = { body: "Il te reste des objectifs à valider aujourd'hui.", icon: "icons/icon-192.png", tag: "flammesport-reminder" };
    try {
      const reg = "serviceWorker" in navigator ? await navigator.serviceWorker.getRegistration() : null;
      if (reg) reg.showNotification(title, opts); else new Notification(title, opts);
    } catch (e) { /* ignoré */ }
  }

  /* ---------- Installation (PWA) ---------- */
  let deferredInstall = null;
  window.addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); deferredInstall = e; $("installBtn").hidden = false; });
  $("installBtn").addEventListener("click", async () => {
    if (!deferredInstall) return;
    deferredInstall.prompt();
    await deferredInstall.userChoice;
    deferredInstall = null; $("installBtn").hidden = true;
  });
  window.addEventListener("appinstalled", () => { $("installBtn").hidden = true; toast("Appli installée 🎉"); });

  if ("serviceWorker" in navigator && location.protocol.startsWith("http")) {
    navigator.serviceWorker.register("sw.js").catch(() => { /* hors-ligne indisponible */ });
  }

  /* ---------- Changement de jour / tick ---------- */
  function tick() {
    const now = L.dateKey(new Date());
    if (now !== today) {
      if (viewKey === today) viewKey = now;
      today = now;
      render();
    } else renderBanner();
    maybeNotify();
  }
  document.addEventListener("visibilitychange", () => { if (!document.hidden) tick(); });
  setInterval(tick, 60 * 1000);

  render();
  tick();
})();
