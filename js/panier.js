/* =====================================================================
   SORETOUL MARKET — Panier (tiroir latéral) + commande WhatsApp
   ---------------------------------------------------------------------
   - Le panier est gardé dans le navigateur (localStorage) : il reste
     là même si le client ferme la page.
   - Au clic sur « Commander », le message est préparé avec : prénom,
     nom, téléphone, adresse, zone, paiement, articles, total.
   - Étape suivante (Supabase) : la commande sera aussi enregistrée
     dans la base AVANT l'ouverture de WhatsApp.
   ===================================================================== */

const Panier = (function () {
  "use strict";
  const CLE = "soretoul_panier_v1";
  const CLE_ENVOYE = "soretoul_panier_envoye";   // copie du panier parti sur WhatsApp (pour le remettre)

  /* ---------- Données ---------- */
  function lire() {
    try { return JSON.parse(localStorage.getItem(CLE)) || []; } catch (e) { return []; }
  }
  function ecrire(articles) {
    garder(CLE, JSON.stringify(articles));
    majCompteur();
    dessiner();
  }
  function produit(slug) { return CATALOGUE.find(function (p) { return p.slug === slug; }); }

  function ajouter(slug, quantite) {
    const p = produit(slug);
    if (!p) return;
    const articles = lire();
    oublierEnvoye();
    const ligne = articles.find(function (a) { return a.slug === slug; });
    if (ligne) ligne.quantite = Math.min(ligne.quantite + (quantite || 1), 50);
    else articles.push({ slug: slug, quantite: quantite || 1 });
    ecrire(articles);
    notifier(p.nom + " ajouté au panier");
    secouerIcone();
  }
  function changer(slug, delta) {
    const articles = lire();
    const ligne = articles.find(function (a) { return a.slug === slug; });
    if (!ligne) return;
    ligne.quantite += delta;
    ecrire(ligne.quantite <= 0 ? articles.filter(function (a) { return a.slug !== slug; }) : articles);
  }
  function retirer(slug) { ecrire(lire().filter(function (a) { return a.slug !== slug; })); }
  function nombre() { return lire().reduce(function (n, a) { return n + a.quantite; }, 0); }
  function sousTotal() {
    return lire().reduce(function (t, a) { const p = produit(a.slug); return t + (p ? p.prix * a.quantite : 0); }, 0);
  }

  /* ---------- Interface ---------- */
  function majCompteur() {
    const n = nombre();
    document.querySelectorAll("[data-compteur-panier]").forEach(function (el) {
      el.textContent = n;
      el.hidden = n === 0;
    });
  }
  function secouerIcone() {
    document.querySelectorAll(".bouton-panier").forEach(function (b) {
      b.classList.remove("secoue"); void b.offsetWidth; b.classList.add("secoue");
    });
  }
  function notifier(texte) {
    let toast = document.getElementById("toast");
    if (!toast) {
      toast = document.createElement("div");
      toast.id = "toast"; toast.className = "toast"; toast.setAttribute("role", "status");
      document.body.appendChild(toast);
    }
    toast.innerHTML = icone("coche") + "<span>" + echapper(texte) + "</span>";
    toast.classList.add("visible");
    clearTimeout(notifier.minuteur);
    notifier.minuteur = setTimeout(function () { toast.classList.remove("visible"); }, 2200);
  }

  function zoneChoisie() {
    const select = document.getElementById("cmd-zone");
    return ZONES_LIVRAISON.find(function (z) { return select && z.id === select.value; });
  }

  /* Dessine le contenu du tiroir */
  function dessiner() {
    const liste = document.getElementById("panier-liste");
    if (!liste) return;
    const articles = lire();
    const vide = articles.length === 0;
    document.getElementById("panier-vide").hidden = !vide;
    document.getElementById("panier-commande").hidden = vide;
    const envoye = document.getElementById("panier-envoye");
    if (envoye) envoye.hidden = !(vide && relire(CLE_ENVOYE));

    liste.innerHTML = articles.map(function (a) {
      const p = produit(a.slug);
      if (!p) return "";
      return '<li class="ligne-panier">' +
        '<img src="' + echapper(p.image) + '" alt="" width="64" height="64">' +
        '<div class="ligne-infos"><strong>' + echapper(p.nom) + "</strong>" +
          '<span class="ligne-prix">' + formaterPrix(p.prix) + "</span>" +
          '<div class="quantite">' +
            '<button type="button" data-moins="' + p.slug + '" aria-label="Retirer un">' + icone("moins") + "</button>" +
            "<span>" + a.quantite + "</span>" +
            '<button type="button" data-plus="' + p.slug + '" aria-label="Ajouter un">' + icone("plus") + "</button>" +
          "</div></div>" +
        '<button type="button" class="ligne-supprimer" data-retirer="' + p.slug + '" aria-label="Supprimer">' + icone("supprimer") + "</button>" +
      "</li>";
    }).join("");
    dessinerSuggestion(articles);
    majTotaux();
  }

  /* ---------- Suggestion de pack ----------
     Les produits de chaque pack sont dans js/catalogue.js (pieces) ; les
     sticks offerts ne comptent pas. Deux cas :
     1. Tous les produits d'un pack sont dans le panier
        → « Remplacez par le pack : X F au lieu de Y F »
     2. Il ne manque qu'un produit pour avoir un pack
        → « Ajoutez … et prenez le pack : X F au lieu de Y F »
     Rien n'est proposé si le panier contient déjà un pack. */
  function suggestionPack(articles) {
    const dans = {};
    articles.forEach(function (a) { dans[a.slug] = a.quantite; });
    if (articles.some(function (a) { const p = produit(a.slug); return p && p.pieces; })) return null;
    let choix = null;
    CATALOGUE.forEach(function (pack) {
      if (!pack.pieces || !pack.prix || (typeof pack.stock === "number" && pack.stock <= 0)) return;
      const vrais = pack.pieces.map(produit).filter(function (p) { return p && p.prix && !p.pieces; });
      if (vrais.length < 2) return;
      const presents = vrais.filter(function (p) { return dans[p.slug]; });
      const manquants = vrais.filter(function (p) { return !dans[p.slug]; });
      if (!presents.length || manquants.length > 1) return;
      const separe = vrais.reduce(function (t, p) { return t + p.prix; }, 0);
      if (separe <= pack.prix) return;   // pas d'économie : on ne propose rien
      const s = { pack: pack, presents: presents, manquants: manquants, separe: separe,
        // Pack complet dans le panier d'abord, puis le plus de produits déjà choisis, puis la plus grosse économie
        score: (manquants.length ? 0 : 100000) + presents.length * 10000 + (separe - pack.prix) };
      if (!choix || s.score > choix.score) choix = s;
    });
    return choix;
  }

  function dessinerSuggestion(articles) {
    const zone = document.getElementById("panier-suggestion");
    if (!zone) return;
    const s = articles.length ? suggestionPack(articles) : null;
    zone.hidden = !s;
    if (!s) { zone.innerHTML = ""; return; }
    const sticks = s.pack.pieces.indexOf("sticks") >= 0 ? " + 3 sticks offerts" : "";
    const prix = "<b>" + formaterPrix(s.pack.prix) + "</b> au lieu de <s>" + formaterPrix(s.separe) + "</s>" + sticks;
    const texte = s.manquants.length
      ? "Ajoutez <b>" + echapper(s.manquants[0].nom) + "</b> et prenez le <b>" + echapper(s.pack.nom) + "</b> : " + prix + "."
      : "Vous avez tout le <b>" + echapper(s.pack.nom) + "</b> ! Remplacez par le pack : " + prix + ".";
    zone.innerHTML = '<span class="panier-suggestion-icone">' + icone("cadeau") + "</span>" +
      "<div><p>" + texte + "</p>" +
      '<button class="btn btn-principal" type="button" data-prendre-pack="' + echapper(s.pack.slug) + '" data-pieces="' +
        echapper(s.presents.map(function (p) { return p.slug; }).join(",")) + '">' +
        (s.manquants.length ? "Prendre le pack" : "Remplacer par le pack") + "</button></div>";
  }

  /* Le pack remplace les produits qu'il contient (un de chaque) */
  function prendrePack(slugPack, pieces) {
    const pack = produit(slugPack);
    if (!pack) return;
    let articles = lire();
    pieces.forEach(function (slug) {
      const ligne = articles.find(function (a) { return a.slug === slug; });
      if (ligne) ligne.quantite -= 1;
    });
    articles = articles.filter(function (a) { return a.quantite > 0; });
    const ligne = articles.find(function (a) { return a.slug === slugPack; });
    if (ligne) ligne.quantite += 1;
    else articles.push({ slug: slugPack, quantite: 1 });
    oublierEnvoye();
    ecrire(articles);
    notifier(pack.nom + " dans votre panier");
  }

  function majTotaux() {
    const zone = zoneChoisie();
    const st = sousTotal();
    const elSt = document.getElementById("total-articles");
    if (!elSt) return;
    elSt.textContent = formaterPrix(st);
    const elLiv = document.getElementById("total-livraison");
    const elTot = document.getElementById("total-general");
    if (!zone) { elLiv.textContent = "Choisissez votre zone"; elTot.textContent = formaterPrix(st); }
    else if (zone.frais === null) { elLiv.textContent = "À confirmer"; elTot.textContent = formaterPrix(st) + " + transport"; }
    else { elLiv.textContent = formaterPrix(zone.frais); elTot.textContent = formaterPrix(st + zone.frais); }

    // Régions : paiement avant l'envoi → on retire « à la livraison »
    const optLivraison = document.querySelector('input[name="paiement"][value="Paiement à la livraison"]');
    const note = document.getElementById("note-regions");
    if (optLivraison) {
      const interdit = zone && zone.avantEnvoi;
      optLivraison.disabled = interdit;
      optLivraison.closest("label").classList.toggle("desactive", interdit);
      if (interdit && optLivraison.checked) document.querySelector('input[name="paiement"][value="Wave"]').checked = true;
      note.hidden = !interdit;
    }
  }

  function ouvrir() {
    const toast = document.getElementById("toast");
    if (toast) toast.classList.remove("visible");
    document.body.classList.add("panier-ouvert");
    document.getElementById("tiroir-panier").setAttribute("aria-hidden", "false");
    dessiner();
    setTimeout(function () { document.querySelector("#tiroir-panier .tiroir-fermer").focus(); }, 50);
  }
  function fermer() {
    const tiroir = document.getElementById("tiroir-panier");
    if (!tiroir) return;   // page sans panier (Admin)
    document.body.classList.remove("panier-ouvert");
    tiroir.setAttribute("aria-hidden", "true");
  }

  /* ---------- Infos de livraison gardées dans le navigateur ----------
     Le client n'a pas à tout retaper à sa prochaine commande.
     (La page Mon compte les remplit aussi après connexion.) */
  const CLE_INFOS = "soretoul_infos_livraison";
  function garderInfos(f) {
    try {
      garder(CLE_INFOS, JSON.stringify({
        prenom: f.prenom.value.trim(), nom: f.nom.value.trim(), telephone: f.telephone.value.trim(),
        adresse: f.adresse.value.trim(), zone: f.zone.value, email: f.email.value.trim(),
        localisation: lienLocalisation(f.localisation.value) || ""
      }));
    } catch (e) { /* navigateur plein ou privé */ }
  }
  function preremplir() {
    const f = document.getElementById("form-commande");
    let infos = null;
    try { infos = JSON.parse(localStorage.getItem(CLE_INFOS)); } catch (e) { infos = null; }
    if (!f || !infos) return;
    ["prenom", "nom", "telephone", "adresse", "email", "localisation"].forEach(function (champ) {
      if (f[champ] && !f[champ].value && infos[champ]) f[champ].value = infos[champ];
    });
    if (!f.zone.value && infos.zone && f.zone.querySelector('option[value="' + infos.zone + '"]')) {
      f.zone.value = infos.zone;
      majTotaux();
    }
  }

  /* ---------- Localisation (facultatif) ----------
     Le client touche « Utiliser ma position » (le téléphone donne le point GPS)
     ou colle un lien de carte. On garde seulement le lien http(s), même si le
     client a collé tout un message (« Ma position : https://… »). */
  function lienLocalisation(texte) {
    const t = (texte || "").trim();
    if (!t) return "";
    let m = t.match(/https?:\/\/[^\s<>"']+/i);
    if (!m) m = t.match(/(?:^|\s)((?:www\.|maps\.|goo\.gl\/|maps\.app\.goo\.gl\/)[^\s<>"']+)/i);
    if (!m) return null;                       // du texte sans lien : refusé
    const lien = (m[1] || m[0]).replace(/[.,;)]+$/, "");
    const complet = /^https?:\/\//i.test(lien) ? lien : "https://" + lien;
    return complet.length <= 500 ? complet : null;
  }
  function aideLocalisation(f, texte, ok) {
    const aide = f.querySelector("[data-aide-localisation]");
    if (!aide) return;
    aide.textContent = texte;
    aide.classList.toggle("ok", !!ok);
  }
  function verifierLocalisation(f) {
    const champ = f.localisation;
    if (!champ) return;
    const lien = lienLocalisation(champ.value);
    champ.setCustomValidity(lien === null ? "Collez un lien de carte (il commence par https://), ou laissez vide." : "");
  }
  function utiliserMaPosition(bouton) {
    const f = bouton.form;
    if (!navigator.geolocation) {
      aideLocalisation(f, "Votre téléphone ne permet pas ça : collez plutôt votre lien Google Maps.");
      return;
    }
    const texte = bouton.innerHTML;
    bouton.disabled = true;
    bouton.textContent = "Recherche de votre position…";
    navigator.geolocation.getCurrentPosition(function (pos) {
      const lat = pos.coords.latitude.toFixed(6), lng = pos.coords.longitude.toFixed(6);
      f.localisation.value = "https://maps.google.com/?q=" + lat + "," + lng;
      verifierLocalisation(f);
      aideLocalisation(f, "✓ Position ajoutée. Vérifiez que vous êtes bien à l'adresse de livraison.", true);
      bouton.disabled = false;
      bouton.innerHTML = texte;
    }, function (err) {
      aideLocalisation(f, err.code === 1
        ? "Position refusée. Autorisez la localisation dans votre navigateur, ou collez votre lien Google Maps."
        : "Position introuvable pour l'instant. Réessayez, ou collez votre lien Google Maps.");
      bouton.disabled = false;
      bouton.innerHTML = texte;
    }, { enableHighAccuracy: true, timeout: 15000, maximumAge: 60000 });
  }

  const MODES_PAIEMENT = { "Paiement à la livraison": "LIVRAISON", "Wave": "WAVE", "Orange Money": "ORANGE_MONEY" };

  /* ---------- Envoi de la commande ----------
     1. Si la base est branchée : la commande y est enregistrée (numéro SM-…,
        prix vérifiés, stock vérifié). Stock insuffisant → message au client.
     2. Puis WhatsApp s'ouvre avec le message déjà écrit.
     Si la base ne répond pas, la commande part quand même sur WhatsApp. */
  async function commander(e) {
    e.preventDefault();
    const f = e.target;
    verifierLocalisation(f);
    if (!f.reportValidity()) return;
    const localisation = lienLocalisation(f.localisation.value) || "";
    const erreur = document.getElementById("erreur-commande");
    const bouton = f.querySelector('[type="submit"]');
    erreur.hidden = true;
    // Même commande déjà passée sur ce téléphone et pas encore livrée ? On demande avant d'envoyer
    const boiteDoublon = f.querySelector("[data-doublon]");
    if (boiteDoublon && !f.dataset.doublonOk) {
      const deja = commandeIdentique();
      if (deja) { montrerDoublon(boiteDoublon, deja); return; }
    }
    delete f.dataset.doublonOk;
    if (boiteDoublon) boiteDoublon.hidden = true;
    let numero = null;
    // « Me prévenir sur ce téléphone » : la question doit être posée TOUT DE SUITE (dans le toucher)
    const caseNotifs = f.querySelector("[data-case-notifs]");
    const permission = caseNotifs && !caseNotifs.hidden && f.notifs.checked ? NotifsClient.demanderPermission() : null;
    if (typeof Base !== "undefined" && Base.active) {
      const texteBouton = bouton.innerHTML;
      bouton.disabled = true;
      bouton.textContent = "Envoi de votre commande…";
      try {
        const res = await Base.passerCommande({
          nom: (f.prenom.value.trim() + " " + f.nom.value.trim()).trim(),
          telephone: f.telephone.value.trim(),
          adresse: f.adresse.value.trim(),
          localisation: localisation,
          zone: f.zone.value,
          paiement: MODES_PAIEMENT[f.paiement.value] || "LIVRAISON",
          note: f.note.value.trim(),
          email: f.email.value.trim(),
          promos: f.promos.checked,
          articles: lire().map(function (a) { return { slug: a.slug, quantite: a.quantite }; })
        });
        numero = res.numero;
        retenirCommande(numero, f.telephone.value.trim());
        // Abonne ce téléphone à la commande (jamais bloquant : WhatsApp s'ouvre quand même)
        if (permission && numero) {
          bouton.textContent = "Activation des notifications…";
          const delai = function (ms) { return new Promise(function (r) { setTimeout(function () { r("delai"); }, ms); }); };
          try {
            const choix = await Promise.race([permission, delai(30000)]);
            if (choix === "granted") await Promise.race([NotifsClient.abonner(numero, f.telephone.value.trim()), delai(8000)]);
          } catch (e) { /* pas grave : la cliente peut activer depuis « Suivre ma commande » */ }
        }
      } catch (err) {
        if (err.metier) {
          erreur.textContent = err.message;
          erreur.hidden = false;
          bouton.disabled = false;
          bouton.innerHTML = texteBouton;
          return;
        }
        // Base injoignable : on continue sur WhatsApp, la commande n'est pas perdue
      }
      bouton.disabled = false;
      bouton.innerHTML = texteBouton;
    }
    const zone = zoneChoisie();
    const st = sousTotal();
    const lignes = lire().map(function (a) {
      const p = produit(a.slug);
      return "• " + a.quantite + " x " + p.nom + " — " + formaterPrix(p.prix * a.quantite);
    });
    const livraison = zone.frais === null ? "à confirmer (transport)" : formaterPrix(zone.frais);
    const total = zone.frais === null ? formaterPrix(st) + " + transport" : formaterPrix(st + zone.frais);
    const message = [
      "Bonjour SORETOUL MARKET, je veux passer commande 🛒",
      numero ? "*Commande n° " + numero + "*" : "",
      "",
      "*Mes articles :*",
      lignes.join("\n"),
      "",
      "Sous-total : " + formaterPrix(st),
      "Livraison (" + zone.nom + ") : " + livraison,
      "*Total : " + total + "*",
      "",
      "*Mes informations :*",
      "Nom : " + f.prenom.value.trim() + " " + f.nom.value.trim(),
      "Téléphone : " + f.telephone.value.trim(),
      "Adresse : " + f.adresse.value.trim()
    ];
    if (localisation) message.push("Localisation : " + localisation);
    message.push("Paiement : " + f.paiement.value);
    if (f.note.value.trim()) message.push("Note : " + f.note.value.trim());
    // Lien pour suivre sa commande sans compte (page suivi.html)
    if (numero) message.push("", "Suivre ma commande : " + new URL("suivi?n=" + encodeURIComponent(numero), location.href).href);
    message.push("", "Merci de confirmer ma commande 🙏");
    garderInfos(f);
    // Le panier est vidé (sa copie permet de le remettre si le message n'a pas été envoyé)
    garder(CLE_ENVOYE, JSON.stringify(lire()));
    ecrire([]);

    // Même onglet : fonctionne sur iPhone et Android (pas bloqué comme un pop-up)
    window.location.href = lienWhatsApp(message.filter(function (l, i) { return l !== "" || i !== 1; }).join("\n"));
  }

  /* ---------- Commande en double ----------
     Les commandes passées sur CE téléphone (24 h) sont gardées dans le navigateur :
     numéro, articles, téléphone. Avant d'envoyer une commande identique à une
     commande pas encore livrée, la cliente doit confirmer. */
  const CLE_MES_COMMANDES = "soretoul_mes_commandes";
  function cleArticles(articles) {
    return articles.map(function (a) { return a.slug + "×" + a.quantite; }).sort().join("|");
  }
  function mesCommandes() {
    let l = [];
    try { l = JSON.parse(relire(CLE_MES_COMMANDES)) || []; } catch (e) { l = []; }
    return l.filter(function (c) { return c && c.numero && Date.now() - c.le < 864e5; });
  }
  function retenirCommande(numero, telephone) {
    const l = mesCommandes();
    l.unshift({ numero: numero, telephone: telephone, articles: cleArticles(lire()),
      resume: lire().map(function (a) { const p = produit(a.slug); return a.quantite + " × " + (p ? p.nom : a.slug); }).join(", "), le: Date.now() });
    garder(CLE_MES_COMMANDES, JSON.stringify(l.slice(0, 10)));
  }
  function commandeIdentique() {
    const cle = cleArticles(lire());
    return mesCommandes().find(function (c) { return c.articles === cle && !c.finie; }) || null;
  }
  // Au chargement : on regarde si ces commandes sont déjà livrées / annulées (alors plus de question)
  function verifierMesCommandes() {
    if (typeof Base === "undefined" || !Base.active) return;
    const l = mesCommandes();
    const aVerifier = l.filter(function (c) { return !c.finie && c.telephone; });
    if (!aVerifier.length) return;
    Promise.all(aVerifier.map(function (c) {
      return Base.appeler("suivre_commande", { p_numero: c.numero, p_telephone: c.telephone })
        .then(function (r) { if (!r || r.statut !== "EN_ATTENTE") c.finie = true; }, function () { /* pas grave */ });
    })).then(function () { garder(CLE_MES_COMMANDES, JSON.stringify(l)); });
  }
  function montrerDoublon(boite, deja) {
    const min = Math.max(1, Math.round((Date.now() - deja.le) / 60000));
    const ilya = min < 60 ? min + " min" : Math.round(min / 60) + " h";
    boite.innerHTML = "<p>Vous avez déjà commandé <b>" + echapper(deja.resume) + "</b> il y a " + ilya +
      " (" + echapper(deja.numero) + "), et cette commande n'est pas encore livrée.</p>" +
      "<p>Voulez-vous vraiment passer une <b>deuxième</b> commande&nbsp;?</p>" +
      '<button class="btn btn-principal" type="button" data-doublon-oui>Oui, c\'est une nouvelle commande</button>' +
      '<a class="btn btn-contour" href="suivi?n=' + encodeURIComponent(deja.numero) + '">Non, voir ma commande</a>';
    boite.hidden = false;
    boite.scrollIntoView({ behavior: "smooth", block: "center" });
  }

  function oublierEnvoye() {
    try { localStorage.removeItem(CLE_ENVOYE); } catch (e) { /* mémoire indisponible */ }
  }
  function remettrePanier() {
    let copie = [];
    try { copie = JSON.parse(relire(CLE_ENVOYE)) || []; } catch (e) { copie = []; }
    oublierEnvoye();
    ecrire(copie.filter(function (a) { return produit(a.slug); }));
  }

  function remplirZones() {
    const select = document.getElementById("cmd-zone");
    const choisie = select.value;
    select.innerHTML = '<option value="" disabled' + (choisie ? "" : " selected") + '>Choisissez votre zone…</option>' +
      ZONES_LIVRAISON.map(function (z) {
        return '<option value="' + z.id + '"' + (z.id === choisie ? " selected" : "") + ">" + echapper(z.nom) + " — " + (z.frais === null ? "à confirmer" : formaterPrix(z.frais)) + "</option>";
      }).join("");
  }

  /* ---------- Démarrage ---------- */
  function initialiser() {
    // « Me prévenir sur ce téléphone » : seulement si ce téléphone peut recevoir les notifications
    // (Android, ou iPhone avec le site sur l'écran d'accueil) et si la base est branchée
    const caseNotifs = document.querySelector("[data-case-notifs]");
    if (caseNotifs && typeof NotifsClient !== "undefined" && typeof Base !== "undefined" && Base.active) {
      caseNotifs.hidden = NotifsClient.etat() !== "ok";
    }
    // Commande en double : « Oui, c'est une nouvelle commande » → on envoie quand même
    verifierMesCommandes();
    document.addEventListener("click", function (e) {
      const oui = e.target.closest("[data-doublon-oui]");
      if (!oui) return;
      const f = oui.closest("form");
      f.dataset.doublonOk = "1";
      f.requestSubmit();
    });
    // Zones de livraison dans le formulaire
    const select = document.getElementById("cmd-zone");
    if (select) {
      remplirZones();
      select.addEventListener("change", majTotaux);
    }
    // Prix ou frais changés dans l'Admin : le panier suit
    document.addEventListener("catalogue:maj", function () { remplirZones(); dessiner(); majCompteur(); });
    document.addEventListener("click", function (e) {
      const t = e.target.closest("[data-ajouter],[data-plus],[data-moins],[data-retirer],[data-ouvrir-panier],[data-fermer-panier],[data-remettre-panier],[data-prendre-pack]");
      if (!t) return;
      if (t.hasAttribute("data-remettre-panier")) remettrePanier();
      if (t.dataset.prendrePack) prendrePack(t.dataset.prendrePack, (t.dataset.pieces || "").split(",").filter(Boolean));
      if (t.dataset.ajouter) ajouter(t.dataset.ajouter, 1);
      if (t.dataset.plus) changer(t.dataset.plus, 1);
      if (t.dataset.moins) changer(t.dataset.moins, -1);
      if (t.dataset.retirer) retirer(t.dataset.retirer);
      if (t.hasAttribute("data-ouvrir-panier")) { e.preventDefault(); ouvrir(); }
      if (t.hasAttribute("data-fermer-panier")) fermer();
    });
    document.addEventListener("keydown", function (e) { if (e.key === "Escape") fermer(); });
    const form = document.getElementById("form-commande");
    if (form) {
      form.addEventListener("submit", commander);
      const posBouton = form.querySelector("[data-ma-position]");
      if (posBouton) posBouton.addEventListener("click", function () { utiliserMaPosition(posBouton); });
      if (form.localisation) form.localisation.addEventListener("input", function () {
        verifierLocalisation(form);
        aideLocalisation(form, "Le livreur vous trouvera plus vite.");
      });
    }
    majCompteur();
    dessiner();
    preremplir();
  }
  document.addEventListener("DOMContentLoaded", initialiser);

  return { ajouter: ajouter, ouvrir: ouvrir, fermer: fermer, nombre: nombre, notifier: notifier };
})();
