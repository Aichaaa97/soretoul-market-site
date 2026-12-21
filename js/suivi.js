/* =====================================================================
   SORETOUL MARKET — « Où en est ma commande ? » (suivi.html)
   ---------------------------------------------------------------------
   La cliente tape son numéro de commande + son téléphone (pas besoin de
   compte). La base (fonction suivre_commande) vérifie que les deux vont
   ensemble et renvoie seulement l'étape et les articles.
   - Lien direct depuis le message WhatsApp : suivi?n=SM-1081
   - Le téléphone est pré-rempli s'il a déjà commandé sur ce téléphone.
   ===================================================================== */
(function () {
  "use strict";
  const form = document.querySelector("[data-form-suivi]");
  const zone = document.querySelector("[data-suivi-resultat]");
  const erreur = form.querySelector("[data-erreur]");
  const enLigne = typeof Base !== "undefined" && Base.active;

  function quand(d) {
    if (!d) return "";
    return new Date(d).toLocaleString("fr-FR", { timeZone: "Africa/Dakar", weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
  }

  function montrerErreur(texte) {
    erreur.innerHTML = texte;
    erreur.hidden = !texte;
  }

  function telWa(tel) {
    let n = String(tel || "").replace(/[^0-9]/g, "");
    if (n.length === 9) n = "221" + n;
    return n.length >= 9 ? n : "";
  }

  // Pendant la livraison : prénom et numéro du livreur, pour que la cliente puisse l'appeler
  function blocLivreur(c) {
    const l = c.livreur;
    const tel = l ? telWa(l.telephone) : "";
    if (!tel || c.statut !== "EN_ATTENTE") return "";
    const prenom = l.prenom ? echapper(l.prenom) : "";
    const message = "Bonjour" + (l.prenom ? " " + l.prenom : "") + ", c'est au sujet de ma commande SORETOUL MARKET " + c.numero + " : ";
    return '<div class="suivi-livreur">' +
      "<p>" + icone("livraison") + "<span>Votre livreur" + (prenom ? "&nbsp;: <b>" + prenom + "</b>" : "") +
        "<small>+" + tel + "</small></span></p>" +
      '<div class="suivi-livreur-actions">' +
        '<a class="btn btn-contour" href="tel:+' + tel + '">' + icone("telephone") + "Appeler</a>" +
        '<a class="btn btn-whatsapp" href="https://wa.me/' + tel + "?text=" + encodeURIComponent(message) + '" target="_blank" rel="noopener">' + icone("whatsapp") + "WhatsApp</a>" +
      "</div>" +
      "<small>Pas disponible à ce moment-là&nbsp;? Appelez-le pour convenir d'une autre heure.</small>" +
    "</div>";
  }

  // « Injoignable / Reportée » : le livreur n'a pas pu livrer (motif + heure)
  function blocSignalement(c) {
    const m = typeof MOTIFS_SIGNALEMENT !== "undefined" ? MOTIFS_SIGNALEMENT[c.signalement] : null;
    if (!m || c.statut !== "EN_ATTENTE") return "";
    return '<div class="signal-bandeau suivi-signal" role="status">' + icone("horloge") +
      "<p><b>" + echapper(m.court) + "</b>" + (c.signale_le ? " · " + echapper(quand(c.signale_le)) : "") + "<br>" + echapper(m.cliente) + "</p></div>";
  }

  /* ---------- « Annuler ma commande » : seulement avant le départ du livreur ---------- */
  const MOTIFS_ANNULATION = { ERREUR: "Je me suis trompée", DOUBLE: "J'ai commandé deux fois", PAS_DISPONIBLE: "Je ne suis plus disponible", AUTRE: "Autre raison" };
  function blocAnnulation(c) {
    if (!c.annulable) {
      return (c.en_route_le || c.confiee_le) ? '<p class="suivi-annuler-tard">Envie d\'annuler&nbsp;? Le livreur est déjà en route&nbsp;: appelez-le ou écrivez-nous sur WhatsApp.</p>' : "";
    }
    return '<div class="suivi-annuler">' +
      '<button class="btn btn-annuler" type="button" data-annuler-ouvrir>Annuler ma commande</button>' +
      '<form class="signal-form suivi-annuler-form" data-annuler-form hidden novalidate>' +
        '<fieldset><legend>Pourquoi annulez-vous&nbsp;?</legend><div class="signal-motifs">' +
          Object.keys(MOTIFS_ANNULATION).map(function (k) {
            return '<label><input type="radio" name="motif" value="' + k + '"><span>' + MOTIFS_ANNULATION[k] + "</span></label>";
          }).join("") +
        "</div></fieldset>" +
        '<p class="erreur-form" data-annuler-erreur hidden></p>' +
        '<div class="signal-form-boutons">' +
          '<button class="btn btn-principal" type="submit" data-annuler-confirmer>Annuler la commande</button>' +
          '<button class="btn btn-contour" type="button" data-annuler-fermer>Garder ma commande</button>' +
        "</div></form></div>";
  }

  function dessiner(c, exemple) {
    const annulee = c.statut === "ANNULEE";
    // Étape 2 « En cours de livraison » : dès qu'un livreur a la commande (« Je suis en route »,
    // ou confiée par l'Admin), ou quand l'Admin touche « En route / Colis envoyé »
    const enCours = c.en_route_le || c.confiee_le;
    const etape = c.statut === "VALIDEE" ? 3 : enCours ? 2 : 1;
    const etapes = [
      { titre: "Commande reçue", detail: quand(c.created_at) },
      { titre: "En cours de livraison", detail: c.confiee_le ? "Le livreur est en route · depuis " + quand(c.confiee_le)
          : c.en_route_le ? "En route depuis " + quand(c.en_route_le) : "" },
      { titre: "Livrée", detail: c.validee_le ? quand(c.validee_le) : "" }
    ];
    const lignes = (c.lignes || []).map(function (l) {
      return "<li><span>" + l.quantite + " × " + echapper(l.nom) + "</span></li>";
    }).join("");
    const aide = lienWhatsApp("Bonjour SORETOUL MARKET, j'ai une question sur ma commande " + c.numero + " : ");
    zone.innerHTML =
      (exemple ? '<p class="suivi-exemple">Exemple (aperçu du site)</p>' : "") +
      '<div class="commande-tete"><b>' + echapper(c.numero) + "</b>" +
        '<span class="statut statut-' + (annulee ? "annulee" : etape === 3 ? "livree" : "attente") + '">' +
        (annulee ? "Annulée" : etape === 3 ? "Livrée" : "En cours") + "</span></div>" +
      (annulee
        ? '<p class="suivi-annulee">' + (c.annulee_par === "CLIENTE" ? "Vous avez annulé cette commande" + (c.annulee_le ? " (" + echapper(quand(c.annulee_le)) + ")" : "") + ". Vous pouvez repasser commande quand vous voulez."
            : "Cette commande a été annulée. Une question&nbsp;? Écrivez-nous.") + "</p>"
        : '<ol class="suivi-etapes">' + etapes.map(function (e, i) {
            const etat = i + 1 < etape ? "faite" : i + 1 === etape ? "actuelle" : "a-venir";
            return '<li class="' + etat + '"><span class="suivi-point">' + (i + 1 <= etape ? icone("coche") : "") + "</span>" +
              "<div><b>" + e.titre + "</b>" + (e.detail && i + 1 <= etape ? "<small>" + echapper(e.detail) + "</small>" : "") + "</div></li>";
          }).join("") + "</ol>" + blocSignalement(c) + blocLivreur(c)) +
      (c.statut === "EN_ATTENTE" ? '<div class="suivi-notifs" data-suivi-notifs hidden></div>' : "") +
      (c.statut === "EN_ATTENTE" ? blocAnnulation(c) : "") +
      '<ul class="commande-lignes">' + lignes + "</ul>" +
      '<div class="commande-pied"><span>' + (c.zone ? "Livraison : " + echapper(c.zone) : "") + "</span><b>Total " + formaterPrix(c.total) +
        (c.frais_livraison === null ? " + transport" : "") + "</b></div>" +
      (c.statut === "VALIDEE" && c.avis_jeton && !c.avis_donne
        ? '<a class="btn btn-principal" href="avis?j=' + encodeURIComponent(c.avis_jeton) + '">' + icone("etoile") + "Donner mon avis</a>" : "") +
      '<a class="btn btn-whatsapp" href="' + echapper(aide) + '" target="_blank" rel="noopener">' + icone("whatsapp") + "Une question sur ma commande</a>";
    zone.hidden = false;
    carteNotifs(c.numero, exemple);
  }

  /* ---------- « Recevoir les nouvelles de ma commande » (notifications) ---------- */
  async function carteNotifs(numero, exemple) {
    const el = zone.querySelector("[data-suivi-notifs]");
    if (!el || typeof NotifsClient === "undefined") return;
    const etat = NotifsClient.etat();
    const cloche = icone("cloche");
    const bouton = '<button class="btn btn-principal" type="button" data-notifs-client>' + cloche + "Recevoir les nouvelles de ma commande</button>";
    let html = "";
    if (etat === "impossible") return;
    if (etat === "iphone") {
      html = "<p>" + cloche + "<span><b>Être prévenue à chaque étape sur cet iPhone&nbsp;?</b></span></p>" +
        "<ol><li>Touchez <b>Partager</b> (le carré avec la flèche ↑) en bas de Safari.</li>" +
        "<li>Choisissez <b>« Sur l'écran d'accueil »</b>, puis « Ajouter ».</li>" +
        "<li>Ouvrez SORETOUL depuis la nouvelle icône, allez dans « Suivre ma commande » et touchez « Recevoir les nouvelles ».</li></ol>";
    } else if (etat === "bloque") {
      html = "<p>" + cloche + "<span><b>Notifications bloquées</b> sur ce téléphone. Autorisez-les dans les réglages du navigateur (⋮ → Paramètres → Notifications), puis rechargez la page.</span></p>";
    } else if (!exemple && await NotifsClient.estAbonne(numero).catch(function () { return false; })) {
      el.classList.add("suivi-notifs-actif");
      html = "<p>" + icone("coche") + "<span><b>Notifications activées</b> : vous serez prévenue sur ce téléphone à chaque étape (en route, livrée).</span></p>" +
        '<button class="btn-lien" type="button" data-notifs-client-stop>Ne plus être prévenue</button>';
    } else {
      html = "<p>" + cloche + "<span>Recevez une notification sur ce téléphone quand votre commande est <b>en route</b> et quand elle est <b>livrée</b>.</span></p>" + bouton;
    }
    el.innerHTML = html;
    el.hidden = false;
  }

  /* Annulation : ouvrir / fermer / confirmer (deux touches) */
  zone.addEventListener("click", function (e) {
    const ouvrir = e.target.closest("[data-annuler-ouvrir]");
    const fermer = e.target.closest("[data-annuler-fermer]");
    if (!ouvrir && !fermer) return;
    const f = zone.querySelector("[data-annuler-form]");
    f.hidden = !ouvrir;
    zone.querySelector("[data-annuler-ouvrir]").hidden = !!ouvrir;
    if (ouvrir) f.scrollIntoView({ behavior: "smooth", block: "nearest" });
  });
  zone.addEventListener("change", function (e) {
    if (e.target.name === "motif" && e.target.closest("[data-annuler-form]")) zone.querySelector("[data-annuler-erreur]").hidden = true;
  });
  zone.addEventListener("submit", async function (e) {
    const f = e.target.closest("[data-annuler-form]");
    if (!f) return;
    e.preventDefault();
    const err = f.querySelector("[data-annuler-erreur]");
    const motif = (f.querySelector('input[name="motif"]:checked') || {}).value;
    if (!motif) { err.textContent = "Choisissez la raison de l'annulation."; err.hidden = false; return; }
    const b = f.querySelector("[data-annuler-confirmer]");
    if (!b.dataset.confirme) {
      b.dataset.confirme = "1";
      b.textContent = "Sûre ? Touchez encore pour confirmer";
      setTimeout(function () { if (b.isConnected && !b.disabled) { delete b.dataset.confirme; b.textContent = "Annuler la commande"; } }, 6000);
      return;
    }
    b.disabled = true;
    b.textContent = "Annulation…";
    const numero = (zone.querySelector(".commande-tete b") || {}).textContent || "";
    if (!enLigne) { Panier.notifier("Aperçu : cela marchera quand la base sera branchée."); b.disabled = false; b.textContent = "Annuler la commande"; delete b.dataset.confirme; return; }
    try {
      const r = await Base.appeler("annuler_par_cliente", { p_numero: numero, p_telephone: form.telephone.value.trim(), p_motif: motif });
      if (r && r.erreur) throw Object.assign(new Error(r.erreur), { metier: true });
      Panier.notifier("Commande " + numero + " annulée ✓");
      chercher();
    } catch (x) {
      err.textContent = x.metier ? x.message : "Connexion impossible pour le moment. Réessayez dans un instant.";
      err.hidden = false;
      b.disabled = false; b.textContent = "Annuler la commande"; delete b.dataset.confirme;
      if (x.metier && /livreur|livrée/.test(x.message)) chercher();
    }
  });

  zone.addEventListener("click", async function (e) {
    const oui = e.target.closest("[data-notifs-client]");
    const non = e.target.closest("[data-notifs-client-stop]");
    if (!oui && !non) return;
    const numero = (zone.querySelector(".commande-tete b") || {}).textContent || "";
    if (!enLigne) { Panier.notifier("Aperçu : cela marchera quand la base sera branchée."); return; }
    if (non) {
      non.disabled = true;
      try { await NotifsClient.arreter(numero); Panier.notifier("Vous ne serez plus prévenue pour " + numero); }
      catch (err) { Panier.notifier("Connexion impossible. Réessayez."); }
      carteNotifs(numero, false);
      return;
    }
    // La question doit partir tout de suite, dans le toucher
    const permission = NotifsClient.demanderPermission();
    oui.disabled = true;
    oui.textContent = "Un instant…";
    try {
      if (await permission !== "granted") { carteNotifs(numero, false); return; }
      await NotifsClient.abonner(numero, form.telephone.value.trim());
      Panier.notifier("C'est activé ✓ Vous serez prévenue à chaque étape.");
    } catch (err) {
      Panier.notifier(err.metier ? err.message : "Activation impossible pour le moment. Réessayez.");
    }
    carteNotifs(numero, false);
  });

  // Une notification arrive pendant que la page est ouverte : on met le suivi à jour
  if ("serviceWorker" in navigator) {
    navigator.serviceWorker.addEventListener("message", function (e) {
      if (e.data && e.data.type === "nouvelle-commande" && !zone.hidden && form.numero.value && form.telephone.value) chercher();
    });
  }

  function exemple(numero) {
    const il = function (h) { return new Date(Date.now() - h * 3600e3).toISOString(); };
    // Aperçu : SM-1082 = commande juste reçue (on peut encore l'annuler)
    if (numero === "SM-1082") return { numero: numero, statut: "EN_ATTENTE", created_at: il(0.2), annulable: true, zone: "Dakar", frais_livraison: 2500, total: 19400, lignes: [{ nom: "Pack Essentiel", quantite: 1 }] };
    return { numero: numero || "SM-1081", statut: "EN_ATTENTE", created_at: il(5), confiee_le: il(1), validee_le: null,
      zone: "Rufisque", frais_livraison: 1000, total: 17900,
      signalement: "NE_REPOND_PAS", signale_le: il(0.3),
      livreur: { prenom: "Moussa", telephone: "700000000" }, lignes: [{ nom: "Pack Essentiel", quantite: 1 }] };
  }

  async function chercher() {
    montrerErreur("");
    const numero = form.numero.value.trim(), tel = form.telephone.value.trim();
    if (!/\d/.test(numero) || tel.replace(/\D/g, "").length < 8) {
      montrerErreur("Merci d'indiquer votre numéro de commande et votre téléphone.");
      zone.hidden = true;
      return;
    }
    if (!enLigne) { dessiner(exemple(numero.toUpperCase()), true); return; }
    const bouton = form.querySelector('[type="submit"]');
    bouton.disabled = true;
    bouton.textContent = "Recherche…";
    try {
      const c = await Base.appeler("suivre_commande", { p_numero: numero, p_telephone: tel });
      if (!c) {
        zone.hidden = true;
        montrerErreur("Aucune commande trouvée avec ce numéro et ce téléphone. Vérifiez les deux (le téléphone doit être celui de la commande).");
      } else {
        dessiner(c, false);
        zone.scrollIntoView({ behavior: "smooth", block: "start" });
      }
    } catch (err) {
      zone.hidden = true;
      montrerErreur(err.metier ? echapper(err.message) : "Connexion impossible pour le moment. Réessayez dans un instant.");
    }
    bouton.disabled = false;
    bouton.textContent = "Voir ma commande";
  }

  form.addEventListener("submit", function (e) { e.preventDefault(); chercher(); });

  // Pré-remplissage : numéro depuis le lien, téléphone depuis la dernière commande sur ce téléphone
  const n = new URLSearchParams(location.search).get("n");
  if (n) form.numero.value = n.slice(0, 20);
  try {
    const infos = JSON.parse(localStorage.getItem("soretoul_infos_livraison") || "null");
    if (infos && infos.telephone) form.telephone.value = infos.telephone;
  } catch (e) { /* rien */ }
  if (form.numero.value && form.telephone.value) chercher();
})();
