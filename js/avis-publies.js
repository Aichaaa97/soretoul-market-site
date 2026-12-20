/* =====================================================================
   SORETOUL MARKET — Avis des clientes publiés (accueil + fiche produit)
   ---------------------------------------------------------------------
   Seuls les avis que TU as publiés dans l'Admin s'affichent. Ce sont de
   vrais avis : ils viennent d'une commande livrée (lien « Demander un
   avis »). Prénom seulement, jamais le numéro.
   - Accueil : ajoutés à côté des captures, avant « Envoyer mon avis ».
   - Fiche produit : section « Avis des clientes » si ce produit en a.
   ===================================================================== */
(function () {
  "use strict";
  if (typeof Base === "undefined" || !Base.active) return;

  function carte(a) {
    const n = Math.max(1, Math.min(5, Number(a.note) || 5));
    return '<figure class="avis avis-client">' +
      '<div class="avis-etoiles" role="img" aria-label="' + n + " étoile" + (n > 1 ? "s" : "") + ' sur 5">' +
        "★".repeat(n) + '<span class="avis-etoiles-vides">' + "★".repeat(5 - n) + "</span></div>" +
      "<blockquote>" + (a.texte ? echapper(a.texte) : "<i>A donné " + n + " étoile" + (n > 1 ? "s" : "") + ".</i>") + "</blockquote>" +
      '<figcaption><span class="avis-initiale">' + echapper((a.prenom || "?").charAt(0).toUpperCase()) + "</span>" +
        "<span><b>" + echapper(a.prenom) + "</b><small>" + (a.produits ? echapper(a.produits) + " · " : "") + "Commande livrée</small></span></figcaption>" +
    "</figure>";
  }

  const zone = document.querySelector("[data-avis-produit]");   // seulement sur la fiche produit
  if (zone) {
    const slug = new URLSearchParams(location.search).get("p");
    if (!slug) return;
    Base.appeler("avis_publies", { p_slug: slug }).then(function (liste) {
      if (!liste || !liste.length) return;
      zone.querySelector("[data-avis-liste]").innerHTML = liste.map(carte).join("");
      zone.hidden = false;
    }).catch(function () { /* pas d'avis affichés : la page marche quand même */ });
  } else {
    const ecrire = document.querySelector(".avis-liste .avis-ecrire");
    if (!ecrire) return;
    Base.appeler("avis_publies", {}).then(function (liste) {
      if (liste && liste.length) ecrire.insertAdjacentHTML("beforebegin", liste.slice(0, 12).map(carte).join(""));
    }).catch(function () { /* rien */ });
  }
})();
