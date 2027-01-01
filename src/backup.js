/* Sauvegarde chiffrée : AES-GCM 256 bits, clé dérivée du mot de passe (PBKDF2-SHA256, 250 000 itérations).
 * Rien ne quitte l'appareil : le fichier peut être rangé dans iCloud, Drive, etc. sans que personne puisse le lire.
 * Si le mot de passe est perdu, le fichier est illisible : il n'existe aucun moyen de le récupérer. */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.Backup = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";
  const ITER = 250000;
  const subtle = () => (globalThis.crypto && globalThis.crypto.subtle) || null;
  const b64 = (buf) => { let s = ""; new Uint8Array(buf).forEach((b) => (s += String.fromCharCode(b))); return btoa(s); };
  const unb64 = (str) => Uint8Array.from(atob(str), (c) => c.charCodeAt(0));

  async function key(pass, salt, iter) {
    const base = await subtle().importKey("raw", new TextEncoder().encode(pass), "PBKDF2", false, ["deriveKey"]);
    return subtle().deriveKey({ name: "PBKDF2", salt, iterations: iter, hash: "SHA-256" }, base, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
  }
  const available = () => !!subtle();
  /** Chiffre un texte : renvoie l'enveloppe JSON (texte) à enregistrer dans un fichier. */
  async function encrypt(text, pass) {
    if (!available()) throw new Error("no-crypto");
    if (typeof pass !== "string" || pass.length < 6) throw new Error("weak-pass");
    const salt = crypto.getRandomValues(new Uint8Array(16)), iv = crypto.getRandomValues(new Uint8Array(12));
    const data = await subtle().encrypt({ name: "AES-GCM", iv }, await key(pass, salt, ITER), new TextEncoder().encode(text));
    return JSON.stringify({ app: "flammesport", format: 1, enc: "AES-GCM", kdf: "PBKDF2-SHA256", iter: ITER, salt: b64(salt), iv: b64(iv), data: b64(data) });
  }
  /** Reconnaît une enveloppe chiffrée (texte JSON). */
  function isEncrypted(text) {
    try { const o = JSON.parse(text); return !!o && o.app === "flammesport" && o.enc === "AES-GCM" && typeof o.data === "string"; } catch (e) { return false; }
  }
  /** Déchiffre : renvoie le texte d'origine, ou lève « bad-pass » si le mot de passe est faux ou le fichier abîmé. */
  async function decrypt(text, pass) {
    if (!available()) throw new Error("no-crypto");
    const o = JSON.parse(text);
    if (!isEncrypted(text) || !(o.iter >= 1000 && o.iter <= 2000000)) throw new Error("bad-file");
    try {
      const plain = await subtle().decrypt({ name: "AES-GCM", iv: unb64(o.iv) }, await key(pass, unb64(o.salt), o.iter), unb64(o.data));
      return new TextDecoder().decode(plain);
    } catch (e) { throw new Error("bad-pass"); }
  }
  return { encrypt, decrypt, isEncrypted, available };
});
