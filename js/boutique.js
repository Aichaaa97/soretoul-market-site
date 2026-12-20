/* =====================================================================
   SORETOUL MARKET — Page Boutique (boutique.html)
   ---------------------------------------------------------------------
   Tous les produits, avec :
   - une recherche (aussi depuis la loupe de l'en-tête : ?q=hydro)
   - des filtres par catégorie (?cat=packs, hygiene, bien-etre)
   - un tri par prix
   Les packs prennent toute la largeur pour bien voir ce qu'il y a dedans.
   ===================================================================== */
(function () {
  "use strict";
  const params = new URLSearchParams(location.search);
  const etat = { q: params.get("q") || "", cat: params.get("cat") || "", tri: "" };

  const zone = document.querySelector("[data-boutique]");
  const vide = document.querySelector("[data-boutique-vide]");
  const nombre = document.querySelector("[data-nombre]");
  const champ = document.querySelector("[data-boutique-recherche] input");
  const filtres = document.querySelector("[data-filtres]");
  const tri = document.querySelector("[data-tri]");

  // Retire les accents : « sterilisateur » trouve « Stérilisateur »
  function simplifier(t) { return (t || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase(); }

  filtres.innerHTML = [{ id: "", nom: "Tout" }].concat(CATEGORIES).map(function (c) {
    return '<button type="button" data-cat="' + c.id + '">' + (c.icone ? icone(c.icone) : "") + echapper(c.nom) + "</button>";
  }).join("");
  champ.value = etat.q;

  // Vrai si chaque mot cherché est dans le texte (sans accents ni majuscules) :
  // « brosse a dents » trouve « Brosse à dents électrique »
  function correspond(texte, mots) {
    const t = simplifier(texte);
    return mots.every(function (m) { return t.includes(m); });
  }
  function trier(liste) {
    if (etat.tri === "prix-bas") return liste.slice().sort(function (a, b) { return a.prix - b.prix; });
    if (etat.tri === "prix-haut") return liste.slice().sort(function (a, b) { return b.prix - a.prix; });
    return liste;
  }
  function cartes(liste) {
    return liste.map(function (p) { return carteProduit(p, { pack: p.categorie === "packs" }); }).join("");
  }

  function dessiner() {
    const mots = simplifier(etat.q.trim()).split(/\s+/).filter(Boolean);
    const dansCategorie = CATALOGUE.filter(function (p) { return !etat.cat || p.categorie === etat.cat; });
    // 1) d'abord les produits dont le NOM correspond à la recherche
    // 2) ensuite ceux qui la contiennent ailleurs (surtout les packs qui contiennent le produit)
    let parNom = dansCategorie, packs = [], autres = [];
    if (mots.length) {
      parNom = dansCategorie.filter(function (p) { return correspond(p.nom, mots); });
      const ailleurs = dansCategorie.filter(function (p) {
        return !correspond(p.nom, mots) && correspond([p.nom, p.resume, (p.contenu || []).join(" ")].join(" "), mots);
      });
      packs = ailleurs.filter(function (p) { return p.categorie === "packs"; });
      autres = ailleurs.filter(function (p) { return p.categorie !== "packs"; });
      // Un produit seul correspond par son nom (ex. « hydropulseur ») : il passe en premier
      // et les packs qui portent ce nom (« Pack Duo Hydropulseur… ») vont avec les autres packs
      if (parNom.some(function (p) { return p.categorie !== "packs"; })) {
        packs = parNom.filter(function (p) { return p.categorie === "packs"; }).concat(packs);
        parNom = parNom.filter(function (p) { return p.categorie !== "packs"; });
      }
    }
    const intertitre = function (texte) { return '<h2 class="boutique-intertitre">' + texte + "</h2>"; };

    zone.innerHTML = cartes(trier(parNom)) +
      (packs.length ? intertitre(parNom.length ? "Aussi dans nos packs" : "Dans nos packs") + cartes(trier(packs)) : "") +
      (autres.length ? intertitre("Autres résultats") + cartes(trier(autres)) : "");
    const total = parNom.length + packs.length + autres.length;
    vide.hidden = total > 0;
    nombre.textContent = total + (total > 1 ? " produits" : " produit");
    filtres.querySelectorAll("button").forEach(function (b) {
      b.setAttribute("aria-pressed", b.dataset.cat === etat.cat ? "true" : "false");
    });
    // L'adresse garde la recherche et le filtre (on peut la partager)
    const p = new URLSearchParams();
    if (etat.q) p.set("q", etat.q);
    if (etat.cat) p.set("cat", etat.cat);
    history.replaceState(null, "", location.pathname + (p.toString() ? "?" + p : ""));
  }

  champ.addEventListener("input", function () { etat.q = champ.value; dessiner(); });
  champ.form.addEventListener("submit", function (e) { e.preventDefault(); champ.blur(); });
  filtres.addEventListener("click", function (e) {
    const b = e.target.closest("[data-cat]");
    if (b) { etat.cat = b.dataset.cat; dessiner(); }
  });
  tri.addEventListener("change", function () { etat.tri = tri.value; dessiner(); });

  dessiner();
})();
