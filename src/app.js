(function () {
  "use strict";
  const L = window.Logic;
  const I = window.I18n;
  const t = I.t, tn = I.tn;
  // La logique produit des textes (succès, défis…) : on lui branche le traducteur AVANT de charger les données.
  L.setTranslator(t);
  L.setLocale(I.locale);

  const STORAGE_KEY = "flammesport:v1"; // même clé depuis la v1 : les données sont migrées automatiquement
  const BACKUP_KEY = "flammesport:backups";
  const ONBOARD_KEY = "flammesport:onboarded"; // propre à l'appareil : l'accueil guidé n'est montré qu'une fois
  const DAY_LETTERS = { fr: ["L", "M", "M", "J", "V", "S", "D"], es: ["L", "M", "X", "J", "V", "S", "D"], de: ["M", "D", "M", "D", "F", "S", "S"] }[I.lang] || ["M", "T", "W", "T", "F", "S", "S"];
  // 14 décembre 2026 = un lundi : sert à obtenir les noms des jours dans la langue de l'appareil
  const dayName = (i, style) => new Date(2026, 11, 14 + i, 12).toLocaleDateString(I.locale, { weekday: style || "short" });
  const ICONS = { done: "🔥", partial: "•", frozen: "❄️", pause: "⏸", rest: "zz", none: "", future: "" };
  const MOODS = ["😫", "😕", "🙂", "😄", "🤩"];
  const MOOD_LABELS = ["Épuisé", "Difficile", "Correct", "Bien", "Excellent"];
  const STATUS_LABEL = {
    done: "journée validée", partial: "en cours", frozen: "série sauvée par un bouclier",
    pause: "jour de pause", rest: "jour de repos", none: "rien de validé", future: "à venir",
  };
  const EMOJIS = ["💪", "🏃", "🚶", "🚴", "🏊", "🧘", "🤸", "🏋️", "🧗", "🦵", "🔥", "⚡", "⭐", "🎯", "🥊", "🏓", "🎾", "⚽", "🏀", "🏐",
    "🏸", "🥋", "🪢", "👟", "🥇", "🏆", "💧", "🌿", "🌞", "🌙", "❤️", "🧠", "🦶", "🛹", "⛸️", "🏂", "🚣", "🤾", "🍎", "🎵"];
  const isCountUnit = (u) => /^(rép|reps?|wdh)/i.test(u); // unité « répétitions » : le compteur 👆 est proposé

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

  function applyTheme() {
    const th = state.settings.theme;
    const root = document.documentElement;
    if (th === "light" || th === "dark") root.dataset.theme = th; else delete root.dataset.theme;
    const fl = L.activeFlame(state, sim.best);
    if (fl !== "classic") root.dataset.flame = fl; else delete root.dataset.flame;
    const ac = state.settings.accent;
    if (ac && ac !== "green") root.dataset.accent = ac; else delete root.dataset.accent;
    const dark = th === "dark" || (th !== "light" && window.matchMedia("(prefers-color-scheme: dark)").matches);
    document.querySelector('meta[name="theme-color"]').setAttribute("content", dark ? "#121212" : ({ green: "#58cc02", blue: "#1cb0f6", purple: "#a56cff", pink: "#ff6b9d", teal: "#14b8a6", red: "#ef4444" }[ac] || "#58cc02"));
  }
  window.matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () => applyTheme());

  /* Sauvegardes automatiques : une copie par jour (état au premier lancement du jour), 7 jours. */
  function loadBackups() {
    try { const b = JSON.parse(localStorage.getItem(BACKUP_KEY)); return Array.isArray(b) ? b : []; } catch (e) { return []; }
  }
  function snapshotBackup() {
    if (!Object.keys(state.logs).length) return;
    const list = loadBackups();
    if (list.length && list[list.length - 1].date === today) return;
    list.push({ date: today, data: JSON.stringify(state) });
    while (list.length > 7) list.shift();
    try { localStorage.setItem(BACKUP_KEY, JSON.stringify(list)); } catch (e) { /* stockage plein */ }
  }

  I.applyDOM(document);
  let state = load();
  if (L.autoLinkWeekly(state)) { try { localStorage.setItem("flammesport:v1", JSON.stringify(state)); } catch (e) { /* ignoré */ } }
  let today = L.dateKey(new Date());
  let viewKey = today;                 // jour affiché / modifié
  let tab = "today";
  const nowD = new Date();
  let cal = { y: nowD.getFullYear(), m: nowD.getMonth() };
  let sim = L.simulate(state, today);
  const ui = { progressOpen: false, suggestOpen: null }; // cartes repliables : état conservé entre les rendus
  snapshotBackup();

  /* ---------- Utilitaires ---------- */
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const fmt = (n) => (Math.round(n * 100) / 100).toLocaleString(I.locale);
  const longDate = (key) => L.parseKey(key).toLocaleDateString(I.locale, { weekday: "long", day: "numeric", month: "long" });
  const shortDate = (key) => L.parseKey(key).toLocaleDateString(I.locale, { day: "numeric", month: "short" });

  let toastTimer, toastUndo = null;
  function toast(msg, undo) {
    $("toastMsg").textContent = msg;
    toastUndo = undo || null;
    $("toastUndo").hidden = !undo;
    $("toast").classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => $("toast").classList.remove("show"), undo ? 5000 : 2800);
  }
  $("toastUndo").addEventListener("click", () => {
    const f = toastUndo;
    toastUndo = null;
    $("toast").classList.remove("show");
    if (f) f();
  });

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

  /* Sons de célébration (facultatifs, désactivés par défaut) : de courtes notes synthétisées, aucun fichier. */
  function chime(kind) {
    if (!state.settings.sounds) return;
    try {
      const ac = new (window.AudioContext || window.webkitAudioContext)();
      const notes = kind === "day" ? [523.25, 659.25, 783.99, 1046.5] : [659.25, 880];
      notes.forEach((f, i) => {
        const o = ac.createOscillator(), g = ac.createGain();
        o.type = "triangle"; o.frequency.value = f;
        o.connect(g); g.connect(ac.destination);
        const t0 = ac.currentTime + i * 0.12;
        g.gain.setValueAtTime(0.0001, t0);
        g.gain.exponentialRampToValueAtTime(0.18, t0 + 0.02);
        g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.35);
        o.start(t0); o.stop(t0 + 0.4);
      });
    } catch (e) { /* pas de son */ }
  }

  /* Fin de repos / de chrono : si la page est en arrière-plan, une notification locale prévient (permission déjà accordée).
   * Au mieux : certains téléphones gèlent la page écran verrouillé, et le délai est alors repoussé. */
  let restAlert = null;
  function restNotifyCancel() { clearTimeout(restAlert); restAlert = null; }
  function restNotify(endAt, title, body) {
    restNotifyCancel();
    if (!("Notification" in window) || Notification.permission !== "granted") return;
    restAlert = setTimeout(async () => {
      restAlert = null;
      if (!document.hidden) return; // au premier plan : le bip suffit
      const opts = { body: body || t("Reviens sur FlammeSport pour continuer."), icon: "icons/icon-192.png", tag: "flammesport-rest", vibrate: [200, 100, 200] };
      try {
        const reg = "serviceWorker" in navigator ? await navigator.serviceWorker.getRegistration() : null;
        if (reg) reg.showNotification(title, opts); else new Notification(title, opts);
      } catch (e) { /* ignoré */ }
    }, Math.max(0, endAt - Date.now()));
  }


  /* ---------- Jeûne ---------- */
  const FAST_C = 2 * Math.PI * 52;
  let fastAlert = null, fastReachedShown = false;
  const pad2 = (n) => String(n).padStart(2, "0");
  function fastClock(ms) {
    const s = Math.floor(ms / 1000);
    return `${pad2(Math.floor(s / 3600))}:${pad2(Math.floor(s / 60) % 60)}:${pad2(s % 60)}`;
  }
  function hm(ms) {
    const m = Math.round(ms / 60000);
    return `${Math.floor(m / 60)} h ${pad2(m % 60)}`;
  }
  function localInput(ms) {
    const d = new Date(ms);
    return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}T${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
  }
  function fastNotify() {
    if (fastAlert) { clearTimeout(fastAlert); fastAlert = null; }
    const info = L.fastInfo(state, Date.now());
    if (!info || info.reached || !("Notification" in window) || Notification.permission !== "granted") return;
    fastAlert = setTimeout(async () => {
      fastAlert = null;
      if (!document.hidden) return;
      const opts = { body: t("Reviens sur FlammeSport pour continuer."), icon: "icons/icon-192.png", tag: "flammesport-fast", vibrate: [200, 100, 200] };
      try {
        const reg = "serviceWorker" in navigator ? await navigator.serviceWorker.getRegistration() : null;
        const title = t("⏳ Objectif de jeûne atteint !");
        if (reg) reg.showNotification(title, opts); else new Notification(title, opts);
      } catch (e) { /* ignoré */ }
    }, Math.max(0, info.remaining));
  }
  function updateFastClock() {
    const info = L.fastInfo(state, Date.now());
    $("fastBar").style.strokeDasharray = String(FAST_C);
    $("fastBar").style.strokeDashoffset = String(FAST_C * (1 - (info ? info.pct : 0)));
    $("fastBar").classList.toggle("done", !!(info && info.reached));
    $("fastTime").textContent = fastClock(info ? info.elapsed : 0);
    $("fastSub").textContent = !info ? t("Prêt à commencer")
      : info.reached ? t("🎉 Objectif atteint ! +{t}", { t: hm(info.over) })
      : t("Il reste {t} sur {h} h", { t: hm(info.remaining), h: fmt(info.hours) });
    if (info && info.reached && !fastReachedShown) {
      fastReachedShown = true;
      if (tab === "fasting" && !document.hidden) { toast(t("🎉 Objectif de jeûne atteint !")); buzz([200, 100, 200]); }
    }
  }
  function renderFasting() {
    const f = state.fasting, info = L.fastInfo(state, Date.now());
    const cur = info ? info.hours : f.lastHours;
    $("fastPresets").innerHTML = L.FAST_PRESETS.map((h) =>
      `<button type="button" class="fast-chip" data-h="${h}" aria-pressed="${h === cur}">${h} h</button>`).join("");
    if (document.activeElement !== $("fastCustom")) $("fastCustom").value = cur;
    $("fastStart").hidden = !!info;
    $("fastStop").hidden = !info;
    $("fastCancel").hidden = !info;
    $("fastStartRow").hidden = !info;
    if (info && document.activeElement !== $("fastStartAt")) $("fastStartAt").value = localInput(info.start);
    if (!info) fastReachedShown = false; else if (info.reached) fastReachedShown = true;
    updateFastClock();
    const st = L.fastStats(state);
    $("fastHistTitle").hidden = $("fastStats").hidden = !st.count;
    $("fastStats").innerHTML = st.count ? `<div class="card">
      <div class="recap-row"><span>${t("Jeûnes terminés")}</span><b>${st.count}</b></div>
      <div class="recap-row"><span>${t("Objectif atteint")}</span><b>${st.reached}/${st.count}</b></div>
      <div class="recap-row"><span>${t("Le plus long")}</span><b>${hm(st.longest)}</b></div>
      <div class="recap-row"><span>${t("Durée moyenne")}</span><b>${hm(st.average)}</b></div></div>` : "";
    $("fastHistory").innerHTML = f.history.slice(-10).reverse().map((e) => {
      const d = new Date(e.start), ok = e.end - e.start >= e.hours * 3600000;
      return `<div class="card fast-row"><span>${esc(d.toLocaleDateString(I.locale, { weekday: "short", day: "numeric", month: "short" }))} · ${esc(d.toLocaleTimeString(I.locale, { hour: "2-digit", minute: "2-digit" }))}</span>
        <b>${hm(e.end - e.start)} <small>/ ${fmt(e.hours)} h</small> ${ok ? '<span aria-label="' + esc(t("Objectif atteint")) + '">✅</span>' : ""}</b></div>`;
    }).join("");
  }
  $("fastPresets").addEventListener("click", (e) => {
    const b = e.target.closest("button[data-h]");
    if (!b) return;
    L.setFastHours(state, Number(b.dataset.h)); save(); renderFasting(); fastNotify();
  });
  $("fastCustom").addEventListener("change", (e) => {
    L.setFastHours(state, e.target.value); save(); e.target.value = state.fasting.lastHours; renderFasting(); fastNotify();
  });
  $("fastStartAt").addEventListener("change", (e) => {
    const ms = new Date(e.target.value).getTime();
    if (L.setFastStart(state, ms, Date.now())) { fastReachedShown = false; save(); renderFasting(); fastNotify(); }
    else renderFasting();
  });
  $("fastStart").addEventListener("click", () => {
    L.setFastHours(state, $("fastCustom").value || state.fasting.lastHours);
    L.startFast(state, Date.now(), state.fasting.lastHours);
    fastReachedShown = false;
    save(); renderFasting();
    if ("Notification" in window && Notification.permission === "default") {
      try { Notification.requestPermission().then(fastNotify, () => {}); } catch (e) { /* ignoré */ }
    } else fastNotify();
    toast(t("⏳ Jeûne commencé : {h} h", { h: fmt(state.fasting.lastHours) }));
  });
  $("fastStop").addEventListener("click", () => {
    const e = L.stopFast(state, Date.now());
    if (!e) return;
    save(); fastNotify(); renderFasting();
    toast(t("Jeûne terminé : {t}", { t: hm(e.end - e.start) }));
  });
  $("fastCancel").addEventListener("click", () => {
    if (!confirm(t("Annuler ce jeûne ? Il ne sera pas enregistré."))) return;
    L.cancelFast(state); save(); fastNotify(); renderFasting();
  });

  /* ---------- Défis « sans… » ---------- */
  let fastMode = "fast";
  const DAYMS = 86400000;
  const chTime = (ms) => {
    const d = Math.floor(ms / DAYMS), c = fastClock(ms % DAYMS);
    return d > 0 ? `${t("{n} j", { n: d })} ${c}` : c;
  };
  const chDur = (ms) => {
    const d = Math.floor(ms / DAYMS), h = Math.floor((ms % DAYMS) / 3600000);
    return d > 0 ? `${t("{n} j", { n: d })} ${pad2(h)} h` : hm(ms);
  };
  function setFastMode(m) {
    fastMode = m;
    $("modeFast").setAttribute("aria-pressed", String(m === "fast"));
    $("modeChall").setAttribute("aria-pressed", String(m === "chall"));
    $("fastPane").hidden = m !== "fast";
    $("challPane").hidden = m !== "chall";
    if (m === "chall") renderChallenges(); else renderFasting();
  }
  $("modeFast").addEventListener("click", () => setFastMode("fast"));
  $("modeChall").addEventListener("click", () => setFastMode("chall"));
  const RING_C = 2 * Math.PI * 30;
  const mLabel = (d) => t("{n} j", { n: d });
  function challLeft(c, i, now) { return i.next ? Math.ceil(Math.max(0, c.start + i.next * DAYMS - now) / 60000) * 60000 : 0; } // arrondi à la minute supérieure
  /** Pastille « objectif lié » : état du jour de l'exercice rattaché au défi. */
  function goalChip(c) {
    const g = c.goalId && state.goals.find((x) => x.id === c.goalId);
    if (!g) return "";
    const done = L.isGoalDone(state, today, g);
    return `<div class="chall-goal ${done ? "ok" : ""}">🎯 ${esc(g.emoji)} ${esc(g.name)} · ${done ? t("fait aujourd'hui ✓") : t("à faire aujourd'hui")}</div>`;
  }
  function renderChallRecap() {
    const rc = L.challengeRecap(state, Date.now());
    $("challRecap").innerHTML = rc.length ? `<details class="card chall-recap"><summary>${t("📋 Récap de la semaine")}</summary>${rc.map((r) => `<div class="recap-row"><span>${esc(r.emoji)} ${esc(r.name)}</span><b>${r.relapses ? t("{n} rechute(s)", { n: r.relapses }) : t("sans faute ✓")}${r.milestones.length ? " · 🏆 " + r.milestones.map(mLabel).join(", ") : ""}</b></div>`).join("")}</details>` : "";
  }
  function renderChallenges() {
    renderChallRecap();
    const now = Date.now(), list = state.challenges;
    const infos = list.map((c) => L.challengeInfo(c, now));
    const sm = $("challSummary");
    sm.hidden = !list.length;
    if (list.length) {
      const longest = Math.max(...infos.map((i) => i.elapsed));
      sm.innerHTML = `<span>🔥 <b>${list.length}</b> ${tn(list.length, "défi en cours", "défis en cours")}</span><span>${t("Plus long en cours")} : <b>${chDur(longest)}</b></span>`;
    }
    $("challList").innerHTML = list.map((c, n) => {
      const i = infos[n], left = challLeft(c, i, now);
      const dots = L.CHALLENGE_MILESTONES.map((d) => `<li class="${i.reached.includes(d) ? "got" : d === i.next ? "next" : ""}">${i.reached.includes(d) ? "✓ " : ""}${mLabel(d)}</li>`).join("");
      return `<article class="card chall${i.isRecord ? " is-record" : ""}" data-id="${esc(c.id)}" data-r="${i.reached.length}" aria-label="${esc(c.name)}">
        <div class="chall-top">
          <div class="chall-ring" aria-hidden="true">
            <svg viewBox="0 0 72 72"><circle class="cr-bg" cx="36" cy="36" r="30"/><circle class="cr-bar" cx="36" cy="36" r="30" style="stroke-dasharray:${RING_C};stroke-dashoffset:${RING_C * (1 - i.pct)}"/></svg>
            <span>${esc(c.emoji)}</span>
          </div>
          <div class="chall-main">
            <div class="chall-name"><b>${esc(c.name)}</b>${i.isRecord ? `<span class="chall-rec">${t("🏆 Record !")}</span>` : ""}</div>
            <div class="chall-time" role="timer" data-cstart="${c.start}">${chTime(i.elapsed)}</div>
            ${i.paused ? `<div class="chall-paused">${t("⏸ En pause")}</div>` : ""}${goalChip(c)}<div class="ch-next hint">${i.paused ? "" : i.next ? `${t("Prochain palier : {n} {days}", { n: i.next, days: tn(i.next, "jour", "jours") })} · <span class="ch-left" data-next="${c.start + i.next * DAYMS}">${t("encore {d}", { d: chDur(left) })}</span>` : t("🏆 Tous les paliers sont atteints !")}</div>
          </div>
        </div>
        <ul class="chall-dots" aria-label="${esc(t("Paliers"))}">${dots}</ul>
        <div class="chall-stats"><span>${t("Meilleur temps")} : <b>${chDur(i.best)}</b></span><span>${t("Rechutes")} : <b>${i.resets}</b></span></div>
        <div class="chall-actions">
          <button type="button" class="btn btn-secondary" data-chall="relapse">${t("J'ai craqué")}</button>
          <div class="chall-row2">
            <button type="button" class="btn btn-secondary" data-chall="${i.paused ? "resume" : "pause"}">${i.paused ? t("▶ Reprendre") : t("⏸ Pause")}</button>
            <button type="button" class="btn btn-secondary" data-chall="share" aria-label="${esc(t("Partager {name}", { name: c.name }))}">📤 ${t("Partager")}</button>
          </div>
          <details class="chall-more"><summary>${t("Modifier")}</summary>
            <label class="fast-custom"><span>${t("Lié à un objectif")}</span><select data-chall-goal><option value="">${t("Aucun")}</option>${state.goals.map((g) => `<option value="${esc(g.id)}" ${g.id === c.goalId ? "selected" : ""}>${esc(g.emoji)} ${esc(g.name)}</option>`).join("")}</select></label>
            <label class="fast-custom"><span>${t("Commencé le")}</span><input type="datetime-local" data-chall-start value="${localInput(c.start)}" max="${localInput(now)}"></label>
            <button type="button" class="btn btn-ghost btn-block" data-chall="del">${t("Supprimer ce défi")}</button>
          </details>
        </div></article>`;
    }).join("") || `<div class="card chall-empty"><div aria-hidden="true">🚫</div><p>${t("Aucun défi pour l'instant : choisis une idée ci-dessous ou crée le tien.")}</p></div>`;
    const used = new Set(list.map((c) => c.name.toLowerCase()));
    $("challTemplates").innerHTML = L.CHALLENGE_TEMPLATES.map((x) => {
      const n = t(x.name);
      return `<button type="button" class="fast-chip" data-tpl="${esc(n)}" data-emoji="${esc(x.emoji)}" ${used.has(n.toLowerCase()) ? "disabled" : ""}>${esc(x.emoji)} ${esc(n)}</button>`;
    }).join("");
    const full = list.length >= L.CHALLENGE_MAX;
    $("challNewToggle").disabled = full;
    if (!list.length) toggleChallForm(true);
  }
  function toggleChallForm(open) {
    $("challForm").hidden = !open;
    $("challNewToggle").setAttribute("aria-expanded", String(open));
  }
  $("challNewToggle").addEventListener("click", () => {
    const open = $("challForm").hidden;
    toggleChallForm(open);
    if (open) $("challForm").scrollIntoView({ block: "nearest", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  });
  function updateChallClock() {
    const now = Date.now();
    document.querySelectorAll("#challList .chall").forEach((el) => {
      const c = state.challenges.find((x) => x.id === el.dataset.id);
      if (!c) return;
      const i = L.challengeInfo(c, now);
      el.querySelector(".chall-time").textContent = chTime(i.elapsed);
      const left = el.querySelector(".ch-left");
      if (left && !i.paused) left.textContent = t("encore {d}", { d: chDur(challLeft(c, i, now)) });
      const bar = el.querySelector(".cr-bar");
      if (bar) bar.style.strokeDashoffset = String(RING_C * (1 - i.pct));
      if (i.reached.length > Number(el.dataset.r)) {
        toast(t("🏆 {name} : palier de {n} {days} atteint !", { name: c.name, n: i.reached[i.reached.length - 1], days: tn(i.reached[i.reached.length - 1], "jour", "jours") }));
        buzz([200, 100, 200]);
        renderChallenges();
      }
    });
  }
  $("challTemplates").addEventListener("click", (e) => {
    const b = e.target.closest("button[data-tpl]");
    if (!b) return;
    $("challName").value = b.dataset.tpl;
    $("challEmoji").value = b.dataset.emoji;
    $("challName").focus();
  });
  $("challAdd").addEventListener("click", () => {
    const start = $("challStart").value ? new Date($("challStart").value).getTime() : null;
    const id = L.addChallenge(state, $("challName").value, $("challEmoji").value, Date.now(), start);
    if (!id) { toast(t("Donne un nom différent de tes autres défis")); return; }
    $("challName").value = ""; $("challEmoji").value = "🚫"; $("challStart").value = "";
    save(); toggleChallForm(false); renderChallenges();
    toast(t("🚫 Défi lancé : {name}", { name: state.challenges.find((c) => c.id === id).name }));
  });
  $("challList").addEventListener("click", (e) => {
    const b = e.target.closest("button[data-chall]");
    const card = e.target.closest(".chall");
    if (!b || !card) return;
    const c = state.challenges.find((x) => x.id === card.dataset.id);
    if (!c) return;
    if (b.dataset.chall === "relapse") {
      if (!confirm(t("Tu as craqué ? Ton record est conservé et le chrono repart de zéro. Ce n'est pas grave : recommence !"))) return;
      const held = L.relapseChallenge(state, c.id, Date.now());
      save(); renderChallenges();
      toast(t("💪 Tu avais tenu {d}. Nouveau départ !", { d: chDur(held) }));
    } else if (b.dataset.chall === "pause") {
      L.pauseChallenge(state, c.id, Date.now()); save(); renderChallenges(); toast(t("⏸ Défi mis en pause"));
    } else if (b.dataset.chall === "resume") {
      L.resumeChallenge(state, c.id, Date.now()); save(); renderChallenges(); toast(t("▶ Défi repris"));
    } else if (b.dataset.chall === "share") {
      shareChallenge(c);
    } else if (b.dataset.chall === "del") {
      if (!confirm(t("Supprimer ce défi ? Son chrono et son record seront perdus."))) return;
      L.removeChallenge(state, c.id); save(); renderChallenges();
    }
  });
  $("challList").addEventListener("change", (e) => {
    if (e.target.matches("[data-chall-goal]")) {
      L.setChallengeGoal(state, e.target.closest(".chall").dataset.id, e.target.value); save(); renderChallenges(); return;
    }
    if (!e.target.matches("[data-chall-start]")) return;
    const card = e.target.closest(".chall");
    const ms = new Date(e.target.value).getTime();
    if (L.setChallengeStart(state, card.dataset.id, ms, Date.now())) { save(); renderChallenges(); }
  });
  setInterval(() => { if (tab === "fasting" && !document.hidden) { if (fastMode === "fast") updateFastClock(); else updateChallClock(); } }, 1000);


  /* ---------- Corps : poids, eau, sommeil ---------- */
  let sleepEditing = false;
  const bunit = () => state.body.unit;
  const num1 = (x) => (Math.round(x * 10) / 10).toLocaleString(I.locale, { minimumFractionDigits: 0, maximumFractionDigits: 1 });
  const wTxt = (kg) => `${num1(L.kgToUnit(kg, bunit()))} ${bunit()}`;
  const signed = (x) => (x > 0 ? "+" : x < 0 ? "−" : "") + num1(Math.abs(x));
  const hTxt = (min) => `${Math.floor(min / 60)} h ${pad2(min % 60)}`;
  function weightChartSvg(series, goalKg) {
    if (series.length < 2) return "";
    const W = 320, H = 130, P = 14;
    const vals = series.map((p) => L.kgToUnit(p.kg, bunit())).concat(goalKg ? [L.kgToUnit(goalKg, bunit())] : []);
    let lo = Math.min(...vals), hi = Math.max(...vals);
    if (hi - lo < 1) { lo -= 0.5; hi += 0.5; }
    const t0 = L.parseKey(series[0].key).getTime(), t1 = L.parseKey(series[series.length - 1].key).getTime();
    const x = (k) => P + ((L.parseKey(k).getTime() - t0) / Math.max(1, t1 - t0)) * (W - 2 * P);
    const y = (v) => H - P - ((v - lo) / (hi - lo)) * (H - 2 * P);
    const pts = series.map((p) => `${x(p.key).toFixed(1)},${y(L.kgToUnit(p.kg, bunit())).toFixed(1)}`).join(" ");
    const goalLine = goalKg ? `<line class="wc-goal" x1="${P}" x2="${W - P}" y1="${y(L.kgToUnit(goalKg, bunit())).toFixed(1)}" y2="${y(L.kgToUnit(goalKg, bunit())).toFixed(1)}"/>` : "";
    const dots = series.map((p) => `<circle cx="${x(p.key).toFixed(1)}" cy="${y(L.kgToUnit(p.kg, bunit())).toFixed(1)}" r="3"/>`).join("");
    const label = t("Courbe de poids : de {a} à {b}", { a: wTxt(series[0].kg), b: wTxt(series[series.length - 1].kg) });
    return `<svg class="wchart" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(label)}">${goalLine}<polyline points="${pts}"/>${dots}</svg>`;
  }
  function weekBars(days, key, goal, fmtV) {
    const letters = days.map((d) => DAY_LETTERS[(L.parseKey(d.key).getDay() + 6) % 7]);
    return days.map((d, i) => {
      const v = d[key], pct = goal ? Math.min(100, (v / goal) * 100) : 0;
      return `<div class="wk-col"><i class="${v >= goal ? "ok" : ""}" style="height:${Math.max(v ? 6 : 0, pct)}%" title="${esc(v ? fmtV(v) : "–")}"></i><span aria-hidden="true">${letters[i]}</span></div>`;
    }).join("");
  }
  /* Mesures (cm, ou pouces si l'unité de poids est en lb) */
  const mUnit = () => (bunit() === "lb" ? "in" : "cm");
  const mTxt = (cm) => `${num1(L.cmToUnit(cm, bunit()))} ${mUnit()}`;
  const mName = (id) => t(L.MEASURES.find((m) => m.id === id).name);
  function measureChartSvg(series) {
    if (series.length < 2) return "";
    const W = 320, H = 110, P = 14, vals = series.map((p) => L.cmToUnit(p.cm, bunit()));
    let lo = Math.min(...vals), hi = Math.max(...vals);
    if (hi - lo < 1) { lo -= 0.5; hi += 0.5; }
    const t0 = L.parseKey(series[0].key).getTime(), t1 = L.parseKey(series[series.length - 1].key).getTime();
    const x = (k) => P + ((L.parseKey(k).getTime() - t0) / Math.max(1, t1 - t0)) * (W - 2 * P);
    const y = (v) => H - P - ((v - lo) / (hi - lo)) * (H - 2 * P);
    const pts = series.map((p, i) => `${x(p.key).toFixed(1)},${y(vals[i]).toFixed(1)}`).join(" ");
    const dots = series.map((p, i) => `<circle cx="${x(p.key).toFixed(1)}" cy="${y(vals[i]).toFixed(1)}" r="3"/>`).join("");
    return `<svg class="wchart" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(t("Courbe : de {a} à {b}", { a: mTxt(series[0].cm), b: mTxt(series[series.length - 1].cm) }))}"><polyline points="${pts}"/>${dots}</svg>`;
  }
  function renderMeasures() {
    const sel = $("mType"), cur = sel.value || L.MEASURES[0].id;
    sel.innerHTML = L.MEASURES.map((m) => `<option value="${m.id}">${esc(t(m.name))}</option>`).join("");
    sel.value = cur;
    $("mUnitLabel").textContent = t("Valeur ({u})", { u: mUnit() });
    const info = L.measureInfo(state, cur, today);
    let sum = !info.last ? `<p class="hint">${t("Aucun relevé pour l'instant.")}</p>`
      : `<div class="w-big">${mTxt(info.last.cm)}</div><div class="hint">${t("Dernier relevé : {d}", { d: new Date(L.parseKey(info.last.key)).toLocaleDateString(I.locale, { day: "numeric", month: "short" }) })}</div>`;
    if (info.last && info.count > 1) sum += `<div class="recap-row"><span>${t("Depuis le départ")}</span><b>${signed(L.cmToUnit(info.change, bunit()))} ${mUnit()}</b></div>`;
    $("measureSummary").innerHTML = sum;
    $("measureChart").innerHTML = measureChartSvg(L.measureSeries(state, cur, today, 180));
    const m = state.body.measures[cur] || {};
    $("measureList").innerHTML = Object.keys(m).sort().reverse().slice(0, 5).map((k) => `<div class="fast-row"><span>${esc(new Date(L.parseKey(k)).toLocaleDateString(I.locale, { weekday: "short", day: "numeric", month: "short" }))}</span><b>${mTxt(m[k])} <button type="button" class="btn btn-ghost small" data-mdel="${k}" aria-label="${esc(t("Supprimer le relevé du {d}", { d: k }))}">✕</button></b></div>`).join("");
  }
  $("mType").addEventListener("change", renderMeasures);
  $("mSave").addEventListener("click", () => {
    const v = Number($("mValue").value);
    if (!L.setMeasure(state, $("mType").value, today, L.unitToCm(v, bunit()))) { toast(t("Valeur non valide")); return; }
    $("mValue").value = ""; save(); renderMeasures(); toast(t("Mesure enregistrée"));
  });
  $("measureList").addEventListener("click", (e) => {
    const b = e.target.closest("[data-mdel]");
    if (!b) return;
    L.setMeasure(state, $("mType").value, b.dataset.mdel, null); save(); renderMeasures();
  });

  function renderBody() {
    const b = state.body, info = L.weightInfo(state, today), wk = L.bodyWeek(state, today);
    // Poids
    let sum = "";
    if (!info.last) sum = `<p class="hint">${t("Aucun relevé pour l'instant.")}</p>`;
    else {
      sum = `<div class="w-big">${wTxt(info.last.kg)}</div><div class="hint">${t("Dernier relevé : {d}", { d: new Date(L.parseKey(info.last.key)).toLocaleDateString(I.locale, { day: "numeric", month: "short" }) })}</div>`;
      if (info.count > 1) sum += `<div class="recap-row"><span>${t("Depuis le départ")}</span><b>${signed(L.kgToUnit(info.change, bunit()))} ${bunit()}</b></div>`;
      if (info.trend !== null) sum += `<div class="recap-row"><span>${t("Tendance sur 7 jours")}</span><b>${signed(L.kgToUnit(info.trend, bunit()))} ${bunit()}</b></div>`;
      if (info.goal) {
        sum += `<div class="recap-row"><span>${t("Poids cible")}</span><b>${wTxt(info.goal)}</b></div>`;
        const msg = info.reached ? t("🎯 Objectif atteint !")
          : info.direction === "keep" ? t("Tu es proche de ta cible.")
          : t("Encore {x} pour atteindre ta cible", { x: `${num1(Math.abs(L.kgToUnit(info.remaining, bunit())))} ${bunit()}` });
        sum += `<div class="mini-bar" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.round((info.pct || 0) * 100)}" aria-label="${esc(t("Progression vers la cible"))}"><i style="width:${(info.pct || 0) * 100}%"></i></div><div class="hint">${msg}</div>`;
      }
    }
    $("weightSummary").innerHTML = sum;
    $("weightChart").innerHTML = weightChartSvg(L.weightSeries(state, today, 180), b.goal.weight);
    if (!$("wDate").value) $("wDate").value = today;
    $("wDate").max = today;
    if (document.activeElement !== $("wGoal")) $("wGoal").value = b.goal.weight ? Math.round(L.kgToUnit(b.goal.weight, bunit()) * 10) / 10 : "";
    $("wGoalClear").hidden = !b.goal.weight;
    const keys = Object.keys(b.weights).sort().reverse().slice(0, 5);
    $("weightList").innerHTML = keys.map((k) => `<div class="fast-row"><span>${esc(new Date(L.parseKey(k)).toLocaleDateString(I.locale, { weekday: "short", day: "numeric", month: "short" }))}</span><b>${wTxt(b.weights[k])} <button type="button" class="btn btn-ghost small" data-wdel="${k}" aria-label="${esc(t("Supprimer le relevé du {d}", { d: k }))}">✕</button></b></div>`).join("");
    // Eau
    const w = b.water[today] || 0, wg = b.goal.waterMl;
    $("waterSummary").innerHTML = `<div class="w-big">${(w / 1000).toLocaleString(I.locale, { maximumFractionDigits: 2 })} L <small>/ ${(wg / 1000).toLocaleString(I.locale, { maximumFractionDigits: 2 })} L</small></div>${w >= wg ? `<div class="hint">${t("🎯 Objectif atteint !")}</div>` : ""}`;
    $("waterBar").style.width = Math.min(100, (w / wg) * 100) + "%";
    if (document.activeElement !== $("waterGoal")) $("waterGoal").value = wg;
    $("waterWeek").innerHTML = weekBars(wk.days, "water", wg, (v) => `${v} ml`);
    // Sommeil
    const st = b.sleepTimes[today];
    if (st) { $("bedTime").value = st.bed; $("wakeTime").value = st.wake; sleepEditing = false; }
    else if (!sleepEditing) { $("bedTime").value = ""; $("wakeTime").value = ""; }
    $("sleepNight").textContent = b.sleep[today] ? t("Durée : {d}", { d: hTxt(b.sleep[today]) }) : "";
    $("sleepClear").hidden = !b.sleep[today];
    if (document.activeElement !== $("sleepGoal")) $("sleepGoal").value = b.goal.sleepMin / 60;
    $("sleepSummary").innerHTML = wk.sleepAvg ? `<div class="recap-row"><span>${t("Moyenne sur 7 jours")}</span><b>${hTxt(wk.sleepAvg)}</b></div>` : "";
    $("sleepWeek").innerHTML = weekBars(wk.days, "sleep", b.goal.sleepMin, hTxt);
    renderMeasures();
  }
  const bodyChanged = () => { save(); renderBody(); };
  $("wSave").addEventListener("click", () => {
    const v = L.unitToKg($("wValue").value, bunit());
    const key = $("wDate").value || today;
    if (!$("wValue").value || key > today || !L.setWeight(state, key, v)) { toast(t("Valeur non valide")); return; }
    $("wValue").value = "";
    bodyChanged(); toast(t("Poids enregistré"));
  });
  $("wGoalSave").addEventListener("click", () => {
    if (!L.setWeightGoal(state, L.unitToKg($("wGoal").value, bunit()), today)) { toast(t("Valeur non valide")); return; }
    bodyChanged(); toast(t("Poids cible enregistré"));
  });
  $("wGoalClear").addEventListener("click", () => { L.setWeightGoal(state, null, today); $("wGoal").value = ""; bodyChanged(); });
  $("weightList").addEventListener("click", (e) => {
    const b = e.target.closest("button[data-wdel]");
    if (b) { L.setWeight(state, b.dataset.wdel, null); bodyChanged(); }
  });
  $("waterBtns").addEventListener("click", (e) => {
    const b = e.target.closest("button[data-w]");
    if (b) { L.addWater(state, today, Number(b.dataset.w)); bodyChanged(); }
  });
  $("waterGoal").addEventListener("change", (e) => { L.setBodyGoals(state, { waterMl: e.target.value }); bodyChanged(); e.target.value = state.body.goal.waterMl; });
  function sleepTimesChanged() {
    const bed = $("bedTime").value, wake = $("wakeTime").value;
    if (!bed || !wake) { sleepEditing = true; return; } // on attend la deuxième heure
    if (!L.setSleepTimes(state, today, bed, wake)) { toast(t("Le coucher et le lever doivent être différents")); return; }
    bodyChanged();
  }
  $("bedTime").addEventListener("change", sleepTimesChanged);
  $("wakeTime").addEventListener("change", sleepTimesChanged);
  $("sleepClear").addEventListener("click", () => { L.setSleep(state, today, 0); sleepEditing = false; bodyChanged(); });
  $("sleepGoal").addEventListener("change", (e) => { L.setBodyGoals(state, { sleepMin: Number(e.target.value) * 60 }); bodyChanged(); e.target.value = state.body.goal.sleepMin / 60; });

  /* ---------- Photos de progression (IndexedDB, uniquement sur l'appareil) ---------- */
  const PhotoDB = (() => {
    let dbp = null;
    const open = () => dbp || (dbp = new Promise((res, rej) => {
      const r = indexedDB.open("flammesport-photos", 1);
      r.onupgradeneeded = () => r.result.createObjectStore("photos", { keyPath: "id" });
      r.onsuccess = () => res(r.result);
      r.onerror = () => rej(r.error);
    }));
    const tx = async (mode, fn) => {
      const db = await open();
      return new Promise((res, rej) => {
        const t0 = db.transaction("photos", mode), out = fn(t0.objectStore("photos"));
        t0.oncomplete = () => res(out && out.result);
        t0.onerror = t0.onabort = () => rej(t0.error);
      });
    };
    return {
      put: (p) => tx("readwrite", (s) => s.put(p)),
      del: (id) => tx("readwrite", (s) => s.delete(id)),
      all: () => tx("readonly", (s) => s.getAll()).then((l) => (l || []).sort((x, y) => (x.date + x.id < y.date + y.id ? -1 : 1))),
    };
  })();
  /** Réduit la photo (900 px max, JPEG) pour ne pas saturer le stockage du téléphone. */
  async function shrinkPhoto(file) {
    const bmp = await createImageBitmap(file);
    const k = Math.min(1, 900 / Math.max(bmp.width, bmp.height));
    const c = document.createElement("canvas");
    c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
    c.getContext("2d").drawImage(bmp, 0, 0, c.width, c.height);
    return new Promise((r) => c.toBlob(r, "image/jpeg", 0.8));
  }
  let photoUrls = [], photoList = [], photoOpen = null;
  const photoDate = (d) => new Date(L.parseKey(d)).toLocaleDateString(I.locale, { day: "numeric", month: "short", year: "numeric" });
  async function renderPhotos() {
    let list = [];
    try { list = await PhotoDB.all(); } catch (e) { $("photoGrid").innerHTML = `<p class="hint">${t("Les photos ne sont pas disponibles sur ce navigateur.")}</p>`; return; }
    photoUrls.forEach((u) => URL.revokeObjectURL(u));
    photoUrls = []; photoList = list;
    const url = (p) => { const u = URL.createObjectURL(p.blob); photoUrls.push(u); return u; };
    const ds = (p) => esc(photoDate(p.date));
    $("photoGrid").innerHTML = list.slice().reverse().map((p) => `<button type="button" class="photo-th" data-pid="${esc(p.id)}" aria-label="${esc(t("Voir la photo du {d}", { d: photoDate(p.date) }))}"><img src="${url(p)}" alt="" loading="lazy"><span>${ds(p)}</span></button>`).join("");
    if (list.length >= 2) {
      const a = list[0], b = list[list.length - 1], days = L.daysBetween(a.date, b.date);
      $("photoCompare").innerHTML = `<div class="photo-cmp" role="group" aria-label="${esc(t("Avant / après"))}"><figure><img src="${url(a)}" alt="${esc(t("Avant"))}"><figcaption>${t("Avant")} · ${ds(a)}</figcaption></figure><figure><img src="${url(b)}" alt="${esc(t("Après"))}"><figcaption>${t("Après")} · ${ds(b)}</figcaption></figure></div><p class="hint">${t("{n} jours d'écart", { n: days })}</p>`;
    } else $("photoCompare").innerHTML = list.length ? "" : `<p class="hint">${t("Aucune photo pour l'instant.")}</p>`;
  }
  $("photoAdd").addEventListener("click", () => $("photoInput").click());
  $("photoInput").addEventListener("change", async (e) => {
    const f = e.target.files && e.target.files[0];
    e.target.value = "";
    if (!f) return;
    try {
      const blob = await shrinkPhoto(f);
      await PhotoDB.put({ id: today + "-" + Date.now(), date: today, blob });
      await renderPhotos(); toast(t("Photo ajoutée 📸"));
    } catch (err) { toast(t("Impossible d'ajouter cette photo")); }
  });
  $("photoGrid").addEventListener("click", (e) => {
    const b = e.target.closest("[data-pid]");
    const p = b && photoList.find((x) => x.id === b.dataset.pid);
    if (!p) return;
    photoOpen = p;
    $("pvTitle").textContent = photoDate(p.date);
    $("pvImg").src = URL.createObjectURL(p.blob);
    $("pvImg").alt = t("Photo du {d}", { d: photoDate(p.date) });
    $("photoView").showModal();
  });
  $("photoView").addEventListener("close", () => { URL.revokeObjectURL($("pvImg").src); $("pvImg").removeAttribute("src"); });
  $("pvClose").addEventListener("click", () => $("photoView").close());
  $("pvDelete").addEventListener("click", async () => {
    if (!photoOpen) return;
    if (!confirm(t("Supprimer cette photo ? Cette action est définitive."))) return;
    await PhotoDB.del(photoOpen.id); $("photoView").close(); renderPhotos();
  });

  /* ---------- Nouveautés ---------- */
  const APP_VERSION = "v24";
  const seenVersion = () => { try { return localStorage.getItem("flammesport:seen"); } catch (e) { return APP_VERSION; } };
  function renderNews() {
    const show = seenVersion() !== APP_VERSION && localStorage.getItem("flammesport:onboarded");
    $("newsBanner").innerHTML = show ? `<div class="card news-card"><span>✨ ${t("Nouveautés de l'appli")}</span><span><button type="button" class="btn btn-secondary small" id="newsOpen">${t("Voir")}</button> <button type="button" class="btn btn-ghost small" id="newsHide" aria-label="${esc(t("Masquer"))}">✕</button></span></div>` : "";
  }
  const markSeen = () => { try { localStorage.setItem("flammesport:seen", APP_VERSION); } catch (e) { /* ignoré */ } renderNews(); };
  $("newsBanner").addEventListener("click", (e) => {
    if (e.target.closest("#newsOpen")) $("whatsNew").showModal();
    if (e.target.closest("#newsHide")) markSeen();
  });
  $("openNews").addEventListener("click", () => { $("settings").close(); $("whatsNew").showModal(); });
  $("wnClose").addEventListener("click", () => $("whatsNew").close());
  $("whatsNew").addEventListener("close", markSeen);

  /* ---------- Rendu ---------- */
  const TAB_ICONS = { today: ["🏠", "Aujourd'hui"], calendar: ["📅", "Calendrier"], stats: ["📈", "Stats"], fasting: ["⏳", "Jeûne"], body: ["🧍", "Corps"], badges: ["🏅", "Succès"] };
  /** Onglets visibles dans l'ordre choisi (le DOM suit l'ordre pour le clavier et les lecteurs d'écran). */
  function applyTabs() {
    const nav = document.querySelector(".nav"), vis = L.visibleTabs(state.settings);
    vis.forEach((id) => nav.appendChild(nav.querySelector(`[data-tab="${id}"]`)));
    nav.querySelectorAll("button[data-tab]").forEach((b) => { b.hidden = !vis.includes(b.dataset.tab); });
    nav.classList.toggle("six", vis.length >= 6);
    nav.classList.toggle("few", vis.length <= 3);
    if (!vis.includes(tab)) showTab("today");
  }
  function renderTabsList() {
    const s = state.settings, o = s.tabs.order;
    $("tabsList").innerHTML = o.map((id, i) => {
      const on = id === "body" ? s.bodyTab : !s.tabs.hidden.includes(id);
      const name = t(TAB_ICONS[id][1]);
      return `<div class="tab-row"><label class="check"><input type="checkbox" data-tabshow="${id}" ${on ? "checked" : ""}><span>${TAB_ICONS[id][0]} ${esc(name)}</span></label>
        <span class="reorder"><button type="button" class="btn btn-ghost small" data-tabmove="${id}" data-dir="-1" aria-label="${esc(t("Monter {name}", { name }))}" ${i === 0 ? "disabled" : ""}>▲</button><button type="button" class="btn btn-ghost small" data-tabmove="${id}" data-dir="1" aria-label="${esc(t("Descendre {name}", { name }))}" ${i === o.length - 1 ? "disabled" : ""}>▼</button></span></div>`;
    }).join("");
  }
  $("tabsList").addEventListener("change", (e) => {
    const id = e.target.dataset.tabshow;
    if (!id) return;
    L.setTabVisible(state.settings, id, e.target.checked);
    $("bodyOn").checked = !!state.settings.bodyTab;
    save(); render(); renderTabsList();
  });
  $("tabsList").addEventListener("click", (e) => {
    const b = e.target.closest("[data-tabmove]");
    if (!b) return;
    L.moveTab(state.settings, b.dataset.tabmove, Number(b.dataset.dir));
    save(); render(); renderTabsList();
    const nb = $("tabsList").querySelector(`[data-tabmove="${b.dataset.tabmove}"][data-dir="${b.dataset.dir}"]:not([disabled])`) || $("tabsList").querySelector(`[data-tabmove="${b.dataset.tabmove}"]:not([disabled])`);
    if (nb) nb.focus();
  });
  /* Réglages repliables : chaque <h3> devient un <details> (le premier reste ouvert) */
  (function foldSettings() {
    const box = $("settings");
    const heads = Array.from(box.children).filter((c) => c.tagName === "H3");
    heads.forEach((h, i) => {
      const det = document.createElement("details");
      det.className = "set-sec";
      if (i === 0) det.open = true;
      const sum = document.createElement("summary");
      sum.innerHTML = h.innerHTML;
      if (h.hasAttribute("data-t")) sum.setAttribute("data-t", "");
      h.before(det);
      det.appendChild(sum);
      let n = h.nextSibling;
      h.remove();
      while (n && !(n.nodeType === 1 && (n.tagName === "H3" || n.tagName === "DETAILS"))) { const nx = n.nextSibling; det.appendChild(n); n = nx; }
    });
  })();
  $("simpleOn").addEventListener("change", (e) => { state.settings.simple = e.target.checked; save(); render(); });
  $("summaryOn").addEventListener("change", (e) => { state.settings.summary = e.target.checked; save(); renderSummary(); });

  /* Résumé du jour (écran d'accueil) */
  function renderSummary() {
    const box = $("summary"), s = state.settings, tiles = [];
    const go = (tabId, ic, title, val, sub, extra) => tiles.push(`<button type="button" class="sum-tile${extra ? " " + extra : ""}" data-goto="${tabId}"><span class="sum-ic" aria-hidden="true">${ic}</span><span class="sum-t">${esc(title)}</span><b>${val}</b>${sub ? `<small>${sub}</small>` : ""}</button>`);
    if (s.bodyTab) {
      const b = state.body, w = b.water[today] || 0, sl = b.sleep[today] || 0, info = L.weightInfo(state, today);
      go("body", "💧", t("Eau"), `${(w / 1000).toLocaleString(I.locale, { maximumFractionDigits: 2 })} L`, t("sur {n} L", { n: (b.goal.waterMl / 1000).toLocaleString(I.locale, { maximumFractionDigits: 2 }) }), w >= b.goal.waterMl ? "ok" : "");
      go("body", "😴", t("Sommeil"), sl ? hTxt(sl) : "–", t("objectif {h}", { h: hTxt(b.goal.sleepMin) }), sl >= b.goal.sleepMin ? "ok" : "");
      if (info.last) go("body", "⚖️", t("Poids"), wTxt(info.last.kg), info.goal && !info.reached ? t("encore {x}", { x: `${num1(Math.abs(L.kgToUnit(info.remaining, bunit())))} ${bunit()}` }) : "", info.reached ? "ok" : "");
    }
    const f = state.fasting.current;
    if (f) {
      const fi = L.fastInfo(state, Date.now()), em = Math.floor(fi.elapsed / 60000);
      go("fasting", "⏳", t("Jeûne"), `${Math.floor(em / 60)} h ${pad2(em % 60)}`, t("sur {n} h", { n: f.hours }), fi.reached ? "ok" : "");
    }
    if (state.challenges.length) {
      const infos = state.challenges.map((c) => L.challengeInfo(c, Date.now()));
      const best = Math.max(...infos.map((i) => i.elapsed));
      go("fasting", "🚫", t("Défis"), `${state.challenges.length}`, `⏱ ${chDur(best)}`, "chall-tile");
    }
    box.hidden = !(s.summary && !s.simple && viewKey === today && tiles.length);
    box.innerHTML = box.hidden ? "" : `<div class="sum-grid" role="group" aria-label="${esc(t("Résumé du jour"))}">${tiles.join("")}</div>`;
  }
  $("summary").addEventListener("click", (e) => {
    const b = e.target.closest("[data-goto]");
    if (!b) return;
    showTab(b.dataset.goto);
    if (b.dataset.goto === "fasting") setFastMode(b.classList.contains("chall-tile") ? "chall" : "fast");
  });

  function render() {
    sim = L.simulate(state, today);
    applyTheme();
    applyTabs();
    if (tab === "body") renderBody();
    renderHeader();
    renderBanner();
    renderToday();
    renderSummary();
    renderRepair();
    renderNews();
    renderCalendar();
    renderStatsTab();
    renderBadges();
  }

  function renderHeader() {
    const n = sim.streak;
    $("streakNum").textContent = n;
    $("streakLabel").textContent = tn(n, "jour de suite", "jours de suite");
    $("streakFlame").classList.toggle("lit", n > 0 || L.dayStatus(state, today) === "done");
    const sh = $("shields");
    sh.textContent = "❄️ " + sim.freezes + "/" + L.MAX_FREEZES;
    sh.setAttribute("aria-label", tn(sim.freezes, "{n} bouclier de série sur {max}", "{n} boucliers de série sur {max}", { n: sim.freezes, max: L.MAX_FREEZES }));
    sh.title = t("Bouclier : sauve ta série un jour manqué. +1 tous les {every} jours de suite (max {max}).", { every: L.FREEZE_EVERY, max: L.MAX_FREEZES });
  }

  $("shields").addEventListener("click", () => {
    $("shCount").textContent = "❄️ " + sim.freezes + " / " + L.MAX_FREEZES;
    const full = sim.toNextShield === null;
    $("shBar").hidden = full;
    $("shBar").firstElementChild.style.width = (full ? 100 : ((L.FREEZE_EVERY - sim.toNextShield) / L.FREEZE_EVERY) * 100) + "%";
    $("shNext").textContent = full ? t("Tu as le maximum de boucliers.")
      : sim.streak === 0 ? t("Ta série est à 0 : valide tous tes objectifs 4 jours de suite pour gagner ton premier bouclier.")
      : t("Encore {n} {days} validés de suite pour gagner le prochain bouclier.", { n: sim.toNextShield, days: tn(sim.toNextShield, "jour", "jours") });
    $("shieldInfo").showModal();
  });
  $("shClose").addEventListener("click", () => $("shieldInfo").close());

  function renderBanner() {
    const b = $("banner");
    const st = L.dayStatus(state, today);
    const left = L.goalsFor(state, today).filter((g) => !L.isGoalDone(state, today, g)).length;
    if ((st === "none" || st === "partial") && sim.streak > 0 && new Date().getHours() >= 17) {
      b.hidden = false;
      b.textContent = t("🔥 Ta série de {n} {days} est en danger ! Encore {left} {goals} aujourd'hui.", {
        n: sim.streak, days: tn(sim.streak, "jour", "jours"), left, goals: tn(left, "objectif", "objectifs"),
      }) + (sim.freezes > 0 ? " " + t("Un bouclier ❄️ la protégera si tu manques.") : "");
    } else b.hidden = true;
  }

  function dayButton(key, status, extra) {
    const d = L.parseKey(key);
    const cls = ["day", "status-" + status, key === today ? "today" : "", key === viewKey ? "selected" : "", extra || ""].join(" ");
    const label = `${longDate(key)} : ${t(STATUS_LABEL[status])}`;
    return { cls, label, d };
  }

  /* ----- Activités ponctuelles ----- */
  const extraIdeas = () => [["🚴", t("Vélo")], ["🏊", t("Natation")], ["🚶", t("Marche")], ["🥾", t("Randonnée")], ["⚽", t("Football")], ["🧘", t("Yoga")], ["🎾", t("Tennis")], ["🏋️", t("Musculation")]];
  function renderExtras() {
    const box = $("extras");
    if (viewKey > today) { box.innerHTML = ""; return; }
    const list = L.extrasOn(state, viewKey);
    const rows = list.map((e) => `<div class="extra-row"><span>${esc(e.emoji)} <b>${esc(e.name)}</b>${e.minutes ? ` · ${e.minutes} min` : ""}${e.km ? ` · ${num1(e.km)} km` : ""}${e.lengths ? ` · ${e.lengths} ${tn(e.lengths, "longueur", "longueurs")} (${(e.lengths * L.POOL_M).toLocaleString(I.locale)} m)` : ""}</span><span class="extra-btns"><button type="button" class="btn btn-ghost small" data-xedit="${esc(e.id)}" aria-label="${esc(t("Modifier {name}", { name: e.name }))}">✎</button><button type="button" class="btn btn-ghost small" data-xdel="${esc(e.id)}" aria-label="${esc(t("Supprimer {name}", { name: e.name }))}">✕</button></span></div>`).join("");
    const ed = ui.extraEdit && list.find((x) => x.id === ui.extraEdit);
    if (!ed) ui.extraEdit = null;
    const ideas = L.recentExtras(state, 6).map((r) => [r.emoji, r.name]);
    extraIdeas().forEach(([em, name]) => { if (ideas.length < 8 && !ideas.some((x) => x[1].toLowerCase() === name.toLowerCase())) ideas.push([em, name]); });
    const form = ui.extraOpen || ed ? `<form class="extra-form" id="extraForm">
        <div class="chips" role="group" aria-label="${esc(t("Idées d'activités"))}">${ideas.map(([em, n]) => `<button type="button" class="chip" data-xidea="${esc(n)}" data-xem="${esc(em)}">${esc(em)} ${esc(n)}</button>`).join("")}</div>
        <div class="body-grid">
          <label><span>${t("Activité")}</span><input type="text" id="xName" maxlength="30" autocomplete="off" required value="${ed ? esc(ed.name) : ""}"></label>
          <label><span>${t("Durée (min, facultatif)")}</span><input type="number" id="xMin" min="1" max="1440" step="1" inputmode="numeric" value="${ed && ed.minutes ? ed.minutes : ""}"></label>
          <label><span>${t("Distance (km, facultatif)")}</span><input type="number" id="xKm" min="0.1" max="1000" step="0.1" inputmode="decimal" value="${ed && ed.km ? ed.km : ""}"></label>
          <label><span>${t("Longueurs de 25 m (natation, facultatif)")}</span><input type="number" id="xLen" min="1" max="1000" step="1" inputmode="numeric" value="${ed && ed.lengths ? ed.lengths : ""}"></label>
        </div>
        <p class="hint" id="xLenHint" aria-live="polite"></p>
        <label class="field-inline"><span>${t("Emoji")}</span><input type="text" id="xEmoji" maxlength="4" value="${ed ? esc(ed.emoji) : "🏅"}" size="3"></label>
        <div class="row"><button type="submit" class="btn btn-primary">${ed ? t("Enregistrer") : t("Ajouter")}</button><button type="button" class="btn btn-ghost" id="xCancel">${t("Annuler")}</button></div>
      </form>` : `<button type="button" class="btn btn-secondary btn-block" id="xOpen">+ ${t("Activité ponctuelle")}</button>`;
    box.innerHTML = `<h3 class="sub-title">${t("Activités ponctuelles")}</h3><div class="card extras">${rows}${list.length ? "" : `<p class="hint">${t("Une sortie vélo, une rando, un match… Ajoute-la : elle valide ta journée et rapporte 20 XP (3 par jour maximum).")}</p>`}${form}</div>`;
  }
  $("extras").addEventListener("click", (e) => {
    if (e.target.closest("#xOpen")) { ui.extraOpen = true; renderExtras(); $("xName").focus(); return; }
    if (e.target.closest("#xCancel")) { ui.extraOpen = false; ui.extraEdit = null; renderExtras(); return; }
    const idea = e.target.closest("[data-xidea]");
    if (idea) { $("xName").value = idea.dataset.xidea; $("xEmoji").value = idea.dataset.xem; $("xMin").focus(); return; }
    const edit = e.target.closest("[data-xedit]");
    if (edit) { ui.extraEdit = edit.dataset.xedit; ui.extraOpen = true; renderExtras(); $("xName").focus(); return; }
    const del = e.target.closest("[data-xdel]");
    if (del) { L.removeExtra(state, viewKey, del.dataset.xdel); save(); render(); toast(t("Activité supprimée")); }
  });
  $("extras").addEventListener("input", (e) => {
    if (e.target.id !== "xLen") return;
    const n = Math.round(Number(e.target.value));
    $("xLenHint").textContent = n >= 1 ? t("= {m} m", { m: (n * L.POOL_M).toLocaleString(I.locale) }) : "";
  });
  $("extras").addEventListener("submit", (e) => {
    e.preventDefault();
    if (ui.extraEdit) {
      const ok = L.updateExtra(state, viewKey, ui.extraEdit, { name: $("xName").value, emoji: $("xEmoji").value, minutes: $("xMin").value, lengths: $("xLen").value, km: $("xKm").value });
      ui.extraOpen = false; ui.extraEdit = null;
      if (ok) { save(); render(); toast(t("Activité modifiée")); } else renderExtras();
      return;
    }
    const was = L.dayStatus(state, viewKey) === "done", before = L.xpInfo(state, today).level;
    const added = L.addExtra(state, viewKey, { name: $("xName").value, emoji: $("xEmoji").value, minutes: $("xMin").value, lengths: $("xLen").value, km: $("xKm").value });
    if (!added) { toast(t("Impossible d'ajouter cette activité")); return; }
    ui.extraOpen = false; save(); render();
    if (!was) { confetti(160); chime("day"); buzz([30, 40, 30]); }
    toast(t("{emoji} {name} ajouté · +20 XP", { emoji: added.emoji, name: added.name }) + (L.xpInfo(state, today).level > before ? " · " + t("Niveau supérieur !") : ""));
  });

  /* ----- Objectifs du mois (sur les activités ponctuelles) ----- */
  const METRIC_LABEL = () => ({ km: t("kilomètres"), min: t("minutes"), lengths: t("longueurs de 25 m"), count: t("activités") });
  const METRIC_UNIT = () => ({ km: "km", min: "min", lengths: t("longueurs"), count: t("activités") });
  function renderMonthGoals() {
    const box = $("monthGoals");
    if (state.settings.simple || viewKey !== today) { box.innerHTML = ""; return; }
    const list = state.monthGoals || [];
    if (!ui.mgSeen) ui.mgSeen = new Set(list.filter((g) => L.monthGoalProgress(state, g, today).done).map((g) => g.id + today.slice(0, 7)));
    list.forEach((g) => { const key = g.id + today.slice(0, 7); if (L.monthGoalProgress(state, g, today).done && !ui.mgSeen.has(key)) { ui.mgSeen.add(key); confetti(120); toast(t("🎯 Objectif du mois atteint : {n} !", { n: g.name })); } });
    const rows = list.map((g) => {
      const p = L.monthGoalProgress(state, g, today), gg = g.goalId && state.goals.find((x) => x.id === g.goalId), unit = gg ? gg.unit || "" : METRIC_UNIT()[g.metric];
      return `<div class="mg-row"><div class="mg-head"><span>${esc(g.emoji)} <b>${esc(g.name)}</b></span><span class="mg-val">${num1(p.value)} / ${num1(g.target)} ${esc(unit)}${p.done ? " ✅" : ""}</span><button type="button" class="btn btn-ghost small" data-mgdel="${esc(g.id)}" aria-label="${esc(t("Supprimer {name}", { name: g.name }))}">✕</button></div>
        <div class="bar" role="progressbar" aria-label="${esc(g.name)}" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${p.pct}"><i style="width:${p.pct}%"></i></div></div>`;
    }).join("");
    const form = ui.mgOpen ? `<form id="mgForm" class="extra-form">
        <div class="body-grid">
          <label><span>${t("Nom de l'objectif")}</span><input type="text" id="mgName" maxlength="30" required placeholder="${esc(t("100 km de vélo"))}"></label>
          <label><span>${t("Objectif")}</span><input type="number" id="mgTarget" min="1" max="100000" step="0.1" inputmode="decimal" required></label>
          <label><span>${t("Compter")}</span><select id="mgMetric">${state.goals.map((g) => `<option value="g:${esc(g.id)}">${esc(g.emoji)} ${esc(g.name)}</option>`).join("")}${L.MONTH_METRICS.map((m) => `<option value="${m}">${t("Activités ponctuelles")} : ${esc(METRIC_LABEL()[m])}</option>`).join("")}</select></label>
          <label><span>${t("Seulement les activités contenant (facultatif)")}</span><input type="text" id="mgMatch" maxlength="30" placeholder="${esc(t("Vélo"))}"></label>
        </div>
        <label class="field-inline"><span>${t("Emoji")}</span><input type="text" id="mgEmoji" maxlength="4" value="🎯" size="3"></label>
        <div class="row"><button type="submit" class="btn btn-primary">${t("Ajouter")}</button><button type="button" class="btn btn-ghost" id="mgCancel">${t("Annuler")}</button></div>
      </form>` : (list.length < 6 ? `<button type="button" class="btn btn-secondary btn-block" id="mgOpen">+ ${t("Objectif du mois")}</button>` : "");
    box.innerHTML = `<h3 class="sub-title">${t("🎯 Objectifs du mois")}</h3><div class="card">${rows}${list.length ? "" : `<p class="hint">${t("Par exemple « 100 km de vélo ce mois-ci » : la progression se calcule avec un de tes objectifs (ex. Course) ou tes activités ponctuelles, et repart de zéro chaque mois.")}</p>`}${form}</div>`;
  }
  $("monthGoals").addEventListener("click", (e) => {
    if (e.target.closest("#mgOpen")) { ui.mgOpen = true; renderMonthGoals(); $("mgName").focus(); return; }
    if (e.target.closest("#mgCancel")) { ui.mgOpen = false; renderMonthGoals(); return; }
    const del = e.target.closest("[data-mgdel]");
    if (del && confirm(t("Supprimer cet objectif du mois ?"))) { L.removeMonthGoal(state, del.dataset.mgdel); save(); renderMonthGoals(); }
  });
  $("monthGoals").addEventListener("submit", (e) => {
    e.preventDefault();
    const g = L.addMonthGoal(state, { name: $("mgName").value, target: $("mgTarget").value, metric: $("mgMetric").value.startsWith("g:") ? "km" : $("mgMetric").value, goalId: $("mgMetric").value.startsWith("g:") ? $("mgMetric").value.slice(2) : "", match: $("mgMatch").value, emoji: $("mgEmoji").value });
    if (!g) { toast(t("Objectif non valide")); return; }
    ui.mgOpen = false; save(); renderMonthGoals(); toast(t("Objectif du mois ajouté 🎯"));
  });

  /* ----- Réparer la série (1 fois par mois) ----- */
  function renderRepair() {
    const r = L.repairInfo(state, today), box = $("repairBanner");
    if (!r.candidate) { box.innerHTML = ""; return; }
    box.innerHTML = `<div class="card repair-card"><span>🔧 ${r.can ? t("Ta série de {n} jours s'est arrêtée le {d}. Tu peux la réparer (1 fois par mois).", { n: r.candidate.run, d: shortDate(r.candidate.key) }) : t("Réparation de série déjà utilisée ce mois-ci.")}</span>${r.can ? `<button type="button" class="btn btn-secondary small" id="repairBtn">${t("Réparer")}</button>` : ""}</div>`;
  }
  $("repairBanner").addEventListener("click", (e) => {
    if (!e.target.closest("#repairBtn")) return;
    if (!confirm(t("Réparer ta série ? Le jour manqué est comblé, mais tu n'auras plus de réparation avant le mois prochain."))) return;
    if (L.repairStreak(state, today)) { save(); render(); confetti(120); toast(t("Série réparée 🔧")); }
  });

  /* ----- Bilans du mois et de l'année ----- */
  const repUi = { mode: "month", ym: null, year: null };
  const monthName = (ym) => new Date(ym + "-01T12:00:00").toLocaleDateString(I.locale, { month: "long", year: "numeric" });
  function reportData() {
    if (repUi.mode === "month") {
      const ym = repUi.ym || today.slice(0, 7), [y, m] = ym.split("-").map(Number);
      const last = ym + "-" + String(new Date(y, m, 0).getDate()).padStart(2, "0");
      const r = L.periodReport(state, ym + "-01", last < today ? last : today);
      return { r, title: monthName(ym), ym };
    }
    const y = repUi.year || Number(today.slice(0, 4));
    return { r: L.periodReport(state, y + "-01-01", y + "-12-31" < today ? y + "-12-31" : today), title: String(y), year: y };
  }
  function renderReport() {
    const box = $("report"), { r, title, year } = reportData();
    const mh = (m) => (m >= 60 ? `${Math.floor(m / 60)} h ${pad2(m % 60)}` : `${m} min`);
    const line = (a, b) => `<div class="recap-row"><span>${a}</span><b>${b}</b></div>`;
    let rows = line(t("Journées validées"), `${r.done} / ${r.planned}`);
    if (repUi.mode === "month") {
      const [py, pm] = (repUi.ym || today.slice(0, 7)).split("-").map(Number), pd = new Date(py, pm - 2, 1), pym = pd.getFullYear() + "-" + pad2(pd.getMonth() + 1);
      const prev = L.periodReport(state, pym + "-01", pym + "-" + pad2(new Date(py, pm - 1, 0).getDate()));
      if (prev.planned) { const d = r.done - prev.done; rows += line(t("Par rapport au mois précédent"), (d > 0 ? "+" : "") + d + " " + tn(Math.abs(d), "jour", "jours")); }
    }
    r.goals.forEach((g) => { rows += line(`${esc(g.emoji)} ${esc(g.name)}`, `${fmt(g.value)} ${esc(g.unit || "")}`); });
    if (r.extras.count) rows += line(`🎒 ${t("Activités ponctuelles")}`, [r.extras.count, r.extras.minutes ? mh(r.extras.minutes) : "", r.extras.km ? num1(r.extras.km) + " km" : "", r.extras.lengths ? r.extras.lengths + " " + tn(r.extras.lengths, "longueur", "longueurs") : ""].filter(Boolean).join(" · "));
    if (r.weight && r.weight.n > 1) rows += line(`⚖️ ${t("Poids")}`, `${wTxt(r.weight.first)} → ${wTxt(r.weight.last)}`);
    if (r.waterAvg) rows += line(`💧 ${t("Eau (moyenne)")}`, `${(r.waterAvg / 1000).toLocaleString(I.locale, { maximumFractionDigits: 2 })} L`);
    if (r.sleepAvg) rows += line(`😴 ${t("Sommeil (moyenne)")}`, hTxt(r.sleepAvg));
    if (r.fasts) rows += line(`⏳ ${t("Jeûnes")}`, String(r.fasts));
    let chart = "";
    if (year) {
      const ms = L.yearMonths(state, year), W = 320, H = 90, bw = 20;
      chart = `<svg class="wchart" viewBox="0 0 ${W} ${H + 16}" role="img" aria-label="${esc(t("Journées validées par mois"))}">${ms.map((m, i) => { const h = m.planned ? Math.round((m.done / m.planned) * H) : 0, x = 6 + i * 26; return `<rect x="${x}" y="${H - h}" width="${bw}" height="${Math.max(h, 1)}" rx="3" fill="var(--green)"><title>${esc(new Date(year, i, 1).toLocaleDateString(I.locale, { month: "long" }))} : ${m.done}</title></rect><text x="${x + bw / 2}" y="${H + 12}" text-anchor="middle" font-size="9" fill="currentColor">${esc(new Date(year, i, 1).toLocaleDateString(I.locale, { month: "narrow" }))}</text>`; }).join("")}</svg>`;
    }
    box.innerHTML = `<h3 class="sub-title">${t("📆 Bilans")}</h3><div class="card report-card">
      <div class="seg" role="group" aria-label="${esc(t("Période"))}"><button type="button" class="${repUi.mode === "month" ? "on" : ""}" data-rmode="month" aria-pressed="${repUi.mode === "month"}">${t("Mois")}</button><button type="button" class="${repUi.mode === "year" ? "on" : ""}" data-rmode="year" aria-pressed="${repUi.mode === "year"}">${t("Année")}</button></div>
      <div class="report-nav"><button type="button" class="btn btn-ghost small" data-rnav="-1" aria-label="${esc(t("Période précédente"))}">◀</button><b>${esc(title)}</b><button type="button" class="btn btn-ghost small" data-rnav="1" aria-label="${esc(t("Période suivante"))}">▶</button></div>
      ${chart}${rows}<button type="button" class="btn btn-secondary btn-block" id="reportShare">📤 ${t("Partager")}</button></div>`;
  }
  $("report").addEventListener("click", (e) => {
    const m = e.target.closest("[data-rmode]"), n = e.target.closest("[data-rnav]");
    if (m) { repUi.mode = m.dataset.rmode; renderReport(); return; }
    if (n) {
      const d = Number(n.dataset.rnav);
      if (repUi.mode === "month") { const [y, mo] = (repUi.ym || today.slice(0, 7)).split("-").map(Number), dt = new Date(y, mo - 1 + d, 1); repUi.ym = dt.getFullYear() + "-" + pad2(dt.getMonth() + 1); }
      else repUi.year = (repUi.year || Number(today.slice(0, 4))) + d;
      renderReport(); return;
    }
    if (!e.target.closest("#reportShare")) return;
    const { r, title } = reportData(), [c, ctx] = posterCanvas("#ff9600", "#8a4a00");
    ctx.font = "bold 80px sans-serif"; ctx.fillText(t("Mon bilan"), 540, 180);
    ctx.font = "56px sans-serif"; ctx.fillText(title, 540, 260, 960);
    ctx.font = "bold 280px sans-serif"; ctx.fillText(String(r.done), 540, 560);
    ctx.font = "bold 60px sans-serif"; ctx.fillText(t("jours validés sur {n}", { n: r.planned }), 540, 660, 960);
    ctx.font = "50px sans-serif";
    const lines = r.goals.slice(0, 4).map((g) => `${g.emoji} ${g.name} : ${fmt(g.value)} ${g.unit || ""}`);
    if (r.extras.count) lines.push(`🎒 ${t("Activités ponctuelles")} : ${r.extras.count}${r.extras.km ? " · " + num1(r.extras.km) + " km" : ""}`);
    lines.slice(0, 6).forEach((l, i) => ctx.fillText(l, 540, 790 + i * 72, 960));
    ctx.font = "bold 56px sans-serif"; ctx.fillText("FlammeSport", 540, 1290);
    shareCanvas(c, "bilan-flammesport.png", t("Mon bilan FlammeSport ({p}) : {a}/{b} jours validés", { p: title, a: r.done, b: r.planned }));
  });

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
      `<div class="stat"><b>${doneToday}/${planned.length}</b><span>${t("aujourd'hui")}</span></div>` +
      `<div class="stat"><b>${sim.best}</b><span>${t("record 🏆")}</span></div>` +
      `<div class="stat"><b>${sim.total}</b><span>${t("jours validés")}</span></div>`;

    // Progression : niveau (XP) + défi de la semaine, dans une seule carte repliable
    const xp = L.xpInfo(state, today);
    const ch = L.weekChallenge(state, today);
    const chShort = ch ? `<span class="prog-ch">🎯 ${ch.done ? "✅" : Math.min(ch.current, ch.target) + "/" + ch.target}</span>` : "";
    $("progress").innerHTML = `
      <details class="card progress" ${ui.progressOpen ? "open" : ""}>
        <summary>
          <span class="prog-lvl">⭐ ${t("Niveau {n}", { n: xp.level })}</span>
          <span class="mini-bar" aria-hidden="true"><i style="width:${(xp.into / xp.need) * 100}%"></i></span>
          ${chShort}
        </summary>
        <div class="progress-body">
          <div class="card-sub">${t("{into} / {need} XP avant le niveau {next}", { into: xp.into, need: xp.need, next: xp.level + 1 })}</div>
          <div class="bar green" role="progressbar" aria-label="${esc(t("Progression vers le niveau {next}", { next: xp.level + 1 }))}" aria-valuemin="0" aria-valuemax="${xp.need}" aria-valuenow="${xp.into}"><i style="width:${(xp.into / xp.need) * 100}%"></i></div>
          ${ch ? `
          <b>🎯 ${t("Défi de la semaine")} ${ch.done ? "✅" : ""}</b>
          <div class="card-sub">${esc(ch.title)} · ${ch.current}/${ch.target} · +50 XP</div>
          <div class="bar" role="progressbar" aria-label="${esc(t("Défi de la semaine"))}" aria-valuemin="0" aria-valuemax="${ch.target}" aria-valuenow="${Math.min(ch.current, ch.target)}"><i style="width:${Math.min(100, (ch.current / ch.target) * 100)}%"></i></div>` : ""}
        </div>
      </details>`;

    // Le lundi : rappel du récap
    $("recapNudge").innerHTML = L.weekday(today) === 0 && viewKey === today
      ? `<div class="card"><b>${t("📋 Ton récap de la semaine est prêt")}</b> <button class="btn btn-link" data-goto="stats">${t("Voir")}</button></div>` : "";

    // Rappel de sauvegarde (jamais exporté, ou export ancien)
    const bk = L.backupDue(state, today);
    $("backupNudge").innerHTML = bk.due && viewKey === today ? `
      <div class="card"><b>💾 ${t("Pense à sauvegarder tes données")}</b>
        <div class="card-sub">${bk.days === null ? t("Tu n'as encore jamais exporté de sauvegarde.") : t("Dernier export il y a {n} jours.", { n: bk.days })}</div>
        <div class="row"><button class="btn btn-primary small" data-bk="export">${t("Exporter")}</button><button class="btn btn-ghost small" data-bk="later">${t("Plus tard")}</button></div>
      </div>` : "";

    // Suggestions d'objectifs évolutifs (repliées par défaut s'il y en a plusieurs)
    const sugg = viewKey !== today ? [] : L.suggestions(state, today);
    const suggOpen = ui.suggestOpen === null ? sugg.length === 1 : ui.suggestOpen;
    $("suggestions").innerHTML = sugg.length ? `
      <details class="card suggest" ${suggOpen ? "open" : ""}>
        <summary>🎯 ${t("Prêt pour plus ?")} <span class="sum-count">${sugg.length} ${tn(sugg.length, "objectif à relever", "objectifs à relever")}</span></summary>
        <div class="hint">${t("7 jours réussis d'affilée : tu peux relever {these}.", { these: sugg.length > 1 ? t("ces objectifs") : t("cet objectif") })}</div>
        ${sugg.map((x) => `
        <div class="sug-row" data-sid="${esc(x.goalId)}">
          <span>${esc(x.emoji)} ${esc(x.name)} : ${fmt(x.from)} → <b>${fmt(x.to)} ${esc(x.unit)}</b></span>
          <button class="btn btn-primary small" data-sact="accept" aria-label="${esc(t("Relever {name} à {n} {unit}", { name: x.name, n: fmt(x.to), unit: x.unit }))}">${t("Relever")}</button>
          <button class="btn btn-ghost small" data-sact="later" aria-label="${esc(t("Plus tard pour {name}", { name: x.name }))}">✕</button>
        </div>`).join("")}
      </details>` : "";

    // Titre du jour affiché
    $("dayTitle").textContent = viewKey === today ? t("Aujourd'hui") + " · " + longDate(today) : longDate(viewKey);
    $("backToday").hidden = viewKey === today;

    // Pause en cours ?
    const pause = L.pauseOn(state, viewKey);
    $("pauseMsg").hidden = !pause;
    if (pause) {
      $("pauseMsg").innerHTML = `<b>⏸ ${t("En pause")} · ${pause.kind === "blessure" ? "🩹 " + t("Blessure") : "🏖️ " + t("Vacances")}</b>
        <div class="card-sub">${t("Ta série est protégée : rien n'est attendu pendant ces jours.")}</div>
        ${viewKey === today ? `<button class="btn btn-secondary small" data-resume="1">${t("▶ Reprendre aujourd'hui")}</button>` : ""}`;
    }

    // Séance guidée : proposée s'il reste des objectifs à faire (pas pendant une pause)
    $("copyYesterday").hidden = !!pause || !L.canCopyYesterday(state, viewKey);
    $("guidedBtn").hidden = !!pause || L.buildSession(state, viewKey, { warmup: false, rest: 0 }).length === 0;

    // Objectifs quotidiens
    const goals = L.goalsFor(state, viewKey);
    $("goals").innerHTML = goals.map((g) => cardHTML(g, viewKey, false)).join("");
    $("restMsg").hidden = goals.length > 0;
    $("finishAll").hidden = goals.filter((g) => !L.isGoalDone(state, viewKey, g)).length < 2;

    renderNotes();
    renderExtras();
    renderMonthGoals();

    // Objectifs hebdomadaires
    const weekly = L.weeklyGoals(state, viewKey);
    $("weekly").innerHTML = weekly.length
      ? `<h3 class="sub-title">${t("Objectifs de la semaine")}</h3><div class="goals">${weekly.map((g) => cardHTML(g, viewKey, true)).join("")}</div>`
      : "";
  }

  function renderNotes() {
    const n = L.getNote(state, viewKey);
    $("notes").innerHTML = `<h3 class="sub-title">${t("📝 Ressenti du jour")}</h3>
      <div class="card">
        <div class="moods" role="group" aria-label="${esc(t("Ressenti"))}">${MOODS.map((m, i) => `<button type="button" data-mood="${i + 1}" aria-pressed="${n.mood === i + 1}" aria-label="${esc(t(MOOD_LABELS[i]))}">${m}</button>`).join("")}</div>
        <label class="hint" for="noteText">${t("Note (facultative)")}</label>
        <textarea id="noteText" rows="2" maxlength="280">${esc(n.text || "")}</textarea>
      </div>`;
  }

  function cardHTML(g, key, weekly) {
    const c = L.cfg(g, key);
    const target = L.targetOn(g, key);
    const step = L.stepFor(g, key);
    const dayV = L.getValue(state, key, g.id);
    const v = weekly ? L.weekValue(state, key, g.id) : dayV;
    const done = v >= target;
    const pct = Math.min(100, (v / target) * 100);
    const bySets = !weekly && c.sets;
    let sub = weekly
      ? t("{v} / {target} {unit} cette semaine · ce jour : {day}", { v: fmt(v), target: fmt(target), unit: esc(g.unit), day: fmt(dayV) })
      : `${fmt(v)} / ${fmt(target)} ${esc(g.unit)}`;
    if (bySets) sub += " · " + t("{done}/{total} séries", { done: Math.min(c.sets, Math.floor(v / c.reps)), total: c.sets });
    const pi = !weekly && key === today ? L.programInfo(g, today) : null;
    const progTag = pi ? `<span class="tag">${pi.finished ? t("🎓 programme terminé") : t("semaine {w}/{n}", { w: pi.week, n: pi.weeks })}</span>` : "";
    const plusLabel = bySets ? t("+1 série ({n})", { n: fmt(step) }) : `+${fmt(step)} ${esc(g.unit)}`;
    const session = g.unit === "s" || isCountUnit(g.unit);
    return `
    <article class="card ${done ? "done" : ""}" data-id="${esc(g.id)}">
      <div class="card-head">
        <div class="card-emoji" aria-hidden="true">${esc(g.emoji)}</div>
        <div class="card-title">${esc(g.name)} ${progTag}<div class="card-sub">${sub}</div></div>
        ${done ? `<div class="card-check" role="img" aria-label="${esc(t("objectif atteint"))}">✅</div>` : ""}
      </div>
      <div class="bar" role="progressbar" aria-label="${esc(g.name)}" aria-valuemin="0" aria-valuemax="${target}" aria-valuenow="${Math.min(v, target)}"><i style="width:${pct}%"></i></div>
      ${weekly ? "" : L.linkedProgress(state, g, key).map((p) => `<div class="linked"><span>${p.kind === "week" ? t("Semaine") : t("Mois")} : ${fmt(p.value)} / ${fmt(p.target)} ${esc(g.unit)}${p.done ? " ✅" : ""}</span><div class="bar thin" role="progressbar" aria-label="${esc(g.name + " · " + (p.kind === "week" ? t("Semaine") : t("Mois")))}" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${p.pct}"><i style="width:${p.pct}%"></i></div></div>`).join("")}
      <div class="actions">
        <button class="btn btn-ghost" data-act="minus" aria-label="${esc(t("Retirer {n} {unit} à {name}", { n: fmt(step), unit: g.unit, name: g.name }))}">−${fmt(step)}</button>
        <button class="btn btn-orange" data-act="plus" aria-label="${esc(t("Ajouter {n} {unit} à {name}", { n: fmt(step), unit: g.unit, name: g.name }))}">${plusLabel}</button>
        <button class="btn btn-secondary icon" data-act="custom" aria-label="${esc(t("Saisir une valeur pour {name}", { name: g.name }))}">✎</button>
        ${session ? `<button class="btn btn-secondary icon" data-act="session" aria-label="${esc(t(g.unit === "s" ? "Chronomètre pour {name}" : "Compteur pour {name}", { name: g.name }))}">${g.unit === "s" ? "⏱" : "👆"}</button>` : ""}
        ${!weekly && !done ? `<button class="btn btn-primary" data-act="finish">${t("Fait !")}</button>` : ""}
      </div>
    </article>`;
  }

  /* ----- Calendrier ----- */
  function renderCalendar() {
    const first = new Date(cal.y, cal.m, 1);
    $("calTitle").textContent = first.toLocaleDateString(I.locale, { month: "long", year: "numeric" });
    const td = L.parseKey(today);
    $("calNext").disabled = cal.y === td.getFullYear() && cal.m === td.getMonth();
    const head = DAY_LETTERS.map((l) => `<div class="wd" aria-hidden="true">${l}</div>`).join("");
    const cells = L.monthGrid(state, cal.y, cal.m, today).flat().map((c) => {
      const { cls, label, d } = dayButton(c.key, c.status, c.inMonth ? "" : "out");
      const mood = L.getNote(state, c.key).mood;
      const lbl = mood ? `${label} · ${t("ressenti : {mood}", { mood: t(MOOD_LABELS[mood - 1]) })}` : label;
      return `<button class="${cls}" data-key="${c.key}" aria-label="${esc(lbl)}" ${c.status === "future" ? "disabled" : ""}><div class="dot"><small aria-hidden="true">${d.getDate()}</small><span aria-hidden="true">${ICONS[c.status]}</span>${mood ? `<span class="mood" aria-hidden="true">${MOODS[mood - 1]}</span>` : ""}</div></button>`;
    }).join("");
    $("cal").innerHTML = head + cells;
  }

  /* ----- Stats ----- */
  function chartSVG(totals, name) {
    const W = 320, H = 104, top = 14, bottom = 16, n = totals.length;
    const max = Math.max(1, ...totals.map((x) => x.value));
    const bw = W / n;
    const bars = totals.map((x, i) => {
      const h = (x.value / max) * (H - top - bottom);
      const px = i * bw + 6, w = bw - 12, y = H - bottom - h;
      return `<rect class="${i === n - 1 ? "last" : ""}" x="${px}" y="${y}" width="${w}" height="${Math.max(h, x.value > 0 ? 2 : 0)}" rx="4"/>` +
        (x.value > 0 ? `<text x="${px + w / 2}" y="${y - 3}" text-anchor="middle">${fmt(x.value)}</text>` : "");
    }).join("");
    const summary = t("{name}, total par semaine sur {n} semaines : {list}", { name, n, list: totals.map((x) => fmt(x.value)).join(", ") });
    return `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(summary)}">${bars}
      <text x="6" y="${H - 3}">${t("il y a {n} sem.", { n: n - 1 })}</text><text x="${W - 6}" y="${H - 3}" text-anchor="end">${t("cette semaine")}</text></svg>`;
  }

  function heatSvg(cols, goal, fmtV) {
    const C = 14, G = 3, W = cols.length * (C + G), H = 7 * (C + G);
    const cells = cols.map((col, x) => col.map((c, y) => c.future ? "" : `<rect class="hm l${c.level}" x="${x * (C + G)}" y="${y * (C + G)}" width="${C}" height="${C}" rx="3"><title>${esc(c.key)} : ${esc(c.value ? fmtV(c.value) : "–")}</title></rect>`).join("")).join("");
    return `<svg class="heat" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(t("Carte de chaleur sur {n} semaines", { n: cols.length }))}">${cells}</svg>`;
  }
  function renderBodyHabits() {
    const box = $("bodyHabits");
    if (!state.settings.bodyTab) { box.innerHTML = ""; return; }
    const b = state.body, W = 12;
    const hasW = Object.keys(b.water).length > 0, hasS = Object.keys(b.sleep).length > 0;
    if (!hasW && !hasS) { box.innerHTML = ""; return; }
    let html = `<h3 class="sub-title">${t("💧 Eau et 😴 sommeil")}</h3>`;
    const legend = `<div class="heat-legend" aria-hidden="true"><span>${t("moins")}</span><i class="hm l0"></i><i class="hm l1"></i><i class="hm l2"></i><i class="hm l3"></i><i class="hm l4"></i><span>${t("plus")}</span></div>`;
    if (hasW) html += `<div class="card"><b>💧 ${t("Eau")}</b>${heatSvg(L.heatmap(state, today, "water", W), b.goal.waterMl, (v) => `${v} ml`)}</div>`;
    if (hasS) html += `<div class="card"><b>😴 ${t("Sommeil")}</b>${heatSvg(L.heatmap(state, today, "sleep", W), b.goal.sleepMin, hTxt)}</div>`;
    html += legend;
    const cs = L.correlation(state, today, "sleep", 60), cw = L.correlation(state, today, "water", 60);
    const line = (c, key) => c ? `<div class="card corr"><p>${key === "sleep"
      ? t("😴 Les jours où tu dors au moins {h}, tu valides ta journée {a} % du temps, contre {b} % sinon.", { h: hTxt(c.threshold), a: c.hi.rate, b: c.lo.rate })
      : t("💧 Les jours où tu atteins ton objectif d'eau, tu valides ta journée {a} % du temps, contre {b} % sinon.", { a: c.hi.rate, b: c.lo.rate })}</p><small class="hint">${t("Sur {n} jours renseignés : simple tendance, pas une preuve.", { n: c.hi.n + c.lo.n })}</small></div>` : "";
    html += line(cs, "sleep") + line(cw, "water");
    box.innerHTML = html;
  }
  function renderStatsTab() {
    renderBodyHabits();
    renderReport();
    $("statsBig").innerHTML =
      `<div class="stat"><b>${sim.streak}</b><span>${t("série en cours 🔥")}</span></div>` +
      `<div class="stat"><b>${sim.best}</b><span>${t("record 🏆")}</span></div>` +
      `<div class="stat"><b>${sim.total}</b><span>${t("jours validés")}</span></div>`;
    const xp = L.xpInfo(state, today);
    $("levelCard").innerHTML = `<div class="card">
      <b>⭐ ${t("Niveau {n}", { n: xp.level })}</b> <span class="card-sub">· ${t("{n} XP au total", { n: xp.xp })}</span>
      <div class="bar green" role="progressbar" aria-label="${esc(t("Progression vers le niveau {next}", { next: xp.level + 1 }))}" aria-valuemin="0" aria-valuemax="${xp.need}" aria-valuenow="${xp.into}"><i style="width:${(xp.into / xp.need) * 100}%"></i></div>
      <div class="card-sub">${t("+10 XP par objectif, +20 par journée validée, +50 par défi ou objectif hebdo réussi")}</div></div>`;
    renderRecap();
    const cols = L.yearGrid(state, today);
    const ys = L.yearSummary(cols);
    $("year").innerHTML = `<div class="card">
      <div class="year" role="img" aria-label="${esc(t("{n} journées validées sur les 12 derniers mois", { n: ys.done }))}">${cols.map((c) => c.map((d) => `<i class="y-${d.status}${d.key === today ? " y-today" : ""}"></i>`).join("")).join("")}</div>
      <div class="year-legend"><span><i class="y-done"></i> ${t("validé")}</span><span><i class="y-partial"></i> ${t("en cours")}</span><span><i class="y-frozen"></i> ${t("bouclier")}</span><span><i class="y-pause"></i> ${t("pause")}</span></div>
      <div class="card-sub">${t("{n} journées validées sur les 12 derniers mois", { n: ys.done })}</div></div>`;
    const hb = L.habits(state, today);
    $("habitsTitle").hidden = !hb.done;
    $("habits").innerHTML = hb.done ? `<div class="card">
      <div class="recap-row"><span>${t("Moyenne par semaine")}</span><b>${fmt(hb.perWeek)} ${tn(hb.perWeek, "jour", "jours")}</b></div>
      <div class="recap-row"><span>${t("Meilleure semaine")}</span><b>${hb.bestWeek} ${tn(hb.bestWeek, "jour", "jours")}</b></div>
      ${hb.bestWeekday !== null ? `<div class="recap-row"><span>${t("Jour le plus réussi")}</span><b>${esc(dayName(hb.bestWeekday, "long"))}</b></div>` : ""}</div>` : "";
    const xr = L.extraRecords(state), hm = (m) => (m >= 60 ? `${Math.floor(m / 60)} h ${pad2(m % 60)}` : `${m} min`);
    const extraRows = xr ? `<div class="recap-row"><span>🎒 ${t("Activités ponctuelles")}</span><b>${xr.count}${xr.minutes ? ` · ${hm(xr.minutes)}` : ""}</b></div>${xr.km ? `<div class="recap-row"><span>📏 ${t("Distance cumulée")}</span><b>${num1(xr.km)} km</b></div><div class="recap-row"><span>${esc(xr.bestKm.emoji)} ${t("Plus longue distance")}</span><b>${num1(xr.bestKm.km)} km · ${esc(shortDate(xr.bestKm.key))}</b></div>` : ""}${xr.lengths ? `<div class="recap-row"><span>🏊 ${t("Longueurs de 25 m")}</span><b>${xr.lengths} · ${xr.meters.toLocaleString(I.locale)} m</b></div><div class="recap-row"><span>${esc(xr.bestLengths.emoji)} ${t("Record de longueurs")}</span><b>${xr.bestLengths.lengths} · ${esc(shortDate(xr.bestLengths.key))}</b></div>` : ""}${xr.longest ? `<div class="recap-row"><span>${esc(xr.longest.emoji)} ${t("Plus longue : {name}", { name: esc(xr.longest.name) })}</span><b>${hm(xr.longest.minutes)} · ${esc(shortDate(xr.longest.key))}</b></div>` : ""}` : "";
    $("records").innerHTML = `<div class="card">${extraRows}${L.records(state, today).map((r) => `<div class="recap-row"><span>${esc(r.emoji)} ${esc(r.name)}</span><b>${r.best ? `${fmt(r.best.value)} ${esc(r.unit)} · ${esc(shortDate(r.best.key))}` : "—"}</b></div>`).join("") || `<p class="hint">${t("Aucun exercice pour le moment.")}</p>`}</div>`;
    $("charts").innerHTML = state.goals.filter((g) => L.isActive(g, today)).map((g) => {
      const total = L.totalValue(state, g.id);
      const weeks = L.weeklyTotals(state, g.id, today, 8);
      return `<article class="card">
        <div class="chart-total"><b>${esc(g.emoji)} ${esc(g.name)}</b><span>${t("Total : {v} {unit}", { v: fmt(total), unit: esc(g.unit) })}</span></div>
        ${chartSVG(weeks, g.name)}
      </article>`;
    }).join("") || `<p class="rest-msg">${t("Aucun exercice pour le moment.")}</p>`;
  }

  function delta(d, unit) {
    if (!d) return `<span class="delta">=</span>`;
    return `<span class="delta ${d > 0 ? "up" : "down"}">${d > 0 ? "▲ +" : "▼ −"}${fmt(Math.abs(d))}${unit ? " " + esc(unit) : ""}</span>`;
  }
  function renderRecap() {
    const r = L.recap(state, today);
    const empty = r.current.done === 0 && r.current.goals.every((g) => g.value === 0);
    const rows = r.current.goals.map((g) => {
      const prev = (r.previous.goals.find((x) => x.id === g.id) || { value: 0 }).value;
      return `<div class="recap-row"><span>${esc(g.emoji)} ${esc(g.name)} : ${fmt(g.value)} ${esc(g.unit)}</span>${delta(g.value - prev, g.unit)}</div>`;
    }).join("");
    $("recap").innerHTML = `<div class="card">${empty ? "" : `<button type="button" class="btn btn-ghost small recap-share" id="recapShare">📤 ${t("Partager")}</button>`}
      <div class="card-sub">${t("Du {a} au {b}, comparé à la semaine d'avant", { a: shortDate(r.current.start), b: shortDate(r.current.end) })}</div>
      ${empty ? `<p class="hint">${t("Rien d'enregistré la semaine dernière.")}</p>` : `
      <div class="recap-row"><b>${t("Jours validés : {a}/{b}", { a: r.current.done, b: r.current.planned })}</b>${delta(r.current.done - r.previous.done, "")}</div>${rows}${r.current.extras ? `<div class="recap-row"><span>🎒 ${t("Activités ponctuelles")}</span><b>${r.current.extras}</b></div>` : ""}`}
    </div>`;
  }

  $("recap").addEventListener("click", (e) => {
    if (!e.target.closest("#recapShare")) return;
    const r = L.recap(state, today).current, [c, ctx] = posterCanvas("#a56cff", "#4a1d96");
    ctx.font = "bold 80px sans-serif"; ctx.fillText(t("Ma semaine"), 540, 190);
    ctx.font = "48px sans-serif"; ctx.fillText(t("Du {a} au {b}", { a: shortDate(r.start), b: shortDate(r.end) }), 540, 265);
    ctx.font = "bold 300px sans-serif"; ctx.fillText(`${r.done}/${r.planned}`, 540, 600);
    ctx.font = "bold 64px sans-serif"; ctx.fillText(t("jours validés"), 540, 700);
    ctx.font = "54px sans-serif";
    r.goals.filter((g) => g.value > 0).slice(0, 5).forEach((g, i) => ctx.fillText(`${g.emoji} ${g.name} : ${fmt(g.value)} ${g.unit}`, 540, 830 + i * 80, 960));
    ctx.font = "bold 56px sans-serif"; ctx.fillText("FlammeSport", 540, 1280);
    shareCanvas(c, "ma-semaine-flammesport.png", t("Ma semaine sur FlammeSport : {a}/{b} jours validés", { a: r.done, b: r.planned }));
  });

  /* ----- Succès ----- */
  function renderBadges() {
    const list = L.badges(state, today);
    $("badges").innerHTML = list.map((b) => `
      <div class="badge ${b.unlocked ? "on" : ""}">
        <div class="be" aria-hidden="true">${esc(b.emoji)}</div>
        <b>${esc(b.title)}</b>
        <span>${b.unlocked ? t("Débloqué ✅") : t("Verrouillé 🔒")} · ${esc(b.desc)}</span>
        ${b.unlocked ? "" : `<div class="mini" aria-hidden="true"><i style="width:${(b.current / b.goal) * 100}%"></i></div><span>${fmt(b.current)} / ${fmt(b.goal)}</span>`}
      </div>`).join("");
  }

  /* ---------- Navigation ---------- */
  function showTab(name) {
    tab = name;
    ["today", "calendar", "stats", "fasting", "body", "badges"].forEach((id) => { $("tab-" + id).hidden = id !== name; });
    document.querySelectorAll(".nav button").forEach((b) => {
      const on = b.dataset.tab === name;
      b.classList.toggle("on", on);
      if (on) b.setAttribute("aria-current", "page"); else b.removeAttribute("aria-current");
    });
    if (name === "fasting") renderFasting();
    if (name === "body") { renderBody(); renderPhotos(); }
    if (name === "today") renderSummary();
    if (name === "stats") { renderBodyHabits(); renderReport(); }
    scrollTo(0, 0);
  }
  document.querySelector(".nav").addEventListener("click", (e) => {
    const b = e.target.closest("button[data-tab]");
    if (b) showTab(b.dataset.tab);
  });

  // L'événement « toggle » ne remonte pas : on l'écoute en phase de capture
  $("progress").addEventListener("toggle", (e) => { ui.progressOpen = e.target.open; }, true);
  $("suggestions").addEventListener("toggle", (e) => { ui.suggestOpen = e.target.open; }, true);
  $("recapNudge").addEventListener("click", (e) => { if (e.target.closest("[data-goto]")) showTab("stats"); });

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

  $("notes").addEventListener("click", (e) => {
    const b = e.target.closest("button[data-mood]");
    if (!b) return;
    const m = Number(b.dataset.mood);
    L.setNote(state, viewKey, { mood: L.getNote(state, viewKey).mood === m ? 0 : m });
    save(); renderNotes(); renderCalendar();
  });
  $("notes").addEventListener("input", (e) => {
    if (e.target.id === "noteText") { L.setNote(state, viewKey, { text: e.target.value }); save(); }
  });

  $("pauseMsg").addEventListener("click", (e) => {
    if (!e.target.closest("[data-resume]")) return;
    L.endPause(state, today);
    save(); render();
    toast(t("▶ C'est reparti ! Pause terminée."));
  });

  /* ---------- Paliers de série (écran de célébration) ---------- */
  (function buildSparks() {
    const box = document.createElement("div");
    box.className = "ms-sparks";
    box.setAttribute("aria-hidden", "true");
    for (let i = 0; i < 14; i++) {
      const s = document.createElement("i");
      s.style.setProperty("--a", (i * 360) / 14 + "deg");
      s.style.setProperty("--d", 90 + (i % 3) * 25 + "px");
      s.style.setProperty("--c", ["#ffc800", "#ff9600", "#58cc02", "#1cb0f6", "#ff4b4b"][i % 5]);
      box.appendChild(s);
    }
    $("milestone").prepend(box);
  })();
  function showMilestone(ms) {
    $("msNum").textContent = ms.days;
    $("msTitle").textContent = `${ms.emoji} ${ms.title}`;
    const fl = L.FLAMES.find((f) => f.days === ms.days);
    $("msSub").textContent = t("{n} jours de suite", { n: ms.days }) + " 🔥" +
      (fl ? "\n" + t("🔓 Nouvelle flamme débloquée : {name}", { name: t(fl.name) }) : "");
    const d = $("milestone");
    if (!d.open) d.showModal();
  }
  $("msClose").addEventListener("click", () => $("milestone").close());

  /* ---------- Saisies, célébrations et annulation ---------- */
  function snapshot() {
    const k = viewKey;
    return {
      day: L.goalsFor(state, k).length > 0 && L.dayStatus(state, k) === "done",
      goals: new Set(L.goalsFor(state, k).filter((g) => L.isGoalDone(state, k, g)).map((g) => g.id)),
      weekly: new Set(L.weeklyGoals(state, k).filter((g) => L.isWeeklyDone(state, k, g)).map((g) => g.id)),
    };
  }

  /** Applique une modification des valeurs du jour affiché, célèbre si besoin, et propose « Annuler ». */
  function change(mutate, label) {
    const key = viewKey;
    const prevJSON = JSON.stringify(state.logs[key] || null);
    const before = snapshot();
    const streakBefore = sim.streak, levelBefore = L.xpInfo(state, today).level;
    const recBefore = new Set(state.goals.filter((g) => L.isRecord(state, key, g.id)).map((g) => g.id));
    mutate();
    if (JSON.stringify(state.logs[key] || null) === prevJSON) return; // rien n'a changé (saisie annulée)
    save();
    render();
    const after = snapshot();
    const undo = () => {
      const prev = JSON.parse(prevJSON);
      if (prev) state.logs[key] = prev; else delete state.logs[key];
      save(); render();
      toast(t("↩ Modification annulée"));
    };
    const byId = (id) => state.goals.find((g) => g.id === id);
    let msg = label || t("Enregistré");
    const g = [...after.goals].find((id) => !before.goals.has(id));
    const w = [...after.weekly].find((id) => !before.weekly.has(id));
    if (after.day && !before.day) {
      confetti(160); chime("day");
      const dp = { n: sim.streak, days: tn(sim.streak, "jour", "jours") };
      const dayMsgs = [
        t("🔥 Journée validée ! {n} {days} de suite", dp), t("💪 Bien joué ! {n} {days} de suite", dp),
        t("⚡ Encore une de plus ! {n} {days} de suite", dp), t("🌟 Régulier comme une horloge : {n} {days} de suite", dp),
      ];
      msg = viewKey === today ? dayMsgs[sim.streak % dayMsgs.length] : t("🔥 Journée du {date} validée !", { date: longDate(viewKey) });
    } else if (g) {
      confetti(60); chime("goal");
      const gp = { name: byId(g).name };
      const goalMsgs = [t("✅ {name} : objectif atteint !", gp), t("👏 {name} : c'est fait !", gp), t("🎯 {name} : dans le mille !", gp)];
      msg = goalMsgs[after.goals.size % goalMsgs.length];
    }
    else if (w) { confetti(120); msg = t("📅 {name} : objectif de la semaine atteint !", { name: byId(w).name }); }
    const rec = state.goals.find((x) => x.mode !== "weekly" && L.isRecord(state, key, x.id) && !recBefore.has(x.id));
    if (rec) { msg += " · 🏅 " + t("Record perso : {name} !", { name: rec.name }); if (!after.day) confetti(80); }
    const lv = L.xpInfo(state, today).level;
    if (lv > levelBefore) msg += " · ⭐ " + t("Niveau {n}", { n: lv });
    toast(msg, undo);
    const ms = L.milestoneCrossed(streakBefore, sim.streak);
    if (ms) { chime("day"); showMilestone(ms); }
  }

  $("goals").addEventListener("click", onCard);
  $("weekly").addEventListener("click", onCard);
  function onCard(e) {
    const btn = e.target.closest("button[data-act]");
    if (!btn) return;
    const g = state.goals.find((x) => x.id === btn.closest(".card").dataset.id);
    const act = btn.dataset.act;
    if (act === "session") { openSession(g); return; }
    const key = viewKey;
    const step = L.stepFor(g, key);
    let label = "";
    if (act === "plus") label = `+${fmt(step)} ${g.unit} · ${g.name}`;
    else if (act === "minus") label = `−${fmt(step)} ${g.unit} · ${g.name}`;
    else label = g.name;
    change(() => {
      if (act === "plus") L.addValue(state, key, g.id, step);
      else if (act === "minus") L.addValue(state, key, g.id, -step);
      else if (act === "finish") L.setValue(state, key, g.id, Math.max(L.targetOn(g, key), L.getValue(state, key, g.id)));
      else if (act === "custom") {
        const input = prompt(t("{name} ce jour ({unit}) :", { name: g.name, unit: g.unit }), String(L.getValue(state, key, g.id)));
        const val = parseFloat(String(input).replace(",", "."));
        if (input !== null && isFinite(val)) L.setValue(state, key, g.id, val);
      }
    }, label);
  }

  $("copyYesterday").addEventListener("click", () => {
    const key = viewKey;
    const n = Object.keys(L.copyableFrom(state, L.addDays(key, -1), key)).length;
    change(() => L.copyYesterday(state, key), t("↺ {n} {goals} recopiés de la veille", { n, goals: tn(n, "exercice", "exercices") }));
  });

  $("finishAll").addEventListener("click", () => {
    const key = viewKey;
    change(() => {
      L.goalsFor(state, key).forEach((g) => L.setValue(state, key, g.id, Math.max(L.targetOn(g, key), L.getValue(state, key, g.id))));
    }, t("✅ Tout validé"));
  });

  $("suggestions").addEventListener("click", (e) => {
    const btn = e.target.closest("button[data-sact]");
    if (!btn) return;
    const id = btn.closest("[data-sid]").dataset.sid;
    if (btn.dataset.sact === "accept") { L.acceptSuggestion(state, id, today); toast(t("💪 Nouvel objectif activé à partir d'aujourd'hui !")); }
    else L.dismissSuggestion(state, id, today);
    save(); render();
  });

  /* ---------- Séance : chrono, compteur, repos ---------- */
  const sess = { goalId: null, mode: null, count: 0, chrono: { running: false, startedAt: 0, acc: 0 }, restEnd: 0, timer: null };
  const sessGoal = () => state.goals.find((g) => g.id === sess.goalId);
  const chronoMs = () => sess.chrono.acc + (sess.chrono.running ? Date.now() - sess.chrono.startedAt : 0);
  const clock = (ms) => { const s = Math.max(0, Math.floor(ms / 1000)); return String(Math.floor(s / 60)).padStart(2, "0") + ":" + String(s % 60).padStart(2, "0"); };

  const buzz = (p) => { if (state.settings.vibration !== false && navigator.vibrate) navigator.vibrate(p); };
  function beep() {
    try {
      const ac = new (window.AudioContext || window.webkitAudioContext)();
      const o = ac.createOscillator(), g = ac.createGain();
      o.connect(g); g.connect(ac.destination);
      o.frequency.value = 880; g.gain.value = 0.2;
      o.start(); o.stop(ac.currentTime + 0.4);
    } catch (e) { /* pas de son */ }
    buzz([200, 100, 200]);
  }

  function openSession(g) {
    sess.goalId = g.id;
    sess.mode = g.unit === "s" ? "chrono" : "count";
    sess.count = 0;
    sess.chrono = { running: false, startedAt: 0, acc: 0 };
    sess.restEnd = 0;
    $("restDisplay").textContent = "";
    $("sessTitle").textContent = `${g.emoji} ${g.name}`;
    $("sessChrono").hidden = sess.mode !== "chrono";
    $("sessCount").hidden = sess.mode !== "count";
    const c = L.cfg(g, viewKey);
    $("sessHint").textContent = c.sets ? t("Une série = {n} répétitions", { n: c.reps }) : "";
    $("sessHint").hidden = !c.sets;
    updateSession();
    $("session").showModal();
    sess.timer = setInterval(updateSession, 250);
  }

  function updateSession() {
    const g = sessGoal();
    if (!g) return;
    $("chronoDisplay").textContent = clock(chronoMs());
    $("countDisplay").textContent = sess.count;
    $("chronoToggle").textContent = sess.chrono.running ? t("⏸ Pause") : sess.chrono.acc > 0 ? t("▶ Reprendre") : t("▶ Démarrer");
    const amount = sess.mode === "chrono" ? Math.round(chronoMs() / 1000) : sess.count;
    $("sessAdd").disabled = amount <= 0;
    $("sessAdd").textContent = amount > 0 ? t("Ajouter {n} {unit} au total", { n: amount, unit: g.unit }) : t("Ajouter au total");
    if (sess.restEnd) {
      const left = sess.restEnd - Date.now();
      if (left <= 0) { sess.restEnd = 0; $("restDisplay").textContent = t("Repos terminé ✅"); beep(); }
      else $("restDisplay").textContent = clock(left + 999);
    }
  }

  $("chronoToggle").addEventListener("click", () => {
    const c = sess.chrono;
    if (c.running) { c.acc = chronoMs(); c.running = false; } else { c.startedAt = Date.now(); c.running = true; }
    updateSession();
  });
  $("chronoReset").addEventListener("click", () => { sess.chrono = { running: false, startedAt: 0, acc: 0 }; updateSession(); });
  $("countPlus").addEventListener("click", () => { sess.count++; buzz(15); updateSession(); });
  $("countMinus").addEventListener("click", () => { sess.count = Math.max(0, sess.count - 1); updateSession(); });
  $("countReset").addEventListener("click", () => { sess.count = 0; updateSession(); });
  $("restBtns").addEventListener("click", (e) => {
    const b = e.target.closest("button[data-rest]");
    if (!b) return;
    sess.restEnd = Date.now() + Number(b.dataset.rest) * 1000;
    restNotify(sess.restEnd, t("⏱ Repos terminé !"));
    updateSession();
  });
  $("sessAdd").addEventListener("click", () => {
    const g = sessGoal();
    const amount = sess.mode === "chrono" ? Math.round(chronoMs() / 1000) : sess.count;
    if (!g || amount <= 0) return;
    const key = viewKey;
    $("session").close();
    change(() => L.addValue(state, key, g.id, amount), `+${fmt(amount)} ${g.unit} · ${g.name}`);
  });
  $("session").addEventListener("close", () => { restNotifyCancel(); clearInterval(sess.timer); sess.timer = null; sess.restEnd = 0; });


  /* ---------- Séance guidée ---------- */
  const gd = { key: null, steps: [], idx: 0, done: [], endAt: 0, running: false, timer: null, applied: true, lock: null };
  const gdSet = (id, v) => { $(id).hidden = !v; };
  function gdPhase(p) { gdSet("gdSetup", p === "setup"); gdSet("gdRun", p === "run"); gdSet("gdEnd", p === "end"); }

  $("guidedBtn").addEventListener("click", () => {
    gd.key = viewKey;
    const work = L.buildSession(state, gd.key, { warmup: false, rest: 0 });
    $("gdSummary").textContent = t("{n} à faire : {list}", { n: work.length + " " + tn(work.length, "étape", "étapes"), list: [...new Set(work.map((w) => w.name))].join(", ") });
    gdPhase("setup");
    gd.applied = true; gd.done = []; gd.steps = [];
    $("guided").showModal();
  });

  $("gdStart").addEventListener("click", () => {
    gd.steps = L.buildSession(state, gd.key, { rest: Number($("gdRest").value), warmup: $("gdWarmup").checked });
    gd.idx = 0; gd.done = []; gd.applied = false;
    try { if (navigator.wakeLock) navigator.wakeLock.request("screen").then((l) => { gd.lock = l; }).catch(() => { /* refusé */ }); } catch (e) { /* ignoré */ }
    gd.timer = setInterval(gdTick, 250);
    gdPhase("run");
    gdShow();
  });

  function gdShow() {
    if (gd.idx >= gd.steps.length) { gdFinish(); return; }
    const st = gd.steps[gd.idx];
    gd.running = false;
    restNotifyCancel();
    $("gdProgress").textContent = t("Étape {i}/{n}", { i: gd.idx + 1, n: gd.steps.length });
    gdSet("gdSkip", st.kind === "work");
    if (st.kind === "work") {
      $("gdEmoji").textContent = st.emoji;
      $("gdName").textContent = st.sets ? `${st.name} · ${t("série {i}/{n}", { i: st.set, n: st.sets })}` : st.name;
      $("gdBig").textContent = st.timed ? clock(st.amount * 1000) : `${fmt(st.amount)} ${st.unit}`;
      $("gdHint").textContent = st.timed ? t("Appuie sur Démarrer quand tu es en position.") : t("Appuie sur Fait quand tu as terminé.");
      $("gdDone").textContent = st.timed ? t("▶ Démarrer") : t("Fait ✓");
    } else if (st.kind === "rest") {
      const next = gd.steps.slice(gd.idx + 1).find((x) => x.kind === "work");
      $("gdEmoji").textContent = "😮‍💨";
      $("gdName").textContent = t("Repos");
      $("gdHint").textContent = next ? t("Prochain : {name}", { name: next.name }) : "";
      $("gdDone").textContent = t("Passer");
      gd.endAt = Date.now() + st.seconds * 1000; gd.running = true;
      restNotify(gd.endAt, t("⏱ Repos terminé !"), next ? t("Prochain : {name}", { name: next.name }) : "");
    } else {
      $("gdEmoji").textContent = "🤸";
      $("gdName").textContent = t("Échauffement");
      $("gdHint").textContent = t("Mobilité des épaules, rotations de hanches, petits sauts, montées de genoux.");
      $("gdDone").textContent = t("Passer");
      gd.endAt = Date.now() + st.seconds * 1000; gd.running = true;
      restNotify(gd.endAt, t("⏱ Échauffement terminé !"));
    }
    gdTick();
  }

  function gdTick() {
    const st = gd.steps[gd.idx];
    if (!st || !gd.running) return;
    const left = gd.endAt - Date.now();
    $("gdBig").textContent = clock(left + 999);
    if (left <= 0) {
      beep();
      if (st.kind === "work") gdComplete(st.amount); else { gd.idx++; gdShow(); }
    }
  }

  function gdComplete(amount) {
    const st = gd.steps[gd.idx];
    if (amount > 0) gd.done.push({ goalId: st.goalId, amount });
    gd.idx++;
    gdShow();
  }

  $("gdDone").addEventListener("click", () => {
    const st = gd.steps[gd.idx];
    if (!st) return;
    if (st.kind !== "work") { gd.idx++; gdShow(); return; }
    if (st.timed && !gd.running) { gd.endAt = Date.now() + st.amount * 1000; gd.running = true; restNotify(gd.endAt, t("⏱ Temps écoulé !")); $("gdDone").textContent = t("Fait ✓"); gdTick(); return; }
    // exercice chronométré arrêté avant la fin : on compte le temps réellement tenu
    const amount = st.timed ? Math.max(1, Math.round(st.amount - (gd.endAt - Date.now()) / 1000)) : st.amount;
    gdComplete(Math.min(amount, st.amount));
  });
  $("gdSkip").addEventListener("click", () => { gd.idx++; gdShow(); });

  function gdFinish() {
    gd.running = false;
    const totals = L.sessionTotals(gd.done);
    const list = Object.entries(totals).map(([id, v]) => {
      const g = state.goals.find((x) => x.id === id);
      return `${g.name} +${fmt(v)} ${g.unit}`;
    });
    $("gdEndTitle").textContent = list.length ? t("Séance terminée ! 💪") : t("Séance terminée");
    $("gdEndText").textContent = list.length ? list.join(" · ") : t("Aucun exercice validé cette fois.");
    gdPhase("end");
    if (list.length) confetti(100);
  }
  $("gdClose").addEventListener("click", () => $("guided").close());

  // Fermeture (Terminer, ✕ ou Échap) : on enregistre ce qui a été fait, en une seule fois et annulable
  $("guided").addEventListener("close", () => {
    restNotifyCancel(); clearInterval(gd.timer); gd.timer = null; gd.running = false;
    if (gd.lock) { gd.lock.release().catch(() => { /* ignoré */ }); gd.lock = null; }
    if (gd.applied) return;
    gd.applied = true;
    const totals = L.sessionTotals(gd.done);
    const ids = Object.keys(totals);
    if (!ids.length) return;
    change(() => ids.forEach((id) => L.addValue(state, gd.key, id, totals[id])), t("🏋️ Séance enregistrée"));
  });

  /* ---------- Réglages ---------- */
  const dlg = $("settings");
  $("openSettings").addEventListener("click", () => { renderSettings(); dlg.showModal(); });
  dlg.addEventListener("close", render);

  function goalEditHTML(g) {
    const c = L.cfg(g, today);
    const weekly = g.mode === "weekly";
    const pi = L.programInfo(g, today);
    const bd = c.byDay || {};
    const tag = pi ? `<div class="program-tag" data-prog>🎯 ${pi.finished ? t("Programme terminé 🎉")
      : t("{name} · semaine {w}/{n}", { name: t(pi.name), w: pi.week, n: pi.weeks })} <span class="hint">${t("Modifier l'objectif quitte le programme.")}</span></div>` : "";
    return `
      <div class="goal-edit" data-id="${esc(g.id)}">
        ${tag}
        <div class="reorder"><button type="button" class="btn btn-ghost small" data-move="-1" aria-label="${esc(t("Monter {name}", { name: g.name }))}">▲</button><button type="button" class="btn btn-ghost small" data-move="1" aria-label="${esc(t("Descendre {name}", { name: g.name }))}">▼</button></div>
        <div class="grid">
          <div class="field"><span class="lbl">${t("Icône")}</span><button type="button" class="emoji-btn" data-pick="1" aria-label="${esc(t("Changer l'icône"))}">${esc(g.emoji)}</button></div>
          <label>${t("Nom")} ${weekly ? `<span class="tag">· ${t("hebdomadaire")}</span>` : ""}<input data-f="name" value="${esc(g.name)}" maxlength="40"></label>
        </div>
        <div class="grid3">
          <label>${weekly ? t("Objectif / semaine") : t("Objectif / jour")}<input data-f="target" type="number" inputmode="decimal" min="0.1" step="any" value="${c.target}" ${c.sets ? "readonly" : ""}></label>
          <label>${t("Unité")}<input data-f="unit" value="${esc(g.unit)}" maxlength="10"></label>
          <label>${t("Pas du bouton +")}<input data-f="step" type="number" inputmode="decimal" min="0.1" step="any" value="${g.step}" ${c.sets ? "readonly" : ""}></label>
        </div>
        ${weekly ? `<label>${t("Lié à l'exercice quotidien")}<select data-f="linkId"><option value="">${t("Aucun")}</option>${state.goals.filter((x) => x.mode !== "weekly" && L.isActive(x, today)).map((x) => `<option value="${esc(x.id)}" ${g.linkId === x.id ? "selected" : ""}>${esc(x.emoji)} ${esc(x.name)}</option>`).join("")}</select></label><p class="hint">${t("Ce que tu saisis chaque jour pour cet exercice compte aussi pour cet objectif de la semaine.")}</p>` : `
        <div class="grid"><label>${t("Objectif / semaine (facultatif)")}<input data-f="weekTarget" type="number" inputmode="decimal" min="0" step="any" value="${g.weekTarget || ""}"></label>
          <label>${t("Objectif / mois (facultatif)")}<input data-f="monthTarget" type="number" inputmode="decimal" min="0" step="any" value="${g.monthTarget || ""}"></label></div>
        <p class="hint">${t("Ce que tu saisis chaque jour compte aussi pour la semaine et le mois.")}</p>
        <label class="check"><input type="checkbox" data-f="setsOn" ${c.sets ? "checked" : ""}><span>${t("Séries × répétitions")}</span></label>
        ${c.sets ? `<div class="grid"><label>${t("Séries")}<input data-f="sets" type="number" inputmode="numeric" min="1" max="20" step="1" value="${c.sets}"></label>
          <label>${t("Répétitions")}<input data-f="reps" type="number" inputmode="numeric" min="1" step="1" value="${c.reps}"></label></div>` : ""}
        <div class="hint">${t("Jours prévus")}</div>
        <div class="days">${DAY_LETTERS.map((l, i) => `<button type="button" data-day="${i}" aria-label="${esc(dayName(i, "long"))}" aria-pressed="${c.days.includes(i)}" class="${c.days.includes(i) ? "on" : ""}">${l}</button>`).join("")}</div>
        ${c.sets ? "" : `<details class="byday" ${Object.keys(bd).length ? "open" : ""}>
          <summary>${t("Cible différente selon le jour")}</summary>
          <p class="hint">${t("Laisse vide pour garder l'objectif habituel ({n} {unit}).", { n: fmt(c.target), unit: esc(g.unit) })}</p>
          <div class="bd-grid">${DAY_LETTERS.map((l, i) => `<label><span>${esc(dayName(i))}</span><input data-bd="${i}" type="number" inputmode="decimal" min="0.1" step="any" value="${bd[i] || ""}" placeholder="${c.target}" ${c.days.includes(i) ? "" : "disabled"}></label>`).join("")}</div>
        </details>`}`}
        <p class="hint">${t("Un changement d'objectif ou de jours s'applique à partir d'aujourd'hui : ton historique reste intact.")}</p>
        <button type="button" class="btn btn-ghost" data-del="1">${t("Supprimer cet exercice")}</button>
      </div>`;
  }
  function renderGoalList() {
    $("goalList").innerHTML = state.goals.filter((g) => L.isActive(g, today)).map(goalEditHTML).join("");
  }

  function pauseLabel(p) {
    return (p.kind === "blessure" ? "🩹 " + t("Blessure") : "🏖️ " + t("Vacances")) + " · " +
      (p.to ? t("du {a} au {b}", { a: shortDate(p.from), b: shortDate(p.to) }) : t("depuis le {a}, jusqu'à la reprise", { a: shortDate(p.from) }));
  }
  function renderPauses() {
    const list = (state.pauses || []).filter((p) => !p.to || p.to >= today);
    $("pauseList").innerHTML = list.map((p) => `<div class="backup-row"><span>${esc(pauseLabel(p))}</span>
      <span class="row">${p.from <= today ? `<button class="btn btn-secondary small" data-pact="end" data-pi="${state.pauses.indexOf(p)}">${t("Reprendre")}</button>` : ""}
      <button class="btn btn-ghost small" data-pact="del" data-pi="${state.pauses.indexOf(p)}" aria-label="${esc(t("Supprimer cette pause"))}">✕</button></span></div>`).join("");
    $("pauseTo").min = today;
  }

  function programText(p) {
    return t("{w} semaines : de {from} à {to} {unit} · {d} séances par semaine", {
      w: p.weeks, from: fmt(p.from), to: fmt(p.to), unit: t(p.goal.unit), d: p.days.length,
    });
  }

  function renderSettings() {
    renderGoalList();
    renderPauses();
    const r = state.settings.reminder;
    $("remindOn").checked = r.enabled;
    $("remindTime").value = r.time;
    $("themeSel").value = state.settings.theme;
    $("accentSel").value = state.settings.accent;
    $("flameSel").innerHTML = L.FLAMES.map((f) => {
      const ok = sim.best >= f.days;
      return `<option value="${f.id}" ${ok ? "" : "disabled"}>${ok ? "" : "🔒 "}${esc(t(f.name))}${ok ? "" : " · " + esc(t("{n} jours de suite", { n: f.days }))}</option>`;
    }).join("");
    $("flameSel").value = L.activeFlame(state, sim.best);
    $("summaryOn").checked = state.settings.summary !== false;
    $("simpleOn").checked = !!state.settings.simple;
    renderTabsList();
    const rr = state.settings.reminders;
    $("remWaterOn").checked = rr.water.enabled; $("remWaterFrom").value = rr.water.from; $("remWaterTo").value = rr.water.to; $("remWaterEvery").value = rr.water.everyH;
    $("remWeighOn").checked = rr.weigh.enabled; $("remWeighTime").value = rr.weigh.time;
    $("remWeighDay").innerHTML = DAY_NAMES().map((n, i) => `<option value="${i}">${esc(n)}</option>`).join(""); $("remWeighDay").value = String(rr.weigh.day);
    $("remBedOn").checked = rr.bed.enabled; $("remBedTime").value = rr.bed.time;
    $("remWaterRow").hidden = !rr.water.enabled; $("remWeighRow").hidden = !rr.weigh.enabled; $("remBedRow").hidden = !rr.bed.enabled;
    $("soundsOn").checked = state.settings.sounds;
    $("vibrationOn").checked = state.settings.vibration !== false;
    $("bodyOn").checked = !!state.settings.bodyTab;
    $("weightUnit").value = state.body.unit;
    $("langSel").value = I.pref;
    $("templateSel").innerHTML = L.TEMPLATES.map((tp, i) => `<option value="${i}">${esc(tp.emoji)} ${esc(t(tp.name))} (${fmt(tp.target)} ${esc(t(tp.unit))})</option>`).join("");
    $("programSel").innerHTML = L.PROGRAMS.map((p, i) => `<option value="${i}">${esc(p.goal.emoji)} ${esc(t(p.name))}</option>`).join("");
    $("programInfo").textContent = programText(L.PROGRAMS[Number($("programSel").value) || 0]);
    $("exportInfo").textContent = state.settings.lastExport
      ? t("Dernier export : {date}.", { date: longDate(state.settings.lastExport) })
      : t("Tu n'as encore jamais exporté de sauvegarde.");
    const backups = loadBackups().slice().reverse();
    $("backups").innerHTML = backups.length
      ? backups.map((b) => `<div class="backup-row"><span>${esc(longDate(b.date))}</span><button class="btn btn-secondary small" data-restore="${esc(b.date)}">${t("Restaurer")}</button></div>`).join("")
      : `<p class="hint">${t("Aucune sauvegarde pour l'instant : la première sera créée au prochain lancement.")}</p>`;
  }

  $("themeSel").addEventListener("change", (e) => { state.settings.theme = e.target.value; save(); applyTheme(); });
  $("flameSel").addEventListener("change", (e) => { state.settings.flame = e.target.value; save(); applyTheme(); });
  $("accentSel").addEventListener("change", (e) => { state.settings.accent = e.target.value; save(); applyTheme(); });
  $("bodyOn").addEventListener("change", (e) => { state.settings.bodyTab = e.target.checked; save(); render(); });
  $("weightUnit").addEventListener("change", (e) => { state.body.unit = e.target.value === "lb" ? "lb" : "kg"; save(); renderBody(); });
  $("vibrationOn").addEventListener("change", (e) => { state.settings.vibration = e.target.checked; save(); if (e.target.checked && navigator.vibrate) navigator.vibrate(40); });
  $("soundsOn").addEventListener("change", (e) => { state.settings.sounds = e.target.checked; save(); if (e.target.checked) chime("goal"); });
  $("langSel").addEventListener("change", (e) => { I.setPref(e.target.value); location.reload(); });

  $("addTemplate").addEventListener("click", () => {
    const tp = L.TEMPLATES[Number($("templateSel").value)];
    state.goals.push(L.goalFromTemplate(tp, today));
    save(); renderGoalList(); toast(t("{emoji} {name} ajouté", { emoji: tp.emoji, name: t(tp.name) }));
  });

  /* ----- Programmes ----- */
  $("programSel").addEventListener("change", () => { $("programInfo").textContent = programText(L.PROGRAMS[Number($("programSel").value) || 0]); });
  $("startProgram").addEventListener("click", () => {
    const p = L.PROGRAMS[Number($("programSel").value) || 0];
    const name = t(p.goal.name);
    const same = state.goals.find((g) => L.isActive(g, today) && g.mode !== "weekly" && g.name.trim().toLowerCase() === name.toLowerCase());
    if (same && !confirm(t("Tu as déjà un exercice « {name} ». Le remplacer par ce programme ? (son historique est conservé)", { name }))) return;
    if (same) L.archiveGoal(same, today);
    const g = L.startProgram(state, p.id, today);
    save(); renderGoalList();
    toast(t("🎯 Programme démarré : {name}", { name: t(p.name) }));
    g.id && $("goalList").lastElementChild && $("goalList").lastElementChild.scrollIntoView({ block: "nearest" });
  });

  /* ----- Pauses ----- */
  $("startPause").addEventListener("click", () => {
    if (L.pauseOn(state, today)) { toast(t("Une pause est déjà en cours.")); return; }
    const to = $("pauseTo").value;
    L.startPause(state, today, $("pauseKind").value, to && to >= today ? to : undefined);
    $("pauseTo").value = "";
    save(); renderPauses(); toast(t("⏸ Pause activée : ta série est protégée"));
  });
  $("pauseList").addEventListener("click", (e) => {
    const b = e.target.closest("button[data-pact]");
    if (!b) return;
    if (b.dataset.pact === "end") L.endPause(state, today);
    else L.removePause(state, state.pauses[Number(b.dataset.pi)]);
    save(); renderPauses();
  });

  $("backups").addEventListener("click", (e) => {
    const b = e.target.closest("button[data-restore]");
    if (!b) return;
    const item = loadBackups().find((x) => x.date === b.dataset.restore);
    if (!item) return;
    if (confirm(t("Revenir à la sauvegarde du {date} ? Tes données actuelles seront remplacées.", { date: longDate(item.date) }))) {
      try { state = L.sanitizeState(JSON.parse(item.data)); save(); renderSettings(); render(); toast(t("Sauvegarde restaurée ✅")); }
      catch (err) { toast(t("Sauvegarde illisible ❌")); }
    }
  });

  /* ----- Édition des objectifs ----- */
  const goalOf = (el) => state.goals.find((x) => x.id === el.closest(".goal-edit").dataset.id);
  /** Toute modification de la cible fait quitter le programme en cours (la cible actuelle est gardée). */
  function leaveProgramIfAny(g, box) {
    if (!g.program) return;
    L.leaveProgram(g, today);
    const tg = box.querySelector("[data-prog]");
    if (tg) tg.remove();
    toast(t("Programme quitté : ton objectif actuel est conservé."));
  }

  $("goalList").addEventListener("input", (e) => {
    const el = e.target;
    const box = el.closest(".goal-edit");
    if (!box) return;
    const g = goalOf(el);
    if (el.dataset.bd !== undefined) {
      const byDay = {};
      box.querySelectorAll("[data-bd]").forEach((inp) => { const n = parseFloat(inp.value); if (n > 0) byDay[inp.dataset.bd] = n; });
      leaveProgramIfAny(g, box);
      L.setGoalConfig(g, today, { byDay });
      save();
      return;
    }
    const f = el.dataset.f;
    if (!f || f === "setsOn") return;
    if (f === "target") { const n = parseFloat(el.value); if (n > 0) { leaveProgramIfAny(g, box); L.setGoalConfig(g, today, { target: n }); } }
    else if (f === "sets" || f === "reps") {
      const n = parseInt(el.value, 10);
      if (n >= 1) {
        leaveProgramIfAny(g, box);
        L.setGoalConfig(g, today, { [f]: n });
        box.querySelector('[data-f="target"]').value = L.cfg(g, today).target;
      }
    }
    else if (f === "weekTarget" || f === "monthTarget") { const n = parseFloat(el.value); g[f] = n > 0 ? n : 0; }
    else if (f === "step") { const n = parseFloat(el.value); if (n > 0) g.step = n; }
    else g[f] = el.value;
    save();
  });

  $("goalList").addEventListener("change", (e) => {
    if (e.target.dataset.f !== "setsOn") return;
    const box = e.target.closest(".goal-edit");
    const g = goalOf(e.target);
    leaveProgramIfAny(g, box);
    if (e.target.checked) {
      const c = L.cfg(g, today);
      L.setGoalConfig(g, today, { sets: 3, reps: Math.max(1, Math.round(c.target / 3)) });
    } else L.setGoalConfig(g, today, { sets: 0 });
    save(); renderGoalList();
  });

  let emojiFor = null; // objectif en cours de choix d'icône
  $("goalList").addEventListener("click", (e) => {
    const box = e.target.closest(".goal-edit");
    if (!box) return;
    const g = goalOf(e.target);
    if (e.target.dataset.day !== undefined) {
      const d = Number(e.target.dataset.day);
      const cur = L.cfg(g, today).days;
      leaveProgramIfAny(g, box);
      L.setGoalConfig(g, today, { days: cur.includes(d) ? cur.filter((x) => x !== d) : cur.concat(d) });
      save(); renderGoalList();
    } else if (e.target.dataset.pick) {
      emojiFor = { id: g.id, btn: e.target };
      $("emojiOther").value = "";
      $("emojiPick").showModal();
    } else if (e.target.dataset.move) {
      if (L.moveGoal(state, g.id, Number(e.target.dataset.move), today)) {
        save(); renderGoalList();
        const nb = $("goalList").querySelector(`.goal-edit[data-id="${g.id}"] [data-move="${e.target.dataset.move}"]`);
        if (nb) nb.focus();
      }
    } else if (e.target.dataset.del) {
      if (confirm(t("Supprimer « {name} » ? Son historique passé est conservé.", { name: g.name }))) {
        L.archiveGoal(g, today);
        save(); renderGoalList();
      }
    }
  });

  /* ----- Choix d'une icône ----- */
  $("emojiGrid").innerHTML = EMOJIS.map((m) => `<button type="button" data-emoji="${m}" aria-label="${m}">${m}</button>`).join("");
  function pickEmoji(m) {
    const g = emojiFor && state.goals.find((x) => x.id === emojiFor.id);
    if (g) {
      g.emoji = L.firstGrapheme(m, g.emoji);
      emojiFor.btn.textContent = g.emoji;
      save();
    }
    $("emojiPick").close();
    if (emojiFor) emojiFor.btn.focus();
  }
  $("emojiGrid").addEventListener("click", (e) => { const b = e.target.closest("button[data-emoji]"); if (b) pickEmoji(b.dataset.emoji); });
  $("emojiOtherOk").addEventListener("click", () => { if ($("emojiOther").value.trim()) pickEmoji($("emojiOther").value); });

  $("addGoal").addEventListener("click", () => {
    state.goals.push(L.makeGoal({ name: t("Nouvel exercice"), emoji: "⭐", unit: t("rép."), target: 10, step: 5 }, today));
    save(); renderGoalList();
  });
  $("addWeekly").addEventListener("click", () => {
    state.goals.push(L.makeGoal({ name: t("Course de la semaine"), emoji: "🏃", unit: "km", target: 10, step: 1, mode: "weekly" }, today));
    L.autoLinkWeekly(state);
    save(); renderGoalList();
  });

  /* ----- Export / import / reset ----- */
  function doExport() {
    const blob = new Blob([JSON.stringify(state, null, 2)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `flammesport-${today}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
    L.markExported(state, today); save(); renderSettings(); render();
  }
  $("exportBtn").addEventListener("click", doExport);

  /* Sauvegarde chiffrée (mot de passe demandé dans une boîte de dialogue, jamais enregistré) */
  let encMode = null, encResolve = null;
  const askPassword = (mode) => new Promise((res) => {
    encMode = mode; encResolve = res;
    $("encTitle").textContent = mode === "export" ? t("🔒 Exporter chiffré") : t("🔓 Fichier chiffré");
    $("encHint").textContent = mode === "export" ? t("Choisis un mot de passe d'au moins 6 caractères. Sans lui, le fichier est illisible et personne ne pourra le récupérer.") : t("Entre le mot de passe choisi lors de l'export.");
    $("encPass2Row").hidden = mode !== "export"; $("encPass2").required = mode === "export";
    $("encPass").value = ""; $("encPass2").value = ""; $("encErr").textContent = "";
    $("encDlg").showModal(); $("encPass").focus();
  });
  const endEnc = (v) => { const r = encResolve; encResolve = null; if ($("encDlg").open) $("encDlg").close(); if (r) r(v); };
  $("encCancel").addEventListener("click", () => endEnc(null));
  $("encDlg").addEventListener("cancel", () => { if (encResolve) { const r = encResolve; encResolve = null; r(null); } });
  $("encForm").addEventListener("submit", (e) => {
    e.preventDefault();
    const p = $("encPass").value;
    if (p.length < 6) { $("encErr").textContent = t("6 caractères au minimum."); return; }
    if (encMode === "export" && p !== $("encPass2").value) { $("encErr").textContent = t("Les deux mots de passe sont différents."); return; }
    endEnc(p);
  });
  $("exportEnc").addEventListener("click", async () => {
    if (!Backup.available()) { toast(t("Le chiffrement n'est pas disponible ici")); return; }
    const pass = await askPassword("export");
    if (!pass) return;
    const env = await Backup.encrypt(JSON.stringify(state), pass);
    const file = new File([env], `flammesport-${today}.chiffre.json`, { type: "application/json" });
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      try { await navigator.share({ files: [file] }); L.markExported(state, today); save(); renderSettings(); render(); return; }
      catch (err) { if (err.name === "AbortError") return; }
    }
    const a = document.createElement("a");
    a.href = URL.createObjectURL(file); a.download = file.name; a.click();
    URL.revokeObjectURL(a.href);
    L.markExported(state, today); save(); renderSettings(); render(); toast(t("Sauvegarde chiffrée créée 🔒"));
  });
  $("exportCsv").addEventListener("click", () => {
    const blob = new Blob(["\ufeff" + L.toCSV(state)], { type: "text/csv;charset=utf-8" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `flammesport-${today}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  });
  $("backupNudge").addEventListener("click", (e) => {
    const b = e.target.closest("button[data-bk]");
    if (!b) return;
    if (b.dataset.bk === "export") doExport();
    else { L.snoozeExport(state, today, 7); save(); render(); toast(t("On t'en reparle dans 7 jours.")); }
  });

  /* ----- Partage en image (série ou défi) ----- */
  async function shareCanvas(c, filename, text) {
    const blob = await new Promise((r) => c.toBlob(r, "image/png"));
    const file = new File([blob], filename, { type: "image/png" });
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      try { await navigator.share({ files: [file], text }); return; }
      catch (err) { if (err.name === "AbortError") return; }
    }
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob); a.download = filename; a.click();
    URL.revokeObjectURL(a.href);
    toast(t("Image enregistrée 📸"));
  }
  function posterCanvas(c1, c2) {
    const c = document.createElement("canvas");
    c.width = 1080; c.height = 1350;
    const ctx = c.getContext("2d");
    const grad = ctx.createLinearGradient(0, 0, 0, 1350);
    grad.addColorStop(0, c1); grad.addColorStop(1, c2);
    ctx.fillStyle = grad; ctx.fillRect(0, 0, 1080, 1350);
    ctx.textAlign = "center"; ctx.fillStyle = "#fff";
    return [c, ctx];
  }
  $("shareBtn").addEventListener("click", () => {
    const n = sim.streak, xp = L.xpInfo(state, today);
    const [c, ctx] = posterCanvas("#58cc02", "#2a8000");
    ctx.font = "340px sans-serif"; ctx.fillText("🔥", 540, 470);
    ctx.font = "bold 320px sans-serif"; ctx.fillText(String(n), 540, 800);
    ctx.font = "bold 72px sans-serif"; ctx.fillText(tn(n, "jour de suite", "jours de suite"), 540, 910);
    ctx.font = "52px sans-serif"; ctx.fillText(t("Niveau {n} · record {best} {days}", { n: xp.level, best: sim.best, days: tn(sim.best, "jour", "jours") }), 540, 1040);
    ctx.font = "bold 56px sans-serif"; ctx.fillText("FlammeSport", 540, 1250);
    return shareCanvas(c, "ma-serie-flammesport.png", t("🔥 {n} {days} de suite sur FlammeSport !", { n, days: tn(n, "jour", "jours") }));
  });
  function shareChallenge(ch) {
    const i = L.challengeInfo(ch, Date.now()), days = Math.floor(i.elapsed / DAYMS), best = Math.floor(i.best / DAYMS);
    const [c, ctx] = posterCanvas("#1cb0f6", "#0a4f7a");
    ctx.font = "300px sans-serif"; ctx.fillText(ch.emoji, 540, 430);
    ctx.font = "bold 64px sans-serif"; ctx.fillText(ch.name, 540, 560, 960);
    ctx.font = "bold 300px sans-serif"; ctx.fillText(String(days), 540, 860);
    ctx.font = "bold 72px sans-serif"; ctx.fillText(tn(days, "jour", "jours"), 540, 960);
    ctx.font = "52px sans-serif"; ctx.fillText(t("Meilleur temps") + " : " + chDur(i.best), 540, 1080);
    ctx.font = "bold 56px sans-serif"; ctx.fillText("FlammeSport", 540, 1250);
    return shareCanvas(c, "defi-flammesport.png", t("🚫 {name} : {n} {days} sur FlammeSport !", { name: ch.name, n: days, days: tn(days, "jour", "jours") }));
  }

  $("importFile").addEventListener("change", async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    try {
      let text = await file.text();
      if (Backup.isEncrypted(text)) {
        let plain = null;
        for (let i = 0; i < 3 && plain === null; i++) {
          const pass = await askPassword("import");
          if (!pass) { e.target.value = ""; return; }
          try { plain = await Backup.decrypt(text, pass); } catch (err) { toast(t("Mot de passe incorrect")); }
        }
        if (plain === null) { e.target.value = ""; return; }
        text = plain;
      }
      const imported = L.sanitizeState(JSON.parse(text));
      if (confirm(t("Remplacer tes données actuelles par celles du fichier ?"))) {
        state = imported; save(); renderSettings(); render(); toast(t("Données importées ✅"));
      }
    } catch (err) { toast(t("Fichier invalide ❌")); }
    e.target.value = "";
  });

  $("resetBtn").addEventListener("click", () => {
    if (confirm(t("Tout effacer (objectifs et historique) ? Cette action est définitive."))) {
      state = L.freshState(); viewKey = today; save(); renderSettings(); render();
    }
  });

  /* ---------- Rappel ---------- */
  async function askNotifications() {
    if (!("Notification" in window)) { toast(t("Notifications non disponibles ici")); return false; }
    const perm = Notification.permission === "granted" ? "granted" : await Notification.requestPermission();
    if (perm !== "granted") { toast(t("Notifications refusées par le navigateur")); return false; }
    return true;
  }
  $("remindOn").addEventListener("change", async (e) => {
    const r = state.settings.reminder;
    if (e.target.checked && !(await askNotifications())) { e.target.checked = false; return; }
    r.enabled = e.target.checked;
    save();
  });
  const DAY_NAMES = () => { const base = new Date(2024, 0, 1); return [0, 1, 2, 3, 4, 5, 6].map((i) => new Date(base.getFullYear(), 0, 1 + i).toLocaleDateString(I.locale, { weekday: "long" })); };
  [["water", "remWaterOn", "remWaterRow"], ["weigh", "remWeighOn", "remWeighRow"], ["bed", "remBedOn", "remBedRow"]].forEach(([kind, onId, rowId]) => {
    $(onId).addEventListener("change", async (e) => {
      if (e.target.checked && !(await askNotifications())) { e.target.checked = false; return; }
      state.settings.reminders[kind].enabled = e.target.checked;
      $(rowId).hidden = !e.target.checked;
      save();
    });
  });
  const remSet = (kind, key, el, conv) => $(el).addEventListener("change", (e) => {
    if (!e.target.value) return;
    state.settings.reminders[kind][key] = conv ? conv(e.target.value) : e.target.value;
    if (kind === "water") state.settings.reminders.water.last = 0;
    state.settings.reminders = L.sanitizeState({ goals: [], logs: {}, settings: { reminders: state.settings.reminders } }).settings.reminders;
    save(); renderSettings();
  });
  remSet("water", "from", "remWaterFrom"); remSet("water", "to", "remWaterTo"); remSet("water", "everyH", "remWaterEvery", Number);
  remSet("weigh", "day", "remWeighDay", Number); remSet("weigh", "time", "remWeighTime"); remSet("bed", "time", "remBedTime");
  $("remindTime").addEventListener("change", (e) => { if (e.target.value) { state.settings.reminder.time = e.target.value; save(); } });

  const REM_TEXT = {
    water: () => [t("💧 Pense à boire de l'eau"), t("Un verre maintenant, et ton objectif du jour se rapproche.")],
    weigh: () => [t("⚖️ C'est le jour de la pesée"), t("Note ton poids de la semaine dans l'onglet Corps.")],
    bed: () => [t("😴 C'est l'heure d'aller au lit"), t("Une bonne nuit aide à mieux récupérer.")],
  };
  async function maybeRemind() {
    if (!("Notification" in window) || Notification.permission !== "granted") return;
    const due = L.dueReminders(state, new Date());
    for (const kind of due) {
      L.markReminder(state, kind, new Date()); save();
      const [title, body] = REM_TEXT[kind]();
      const opts = { body, icon: "icons/icon-192.png", tag: "flammesport-" + kind };
      try {
        const reg = "serviceWorker" in navigator ? await navigator.serviceWorker.getRegistration() : null;
        if (reg) reg.showNotification(title, opts); else new Notification(title, opts);
      } catch (e) { /* ignoré */ }
    }
  }
  async function maybeNotify() {
    const r = state.settings.reminder;
    if (!r.enabled || !("Notification" in window) || Notification.permission !== "granted") return;
    const d = new Date();
    const hhmm = String(d.getHours()).padStart(2, "0") + ":" + String(d.getMinutes()).padStart(2, "0");
    if (hhmm < r.time || r.lastNotified === today) return;
    const st = L.dayStatus(state, today);
    if (st !== "none" && st !== "partial") return;
    r.lastNotified = today; save();
    const title = sim.streak > 0
      ? t("🔥 Ta série de {n} {days} t'attend !", { n: sim.streak, days: tn(sim.streak, "jour", "jours") })
      : t("🔥 C'est l'heure de bouger !");
    const opts = { body: t("Il te reste des objectifs à valider aujourd'hui."), icon: "icons/icon-192.png", tag: "flammesport-reminder" };
    try {
      const reg = "serviceWorker" in navigator ? await navigator.serviceWorker.getRegistration() : null;
      if (reg) reg.showNotification(title, opts); else new Notification(title, opts);
    } catch (e) { /* ignoré */ }
  }

  /* ---------- Accueil guidé (premier lancement) ---------- */
  const ob = { step: 0, ids: new Set(L.TEMPLATES.filter((x) => x.def).map((x) => x.id)), factor: 1, remind: false, time: "19:00" };
  const OB_LEVELS = [[0.5, "Débutant : des objectifs plus doux"], [1, "Intermédiaire : les objectifs classiques"], [1.5, "Confirmé : un vrai défi"]];

  function renderOnboard() {
    $("obDots").innerHTML = [0, 1, 2].map((i) => `<i class="${i === ob.step ? "on" : ""}"></i>`).join("");
    $("obBack").hidden = ob.step === 0;
    $("obSkip").hidden = ob.step === 2;
    $("obNext").textContent = ob.step === 2 ? t("C'est parti !") : t("Suivant");
    $("obNext").disabled = ob.step === 1 && ob.ids.size === 0;
    if (ob.step === 0) {
      $("obTitle").textContent = t("Bienvenue sur FlammeSport 🔥");
      $("obBody").innerHTML = `<p>${t("Le principe est simple : chaque jour, tu valides tes objectifs sportifs et tu gagnes une flamme.")}</p>
        <ul class="ob-list">
          <li>🔥 ${t("Une flamme par journée validée : ta série grandit jour après jour.")}</li>
          <li>❄️ ${t("Un bouclier sauve ta série quand tu rates un jour (+1 tous les 4 jours de suite).")}</li>
          <li>😴 ${t("Tu choisis tes jours de repos, et tu peux mettre l'appli en pause.")}</li>
        </ul>`;
    } else if (ob.step === 1) {
      $("obTitle").textContent = t("Tes exercices");
      $("obBody").innerHTML = `<p class="hint">${t("Choisis ceux que tu veux faire. Tu pourras tout changer ensuite.")}</p>
        <div class="chips" role="group" aria-label="${esc(t("Exercices"))}">${L.TEMPLATES.map((tp) => `<button type="button" class="chip-btn" data-ob-ex="${tp.id}" aria-pressed="${ob.ids.has(tp.id)}">${tp.emoji} ${esc(t(tp.name))}</button>`).join("")}</div>
        <fieldset class="levels"><legend>${t("Ton niveau")}</legend>${OB_LEVELS.map(([f, label]) => `<label class="check"><input type="radio" name="obLevel" value="${f}" ${ob.factor === f ? "checked" : ""}><span>${t(label)}</span></label>`).join("")}</fieldset>`;
    } else {
      $("obTitle").textContent = t("Un rappel ?");
      $("obBody").innerHTML = `<label class="check"><input type="checkbox" id="obRemind" ${ob.remind ? "checked" : ""}><span>${t("Me rappeler si ma journée n'est pas validée")}</span></label>
        <label class="field-inline"><span>${t("À partir de")}</span><input type="time" id="obTime" value="${ob.time}"></label>
        <p class="hint">${t("Tu pourras tout changer dans ⚙️ Réglages. Ta première flamme t'attend !")}</p>`;
    }
  }
  $("obBody").addEventListener("click", (e) => {
    const b = e.target.closest("button[data-ob-ex]");
    if (!b) return;
    const id = b.dataset.obEx;
    if (ob.ids.has(id)) ob.ids.delete(id); else ob.ids.add(id);
    b.setAttribute("aria-pressed", String(ob.ids.has(id)));
    $("obNext").disabled = ob.ids.size === 0;
  });
  $("obBody").addEventListener("change", (e) => {
    if (e.target.name === "obLevel") ob.factor = Number(e.target.value);
    else if (e.target.id === "obRemind") ob.remind = e.target.checked;
    else if (e.target.id === "obTime" && e.target.value) ob.time = e.target.value;
  });
  $("obBack").addEventListener("click", () => { ob.step--; renderOnboard(); });
  $("obNext").addEventListener("click", async () => {
    if (ob.step < 2) { ob.step++; renderOnboard(); return; }
    let remind = ob.remind;
    if (remind && !(await askNotifications())) remind = false;
    state.goals = L.onboardingGoals([...ob.ids], ob.factor, today);
    state.settings.reminder.enabled = remind;
    state.settings.reminder.time = ob.time;
    save();
    markOnboarded();
    $("onboard").close();
    render();
    toast(t("C'est parti ! Valide ton premier jour 🔥"));
  });
  const markOnboarded = () => { try { localStorage.setItem(ONBOARD_KEY, "1"); } catch (e) { /* ignoré */ } };
  $("obSkip").addEventListener("click", () => { markOnboarded(); $("onboard").close(); });
  // Quelle que soit la façon de fermer (Passer, Échap, C'est parti), l'accueil ne revient pas.
  $("onboard").addEventListener("close", markOnboarded);

  function maybeOnboard() {
    let seen = false;
    try { seen = !!localStorage.getItem(ONBOARD_KEY); } catch (e) { seen = true; }
    if (seen) return;
    if (Object.keys(state.logs).length) { try { localStorage.setItem(ONBOARD_KEY, "1"); } catch (e) { /* ignoré */ } return; } // utilisateur existant
    renderOnboard();
    $("onboard").showModal();
  }

  /* ---------- Installation (PWA) et mises à jour ---------- */
  let deferredInstall = null;
  window.addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); deferredInstall = e; $("installBtn").hidden = false; });
  $("installBtn").addEventListener("click", async () => {
    if (!deferredInstall) return;
    deferredInstall.prompt();
    await deferredInstall.userChoice;
    deferredInstall = null; $("installBtn").hidden = true;
  });
  window.addEventListener("appinstalled", () => { $("installBtn").hidden = true; toast(t("Appli installée 🎉")); });

  let waitingSW = null, updateAsked = false;
  function showUpdate(sw) { waitingSW = sw; $("updateBanner").hidden = false; }
  $("updateBtn").addEventListener("click", () => {
    updateAsked = true;
    if (waitingSW) waitingSW.postMessage({ type: "SKIP_WAITING" }); else location.reload();
  });
  if ("serviceWorker" in navigator && location.protocol.startsWith("http")) {
    navigator.serviceWorker.register("sw.js").then((reg) => {
      if (reg.waiting && navigator.serviceWorker.controller) showUpdate(reg.waiting);
      reg.addEventListener("updatefound", () => {
        const nw = reg.installing;
        if (nw) nw.addEventListener("statechange", () => { if (nw.state === "installed" && navigator.serviceWorker.controller) showUpdate(nw); });
      });
      const check = () => reg.update().catch(() => { /* hors-ligne */ });
      document.addEventListener("visibilitychange", () => { if (!document.hidden) check(); });
      setInterval(check, 60 * 60 * 1000);
    }).catch(() => { /* hors-ligne indisponible */ });
    // On ne recharge la page que si l'utilisateur a demandé la mise à jour (jamais en pleine saisie)
    navigator.serviceWorker.addEventListener("controllerchange", () => { if (updateAsked) location.reload(); });
  }

  /* ---------- Changement de jour / tick ---------- */
  function tick() {
    const now = L.dateKey(new Date());
    if (now !== today) {
      if (viewKey === today) viewKey = now;
      today = now;
      snapshotBackup();
      render();
    } else renderBanner();
    maybeNotify();
    maybeRemind();
  }
  document.addEventListener("visibilitychange", () => { if (!document.hidden) tick(); });
  setInterval(tick, 60 * 1000);

  render();
  fastNotify();
  tick();
  maybeOnboard();

  /* Raccourcis de l'icône (appui long) : /?action=guided | finish | stats */
  (function handleShortcut() {
    const a = new URLSearchParams(location.search).get("action");
    if (!a) return;
    try { history.replaceState(null, "", location.pathname); } catch (e) { /* ignoré */ }
    if ($("onboard").open) return;
    if (a === "stats") { showTab("stats"); return; }
    if (a === "guided" && !$("guidedBtn").hidden) { $("guidedBtn").click(); return; }
    if (a === "finish") {
      const one = document.querySelector('#goals [data-act="finish"]');
      if (!$("finishAll").hidden) { $("finishAll").click(); return; }
      if (one) { one.click(); return; }
    }
    toast(t("Rien à faire : tout est déjà validé 🎉"));
  })();
})();
