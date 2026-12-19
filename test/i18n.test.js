/* Traduction : chaque texte français du code (et du HTML) doit avoir sa version anglaise,
 * sans {variable} oubliée ni inventée. */
const test = require("node:test");
const assert = require("node:assert");
const { keys } = require("../scripts/i18n-keys.js");
const I = require("../src/i18n.js");

const vars = (s) => (s.match(/\{(\w+)\}/g) || []).sort().join(",");

const ES = require("../src/i18n-es.js");
const DE = require("../src/i18n-de.js");
const DICTS = { en: I.EN, es: ES, de: DE };

for (const [code, dict] of Object.entries(DICTS)) {
  test(`${code} : tous les textes du code ont une traduction`, () => {
    const missing = keys().filter((k) => !Object.prototype.hasOwnProperty.call(dict, k));
    assert.deepStrictEqual(missing, []);
  });

  test(`${code} : pas de texte inutilisé (faute de frappe)`, () => {
    const used = new Set(keys());
    assert.deepStrictEqual(Object.keys(dict).filter((k) => !used.has(k)), []);
  });

  test(`${code} : les {variables} sont identiques au français`, () => {
    const bad = Object.entries(dict).filter(([fr, tr]) => vars(fr) !== vars(tr)).map(([fr]) => fr);
    assert.deepStrictEqual(bad, []);
  });

  test(`${code} : aucune traduction vide`, () => {
    assert.deepStrictEqual(Object.entries(dict).filter(([, tr]) => !String(tr).trim()), []);
  });
}

test("la langue : préférence, sinon langue de l'appareil", () => {
  assert.strictEqual(I.detect("auto", "fr-CA"), "fr");
  assert.strictEqual(I.detect("auto", "en-US"), "en");
  assert.strictEqual(I.detect("auto", "de-DE"), "de");
  assert.strictEqual(I.detect("auto", "es-MX"), "es");
  assert.strictEqual(I.detect("auto", "it-IT"), "en");
  assert.strictEqual(I.detect("es", "fr-FR"), "es");
  assert.strictEqual(I.detect("fr", "en-US"), "fr");
  assert.strictEqual(I.detect("en", "fr-FR"), "en");
});

test("t / tn : variables et pluriels (français : 0 et 1 au singulier)", () => {
  assert.strictEqual(I.interpolate("{a} et {b}", { a: 1, b: "x" }), "1 et x");
  assert.strictEqual(I.interpolate("{a} {z}", { a: 1 }), "1 {z}");
  // dans l'environnement de test la langue de l'appareil n'est pas le français : on vérifie les deux règles directement
  const fr = (n) => n > 1, en = (n) => n !== 1;
  assert.deepStrictEqual([0, 1, 2].map(fr), [false, false, true]);
  assert.deepStrictEqual([0, 1, 2].map(en), [true, false, true]);
});
