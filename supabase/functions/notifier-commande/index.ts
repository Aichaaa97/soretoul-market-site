/* =====================================================================
   SORETOUL MARKET — Envoi des notifications « Nouvelle commande »
   (fonction Supabase : Edge Functions > notifier-commande)
   ---------------------------------------------------------------------
   La base l'appelle toute seule à chaque nouvelle commande.
   Elle envoie la notification sur les téléphones de l'admin et des
   livreurs qui ont touché « Recevoir les notifications » (iPhone et Android).

   Aucune clé secrète ici : l'adresse du projet et la clé « publishable »
   sont publiques (les mêmes que dans js/config.js). La clé privée des
   notifications reste dans la base, et seule cette fonction peut la lire,
   avec le jeton que la base lui donne.
   ===================================================================== */

const SUPABASE_URL = "https://zifpfyixgjpwseefmyto.supabase.co";
const SUPABASE_CLE = "sb_publishable_e_Rbpdblu03FNaOh8IdWpg_KDoBLCd3";
const CONTACT = "https://aichaaa97.github.io/soretoul-market-site/";

/* ---------- Petits outils ---------- */
const enc = new TextEncoder();
function b64url(octets) {
  let s = "";
  for (const o of new Uint8Array(octets)) s += String.fromCharCode(o);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
function deB64url(texte) {
  const b = atob(String(texte).replace(/-/g, "+").replace(/_/g, "/") + "===".slice((texte.length + 3) % 4));
  return Uint8Array.from(b, (c) => c.charCodeAt(0));
}
function coller(...morceaux) {
  const total = morceaux.reduce((t, m) => t + m.length, 0);
  const r = new Uint8Array(total);
  let i = 0;
  for (const m of morceaux) { r.set(m, i); i += m.length; }
  return r;
}
async function hmac(cle, donnees) {
  const k = await crypto.subtle.importKey("raw", cle, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return new Uint8Array(await crypto.subtle.sign("HMAC", k, donnees));
}

/* ---------- Signature VAPID (qui envoie la notification) ---------- */
export async function enteteVapid(endpoint, clePublique, clePriveeJwk) {
  const entete = b64url(enc.encode(JSON.stringify({ typ: "JWT", alg: "ES256" })));
  const contenu = b64url(enc.encode(JSON.stringify({
    aud: new URL(endpoint).origin,
    exp: Math.floor(Date.now() / 1000) + 12 * 3600,
    sub: CONTACT,
  })));
  const cle = await crypto.subtle.importKey("jwk", clePriveeJwk, { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]);
  const signature = await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, cle, enc.encode(entete + "." + contenu));
  return "vapid t=" + entete + "." + contenu + "." + b64url(signature) + ", k=" + clePublique;
}

/* ---------- Chiffrement du message (norme Web Push, aes128gcm) ---------- */
export async function chiffrer(texte, p256dh, auth) {
  const uaPublic = deB64url(p256dh);
  const secretAuth = deB64url(auth);
  const ephemere = await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"]);
  const asPublic = new Uint8Array(await crypto.subtle.exportKey("raw", ephemere.publicKey));
  const cleUa = await crypto.subtle.importKey("raw", uaPublic, { name: "ECDH", namedCurve: "P-256" }, false, []);
  const secretEcdh = new Uint8Array(await crypto.subtle.deriveBits({ name: "ECDH", public: cleUa }, ephemere.privateKey, 256));
  const prkCle = await hmac(secretAuth, secretEcdh);
  const ikm = await hmac(prkCle, coller(enc.encode("WebPush: info\0"), uaPublic, asPublic, new Uint8Array([1])));
  const sel = crypto.getRandomValues(new Uint8Array(16));
  const prk = await hmac(sel, ikm);
  const cek = (await hmac(prk, coller(enc.encode("Content-Encoding: aes128gcm\0"), new Uint8Array([1])))).slice(0, 16);
  const nonce = (await hmac(prk, coller(enc.encode("Content-Encoding: nonce\0"), new Uint8Array([1])))).slice(0, 12);
  const cleAes = await crypto.subtle.importKey("raw", cek, { name: "AES-GCM" }, false, ["encrypt"]);
  const clair = coller(enc.encode(texte), new Uint8Array([2]));
  const chiffre = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv: nonce }, cleAes, clair));
  const rs = new Uint8Array([0, 0, 16, 0]); // 4096
  return coller(sel, rs, new Uint8Array([asPublic.length]), asPublic, chiffre);
}

/* ---------- Envoi à un téléphone ---------- */
export async function envoyer(abonnement, message, clePublique, clePriveeJwk) {
  const corps = await chiffrer(JSON.stringify(message), abonnement.p256dh, abonnement.auth);
  const r = await fetch(abonnement.endpoint, {
    method: "POST",
    headers: {
      Authorization: await enteteVapid(abonnement.endpoint, clePublique, clePriveeJwk),
      "Content-Encoding": "aes128gcm",
      "Content-Type": "application/octet-stream",
      TTL: "86400",
      Urgency: "high",
    },
    body: corps,
  });
  return r.status;
}

async function rpc(nom, corps) {
  const r = await fetch(SUPABASE_URL + "/rest/v1/rpc/" + nom, {
    method: "POST",
    headers: { apikey: SUPABASE_CLE, Authorization: "Bearer " + SUPABASE_CLE, "Content-Type": "application/json" },
    body: JSON.stringify(corps),
  });
  if (!r.ok) throw new Error(nom + " : " + r.status + " " + (await r.text()));
  return r.status === 204 ? null : r.json();
}

/* ---------- Programme principal ---------- */
async function traiter(requete) {
  let jeton = "";
  try { jeton = (await requete.json()).jeton || ""; } catch (_) { /* rien */ }
  if (!jeton) return new Response("jeton manquant", { status: 400 });
  // La base donne : les messages à envoyer, les téléphones abonnés, et les clés
  const lot = await rpc("push_a_envoyer", { p_jeton: jeton });
  if (!lot || !lot.messages || !lot.messages.length) return Response.json({ envoyes: 0 });
  const morts = [];
  let envoyes = 0;
  const taches = [];
  for (const m of lot.messages) {
    for (const a of lot.abonnements) {
      if (m.pour && m.pour !== a.user_id) continue; // essai : seulement pour la personne qui l'a demandé
      const message = { titre: m.titre, texte: m.texte, tag: m.tag, url: a.page === "livreur" ? "livreur" : "admin" };
      taches.push(envoyer(a, message, lot.cle_publique, lot.cle_privee).then((statut) => {
        if (statut === 404 || statut === 410) morts.push(a.id); // téléphone désabonné
        else if (statut >= 200 && statut < 300) envoyes++;
        else console.log("Envoi refusé", statut, new URL(a.endpoint).host);
      }, (e) => console.log("Envoi impossible", String(e))));
    }
  }
  await Promise.all(taches);
  if (morts.length) await rpc("push_retirer", { p_jeton: jeton, p_ids: morts });
  return Response.json({ envoyes, retires: morts.length });
}

if (typeof Deno !== "undefined") {
  Deno.serve(async (requete) => {
    try { return await traiter(requete); }
    catch (e) { console.log(String(e)); return new Response("erreur", { status: 500 }); }
  });
}
