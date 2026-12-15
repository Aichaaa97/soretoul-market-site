/* =====================================================================
   SORETOUL MARKET — Favoris (le petit cœur sur les photos)
   ---------------------------------------------------------------------
   - Un toucher sur le cœur = ajouté aux favoris (cœur rempli).
     Un 2e toucher = retiré.
   - Les favoris sont gardés dans le navigateur (localStorage), comme le
     panier : ils restent même si on ferme la page. Pas besoin de compte.
   - La page favoris.html affiche la liste.
   ===================================================================== */

const Favoris = (function () {
  "use strict";
  const CLE = "soretoul_favoris_v1";

  function lire() {
    try { return JSON.parse(localStorage.getItem(CLE)) || []; } catch (e) { return []; }
  }
  function est(slug) { return lire().indexOf(slug) !== -1; }

  /* Ajoute ou retire ; renvoie true si le produit vient d'être ajouté */
  function basculer(slug) {
    const liste = lire();
    const i = liste.indexOf(slug);
    if (i === -1) liste.push(slug); else liste.splice(i, 1);
    garder(CLE, JSON.stringify(liste));
    majTout();
    return i === -1;
  }

  /* Met à jour tous les cœurs et les compteurs de la page */
  function majTout() {
    const liste = lire();
    document.querySelectorAll("[data-favori]").forEach(function (b) {
      const actif = liste.indexOf(b.dataset.favori) !== -1;
      b.classList.toggle("actif", actif);
      b.setAttribute("aria-pressed", actif ? "true" : "false");
      b.title = actif ? "Retirer des favoris" : "Ajouter aux favoris";
    });
    document.querySelectorAll("[data-compteur-favoris]").forEach(function (el) {
      el.textContent = liste.length;
      el.hidden = !liste.length;
    });
    document.dispatchEvent(new CustomEvent("favoris:maj"));
  }

  document.addEventListener("click", function (e) {
    const bouton = e.target.closest("[data-favori]");
    if (!bouton) return;
    e.preventDefault();
    const ajoute = basculer(bouton.dataset.favori);
    // petit « pop » du cœur quand on l'ajoute
    bouton.classList.remove("pop");
    void bouton.offsetWidth;
    if (ajoute) bouton.classList.add("pop");
    if (typeof Panier !== "undefined" && Panier.notifier) {
      Panier.notifier(ajoute ? "Ajouté à tes favoris" : "Retiré de tes favoris");
    }
  });

  // Les cartes sont dessinées au chargement : on remet les cœurs à jour juste après
  window.addEventListener("load", majTout);
  document.addEventListener("DOMContentLoaded", function () { setTimeout(majTout, 0); });

  return { lire: lire, est: est, majTout: majTout };
})();

/* Le bouton cœur (cartes produits et page produit) */
function boutonFavori(p) {
  const actif = Favoris.est(p.slug);
  return '<button class="favori' + (actif ? " actif" : "") + '" type="button" data-favori="' + echapper(p.slug) + '"' +
    ' aria-pressed="' + (actif ? "true" : "false") + '" aria-label="Favori : ' + echapper(p.nom) + '"' +
    ' title="' + (actif ? "Retirer des favoris" : "Ajouter aux favoris") + '">' +
    '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M12 20.6 10.8 19.5C6 15.1 3 12.4 3 9a4.4 4.4 0 0 1 4.5-4.5c1.7 0 3.4.8 4.5 2.1a6 6 0 0 1 4.5-2.1A4.4 4.4 0 0 1 21 9c0 3.4-3 6.1-7.8 10.5L12 20.6z"/></svg>' +
  "</button>";
}
