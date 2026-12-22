/* Extrait tous les textes français à traduire : appels t("…") / tn(n, "…", "…") / T("…") du code,
 * tableaux de libellés, modèles, programmes, et HTML statique (data-t / data-ta).
 * Utilisé par test/i18n.test.js ; `node scripts/i18n-keys.js` affiche la liste. */
const fs = require("fs");
const path = require("path");
const root = path.join(__dirname, "..");
const read = (f) => fs.readFileSync(path.join(root, f), "utf8");

// Littéral JS "…" ou '…' (avec échappements), renvoie la valeur
const STR = String.raw`"((?:[^"\\\n]|\\.)*)"`;
const unq = (s) => JSON.parse('"' + s + '"');

function keys() {
  const out = new Set();
  const app = read("src/app.js"), logic = read("src/logic.js"), html = read("index.html");
  for (const m of app.matchAll(new RegExp(String.raw`\bt\(\s*` + STR, "g"))) out.add(unq(m[1]));
  for (const m of app.matchAll(new RegExp(String.raw`\btn\([^,]+,\s*` + STR + String.raw`\s*,\s*` + STR, "g"))) { out.add(unq(m[1])); out.add(unq(m[2])); }
  // t(cond ? "a" : "b") et t(g.unit === "s" ? "a" : "b", …)
  for (const m of app.matchAll(new RegExp(String.raw`\bt\([^"()]*\?\s*` + STR + String.raw`\s*:\s*` + STR, "g"))) { out.add(unq(m[1])); out.add(unq(m[2])); }
  for (const m of app.matchAll(new RegExp(String.raw`t\(g\.unit === "s" \?\s*` + STR + String.raw`\s*:\s*` + STR, "g"))) { out.add(unq(m[1])); out.add(unq(m[2])); }
  for (const m of logic.matchAll(new RegExp(String.raw`\bT\(\s*` + STR, "g"))) out.add(unq(m[1]));
  // libellés stockés dans des tableaux / tables
  const block = (src, startRe) => { const i = src.search(startRe); return i < 0 ? "" : src.slice(i, src.indexOf("];", i) + 2 || undefined); };
  for (const re of [/const MOOD_LABELS/, /const OB_LEVELS/]) for (const m of block(app, re).matchAll(new RegExp(STR, "g"))) out.add(unq(m[1]));
  const st = app.slice(app.indexOf("const STATUS_LABEL"), app.indexOf("};", app.indexOf("const STATUS_LABEL")));
  for (const m of st.matchAll(new RegExp(String.raw`:\s*` + STR, "g"))) out.add(unq(m[1]));
  // badges / titres de succès (T(title) dans logic.js : tableaux de [n, emoji, titre])
  for (const m of block(logic, /const STREAK_BADGES/).matchAll(new RegExp(String.raw`"[^"]*",\s*` + STR + String.raw`\]`, "g"))) out.add(unq(m[1]));
  // modèles et programmes : name / unit
  for (const re of [/const TEMPLATES/, /const PROGRAMS/, /const FLAMES/, /const CHALLENGE_TEMPLATES/]) {
    const b = block(logic, re);
    for (const m of b.matchAll(new RegExp(String.raw`\bname:\s*` + STR, "g"))) out.add(unq(m[1]));
    for (const m of b.matchAll(new RegExp(String.raw`\bunit:\s*` + STR, "g"))) out.add(unq(m[1]));
  }
  // HTML statique
  for (const m of html.matchAll(/<([a-z0-9]+)[^>]*\sdata-t(?=[\s>])[^>]*>([^<]*)</g)) out.add(m[2].trim());
  for (const m of html.matchAll(/<[^>]*\sdata-ta="aria-label"[^>]*\saria-label="([^"]*)"/g)) out.add(m[1]);
  for (const m of html.matchAll(/<[^>]*\saria-label="([^"]*)"[^>]*\sdata-ta="aria-label"/g)) out.add(m[1]);
  out.add("FlammeSport – ton défi sport quotidien");
  out.add("FlammeSport : le Duolingo du sport. Des objectifs chaque jour, une flamme pour chaque journée validée.");
  out.delete("");
  return [...out];
}
module.exports = { keys };
if (require.main === module) keys().forEach((k) => console.log(JSON.stringify(k)));
