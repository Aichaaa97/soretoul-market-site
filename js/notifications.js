/* =====================================================================
   SORETOUL MARKET — Bouton « Recevoir les notifications »
   (Espace admin et page livreur)
   ---------------------------------------------------------------------
   Sur ce téléphone : demande l'autorisation, abonne le téléphone, et
   à chaque nouvelle commande une notification arrive (iPhone et Android).
   Sur iPhone, il faut d'abord ajouter la page à l'écran d'accueil.
   La première fois, la page Admin crée les clés des notifications
   (la clé privée va directement dans la base, jamais sur GitHub).
   ===================================================================== */
const Notifications = (function () {
  let sb = null, page = "admin", zone = null, apercu = false, recharger = null;

  function b64url(octets) {
    let s = "";
    new Uint8Array(octets).forEach(function (o) { s += String.fromCharCode(o); });
    return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  }
  function deB64url(texte) {
    const b = atob(texte.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((texte.length + 3) % 4));
    return Uint8Array.from(b, function (c) { return c.charCodeAt(0); });
  }
  const iphone = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  const installee = window.matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
  function possible() {
    return "serviceWorker" in navigator && "PushManager" in window && "Notification" in window && window.isSecureContext;
  }

  function dessiner(etat, detail) {
    if (!zone) return;
    zone.hidden = false;
    const cloche = icone("cloche");
    let html = "";
    if (etat === "actif") {
      html = '<p class="notifs-titre">' + cloche + "<span><b>Notifications activées</b> sur ce téléphone. Chaque nouvelle commande arrive ici.</span></p>" +
        '<div class="notifs-actions"><button class="btn btn-contour" type="button" data-notifs-essai>Envoyer un essai</button>' +
        '<button class="btn btn-contour" type="button" data-notifs-arreter>Arrêter</button></div>';
    } else if (etat === "iphone") {
      html = '<p class="notifs-titre">' + cloche + "<span><b>Notifications des nouvelles commandes</b></span></p>" +
        '<ol class="notifs-etapes"><li>Touche le bouton <b>Partager</b> (le carré avec la flèche ↑) en bas de Safari.</li>' +
        "<li>Choisis <b>« Sur l'écran d'accueil »</b>, puis « Ajouter ».</li>" +
        "<li>Ouvre la page depuis la nouvelle icône SORETOUL et touche « Recevoir les notifications ».</li></ol>";
    } else if (etat === "impossible") {
      html = '<p class="notifs-titre">' + cloche + "<span>Ce navigateur ne peut pas recevoir les notifications. Ouvre la page avec <b>Chrome</b> (Android) ou <b>Safari</b> (iPhone).</span></p>";
    } else if (etat === "bloque") {
      html = '<p class="notifs-titre">' + cloche + "<span><b>Notifications bloquées</b> sur ce téléphone. Autorise-les dans les réglages (Réglages → Notifications → SORETOUL, ou dans Chrome : ⋮ → Paramètres → Notifications), puis touche Réessayer.</span></p>" +
        '<div class="notifs-actions"><button class="btn btn-contour" type="button" data-notifs-activer>Réessayer</button></div>';
    } else {
      html = '<p class="notifs-titre">' + cloche + "<span><b>Une commande arrive ?</b> Reçois une notification sur ce téléphone, même quand la page est fermée.</span></p>" +
        '<div class="notifs-actions"><button class="btn btn-principal" type="button" data-notifs-activer>' + cloche + "Recevoir les notifications</button></div>";
    }
    zone.className = "carte-notifs carte-notifs-" + etat;
    zone.innerHTML = html + (detail ? '<p class="notifs-detail">' + detail + "</p>" : "");
  }

  async function abonnementActuel() {
    const reg = await navigator.serviceWorker.getRegistration();
    return reg ? reg.pushManager.getSubscription() : null;
  }

  async function verifier() {
    if (apercu) { dessiner("inactif"); return; }
    if (!possible()) { dessiner(iphone && !installee ? "iphone" : "impossible"); return; }
    if (Notification.permission === "denied") { dessiner("bloque"); return; }
    try {
      const abo = Notification.permission === "granted" ? await abonnementActuel() : null;
      if (abo) {
        const r = await sb.rpc("push_suis_abonne", { p_endpoint: abo.endpoint });
        if (r.data === true) { dessiner("actif"); return; }
      }
    } catch (e) { /* on propose le bouton */ }
    dessiner("inactif");
  }

  async function cleDuSite() {
    const r = await sb.rpc("push_cle");
    if (r.error) throw r.error;
    if (r.data) return r.data;
    if (page !== "admin") throw new Error("Les notifications ne sont pas encore prêtes : l'admin doit d'abord les activer sur son téléphone (Espace admin).");
    // Première fois : la page Admin crée les clés et les range dans la base
    const paire = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]);
    const publique = b64url(await crypto.subtle.exportKey("raw", paire.publicKey));
    const jwk = await crypto.subtle.exportKey("jwk", paire.privateKey);
    const r2 = await sb.rpc("push_creer_cles", {
      p_cle_publique: publique,
      p_cle_privee: { kty: jwk.kty, crv: jwk.crv, x: jwk.x, y: jwk.y, d: jwk.d },
      p_url_fonction: SUPABASE_URL.replace(/\/+$/, "") + "/functions/v1/notifier-commande"
    });
    if (r2.error) throw r2.error;
    return r2.data;
  }

  async function activer(bouton) {
    if (apercu) { Panier.notifier("Aperçu : sur le vrai site, ce téléphone recevra les nouvelles commandes."); return; }
    // En premier (iPhone : la demande doit venir directement du toucher)
    const permission = await Notification.requestPermission();
    if (permission !== "granted") { dessiner(permission === "denied" ? "bloque" : "inactif"); return; }
    if (bouton) { bouton.disabled = true; bouton.textContent = "Un instant…"; }
    try {
      await navigator.serviceWorker.register("sw.js");
      const reg = await navigator.serviceWorker.ready;
      const cle = await cleDuSite();
      let abo = await reg.pushManager.getSubscription();
      if (abo && abo.options && abo.options.applicationServerKey && b64url(abo.options.applicationServerKey) !== cle) {
        await abo.unsubscribe();
        abo = null;
      }
      if (!abo) abo = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: deB64url(cle) });
      const j = abo.toJSON();
      const r = await sb.rpc("push_abonner", { p_endpoint: j.endpoint, p_p256dh: j.keys.p256dh, p_auth: j.keys.auth, p_page: page });
      if (r.error) throw r.error;
      dessiner("actif");
      Panier.notifier("Notifications activées ✓ Touche « Envoyer un essai » pour vérifier");
    } catch (e) {
      dessiner("inactif", echapper(e && e.message ? e.message : "Activation impossible pour le moment. Réessaie."));
    }
  }

  async function arreter() {
    try {
      const abo = await abonnementActuel();
      if (abo) {
        await sb.rpc("push_desabonner", { p_endpoint: abo.endpoint });
        await abo.unsubscribe();
      }
    } catch (e) { /* tant pis */ }
    dessiner("inactif");
    Panier.notifier("Notifications arrêtées sur ce téléphone");
  }

  async function essai(bouton) {
    bouton.disabled = true;
    const r = await sb.rpc("push_essai");
    bouton.disabled = false;
    if (r.error) { Panier.notifier(r.error.message || "Essai impossible"); return; }
    Panier.notifier("Essai envoyé : la notification arrive dans quelques secondes");
  }

  document.addEventListener("click", function (e) {
    if (!zone || !zone.contains(e.target)) return;
    const a = e.target.closest("[data-notifs-activer]");
    if (a) { activer(a); return; }
    if (e.target.closest("[data-notifs-arreter]")) { arreter(); return; }
    const t = e.target.closest("[data-notifs-essai]");
    if (t) essai(t);
  });

  // Une notification arrive pendant que la page est ouverte : on met la liste à jour
  if ("serviceWorker" in navigator) {
    navigator.serviceWorker.addEventListener("message", function (e) {
      if (e.data && e.data.type === "nouvelle-commande" && recharger) recharger();
    });
  }

  return {
    installer: function (options) {
      sb = options.sb; page = options.page; zone = options.zone; apercu = !!options.apercu; recharger = options.recharger || null;
      if (zone) verifier();
    }
  };
})();
