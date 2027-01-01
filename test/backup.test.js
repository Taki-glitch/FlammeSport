const test = require("node:test");
const assert = require("node:assert");
const B = require("../src/backup.js");

test("sauvegarde chiffrée : aller-retour et contenu illisible sans mot de passe", async () => {
  const txt = JSON.stringify({ goals: [{ name: "Pompes" }], secret: "poids 80 kg" });
  const env = await B.encrypt(txt, "mot-de-passe");
  assert.ok(B.isEncrypted(env));
  assert.ok(!env.includes("poids") && !env.includes("Pompes"));
  assert.strictEqual(await B.decrypt(env, "mot-de-passe"), txt);
});
test("sauvegarde chiffrée : mauvais mot de passe, fichier abîmé, mot de passe trop court", async () => {
  const env = await B.encrypt("abc", "mot-de-passe");
  await assert.rejects(B.decrypt(env, "autre-mot-de-passe"), /bad-pass/);
  const o = JSON.parse(env); o.data = o.data.slice(0, -4) + "AAAA";
  await assert.rejects(B.decrypt(JSON.stringify(o), "mot-de-passe"), /bad-pass/);
  await assert.rejects(B.encrypt("abc", "123"), /weak-pass/);
  assert.ok(!B.isEncrypted('{"goals":[]}') && !B.isEncrypted("pas du json"));
});
test("sauvegarde chiffrée : deux chiffrements du même texte diffèrent (sel et IV aléatoires)", async () => {
  assert.notStrictEqual(await B.encrypt("x", "mot-de-passe"), await B.encrypt("x", "mot-de-passe"));
});
