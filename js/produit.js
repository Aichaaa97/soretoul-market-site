/* =====================================================================
   SORETOUL MARKET — Page produit / page pack (produit.html?p=slug)
   ---------------------------------------------------------------------
   • Galerie à faire glisser au doigt : pour un pack, d'abord la photo du
     pack, puis chaque produit qu'il contient.
   • « Dans ce pack » : petites photos ; un clic amène la galerie dessus.
   • Boutons Ajouter au panier + WhatsApp, lien vers le guide d'utilisation.
   • Barre fixe en bas sur téléphone quand les boutons ne sont plus visibles.
   ===================================================================== */

(function () {
  "use strict";
  const slug = new URLSearchParams(location.search).get("p");
  const p = slug ? CATALOGUE.find(function (x) { return x.slug === slug; }) : null;
  const zoneFiche = document.querySelector("[data-fiche]");
  const fil = document.querySelector("[data-fil]");

  /* Produit introuvable : message simple */
  if (!p) {
    zoneFiche.innerHTML = '<div class="introuvable"><h1>Produit introuvable</h1><p>Ce produit n\'existe pas ou n\'est plus en vente.</p><a class="btn btn-principal" href="boutique">Voir nos produits</a></div>';
    return;
  }

  const estPack = p.categorie === "packs" && p.pieces;
  const rupture = p.stock !== null && p.stock <= 0;
  const categorie = CATEGORIES.find(function (c) { return c.id === p.categorie; });
  document.title = p.nom + " · SORETOUL MARKET";

  /* Images de la galerie : le pack puis chacune de ses pièces */
  const vues = [{ nom: p.nom, image: p.imageLarge || p.image }];
  if (estPack) p.pieces.forEach(function (s) {
    const piece = trouverProduit(s);
    if (piece) vues.push({ nom: piece.nom, image: piece.imageLarge || piece.image, slug: piece.slug });
  });

  /* Lien vers le guide d'utilisation : le 1er produit du pack, ou le produit lui-même */
  const guide = "guides#" + (estPack ? p.pieces[0] : p.slug);

  fil.innerHTML = '<a href="./">Accueil</a><span aria-hidden="true">›</span>' +
    '<a href="boutique' + (categorie ? "?cat=" + categorie.id : "") + '">' + echapper(categorie ? categorie.nom : "Boutique") + "</a>" +
    '<span aria-hidden="true">›</span><span aria-current="page">' + echapper(p.nom) + "</span>";

  // Message pré-rempli : nom, prix et lien direct vers cette fiche
  function lienPartage() {
    const lien = new URL("produit?p=" + encodeURIComponent(p.slug), location.href).href;
    return "https://wa.me/?text=" + encodeURIComponent("Regarde ce produit sur SORETOUL MARKET : " + p.nom + " — " + formaterPrix(p.prix) + "\n" + lien);
  }

  zoneFiche.innerHTML =
    /* ----- Galerie ----- */
    '<div class="galerie' + (estPack ? " teinte-" + p.teinte : "") + '">' +
      '<div class="galerie-piste" tabindex="0" aria-label="Photos : glisse pour voir les produits">' +
        vues.map(function (v, i) {
          return '<figure class="galerie-vue"><img src="' + echapper(v.image) + '" alt="' + echapper(v.nom) + '" width="1200" height="900"' + (i ? ' loading="lazy"' : "") + ">" +
            (i ? '<figcaption>' + echapper(v.nom) + "</figcaption>" : "") + "</figure>";
        }).join("") +
      "</div>" +
      (typeof boutonFavori === "function" ? boutonFavori(p) : "") +
      (vues.length > 1 ?
        '<button class="galerie-fleche precedent" type="button" aria-label="Photo précédente">' + icone("fleche") + "</button>" +
        '<button class="galerie-fleche suivant" type="button" aria-label="Photo suivante">' + icone("fleche") + "</button>" +
        '<div class="galerie-points">' + vues.map(function (v, i) {
          return '<button type="button" aria-label="Photo ' + (i + 1) + '"' + (i ? "" : ' aria-current="true"') + "></button>";
        }).join("") + "</div>" : "") +
    "</div>" +

    /* ----- Informations ----- */
    '<div class="fiche-infos' + (estPack ? " carte-pack-info teinte-" + p.teinte : "") + '">' +
      (estPack ? '<div class="carte-etiquettes">' +
        (p.badge ? '<span class="etiquette-badge">' + echapper(p.badge) + "</span>" : "") +
        '<span class="etiquette-articles"><b>' + p.articles + "</b> articles</span></div>" : "") +
      "<h1>" + echapper(p.nom) + "</h1>" +
      '<p class="fiche-accroche">' + echapper(estPack ? p.accroche : p.resume) + "</p>" +
      '<p class="fiche-prix">' + formaterPrix(p.prix) +
        (p.separe ? ' <s title="Prix des produits achetés séparément">' + formaterPrix(p.separe) + "</s>" : "") + "</p>" +

      /* « Dans ce pack » : un clic sur une petite photo amène la galerie dessus */
      (estPack ? '<h2 class="fiche-titre">Dans ce pack</h2><ul class="dans-pack">' +
        vues.slice(1).map(function (v, i) {
          return '<li><button type="button" data-vue="' + (i + 1) + '"><img src="' + echapper(v.image) + '" alt="" width="96" height="72"><span>' + echapper(v.nom) + "</span></button></li>";
        }).join("") + "</ul>" : "") +

      '<div class="fiche-achat" data-achat>' + boutonsAchat(p, rupture) + "</div>" +
      (!p.partenaire && p.stock !== null && p.stock > 0 && p.stock <= 5 ? '<p class="fiche-stock">Plus que ' + p.stock + " en stock</p>" : "") +
      // « Partager » : WhatsApp s'ouvre SANS numéro, la cliente choisit elle-même le contact
      '<a class="btn-partager" data-partager href="' + echapper(lienPartage()).replace(/"/g, "&quot;") + '" target="_blank" rel="noopener">' + icone("partage") + "Partager</a>" +
      '<a class="lien-guide" href="' + guide + '">' + icone("lecture") + "Voir comment l'utiliser</a>" +

      /* Livraison, paiement, garantie */
      '<ul class="fiche-plus">' +
        "<li>" + icone("livraison") + "<span><b>Livraison</b> Rufisque " + formaterPrix(1000) + " · Dakar " + formaterPrix(2500) + " · zones éloignées " + formaterPrix(3000) + ". Régions : on amène votre colis à la voiture, vous payez avant qu'on le remette au chauffeur.</span></li>" +
        "<li>" + icone("paiement") + "<span><b>Paiement</b> à la livraison, Wave ou Orange Money</span></li>" +
        "<li>" + icone("bouclier") + "<span><b>Garantie " + echapper(BOUTIQUE.garantie) + "</b> : produit testé avant l'envoi, échange si souci (<a href=\"contact#echanges\">voir les conditions</a>)</span></li>" +
      "</ul>" +
    "</div>";

  /* ---------- Galerie : glisser, flèches, points, petites photos ---------- */
  const piste = zoneFiche.querySelector(".galerie-piste");
  const points = zoneFiche.querySelectorAll(".galerie-points button");
  function aller(i) {
    i = Math.max(0, Math.min(vues.length - 1, i));
    piste.scrollTo({ left: i * piste.clientWidth, behavior: "smooth" });
  }
  function actuelle() { return Math.round(piste.scrollLeft / piste.clientWidth); }
  piste.addEventListener("scroll", function () {
    const i = actuelle();
    points.forEach(function (b, n) { b.toggleAttribute("aria-current", n === i); });
    zoneFiche.querySelectorAll("[data-vue]").forEach(function (b) { b.classList.toggle("active", +b.dataset.vue === i); });
  }, { passive: true });
  points.forEach(function (b, n) { b.addEventListener("click", function () { aller(n); }); });
  const prec = zoneFiche.querySelector(".precedent"), suiv = zoneFiche.querySelector(".suivant");
  if (prec) prec.addEventListener("click", function () { aller(actuelle() - 1); });
  if (suiv) suiv.addEventListener("click", function () { aller(actuelle() + 1); });
  zoneFiche.querySelectorAll("[data-vue]").forEach(function (b) {
    b.addEventListener("click", function () {
      aller(+b.dataset.vue);
      zoneFiche.querySelector(".galerie").scrollIntoView({ behavior: "smooth", block: "start" });
    });
  });
  piste.addEventListener("keydown", function (e) {
    if (e.key === "ArrowRight") aller(actuelle() + 1);
    if (e.key === "ArrowLeft") aller(actuelle() - 1);
  });

  /* ---------- Barre fixe en bas : visible quand les boutons sortent de l'écran ---------- */
  const barre = document.querySelector("[data-barre-achat]");
  barre.innerHTML = '<div class="barre-achat-prix"><span>' + echapper(p.nom) + "</span><b>" + formaterPrix(p.prix) + "</b></div>" +
    '<span data-barre-bouton>' + boutonBarre(rupture) + "</span>";
  barre.hidden = false;
  function boutonBarre(r) {
    return r ? '<button class="btn btn-contour btn-previens" type="button" data-previens="' + echapper(p.slug) + '">' + icone("horloge") + "Préviens-moi</button>"
      : '<button class="btn btn-principal" type="button" data-ajouter="' + echapper(p.slug) + '">' + icone("panier") + "Ajouter au panier</button>";
  }
  if ("IntersectionObserver" in window) {
    new IntersectionObserver(function (e) {
      document.body.classList.toggle("barre-achat-visible", !e[0].isIntersecting && e[0].boundingClientRect.top < 0);
    }).observe(zoneFiche.querySelector("[data-achat]"));
  }

  /* ---------- Prix ou stock changés dans l'Admin : la fiche suit ---------- */
  document.addEventListener("catalogue:maj", function () {
    if (CATALOGUE.indexOf(p) === -1) { location.reload(); return; }   // produit retiré de la vente
    const r = p.stock !== null && p.stock <= 0;
    zoneFiche.querySelector(".fiche-prix").innerHTML = formaterPrix(p.prix) +
      (p.separe ? ' <s title="Prix des produits achetés séparément">' + formaterPrix(p.separe) + "</s>" : "");
    zoneFiche.querySelector("[data-achat]").innerHTML = boutonsAchat(p, r);
    const note = zoneFiche.querySelector(".fiche-stock");
    if (note) note.textContent = !p.partenaire && p.stock > 0 && p.stock <= 5 ? "Plus que " + p.stock + " en stock" : "";
    barre.querySelector(".barre-achat-prix b").textContent = formaterPrix(p.prix);
    zoneFiche.querySelector("[data-partager]").href = lienPartage();
    barre.querySelector("[data-barre-bouton]").innerHTML = boutonBarre(r);
  });

  /* ---------- Complétez votre routine : 4 autres produits ---------- */
  const autres = CATALOGUE.filter(function (x) {
    return x.slug !== p.slug && (estPack ? x.categorie !== "packs" : true);
  }).slice(0, 4);
  document.querySelector("[data-routine]").innerHTML = autres.map(function (x) { return carteProduit(x); }).join("");
  document.querySelector("[data-routine-zone]").hidden = false;
})();
