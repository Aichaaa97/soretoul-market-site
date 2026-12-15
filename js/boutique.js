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

  function dessiner() {
    const q = simplifier(etat.q.trim());
    let liste = CATALOGUE.filter(function (p) {
      if (etat.cat && p.categorie !== etat.cat) return false;
      if (!q) return true;
      return simplifier([p.nom, p.resume, (p.contenu || []).join(" ")].join(" ")).includes(q);
    });
    if (etat.tri === "prix-bas") liste = liste.slice().sort(function (a, b) { return a.prix - b.prix; });
    if (etat.tri === "prix-haut") liste = liste.slice().sort(function (a, b) { return b.prix - a.prix; });

    zone.innerHTML = liste.map(function (p) { return carteProduit(p, { pack: p.categorie === "packs" }); }).join("");
    vide.hidden = liste.length > 0;
    nombre.textContent = liste.length + (liste.length > 1 ? " produits" : " produit");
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
