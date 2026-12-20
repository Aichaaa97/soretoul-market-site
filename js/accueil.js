/* =====================================================================
   SORETOUL MARKET — Page d'accueil
   ===================================================================== */

(function () {
  "use strict";
  const moinsDanimations = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  /* Bande des promesses : sur iPhone, la pause « doigt posé » (CSS :active)
     ne marche que si la page écoute le toucher. L'animation reste en CSS. */
  const bandePromesses = document.querySelector(".promesses");
  if (bandePromesses) bandePromesses.addEventListener("touchstart", function () {}, { passive: true });

  /* ---------- Carrousel du haut : fondu enchaîné toutes les 3,5 s ---------- */
  const carrousel = document.querySelector("[data-carrousel]");
  if (carrousel) {
    const diapos = carrousel.querySelectorAll(".diapo");
    const points = carrousel.querySelectorAll(".points button");
    const badgeHaut = carrousel.querySelector(".verre-haut");
    const badgeBas = carrousel.querySelector(".verre-bas");
    let actuelle = 0;
    let minuteur = null;

    // Met à jour les 2 badges « verre » selon le visuel affiché
    function majBadges(img) {
      [badgeHaut, badgeBas].forEach(function (b) { b.classList.remove("montre"); });
      setTimeout(function () {
        badgeHaut.innerHTML = icone(img.dataset.iconeHaut || "coche") + echapper(img.dataset.haut || "");
        badgeBas.innerHTML = icone(img.dataset.iconeBas || "cadeau") + echapper(img.dataset.bas || "");
        [badgeHaut, badgeBas].forEach(function (b) { b.classList.add("montre"); });
      }, moinsDanimations ? 0 : 250);
    }

    function montrer(n) {
      actuelle = (n + diapos.length) % diapos.length;
      diapos.forEach(function (d, i) { d.classList.toggle("active", i === actuelle); });
      points.forEach(function (p, i) { p.setAttribute("aria-selected", i === actuelle ? "true" : "false"); });
      majBadges(diapos[actuelle]);
    }

    function demarrer() {
      if (moinsDanimations) return;
      clearInterval(minuteur);
      minuteur = setInterval(function () { montrer(actuelle + 1); }, 3500);
    }

    // Clic sur un point : on change de produit et on relance le minuteur
    points.forEach(function (p, i) {
      p.addEventListener("click", function () { montrer(i); demarrer(); });
    });
    // Pause quand la souris est dessus (ordinateur) ou quand l'onglet est caché
    carrousel.addEventListener("mouseenter", function () { clearInterval(minuteur); });
    carrousel.addEventListener("mouseleave", demarrer);
    document.addEventListener("visibilitychange", function () { document.hidden ? clearInterval(minuteur) : demarrer(); });
    // Glisser du doigt à gauche / à droite sur téléphone
    let departX = null;
    carrousel.addEventListener("touchstart", function (e) { departX = e.touches[0].clientX; }, { passive: true });
    carrousel.addEventListener("touchend", function (e) {
      if (departX === null) return;
      const ecart = e.changedTouches[0].clientX - departX;
      if (Math.abs(ecart) > 40) { montrer(actuelle + (ecart < 0 ? 1 : -1)); demarrer(); }
      departX = null;
    });

    montrer(0);
    demarrer();
  }

  /* ---------- Packs : grandes cartes qui défilent au doigt ---------- */
  const zonePacks = document.querySelector('[data-liste="packs"]');
  zonePacks.innerHTML = CATALOGUE
    .filter(function (p) { return p.categorie === "packs"; })
    .map(function (p) { return carteProduit(p, { pack: true }); }).join("");

  /* ---------- Tableau « Quel pack choisir ? » : ✓ pour ce que chaque pack contient ---------- */
  const tableau = document.querySelector("[data-comparer]");
  if (tableau) {
    const packs = CATALOGUE.filter(function (p) { return p.categorie === "packs" && p.pieces; });
    const LIGNES = [
      ["hydropulseur", "Hydropulseur + embouts"],
      ["brosse-electrique", "Brosse électrique + têtes"],
      ["gratte-langue", "Gratte-langue 3 en 1"],
      ["sterilisateur", "Stérilisateur"],
      ["sticks", "3 sticks offerts"]
    ];
    const coche = '<span class="oui" aria-label="Inclus">' + icone("coche") + "</span>";
    const non = '<span class="non" aria-label="Non inclus">—</span>';
    tableau.innerHTML =
      "<thead><tr><th scope=\"col\"><span class=\"visuellement-cache\">Contenu</span></th>" +
        packs.map(function (p) {
          return '<th scope="col" class="teinte-' + p.teinte + '"><a href="produit?p=' + p.slug + '">' + echapper(p.court) + "</a></th>";
        }).join("") + "</tr></thead><tbody>" +
      LIGNES.map(function (l) {
        return '<tr><th scope="row">' + l[1] + "</th>" + packs.map(function (p) {
          return "<td>" + (p.pieces.indexOf(l[0]) >= 0 ? coche : non) + "</td>";
        }).join("") + "</tr>";
      }).join("") +
      '<tr class="rang-prix"><th scope="row">Prix</th>' + packs.map(function (p) {
        return '<td class="teinte-' + p.teinte + '">' + formaterPrix(p.prix) + "</td>";
      }).join("") + "</tr></tbody>";
  }

  /* ---------- Produits seuls : grille de 2 colonnes sur téléphone ---------- */
  const zoneProduits = document.querySelector('[data-liste="produits"]');
  zoneProduits.innerHTML = CATALOGUE
    .filter(function (p) { return p.categorie !== "packs"; })
    .map(function (p) { return carteProduit(p); }).join("");

  /* ---------- Apparition douce des sections au défilement ---------- */
  if ("IntersectionObserver" in window && !moinsDanimations) {
    const obs = new IntersectionObserver(function (entrees) {
      entrees.forEach(function (en) {
        if (en.isIntersecting) { en.target.classList.add("visible"); obs.unobserve(en.target); }
      });
    }, { rootMargin: "0px 0px -40px 0px" });
    document.querySelectorAll(".section").forEach(function (el) { el.classList.add("apparait"); obs.observe(el); });
  }
})();
