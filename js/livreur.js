/* =====================================================================
   SORETOUL MARKET — Espace livreur (livreur.html)
   ---------------------------------------------------------------------
   - Le livreur se connecte avec son compte (créé sur « Mon compte »,
     puis nommé livreur par l'admin).
   - Il voit SEULEMENT les commandes que l'admin lui a confiées :
     client, téléphone, adresse, localisation, articles, montant.
     Jamais les coûts d'achat, les bénéfices ni la caisse.
   - « Livrée » (deux touches) : la base passe la commande en « Livrée »
     et retire le stock, exactement comme le bouton de l'admin.
   Tant que js/config.js est vide : aperçu avec des commandes d'exemple.
   ===================================================================== */
(function () {
  "use strict";
  const apercu = !Base.active;
  const sb = apercu ? null : supabase.createClient(SUPABASE_URL, SUPABASE_CLE_ANON);
  const $ = function (s, r) { return (r || document).querySelector(s); };
  const PAIEMENTS = { LIVRAISON: "Paiement à la livraison", WAVE: "Wave", ORANGE_MONEY: "Orange Money", ESPECES: "Espèces" };
  let donnees = { nom: null, commandes: [] };
  let minuteur = null;

  function montrer(vue) { document.querySelectorAll("[data-vue]").forEach(function (v) { v.hidden = v.dataset.vue !== vue; }); }
  function heure(iso) { return iso ? new Date(iso).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" }) : ""; }
  // Numéro pour WhatsApp / appel : chiffres seulement, avec l'indicatif du Sénégal (221)
  function telWa(tel) {
    let n = String(tel || "").replace(/[^0-9]/g, "");
    if (n.length === 9) n = "221" + n;
    return n.length >= 9 ? n : "";
  }
  function aEncaisser(c) { return (c.total || 0) - (c.reduction || 0); }
  function lienCarte(c) {
    if (/^https?:\/\/\S+$/i.test(c.localisation || "")) return c.localisation;
    // Pas de lien : recherche de l'adresse sur la carte
    return c.adresse ? "https://www.google.com/maps/search/?api=1&query=" + encodeURIComponent(c.adresse + ", " + (c.zone || "Dakar") + ", Sénégal") : "";
  }
  function messageClient(c) {
    const prenom = (c.nom_client || "").split(" ")[0];
    return "Bonjour " + prenom + ", je suis le livreur de SORETOUL MARKET 🛵 J'arrive avec ta commande " + c.numero + ". Tu es disponible ?";
  }
  function erreur(e) {
    const m = e && e.message ? e.message : String(e);
    Panier.notifier(/Failed to fetch|NetworkError|Load failed/i.test(m) ? "Pas de connexion internet. Réessaie dans un instant." : m);
  }

  /* ---------- Chargement ---------- */
  async function charger() {
    if (apercu) { dessiner(); return; }
    const r = await sb.rpc("commandes_livreur");
    if (r.error) {
      if (r.error.code === "42501") { montrer("refuse"); return; }
      erreur(r.error); return;
    }
    donnees = { nom: r.data.nom, commandes: r.data.commandes || [] };
    dessiner();
  }

  /* ---------- Affichage ---------- */
  function carte(c) {
    const livree = c.statut === "VALIDEE";
    const tel = telWa(c.telephone);
    const carteUrl = lienCarte(c);
    const montant = aEncaisser(c);
    const transport = c.frais_livraison === null ? " + transport" : "";
    const paiement = c.mode_paiement === "LIVRAISON"
      ? '<p class="livreur-montant"><span>À encaisser</span><b>' + formaterPrix(montant) + transport + "</b></p>"
      : '<p class="livreur-montant livreur-montant-mobile"><span>Paiement prévu : ' + (PAIEMENTS[c.mode_paiement] || c.mode_paiement) + "</span><b>" + formaterPrix(montant) + transport + "</b></p>" +
        '<p class="admin-aide">Paiement par mobile : vérifie avec SORETOUL MARKET que c\'est bien payé avant de remettre le colis.</p>';
    return '<article class="commande commande-admin carte-livraison' + (livree ? " carte-livree" : "") + '" data-id="' + echapper(c.id) + '">' +
      '<div class="commande-tete"><b>' + echapper(c.numero) + "</b>" +
        "<span>" + (livree ? "Livrée à " + heure(c.validee_le) : "Confiée à " + heure(c.confiee_le || c.created_at)) + "</span>" +
        '<span class="statut statut-' + (livree ? "livree" : "attente") + '">' + (livree ? "Livrée" : "À livrer") + "</span></div>" +
      '<div class="commande-client">' +
        "<p><b>" + echapper(c.nom_client) + "</b>" + (c.telephone ? " · " + echapper(c.telephone) : "") + "</p>" +
        (c.adresse ? "<p>" + icone("lieu") + echapper(c.adresse) + (c.zone ? " — " + echapper(c.zone) : "") + "</p>" : "") +
        (c.note ? '<p class="commande-note">« ' + echapper(c.note) + " »</p>" : "") +
      "</div>" +
      '<ul class="commande-lignes">' + (c.lignes || []).map(function (l) {
        return "<li><span>" + Number(l.quantite) + " × " + echapper(l.nom_produit) + "</span></li>";
      }).join("") + "</ul>" +
      (livree ? '<p class="livreur-montant"><span>' + (c.mode_paiement === "LIVRAISON" ? "Encaissé" : "Montant") + "</span><b>" + formaterPrix(montant) + "</b></p>" : paiement) +
      (livree ? "" :
        '<div class="commande-actions livreur-actions">' +
          (tel ? '<a class="btn btn-contour" href="tel:+' + tel + '">' + icone("telephone") + "Appeler</a>" +
                 '<a class="btn btn-whatsapp" href="https://wa.me/' + tel + "?text=" + encodeURIComponent(messageClient(c)) + '" target="_blank" rel="noopener">' + icone("whatsapp") + "WhatsApp</a>" : "") +
          (carteUrl ? '<a class="btn btn-contour lien-carte-livreur" href="' + echapper(carteUrl).replace(/"/g, "&quot;") + '" target="_blank" rel="noopener noreferrer">' + icone("lieu") + (c.localisation ? "Voir sur la carte" : "Chercher l'adresse") + "</a>" : "") +
          '<button class="btn btn-principal btn-large" type="button" data-livrer="' + echapper(c.id) + '">' + icone("coche") + "Livrée</button>" +
        "</div>") +
    "</article>";
  }

  function dessiner() {
    const aLivrer = donnees.commandes.filter(function (c) { return c.statut === "EN_ATTENTE"; });
    const livrees = donnees.commandes.filter(function (c) { return c.statut === "VALIDEE"; });
    $("[data-bonjour]").textContent = "Bonjour" + (donnees.nom ? " " + donnees.nom.split(" ")[0] : "") + " 👋";
    $("[data-resume]").textContent = aLivrer.length
      ? aLivrer.length + (aLivrer.length > 1 ? " commandes à livrer" : " commande à livrer")
      : "Rien à livrer pour le moment.";
    $("[data-a-livrer]").innerHTML = aLivrer.length ? aLivrer.map(carte).join("")
      : '<p class="admin-vide">Aucune commande à livrer. Quand SORETOUL MARKET t\'en confie une, elle apparaît ici (touche « Actualiser »).</p>';
    $("[data-nb-livrees]").textContent = livrees.length ? "(" + livrees.length + ")" : "";
    $("[data-livrees]").innerHTML = livrees.length ? livrees.map(carte).join("") : '<p class="admin-vide">Pas encore de livraison aujourd\'hui.</p>';
    // Argent reçu en main propre aujourd'hui (paiement à la livraison) : à remettre à SORETOUL
    const especes = livrees.filter(function (c) { return c.mode_paiement === "LIVRAISON"; });
    const encaisse = $("[data-encaisse]");
    encaisse.hidden = !especes.length;
    encaisse.innerHTML = especes.length ? "Argent encaissé à la livraison aujourd'hui : <b>" + formaterPrix(especes.reduce(function (t, c) { return t + aEncaisser(c); }, 0)) + "</b>" : "";
    document.title = (aLivrer.length ? "(" + aLivrer.length + ") " : "") + "Livreur · SORETOUL MARKET";
  }

  /* ---------- « Livrée » ---------- */
  async function livrer(id) {
    const c = donnees.commandes.find(function (x) { return x.id === id; });
    if (!c) return;
    if (apercu) {
      c.statut = "VALIDEE";
      c.validee_le = new Date().toISOString();
      dessiner();
      Panier.notifier(c.numero + " : livrée ✓");
      return;
    }
    const r = await sb.rpc("livreur_livrer", { p_commande_id: id });
    if (r.error) { erreur(r.error); charger(); return; }
    Panier.notifier(c.numero + " : livrée ✓ Merci !");
    charger();
  }

  document.addEventListener("click", function (e) {
    const liv = e.target.closest("[data-livrer]");
    if (liv) {
      // Deux touches (pas de fenêtre de confirmation : bloquée dans certaines applis)
      if (liv.dataset.confirme) { liv.disabled = true; liv.textContent = "Enregistrement…"; livrer(liv.dataset.livrer); return; }
      liv.dataset.confirme = "1";
      liv.classList.add("btn-confirme");
      liv.textContent = "Touche encore pour confirmer";
      setTimeout(function () {
        if (!liv.isConnected || liv.disabled) return;
        delete liv.dataset.confirme;
        liv.classList.remove("btn-confirme");
        liv.innerHTML = icone("coche") + "Livrée";
      }, 5000);
    }
    if (e.target.closest("[data-actualiser]")) { charger(); Panier.notifier("Liste à jour"); }
    if (e.target.closest("[data-reessayer]")) entrer(true);
  });

  /* ---------- Connexion ---------- */
  const formConnexion = $('[data-form="connexion"]');
  formConnexion.addEventListener("submit", async function (e) {
    e.preventDefault();
    const m = $("[data-message]", formConnexion);
    m.hidden = true;
    if (!formConnexion.reportValidity() || apercu) return;
    const r = await sb.auth.signInWithPassword({ email: formConnexion.email.value.trim(), password: formConnexion.mdp.value });
    if (r.error) { m.textContent = /Invalid login/i.test(r.error.message) ? "E-mail ou mot de passe incorrect." : r.error.message; m.hidden = false; }
  });
  $("[data-deconnexion]").addEventListener("click", function () { if (sb) sb.auth.signOut(); });

  async function entrer(session) {
    clearInterval(minuteur);
    if (!session) { montrer("connexion"); $("[data-deconnexion]").hidden = true; return; }
    $("[data-deconnexion]").hidden = false;
    const ok = await sb.rpc("is_livreur");
    if (ok.data !== true) { montrer("refuse"); return; }
    montrer("livreur");
    await charger();
    // Nouvelles commandes confiées : la liste se met à jour toute seule chaque minute
    minuteur = setInterval(function () { if (!document.hidden) charger(); }, 60000);
  }
  document.addEventListener("visibilitychange", function () {
    if (!document.hidden && !apercu && !$('[data-vue="livreur"]').hidden) charger();
  });

  /* ---------- Démarrage ---------- */
  if (apercu) {
    $("[data-apercu]").hidden = false;
    const il = function (min) { return new Date(Date.now() - min * 60000).toISOString(); };
    donnees = {
      nom: "Exemple Moussa",
      commandes: [
        { id: "ex1", numero: "SM-1080", statut: "EN_ATTENTE", confiee_le: il(35), nom_client: "Exemple Fatou S.", telephone: "+221700000001",
          adresse: "Cité Exemple, villa 12", zone: "Rufisque", localisation: "https://maps.google.com/?q=14.716700,-17.273000", mode_paiement: "LIVRAISON",
          note: "Livrer après 18h", sous_total: 21900, reduction: 0, frais_livraison: 1000, total: 22900,
          lignes: [{ nom_produit: "Pack Complet", quantite: 1 }] },
        { id: "ex2", numero: "SM-1079", statut: "EN_ATTENTE", confiee_le: il(20), nom_client: "Exemple Awa D.", telephone: "+221700000002",
          adresse: "Exemple, près de la pharmacie", zone: "Dakar", localisation: null, mode_paiement: "WAVE",
          note: null, sous_total: 11500, reduction: 500, frais_livraison: 2500, total: 14000,
          lignes: [{ nom_produit: "Hydropulseur dentaire", quantite: 1 }] },
        { id: "ex3", numero: "SM-1077", statut: "VALIDEE", confiee_le: il(240), validee_le: il(90), nom_client: "Exemple Khady N.", telephone: "+221700000003",
          adresse: "Exemple", zone: "Rufisque", localisation: null, mode_paiement: "LIVRAISON",
          note: null, sous_total: 6500, reduction: 0, frais_livraison: 1000, total: 7500,
          lignes: [{ nom_produit: "Gratte-langue", quantite: 2 }] }
      ]
    };
    montrer("livreur");
    dessiner();
    return;
  }
  let dejaEntre = false;
  sb.auth.onAuthStateChange(function (evenement, session) {
    setTimeout(function () {
      if (session && dejaEntre) return;
      dejaEntre = !!session;
      entrer(session);
    }, 0);
  });
})();
