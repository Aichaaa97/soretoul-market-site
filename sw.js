/* =====================================================================
   SORETOUL MARKET — Petit programme de l'appli (service worker)
   ---------------------------------------------------------------------
   Il permet d'installer le site comme une appli sur le téléphone.
   Il ne garde AUCUNE page en mémoire : le site affiché est toujours la
   dernière version (tes changements se voient tout de suite).
   Seul ajout : sans internet, un message clair « Pas de connexion »
   au lieu de la page d'erreur du téléphone.
   ===================================================================== */
const PAGE_HORS_LIGNE = `<!DOCTYPE html>
<html lang="fr"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Pas de connexion · SORETOUL MARKET</title>
<meta name="theme-color" content="#0D2B8B">
<style>
  body { margin: 0; min-height: 100vh; display: flex; align-items: center; justify-content: center; padding: 24px;
         font-family: system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; background: #F5F7FB; color: #1A1F36; text-align: center; }
  .boite { max-width: 380px; }
  h1 { color: #0D2B8B; font-size: 1.4rem; margin: 0 0 10px; }
  p { color: #5B6478; line-height: 1.5; margin: 0 0 22px; }
  button { min-height: 50px; padding: 12px 28px; border: 0; border-radius: 999px; background: #0D2B8B; color: #fff; font: inherit; font-weight: 600; font-size: 1rem; }
</style></head>
<body><div class="boite">
  <h1>Pas de connexion internet</h1>
  <p>Vérifiez votre réseau ou vos données mobiles, puis réessayez. Votre panier est bien gardé.</p>
  <button type="button" onclick="location.reload()">Réessayer</button>
</div></body></html>`;

self.addEventListener("install", function () { self.skipWaiting(); });
self.addEventListener("activate", function (e) {
  // Nettoie d'éventuelles anciennes mémoires
  e.waitUntil(caches.keys().then(function (noms) {
    return Promise.all(noms.map(function (n) { return caches.delete(n); }));
  }).then(function () { return self.clients.claim(); }));
});
self.addEventListener("fetch", function (e) {
  // Seulement l'ouverture d'une page ; tout le reste passe normalement par internet
  if (e.request.mode !== "navigate") return;
  e.respondWith(fetch(e.request).catch(function () {
    return new Response(PAGE_HORS_LIGNE, { headers: { "Content-Type": "text/html; charset=utf-8" } });
  }));
});
