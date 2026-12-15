/* =====================================================================
   SORETOUL MARKET — Carte produit (accueil, boutique, page produit)
   ---------------------------------------------------------------------
   Une carte = photo + nom + prix + 2 boutons sur une ligne :
     • bleu « Ajouter au panier » (« + Panier » sur petit téléphone)
     • carré cyan WhatsApp : commander CET article directement
   options.pack = true → carte « pack » : photo large (4:3), couleur du
   pack, étiquettes « Best-seller » et « 5 articles » AU-DESSUS du nom
   (plus rien n'est posé sur la photo), accroche + contenu.
   Petit cœur en haut à droite de la photo : ajouter aux favoris (js/favoris.js).
   ===================================================================== */

/* Message WhatsApp déjà écrit pour commander un article */
function messageCommandeWa(p) {
  return "Bonjour SORETOUL MARKET, je veux commander : 1 x " + p.nom + " (" + formaterPrix(p.prix).replace(/ /g, " ") + ").";
}

/* Les 2 boutons « Ajouter au panier » + WhatsApp (cartes et page produit) */
function boutonsAchat(p, rupture) {
  return '<div class="carte-actions">' +
    '<button class="btn btn-principal carte-bouton" type="button" data-ajouter="' + echapper(p.slug) + '"' + (rupture ? " disabled" : "") + ">" +
      (rupture ? "Indisponible" :
        icone("panier") + '<span class="txt-long">Ajouter au panier</span><span class="txt-court" aria-hidden="true">+ Panier</span>') +
    "</button>" +
    '<a class="carte-wa" href="' + lienWhatsApp(messageCommandeWa(p)) + '" target="_blank" rel="noopener" aria-label="Commander ' + echapper(p.nom) + ' sur WhatsApp" title="Commander sur WhatsApp">' + icone("whatsapp") + "</a>" +
  "</div>";
}

function carteProduit(p, options) {
  options = options || {};
  const rupture = p.stock !== null && p.stock <= 0;   // null = stock non renseigné
  const lien = "produit.html?p=" + encodeURIComponent(p.slug);
  const pack = options.pack && p.contenu;
  return '<article class="carte' + (pack ? " carte-pack teinte-" + p.teinte : "") + (rupture ? " en-rupture" : "") + '" data-slug="' + echapper(p.slug) + '">' +
    '<div class="carte-image">' +
      '<a href="' + lien + '" tabindex="-1"><img src="' + echapper(p.image) + '" alt="' + echapper(p.nom) + '" loading="lazy"' +
        (pack ? ' width="600" height="450"' : ' width="450" height="450"') + "></a>" +
      (typeof boutonFavori === "function" ? boutonFavori(p) : "") +
      (!pack && p.badge ? '<span class="carte-badge">' + echapper(p.badge) + "</span>" : "") +
      (rupture ? '<span class="carte-rupture">Rupture de stock</span>' : "") +
    "</div>" +
    '<div class="carte-corps">' +
      // Étiquettes du pack : au-dessus du nom, jamais sur la photo
      (pack ? '<div class="carte-etiquettes">' +
          (p.badge ? '<span class="etiquette-badge">' + echapper(p.badge) + "</span>" : "") +
          '<span class="etiquette-articles"><b>' + p.articles + "</b> articles</span>" +
        "</div>" : "") +
      '<h3><a href="' + lien + '">' + echapper(p.nom) + "</a></h3>" +
      (pack ? '<p class="carte-accroche">' + echapper(p.accroche) + "</p>" +
              '<ul class="carte-contenu">' + p.contenu.map(function (c) {
                return "<li" + (/sticks/i.test(c) ? ' class="cadeau"' : "") + ">" + echapper(c) + "</li>";
              }).join("") + "</ul>" : "") +
      '<p class="carte-prix">' + formaterPrix(p.prix) +
        (p.separe ? ' <s title="Prix des produits achetés séparément">' + formaterPrix(p.separe) + "</s>" : "") + "</p>" +
      boutonsAchat(p, rupture) +
    "</div>" +
  "</article>";
}
