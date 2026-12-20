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
   Juste en dessous : « Partager » (WhatsApp sans numéro).
   ===================================================================== */

/* Message WhatsApp déjà écrit pour commander un article */
function messageCommandeWa(p) {
  return "Bonjour SORETOUL MARKET, je veux commander : 1 x " + p.nom + " (" + formaterPrix(p.prix).replace(/ /g, " ") + ").";
}

/* Les 2 boutons « Ajouter au panier » + WhatsApp (cartes et page produit) */
function boutonsAchat(p, rupture) {
  return '<div class="carte-actions">' +
    (rupture
      // Épuisé : la cliente laisse son numéro, on la prévient au retour du produit
      ? '<button class="btn btn-contour carte-bouton btn-previens" type="button" data-previens="' + echapper(p.slug) + '">' +
          icone("horloge") + '<span class="txt-long">Préviens-moi</span><span class="txt-court" aria-hidden="true">Préviens-moi</span></button>'
      : '<button class="btn btn-principal carte-bouton" type="button" data-ajouter="' + echapper(p.slug) + '">' +
          icone("panier") + '<span class="txt-long">Ajouter au panier</span><span class="txt-court" aria-hidden="true">+ Panier</span></button>') +
    '<a class="carte-wa" href="' + lienWhatsApp(messageCommandeWa(p)) + '" target="_blank" rel="noopener" aria-label="Commander ' + echapper(p.nom) + ' sur WhatsApp" title="Commander sur WhatsApp">' + icone("whatsapp") + "</a>" +
  "</div>";
}

/* « Partager » : WhatsApp s'ouvre SANS numéro (la cliente choisit le contact),
   avec le nom, le prix et le lien direct vers la fiche du produit */
function lienPartageProduit(p) {
  const lien = new URL("produit?p=" + encodeURIComponent(p.slug), location.href).href;
  return "https://wa.me/?text=" + encodeURIComponent("Regarde ce produit sur SORETOUL MARKET : " + p.nom + " — " + formaterPrix(p.prix) + "\n" + lien);
}

function carteProduit(p, options) {
  options = options || {};
  const rupture = p.stock !== null && p.stock <= 0;   // null = stock non renseigné
  const lien = "produit?p=" + encodeURIComponent(p.slug);
  const pack = options.pack && p.contenu;
  return '<article class="carte' + (pack ? " carte-pack teinte-" + p.teinte : "") + (rupture ? " en-rupture" : "") + '" data-slug="' + echapper(p.slug) + '">' +
    '<div class="carte-image">' +
      '<a href="' + lien + '" tabindex="-1"><img src="' + echapper(p.image) + '" alt="' + echapper(p.nom) + '" loading="lazy"' +
        (pack ? ' width="600" height="450"' : ' width="450" height="450"') + "></a>" +
      (typeof boutonFavori === "function" ? boutonFavori(p) : "") +
      // Petit bouton rond « Partager », juste sous le cœur
      '<a class="carte-partager" href="' + echapper(lienPartageProduit(p)).replace(/"/g, "&quot;") + '" target="_blank" rel="noopener" aria-label="Partager ' + echapper(p.nom) + '" title="Partager">' + icone("partage") + "</a>" +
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

/* ---------------------------------------------------------------------
   « Préviens-moi » : produit épuisé. La cliente laisse son numéro ;
   tu vois la liste dans l'Admin (Produits & stock) et tu la préviens
   sur WhatsApp quand le produit revient. Si la base ne répond pas,
   la demande part sur WhatsApp (la cliente n'est jamais perdue).
   --------------------------------------------------------------------- */
const Previens = (function () {
  "use strict";
  let fenetre = null, produitEnCours = null;
  function creer() {
    fenetre = document.createElement("div");
    fenetre.className = "fenetre-export fenetre-previens";
    fenetre.hidden = true;
    fenetre.innerHTML =
      '<form class="fenetre-export-boite form-previens" role="dialog" aria-modal="true" aria-labelledby="titre-previens" novalidate>' +
        '<h2 id="titre-previens">Préviens-moi quand c\'est revenu</h2>' +
        '<p class="admin-aide" data-previens-produit></p>' +
        '<label>Prénom (facultatif)<input name="prenom" autocomplete="given-name" maxlength="60"></label>' +
        '<label>Votre numéro WhatsApp<input name="telephone" type="tel" inputmode="tel" autocomplete="tel" required placeholder="77 123 45 67"></label>' +
        '<p class="erreur-form" data-previens-erreur role="alert" hidden></p>' +
        '<button class="btn btn-principal btn-large" type="submit">' + icone("coche") + "Me prévenir</button>" +
        '<button class="btn btn-contour fenetre-export-fermer" type="button" data-previens-fermer>Fermer</button>' +
      "</form>";
    document.body.appendChild(fenetre);
    fenetre.addEventListener("click", function (e) {
      if (e.target === fenetre || e.target.closest("[data-previens-fermer]")) fermer();
    });
    fenetre.querySelector("form").addEventListener("submit", envoyer);
  }
  function ouvrir(slug) {
    const p = trouverProduit(slug);
    if (!p) return;
    if (!fenetre) creer();
    produitEnCours = p;
    const f = fenetre.querySelector("form");
    f.reset();
    // Numéro déjà tapé dans le panier : pré-rempli
    try {
      const infos = JSON.parse(localStorage.getItem("soretoul_infos_livraison")) || {};
      if (infos.prenom) f.prenom.value = infos.prenom;
      if (infos.telephone) f.telephone.value = infos.telephone;
    } catch (e) { /* rien */ }
    fenetre.querySelector("[data-previens-produit]").textContent =
      "« " + p.nom + " » est épuisé pour le moment. Laissez votre numéro : on vous écrit sur WhatsApp dès qu'il revient.";
    fenetre.querySelector("[data-previens-erreur]").hidden = true;
    fenetre.hidden = false;
    setTimeout(function () { (f.telephone.value ? f.querySelector('[type="submit"]') : f.telephone).focus(); }, 50);
  }
  function fermer() { if (fenetre) fenetre.hidden = true; }
  function parWhatsApp(p, prenom) {
    window.open(lienWhatsApp("Bonjour SORETOUL MARKET" + (prenom ? ", je suis " + prenom : "") +
      ". Pouvez-vous me prévenir quand « " + p.nom + " » sera de retour ? Merci !"), "_blank", "noopener");
  }
  async function envoyer(e) {
    e.preventDefault();
    const f = e.target, p = produitEnCours;
    const erreur = fenetre.querySelector("[data-previens-erreur]");
    erreur.hidden = true;
    const tel = f.telephone.value.replace(/[^0-9+]/g, "");
    if (!/^\+?[0-9]{8,15}$/.test(tel)) {
      erreur.textContent = "Vérifiez votre numéro (ex : 77 123 45 67).";
      erreur.hidden = false;
      return;
    }
    const prenom = f.prenom.value.trim();
    if (typeof Base === "undefined" || !Base.active) { fermer(); parWhatsApp(p, prenom); return; }
    const bouton = f.querySelector('[type="submit"]');
    bouton.disabled = true;
    try {
      await Base.demanderAlerte({ slug: p.slug, telephone: tel, nom: prenom });
      fermer();
      if (typeof Panier !== "undefined") Panier.notifier("C'est noté ! On vous prévient dès que c'est revenu.");
    } catch (err) {
      if (err.metier) { erreur.textContent = err.message; erreur.hidden = false; }
      else { fermer(); parWhatsApp(p, prenom); }   // base injoignable : WhatsApp
    } finally {
      bouton.disabled = false;
    }
  }
  document.addEventListener("click", function (e) {
    const b = e.target.closest("[data-previens]");
    if (b) { e.preventDefault(); ouvrir(b.dataset.previens); }
  });
  document.addEventListener("keydown", function (e) { if (e.key === "Escape") fermer(); });
  return { ouvrir: ouvrir };
})();
