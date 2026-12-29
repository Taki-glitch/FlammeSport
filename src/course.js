/* Onglet caché « Objectif 10 km » : suivi d'un plan de course.
 * Ouverture : 5 touches rapides sur la flamme en haut, ou adresse se terminant par #course.
 * Les saisies restent sur l'appareil (clé séparée, hors export de FlammeSport). */
(function () {
  "use strict";
  const KEY = "flammesport:course";
  const WU = "15 min échauffement + 10 min retour au calme";
  // [lundi de la semaine, fractionné, récupération, endurance]
  const WEEKS = [
    ["4 janv.", "8 × 1 min à 5:20/km", "1 min", "40 min"],
    ["11 janv.", "10 × 1 min à 5:20/km", "1 min", "45 min"],
    ["18 janv.", "6 × 2 min à 5:20/km", "1 min", "50 min"],
    ["25 janv.", "6 × 1 min à 5:15/km (allégée)", "1 min", "40 min"],
    ["1er févr.", "6 × 3 min à 5:20/km", "1 min 30", "55 min"],
    ["8 févr.", "5 × 4 min à 5:15/km", "2 min", "60 min"],
    ["15 févr.", "5 × 1000 m à 5:15/km", "2 min", "65 min"],
    ["22 févr.", "Test 5 km", "", "45 min"],
    ["1er mars", "6 × 1000 m à 5:05/km", "2 min", "65 min"],
    ["8 mars", "4 × 1500 m à 5:05/km", "2 min", "70 min dont 2 × 10 min à 5:35/km (2 min entre les deux)"],
    ["15 mars", "3 × 2000 m à 5:05/km", "2 min", "70 min"],
    ["22 mars", "3 × 2000 m à 5:00/km", "2 min", "55 min"],
    ["29 mars", "4 × 800 m à 5:00/km", "2 min", "25 min, puis la course"],
  ];

  let data = {};
  try { data = JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) { /* mode privé */ }
  // Séance 0 (avant le début du plan) : préremplie une seule fois, modifiable ensuite, hors des 26 séances
  const SEANCE0 = { s0: true, s0r: "6,22 km en 39 min 47 (6:24/km)", s0n: "" };
  Object.keys(SEANCE0).forEach((k) => { if (!(k in data)) data[k] = SEANCE0[k]; });
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(data)); } catch (e) { /* mode privé */ } };
  const esc = (s) => String(s || "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

  const field = (id, label, ph) =>
    `<label class="course-field">${label}<input type="text" data-k="${id}" value="${esc(data[id])}" placeholder="${ph}" maxlength="120"></label>`;
  const session = (id, title, detail) =>
    `<div class="course-session"><label class="check"><input type="checkbox" data-k="${id}" ${data[id] ? "checked" : ""}><span>${title}</span></label>
      <div class="hint">${detail}</div>
      ${field(id + "r", "Réalisé (distance, temps, allure)", "ex. 6 km en 36 min")}
      ${field(id + "n", "Ressenti", "ex. facile, dur, souffle")}</div>`;

  // "24:10" ou "24 min 10" -> secondes (0 si illisible)
  function seconds(v) {
    const m = String(v || "").trim().match(/^(\d{1,2})\s*(?::|min|')\s*([0-5]?\d)?\s*s?$/);
    return m ? Number(m[1]) * 60 + Number(m[2] || 0) : 0;
  }
  function verdict() {
    const s = seconds(data.test);
    if (!s) return "Note ton temps au format 24:10 pour voir l'objectif conseillé.";
    if (s <= 24 * 60 + 15) return "🎯 Objectif conseillé : 50 min.";
    if (s <= 25 * 60 + 30) return "🎯 Objectif conseillé : 51 à 53 min.";
    return "🎯 Objectif conseillé : 54 à 55 min, et ralentis les fractionnés suivants.";
  }

  const dlg = document.createElement("dialog");
  dlg.id = "course";
  dlg.setAttribute("aria-labelledby", "courseTitle");

  function progress() {
    let n = 0;
    WEEKS.forEach((w, i) => { if (data["w" + i + "a"]) n++; if (data["w" + i + "b"]) n++; });
    dlg.querySelector("#courseCount").textContent = `${n} / ${WEEKS.length * 2} séances faites`;
    dlg.querySelector("#courseBar").style.width = (n / (WEEKS.length * 2)) * 100 + "%";
    dlg.querySelector("#courseVerdict").textContent = verdict();
  }

  function build() {
    const current = WEEKS.findIndex((w, i) => !data["w" + i + "a"] || !data["w" + i + "b"]);
    dlg.innerHTML = `
      <form method="dialog" class="dlg-head"><h2 id="courseTitle">🏃 Objectif 10 km</h2><button class="icon-btn" aria-label="Fermer">✕</button></form>
      <p class="hint">Début avril 2027 · objectif 50 min (5:00/km)</p>
      <p id="courseCount" class="card-sub"></p>
      <div class="mini-bar" aria-hidden="true"><i id="courseBar"></i></div>
      <p class="hint">Endurance : 6:30 à 7:00/km, en pouvant parler. Récupération en trottinant entre chaque répétition. Fractionné : ${WU}.
      En cas de gêne pour respirer, arrête la séance.</p>
      <details class="card">
        <summary class="card-title">Séance 0 · 29 déc.</summary>
        ${session("s0", "Fractionné : 10 × 30 s à 4:37/km", "Prévu : 8 × 1 min à 5:20/km. Échauffement : 3 km en 19 min.")}
      </details>
      ${WEEKS.map(([date, frac, rec, endu], i) => `
        <details class="card" ${i === Math.max(current, 0) ? "open" : ""}>
          <summary class="card-title">Semaine ${i + 1} · ${date}</summary>
          ${session("w" + i + "a", "Fractionné : " + frac, rec ? "Récupération : " + rec : "Après échauffement, 5 km à fond et régulier")}
          ${i === 7 ? field("test", "Temps du test 5 km", "24:10") + '<p class="hint" id="courseVerdict" aria-live="polite"></p>' : ""}
          ${session("w" + i + "b", "Endurance : " + endu, "Allure tranquille")}
        </details>`).join("")}
      <div class="card">${field("race", "🏁 Jour J : mon temps sur 10 km", "ex. 52:30")}</div>`;
    progress();
  }

  function onEdit(e) {
    const k = e.target.dataset.k;
    if (!k) return;
    data[k] = e.target.type === "checkbox" ? e.target.checked : e.target.value;
    save();
    progress();
  }
  dlg.addEventListener("input", onEdit);
  dlg.addEventListener("change", onEdit);
  document.body.appendChild(dlg);

  function open() {
    if (dlg.open) return;
    build();
    dlg.showModal();
  }

  let taps = 0, last = 0;
  document.querySelector(".streak").addEventListener("click", () => {
    const now = Date.now();
    taps = now - last < 700 ? taps + 1 : 1;
    last = now;
    if (taps === 5) { taps = 0; open(); }
  });
  window.addEventListener("hashchange", () => { if (location.hash === "#course") open(); });
  if (location.hash === "#course") open();
})();
