/* =====================================================================
   SORETOUL MARKET — Lien entre le site et la base de données (Supabase)
   ---------------------------------------------------------------------
   Sur toutes les pages, sans bibliothèque lourde :
   1. Prix, prix barrés, stocks et frais de livraison à jour :
      - on applique tout de suite la dernière version gardée dans le
        navigateur (affichage immédiat, même avec une connexion lente)
      - puis on demande la version fraîche à la base ; si quelque chose
        a changé, les cartes et le panier se mettent à jour tout seuls.
   2. Enregistrer une commande dans la base (avant l'envoi WhatsApp).
   Si js/config.js est vide ou si la base ne répond pas, le site
   continue de marcher avec js/catalogue.js et WhatsApp.
   ===================================================================== */

/* Adresse propre : un ancien lien « boutique.html » s'affiche « boutique »
   (seulement sur le site en ligne, en https) */
(function () {
  if (location.protocol !== "https:" || !/\.html$/.test(location.pathname)) return;
  const propre = location.pathname.replace(/index\.html$/, "").replace(/\.html$/, "");
  history.replaceState(history.state, "", propre + location.search + location.hash);
})();

const Base = (function () {
  "use strict";
  const active = typeof SUPABASE_URL === "string" && /^https:\/\//.test(SUPABASE_URL) && !!SUPABASE_CLE_ANON;
  const CLE_CACHE = "soretoul_catalogue_v1";

  function entetes(jeton) {
    return {
      apikey: SUPABASE_CLE_ANON,
      Authorization: "Bearer " + (jeton || SUPABASE_CLE_ANON),
      "Content-Type": "application/json"
    };
  }

  /* Jeton du client connecté (gardé par la page Mon compte), s'il est encore valable */
  function jetonClient() {
    if (!active) return null;
    try {
      const ref = new URL(SUPABASE_URL).hostname.split(".")[0];
      const s = JSON.parse(localStorage.getItem("sb-" + ref + "-auth-token"));
      if (s && s.access_token && s.expires_at * 1000 > Date.now() + 60000) return s.access_token;
    } catch (e) { /* pas connecté */ }
    return null;
  }

  /* ---------- 1. Catalogue à jour ---------- */
  function appliquer(donnees) {
    if (!donnees || !donnees.produits) return;
    const parSlug = {};
    donnees.produits.forEach(function (r) { parSlug[r.slug] = r; });
    // Produits désactivés dans l'Admin : retirés de la boutique
    for (let i = CATALOGUE.length - 1; i >= 0; i--) {
      const p = CATALOGUE[i], r = parSlug[p.slug];
      if (!r) { CATALOGUE.splice(i, 1); continue; }
      p.nom = r.nom;
      p.prix = r.prix;
      p.separe = r.prix_barre || null;
      p.badge = r.badge || null;
      p.stock = r.stock_disponible;
      if (r.type_vente) p.partenaire = r.type_vente === "commission";   // produit d'un partenaire (stock indicatif)
    }
    (donnees.zones || []).forEach(function (z) {
      const locale = ZONES_LIVRAISON.find(function (x) { return x.id === z.id; });
      if (locale) { locale.nom = z.nom; locale.frais = z.frais; locale.avantEnvoi = z.avant_envoi; }
    });
  }

  function lireCache() {
    try { return JSON.parse(localStorage.getItem(CLE_CACHE)); } catch (e) { return null; }
  }

  if (active) {
    appliquer(lireCache());   // tout de suite, avant que la page ne dessine les cartes
    Promise.all([
      fetch(SUPABASE_URL + "/rest/v1/catalogue?select=slug,nom,prix,prix_barre,badge,stock_disponible,type_vente", { headers: entetes() }),
      fetch(SUPABASE_URL + "/rest/v1/zones_livraison?select=id,nom,frais,avant_envoi", { headers: entetes() })
    ]).then(function (reponses) {
      if (!reponses[0].ok || !reponses[1].ok) throw new Error("base");
      return Promise.all(reponses.map(function (r) { return r.json(); }));
    }).then(function (res) {
      const frais = { produits: res[0], zones: res[1] };
      const avant = localStorage.getItem(CLE_CACHE);
      localStorage.setItem(CLE_CACHE, JSON.stringify(frais));
      if (avant === JSON.stringify(frais)) return;     // rien n'a changé
      appliquer(frais);
      const prevenir = function () { document.dispatchEvent(new CustomEvent("catalogue:maj")); };
      document.readyState === "loading" ? document.addEventListener("DOMContentLoaded", prevenir) : prevenir();
    }).catch(function () { /* base injoignable : on garde js/catalogue.js */ });
  }

  /* Quand le catalogue change, chaque carte produit se redessine à sa place */
  document.addEventListener("catalogue:maj", function () {
    document.querySelectorAll(".carte[data-slug]").forEach(function (el) {
      const p = CATALOGUE.find(function (x) { return x.slug === el.dataset.slug; });
      if (!p) { el.remove(); return; }
      el.outerHTML = carteProduit(p, { pack: el.classList.contains("carte-pack") });
    });
    if (typeof Favoris !== "undefined") Favoris.majTout();
  });

  /* ---------- 2. Enregistrer une commande ----------
     Renvoie { numero, total, … } ou une erreur :
       err.metier = true → message à montrer au client (ex. stock insuffisant)
       sinon            → la base ne répond pas : on continue sur WhatsApp */
  function passerCommande(c) {
    const corpsEnvoye = {
      p_nom: c.nom, p_telephone: c.telephone, p_adresse: c.adresse, p_zone: c.zone,
      p_mode_paiement: c.paiement, p_articles: c.articles, p_note: c.note || null, p_email: c.email || null, p_marketing: !!c.promos
    };
    // Envoyée seulement si le client a mis un lien de carte
    if (c.localisation) corpsEnvoye.p_localisation = c.localisation;
    return fetch(SUPABASE_URL + "/rest/v1/rpc/creer_commande", {
      method: "POST",
      headers: entetes(jetonClient()),
      body: JSON.stringify(corpsEnvoye)
    }).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (corps) {
        if (r.ok) return corps;
        const err = new Error(corps.message || "Erreur");
        err.metier = r.status === 400 && corps.code === "P0001";   // message écrit dans la base
        throw err;
      });
    });
  }

  /* ---------- 3. « Préviens-moi » (produit épuisé) ----------
     Même réponse que passerCommande : err.metier = message à montrer. */
  function demanderAlerte(a) {
    return fetch(SUPABASE_URL + "/rest/v1/rpc/demander_alerte_stock", {
      method: "POST",
      headers: entetes(jetonClient()),
      body: JSON.stringify({ p_slug: a.slug, p_telephone: a.telephone, p_nom: a.nom || null })
    }).then(function (r) {
      if (r.ok) return true;
      return r.json().catch(function () { return {}; }).then(function (corps) {
        const err = new Error(corps.message || "Erreur");
        err.metier = r.status === 400 && corps.code === "P0001";
        throw err;
      });
    });
  }

  /* ---------- 4. Appel d'une fonction de la base (suivi, avis…) ----------
     Renvoie la réponse, ou une erreur : err.metier = message à montrer. */
  function appeler(fonction, corps) {
    return fetch(SUPABASE_URL + "/rest/v1/rpc/" + fonction, {
      method: "POST",
      headers: entetes(jetonClient()),
      body: JSON.stringify(corps || {})
    }).then(function (r) {
      return r.text().then(function (t) {
        let corpsRecu = null;
        try { corpsRecu = t ? JSON.parse(t) : null; } catch (e) { corpsRecu = null; }
        if (r.ok) return corpsRecu;
        const err = new Error((corpsRecu && corpsRecu.message) || "Erreur");
        err.metier = r.status === 400 && corpsRecu && corpsRecu.code === "P0001";
        throw err;
      });
    });
  }

  return { active: active, passerCommande: passerCommande, demanderAlerte: demanderAlerte, jetonClient: jetonClient, appeler: appeler };
})();


/* =====================================================================
   Notifications pour la CLIENTE (sans compte) : « commande reçue »,
   « en cours de livraison », « Injoignable / Reportée », « livrée ».
   - Android : marche directement dans le navigateur.
   - iPhone : seulement si le site est ajouté à l'écran d'accueil (règle d'Apple).
   La cliente prouve que c'est sa commande avec le N° + son téléphone.
   ===================================================================== */
const NotifsClient = (function () {
  const iphone = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  const installee = window.matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
  function navigateurOk() {
    return "serviceWorker" in navigator && "PushManager" in window && "Notification" in window && window.isSecureContext;
  }
  // "ok" | "iphone" (à ajouter à l'écran d'accueil) | "bloque" | "impossible"
  function etat() {
    if (iphone && !installee) return "iphone";
    if (!navigateurOk()) return "impossible";
    if (Notification.permission === "denied") return "bloque";
    return "ok";
  }
  function deB64url(texte) {
    const b = atob(texte.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((texte.length + 3) % 4));
    return Uint8Array.from(b, function (c) { return c.charCodeAt(0); });
  }
  // À appeler DIRECTEMENT dans le toucher (avant toute attente), sinon le téléphone refuse
  function demanderPermission() {
    if (!navigateurOk()) return Promise.resolve("denied");
    if (Notification.permission !== "default") return Promise.resolve(Notification.permission);
    return Notification.requestPermission();
  }
  async function enregistrement() {
    let reg = await navigator.serviceWorker.getRegistration();
    if (!reg) reg = await navigator.serviceWorker.register("sw.js");
    return navigator.serviceWorker.ready.then(function (r) { return r || reg; });
  }
  async function abonnementActuel() {
    if (!navigateurOk()) return null;
    const reg = await navigator.serviceWorker.getRegistration();
    return reg ? reg.pushManager.getSubscription() : null;
  }
  // Abonne ce téléphone à la commande (la permission doit déjà être donnée)
  async function abonner(numero, telephone) {
    const reg = await enregistrement();
    let abo = await reg.pushManager.getSubscription();
    if (!abo) {
      const cle = await Base.appeler("push_cle_publique", {});
      if (!cle) throw new Error("Notifications pas encore prêtes.");
      abo = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: deB64url(cle) });
    }
    const j = abo.toJSON();
    const r = await Base.appeler("push_client_abonner", {
      p_numero: numero, p_telephone: telephone, p_endpoint: j.endpoint, p_p256dh: j.keys.p256dh, p_auth: j.keys.auth
    });
    if (r && r.erreur) { const e = new Error(r.erreur); e.metier = true; throw e; }
    return r;
  }
  async function estAbonne(numero) {
    const abo = await abonnementActuel();
    if (!abo || Notification.permission !== "granted") return false;
    return !!(await Base.appeler("push_client_abonne", { p_numero: numero, p_endpoint: abo.endpoint }));
  }
  async function arreter(numero) {
    const abo = await abonnementActuel();
    if (abo) await Base.appeler("push_client_desabonner", { p_numero: numero, p_endpoint: abo.endpoint });
  }
  return { etat: etat, demanderPermission: demanderPermission, abonner: abonner, estAbonne: estAbonne, arreter: arreter };
})();
