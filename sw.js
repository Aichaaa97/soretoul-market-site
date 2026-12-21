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
  // Fichiers du site (JS, CSS) : le téléphone vérifie toujours s'il y a une nouvelle version
  // (sinon il garde l'ancienne jusqu'à 10 min, plus dans l'appli de l'écran d'accueil)
  const url = new URL(e.request.url);
  if (e.request.method === "GET" && url.origin === self.location.origin && /\.(js|css)$/.test(url.pathname)) {
    e.respondWith(fetch(e.request, { cache: "no-cache" }).catch(function () { return fetch(e.request); }));
    return;
  }
  // Ouverture d'une page ; tout le reste passe normalement par internet
  if (e.request.mode !== "navigate") return;
  e.respondWith(fetch(e.request).catch(function () {
    return new Response(PAGE_HORS_LIGNE, { headers: { "Content-Type": "text/html; charset=utf-8" } });
  }));
});

/* ---------- Notifications « Nouvelle commande » (admin et livreurs) ----------
   La fonction Supabase « notifier-commande » envoie le message ; ici on
   l'affiche avec le logo, et on ouvre la bonne page quand on la touche. */
self.addEventListener("push", function (e) {
  let m = {};
  try { m = e.data ? e.data.json() : {}; } catch (err) { m = { texte: e.data ? e.data.text() : "" }; }
  const titre = m.titre || "SORETOUL MARKET";
  e.waitUntil(Promise.all([
    self.registration.showNotification(titre, {
      body: m.texte || "Nouvelle commande",
      icon: "images/icone-192.png",
      badge: "images/logo-icone-blanc.png",
      tag: m.tag || "soretoul",
      renotify: true,
      vibrate: [200, 100, 200],
      // Notification d'une cliente (tag « suivi:SM-1083 ») : ouvre le suivi de SA commande
      data: { url: /^suivi:/.test(m.tag || "") ? "suivi?n=" + encodeURIComponent(m.tag.slice(6)) : (m.url || "admin") }
    }),
    // Si la page est déjà ouverte : elle se met à jour toute seule
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then(function (fenetres) {
      fenetres.forEach(function (f) { f.postMessage({ type: "nouvelle-commande" }); });
    })
  ]));
});

self.addEventListener("notificationclick", function (e) {
  e.notification.close();
  const url = new URL((e.notification.data && e.notification.data.url) || "admin", self.registration.scope).href;
  e.waitUntil(self.clients.matchAll({ type: "window", includeUncontrolled: true }).then(function (fenetres) {
    const page = url.split("?")[0].replace(/\.html$/, "");
    for (const f of fenetres) {
      if (f.url.split("?")[0].replace(/\.html$/, "") === page && "focus" in f) return f.focus();
    }
    return self.clients.openWindow(url);
  }));
});
