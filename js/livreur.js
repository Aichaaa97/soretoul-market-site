/* =====================================================================
   SORETOUL MARKET — Espace livreur (livreur.html)
   ---------------------------------------------------------------------
   - Le livreur se connecte avec son compte (créé sur « Mon compte »,
     puis nommé livreur par l'admin).
   - « Commandes disponibles » : toutes les commandes en attente pas encore
     prises (prénom, quartier, articles, montant). « Je suis en route » : elle
     devient à lui, disparaît de la liste des autres livreurs, et la cliente
     voit « En cours de livraison » sur sa page de suivi.
   - « Mes livraisons » : téléphone, localisation, « Prévenir la cliente »
     (WhatsApp déjà écrit), « Livrée » (deux touches : statut + stock,
     exactement comme le bouton de l'admin), « Je ne peux pas la livrer ».
   - Jamais les coûts d'achat, les bénéfices ni la caisse.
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
  // « à 17:30 » aujourd'hui ; sinon « le 12 déc. 2026 à 17:30 »
  function quand(iso) {
    if (!iso) return "";
    const d = new Date(iso);
    if (d.toDateString() === new Date().toDateString()) return "à " + heure(iso);
    return "le " + d.toLocaleDateString("fr-FR", { day: "numeric", month: "short", year: "numeric" }) + " à " + heure(iso);
  }
  function jourDe(d) { return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); }
  function dansPeriode(iso, p) {
    if (!p) return true;
    if (!iso) return false;
    const j = jourDe(new Date(iso)), maintenant = new Date();
    const auj = jourDe(maintenant);
    if (p === "aujourdhui") return j === auj;
    if (p === "hier") return j === jourDe(new Date(maintenant.getTime() - 864e5));
    if (p === "7j") return j > jourDe(new Date(maintenant.getTime() - 7 * 864e5)) && j <= auj;
    if (p === "mois") return j.slice(0, 7) === auj.slice(0, 7);
    return true;
  }
  function sansAccents(t) { return String(t || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase(); }
  function correspond(c, q) {
    if (sansAccents(c.numero + " " + c.nom_client + " " + (c.telephone || "") + " " + (c.adresse || "") + " " + (c.zone || "")).includes(q)) return true;
    const qc = q.replace(/\D/g, "");
    if (qc.length >= 4 && /^[\d\s+().-]+$/.test(q)) {
      const cherche = qc.length > 9 ? qc.slice(-9) : qc;
      return String(c.telephone || "").replace(/\D/g, "").includes(cherche) || c.numero.replace(/\D/g, "") === qc;
    }
    return false;
  }
  function pluriel(n, mot) { return n + " " + mot + (n > 1 ? "s" : ""); }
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
    return "Bonjour " + prenom + ", je suis le livreur de SORETOUL MARKET 🛵 Je suis en route avec votre commande " + c.numero +
      ". Je vous appelle dès que j'arrive." + (c.mode_paiement === "LIVRAISON" ? " Montant à prévoir : " + formaterPrix(aEncaisser(c)) + (c.frais_livraison === null ? " + transport" : "") + "." : "");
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

  /* ---------- « Injoignable / Reportée » ---------- */
  function bandeauSignalement(c, amoi) {
    const m = MOTIFS_SIGNALEMENT[c.signalement];
    if (!m) return "";
    return '<div class="signal-bandeau">' + icone("horloge") +
      "<p><b>" + echapper(m.court) + "</b> · signalé " + quand(c.signale_le) +
        (c.signalement_note ? '<span class="signal-note">« ' + echapper(c.signalement_note) + " »</span>" : "") + "</p>" +
      (amoi ? '<button class="btn-lien" type="button" data-signal-retirer="' + echapper(c.id) + '">Retirer</button>' : "") +
    "</div>";
  }
  function formSignalement(c) {
    const id = echapper(c.id);
    return '<form class="signal-form" data-form-signal="' + id + '" hidden novalidate>' +
      '<fieldset><legend>Pourquoi ?</legend><div class="signal-motifs">' +
        Object.keys(MOTIFS_SIGNALEMENT).map(function (code) {
          return '<label><input type="radio" name="motif" value="' + code + '"' + (c.signalement === code ? " checked" : "") + ">" +
            "<span>" + MOTIFS_SIGNALEMENT[code].court + "</span></label>";
        }).join("") +
      "</div></fieldset>" +
      '<label class="signal-note-champ">Note (facultatif)<input name="note" type="text" maxlength="200" autocomplete="off" placeholder="ex : rappeler après 18h" value="' +
        echapper(c.signalement_note || "").replace(/"/g, "&quot;") + '"></label>' +
      '<p class="erreur-form" data-signal-erreur hidden>Choisis un motif.</p>' +
      '<p class="admin-aide">La commande reste dans « En route » : elle n\'est pas livrée et le stock ne bouge pas. SORETOUL MARKET voit le motif et la note ; la cliente voit seulement le motif.</p>' +
      '<div class="signal-form-boutons">' +
        '<button class="btn btn-principal" type="submit">Enregistrer</button>' +
        '<button class="btn btn-annuler" type="button" data-signal-fermer="' + id + '">Fermer</button>' +
      "</div></form>";
  }
  function ouvrirSignalement(id, ouvrir) {
    const f = document.querySelector('[data-form-signal="' + CSS.escape(id) + '"]');
    const b = document.querySelector('[data-signaler="' + CSS.escape(id) + '"]');
    if (!f) return;
    f.hidden = !ouvrir;
    if (b) { b.hidden = ouvrir; b.setAttribute("aria-expanded", ouvrir ? "true" : "false"); }
    if (ouvrir) f.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }
  // Un formulaire ouvert n'est pas effacé par la mise à jour automatique
  function formulaireOuvert() { return !!document.querySelector("[data-form-signal]:not([hidden])"); }

  async function signaler(id, motif, note) {
    const c = donnees.commandes.find(function (x) { return x.id === id; });
    if (!c) return;
    if (!apercu) {
      const r = await sb.rpc("livreur_signaler", { p_commande_id: id, p_motif: motif, p_note: note || null });
      if (r.error) { erreur(r.error); charger(); return; }
      c.signalement = r.data.signalement; c.signalement_note = r.data.signalement_note; c.signale_le = r.data.signale_le;
    } else {
      c.signalement = motif; c.signalement_note = motif ? (note || null) : null; c.signale_le = motif ? new Date().toISOString() : null;
    }
    dessiner();
    Panier.notifier(motif ? c.numero + " : « " + MOTIFS_SIGNALEMENT[motif].court + " » enregistré ✓" : c.numero + " : signalement retiré");
  }

  /* ---------- Affichage ---------- */
  function carte(c) {
    const livree = c.statut === "VALIDEE";
    const amoi = !!c.a_moi;
    const tel = amoi ? telWa(c.telephone) : "";
    const carteUrl = amoi ? lienCarte(c) : "";
    const montant = aEncaisser(c);
    const transport = c.frais_livraison === null ? " + transport" : "";
    const paiement = c.mode_paiement === "LIVRAISON"
      ? '<p class="livreur-montant"><span>À encaisser</span><b>' + formaterPrix(montant) + transport + "</b></p>"
      : '<p class="livreur-montant livreur-montant-mobile"><span>Paiement prévu : ' + (PAIEMENTS[c.mode_paiement] || c.mode_paiement) + "</span><b>" + formaterPrix(montant) + transport + "</b></p>" +
        (amoi ? '<p class="admin-aide">Paiement par mobile : vérifie avec SORETOUL MARKET que c\'est bien payé avant de remettre le colis.</p>' : "");
    const etat = livree ? ["livree", "Livrée", "Livrée " + quand(c.validee_le)]
      : amoi ? ["attente", "En route", "En route depuis " + heure(c.confiee_le || c.created_at)]
      : ["dispo", "Disponible", "Commandée à " + heure(c.created_at)];
    let actions = "";
    if (!livree && amoi) {
      actions = '<div class="commande-actions livreur-actions">' +
        // La cliente voit déjà « En cours de livraison » depuis « Je suis en route ».
        // Prévenir la cliente : au choix du livreur (message WhatsApp prêt, ou appel)
        '<p class="livreur-en-route">' + icone("livraison") + "<span>La cliente voit « En cours de livraison » sur le site</span></p>" +
        (tel ? '<a class="btn btn-whatsapp" href="https://wa.me/' + tel + "?text=" + encodeURIComponent(messageClient(c)) + '" target="_blank" rel="noopener">' + icone("whatsapp") + "Prévenir la cliente</a>" +
               '<a class="btn btn-contour" href="tel:+' + tel + '">' + icone("telephone") + "Appeler</a>" : "") +
        (carteUrl ? '<a class="btn btn-contour lien-carte-livreur" href="' + echapper(carteUrl).replace(/"/g, "&quot;") + '" target="_blank" rel="noopener noreferrer">' + icone("lieu") + (c.localisation ? "Voir sur la carte" : "Chercher l'adresse") + "</a>" : "") +
        '<button class="btn btn-principal btn-large" type="button" data-livrer="' + echapper(c.id) + '">' + icone("coche") + "Livrée</button>" +
        // « Injoignable / Reportée » : motif + note, la commande reste chez lui (ni livrée, ni stock)
        '<button class="btn btn-contour btn-signaler" type="button" data-signaler="' + echapper(c.id) + '" aria-expanded="false">' + icone("horloge") +
          (c.signalement ? "Changer le motif" : "Injoignable / Reportée") + "</button>" +
        formSignalement(c) +
        '<button class="btn btn-annuler btn-relacher" type="button" data-relacher="' + echapper(c.id) + '">Je ne peux pas la livrer</button>' +
      "</div>";
    } else if (!livree) {
      actions = '<div class="commande-actions livreur-actions">' +
        '<button class="btn btn-principal btn-large" type="button" data-prendre="' + echapper(c.id) + '">' + icone("livraison") + "Je suis en route</button>" +
      "</div>";
    }
    return '<article class="commande commande-admin carte-livraison carte-' + etat[0] + '" data-id="' + echapper(c.id) + '">' +
      '<div class="commande-tete"><b>' + echapper(c.numero) + "</b><span>" + etat[2] + "</span>" +
        '<span class="statut statut-' + etat[0] + '">' + etat[1] + "</span></div>" +
      (!livree ? bandeauSignalement(c, amoi) : "") +
      '<div class="commande-client">' +
        "<p><b>" + echapper(c.nom_client) + "</b>" + (c.telephone ? " · " + echapper(c.telephone) : "") + "</p>" +
        (c.adresse || c.zone ? "<p>" + icone("lieu") + echapper(c.adresse || "") + (c.zone ? (c.adresse ? " — " : "") + echapper(c.zone) : "") + "</p>" : "") +
        (c.note ? '<p class="commande-note">« ' + echapper(c.note) + " »</p>" : "") +
      "</div>" +
      '<ul class="commande-lignes">' + (c.lignes || []).map(function (l) {
        return "<li><span>" + Number(l.quantite) + " × " + echapper(l.nom_produit) + "</span></li>";
      }).join("") + "</ul>" +
      (livree ? '<p class="livreur-montant"><span>' + (c.mode_paiement === "LIVRAISON" ? "Encaissé" : "Montant") + "</span><b>" + formaterPrix(montant) + "</b></p>" : paiement) +
      actions +
    "</article>";
  }

  /* ---------- Les trois boîtes : À prendre / En route / Livrées ---------- */
  let onglet = null; // choisi au premier affichage
  function montrerOnglet(nom) {
    onglet = nom;
    document.querySelectorAll("[data-onglet]").forEach(function (b) {
      const actif = b.dataset.onglet === nom;
      b.classList.toggle("actif", actif);
      b.setAttribute("aria-selected", actif ? "true" : "false");
    });
    document.querySelectorAll("[data-panneau]").forEach(function (p) { p.hidden = p.dataset.panneau !== nom; });
  }
  // Les plus récentes en haut
  function recentesDabord(date) {
    return function (a, b) { return new Date(date(b)) - new Date(date(a)); };
  }

  function dessiner() {
    const miennes = donnees.commandes.filter(function (c) { return c.statut === "EN_ATTENTE" && c.a_moi; })
      .sort(recentesDabord(function (c) { return c.confiee_le || c.created_at; }));
    const dispo = donnees.commandes.filter(function (c) { return c.statut === "EN_ATTENTE" && !c.a_moi; })
      .sort(recentesDabord(function (c) { return c.created_at; }));
    // Livrées : la période choisie, ou une recherche dans toutes ses livraisons
    const q = sansAccents(($("[data-recherche-livrees]").value || "").trim());
    const periodeLivrees = $("[data-periode-livrees]").value;
    const livrees = donnees.commandes.filter(function (c) {
      if (c.statut !== "VALIDEE") return false;
      return q ? correspond(c, q) : dansPeriode(c.validee_le || c.created_at, periodeLivrees);
    }).sort(recentesDabord(function (c) { return c.validee_le || c.created_at; }));
    const nomPeriode = q ? "" : " (" + ($("[data-periode-livrees]").selectedOptions[0] || {}).text.toLowerCase() + ")";
    $("[data-bonjour]").textContent = "Bonjour" + (donnees.nom ? " " + donnees.nom.split(" ")[0] : "") + " 👋";
    $("[data-resume]").textContent = (miennes.length ? miennes.length + (miennes.length > 1 ? " livraisons à faire" : " livraison à faire") : "Aucune livraison prise") +
      " · " + (dispo.length ? dispo.length + (dispo.length > 1 ? " commandes disponibles" : " commande disponible") : "rien de disponible");
    $("[data-nb-miennes]").textContent = miennes.length;
    $("[data-miennes]").innerHTML = miennes.length ? miennes.map(carte).join("")
      : '<p class="admin-vide">Aucune livraison en cours. Va dans « À prendre » et touche « Je suis en route » quand tu pars.</p>';
    $("[data-nb-dispo]").textContent = dispo.length;
    $("[data-dispo]").innerHTML = dispo.length ? dispo.map(carte).join("")
      : '<p class="admin-vide">Aucune commande disponible pour le moment. La liste se met à jour toute seule chaque minute.</p>';
    $("[data-nb-livrees]").textContent = livrees.length;
    $("[data-livrees]").innerHTML = livrees.length ? livrees.map(carte).join("")
      : '<p class="admin-vide">' + (q ? "Aucune livraison trouvée. Vérifie le numéro." : "Aucune livraison pour cette période.") + "</p>";
    // Argent reçu en main propre aujourd'hui (paiement à la livraison) : à remettre à SORETOUL
    const especes = livrees.filter(function (c) { return c.mode_paiement === "LIVRAISON"; });
    const encaisse = $("[data-encaisse]");
    encaisse.hidden = !especes.length;
    encaisse.innerHTML = especes.length ? pluriel(livrees.length, "livraison") + (q ? (livrees.length > 1 ? " trouvées" : " trouvée") : nomPeriode) + " · argent encaissé à la livraison : <b>" + formaterPrix(especes.reduce(function (t, c) { return t + aEncaisser(c); }, 0)) + "</b>" : "";
    // Premier affichage : « En route » s'il a déjà des livraisons, sinon « À prendre »
    montrerOnglet(onglet || (miennes.length ? "miennes" : "dispo"));
    document.title = (miennes.length + dispo.length ? "(" + (miennes.length + dispo.length) + ") " : "") + "Livreur · SORETOUL MARKET";
  }

  /* ---------- « Je suis en route » (prend la commande) / « Je ne peux pas la livrer » ---------- */
  async function prendre(id, relacher) {
    const c = donnees.commandes.find(function (x) { return x.id === id; });
    if (!c) return;
    if (apercu) {
      c.a_moi = !relacher;
      c.confiee_le = relacher ? null : new Date().toISOString();
      if (relacher) c.en_route_le = null; else onglet = "miennes";
      if (!relacher) { c.nom_client = c.nom_complet || c.nom_client; c.telephone = c.tel_exemple || null; c.localisation = c.loc_exemple || null; }
      else { c.nom_complet = c.nom_client; c.tel_exemple = c.telephone; c.loc_exemple = c.localisation; c.nom_client = (c.nom_client || "").split(" ")[0]; c.telephone = null; c.localisation = null; }
      dessiner();
      Panier.notifier(c.numero + (relacher ? " remise dans les commandes disponibles" : " : c'est parti ✓ La cliente voit « En cours de livraison »"));
      return;
    }
    const r = await sb.rpc(relacher ? "relacher_commande" : "prendre_commande", { p_commande_id: id });
    if (r.error) { erreur(r.error); charger(); return; }
    if (!relacher) onglet = "miennes";
    Panier.notifier(c.numero + (relacher ? " remise dans les commandes disponibles" : " : c'est parti ✓ La cliente voit « En cours de livraison »"));
    await charger();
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

  document.addEventListener("submit", function (e) {
    const f = e.target.closest("[data-form-signal]");
    if (!f) return;
    e.preventDefault();
    const motif = (f.querySelector('input[name="motif"]:checked') || {}).value;
    const err = f.querySelector("[data-signal-erreur]");
    err.hidden = !!motif;
    if (!motif) return;
    const b = f.querySelector('[type="submit"]');
    b.disabled = true; b.textContent = "Enregistrement…";
    signaler(f.dataset.formSignal, motif, f.note.value.trim().slice(0, 200));
  });

  // Un motif choisi : le message « Choisis un motif » disparaît
  document.addEventListener("change", function (e) {
    const f = e.target.name === "motif" && e.target.closest("[data-form-signal]");
    if (f) f.querySelector("[data-signal-erreur]").hidden = true;
  });

  $("[data-periode-livrees]").addEventListener("change", function () { dessiner(); });
  $("[data-recherche-livrees]").addEventListener("input", function () { dessiner(); });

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
    const pr = e.target.closest("[data-prendre]");
    if (pr) { pr.disabled = true; pr.textContent = "Un instant…"; prendre(pr.dataset.prendre, false); return; }
    const re = e.target.closest("[data-relacher]");
    if (re) {
      if (re.dataset.confirme) { re.disabled = true; prendre(re.dataset.relacher, true); return; }
      re.dataset.confirme = "1";
      re.textContent = "Sûr ? Touche encore (elle repart pour les autres)";
      setTimeout(function () { if (re.isConnected && !re.disabled) { delete re.dataset.confirme; re.textContent = "Je ne peux pas la livrer"; } }, 5000);
      return;
    }
    const si = e.target.closest("[data-signaler]");
    if (si) { ouvrirSignalement(si.dataset.signaler, true); return; }
    const sf = e.target.closest("[data-signal-fermer]");
    if (sf) { ouvrirSignalement(sf.dataset.signalFermer, false); return; }
    const sr = e.target.closest("[data-signal-retirer]");
    if (sr) {
      if (sr.dataset.confirme) { sr.disabled = true; signaler(sr.dataset.signalRetirer, null, null); return; }
      sr.dataset.confirme = "1";
      sr.textContent = "Sûr ? Touche encore";
      setTimeout(function () { if (sr.isConnected && !sr.disabled) { delete sr.dataset.confirme; sr.textContent = "Retirer"; } }, 5000);
      return;
    }
    const og = e.target.closest("[data-onglet]");
    if (og) { montrerOnglet(og.dataset.onglet); window.scrollTo({ top: 0, behavior: "smooth" }); return; }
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
    Notifications.installer({ sb: sb, page: "livreur", zone: $("[data-notifs]"), recharger: charger });
    await charger();
    // Nouvelles commandes confiées : la liste se met à jour toute seule chaque minute
    minuteur = setInterval(function () { if (!document.hidden && !formulaireOuvert()) charger(); }, 60000);
  }
  document.addEventListener("visibilitychange", function () {
    if (!document.hidden && !apercu && !$('[data-vue="livreur"]').hidden && !formulaireOuvert()) charger();
  });

  /* ---------- Démarrage ---------- */
  // Le téléphone du livreur n'est pas compté dans les visites du site
  try { localStorage.setItem("soretoul_pas_compter", "livreur"); } catch (e) { /* pas grave */ }
  if (apercu) {
    $("[data-apercu]").hidden = false;
    const il = function (min) { return new Date(Date.now() - min * 60000).toISOString(); };
    donnees = {
      nom: "Exemple Moussa",
      commandes: [
        { id: "ex1", numero: "SM-1080", statut: "EN_ATTENTE", a_moi: true, created_at: il(80), confiee_le: il(35), nom_client: "Exemple Fatou S.", telephone: "+221700000001",
          adresse: "Cité Exemple, villa 12", zone: "Rufisque", localisation: "https://maps.google.com/?q=14.716700,-17.273000", mode_paiement: "LIVRAISON",
          note: "Livrer après 18h", sous_total: 21900, reduction: 0, frais_livraison: 1000, total: 22900,
          lignes: [{ nom_produit: "Pack Complet", quantite: 1 }] },
        { id: "ex2", numero: "SM-1081", statut: "EN_ATTENTE", a_moi: false, created_at: il(20), nom_client: "Exemple", nom_complet: "Exemple Awa D.", tel_exemple: "+221700000002",
          adresse: "Exemple, près de la pharmacie", zone: "Dakar", localisation: null, mode_paiement: "WAVE",
          note: null, sous_total: 11500, reduction: 500, frais_livraison: 2500, total: 14000,
          lignes: [{ nom_produit: "Hydropulseur dentaire", quantite: 1 }] },
        { id: "ex4", numero: "SM-1082", statut: "EN_ATTENTE", a_moi: false, created_at: il(5), nom_client: "Exemple", nom_complet: "Exemple Mariama B.", tel_exemple: "+221700000004",
          adresse: "Exemple, rond-point", zone: "Rufisque", localisation: null, mode_paiement: "LIVRAISON",
          note: null, sous_total: 7900, reduction: 0, frais_livraison: 1000, total: 8900,
          lignes: [{ nom_produit: "Brosse à dents électrique", quantite: 1 }] },
        { id: "ex3", numero: "SM-1077", statut: "VALIDEE", a_moi: true, created_at: il(300), confiee_le: il(240), validee_le: il(90), nom_client: "Exemple Khady N.", telephone: "+221700000003",
          adresse: "Exemple", zone: "Rufisque", localisation: null, mode_paiement: "LIVRAISON",
          note: null, sous_total: 6500, reduction: 0, frais_livraison: 1000, total: 7500,
          lignes: [{ nom_produit: "Gratte-langue", quantite: 2 }] }
      ]
    };
    montrer("livreur");
    Notifications.installer({ sb: null, page: "livreur", zone: $("[data-notifs]"), apercu: true });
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

/* Appli sur l'écran d'accueil (voir sw.js) */
if ("serviceWorker" in navigator && location.protocol === "https:") {
  window.addEventListener("load", function () { navigator.serviceWorker.register("sw.js").catch(function () { /* pas grave */ }); });
}
