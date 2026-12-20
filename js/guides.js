/* =====================================================================
   SORETOUL MARKET — Page « Utilisation » (guides.html)
   ---------------------------------------------------------------------
   Construit la page à partir de js/guides-data.js :
   - en haut, les petites pastilles des produits (on touche → on y va)
   - pour chaque produit : la vidéo dans un téléphone + les étapes
   C'est cette page que le QR code de la carte de remerciement ouvre.
   ===================================================================== */
(function () {
  "use strict";
  const zone = document.querySelector("[data-guides]");
  const choix = document.querySelector("[data-guides-choix]");

  /* Vidéo : fichier MP4, identifiant YouTube, ou « bientôt disponible » */
  function ecranVideo(g, image) {
    const v = (g.video || "").trim();
    if (/\.(mp4|webm|mov)$/i.test(v)) {
      return '<video src="' + echapper(v) + '" poster="' + echapper(image) + '" controls playsinline preload="none"></video>';
    }
    if (/^[\w-]{11}$/.test(v)) {
      // On n'affiche YouTube qu'au toucher : la page reste légère
      return '<button class="video-lancer" type="button" data-youtube="' + v + '" aria-label="Lire la vidéo : ' + echapper(g.nom) + '">' +
        '<img src="' + echapper(image) + '" alt="" loading="lazy"><span class="lecture">' + icone("lecture") + "</span></button>";
    }
    return '<img src="' + echapper(image) + '" alt="" loading="lazy"><span class="video-bientot">' + icone("lecture") + "Vidéo bientôt disponible</span>";
  }

  zone.innerHTML = GUIDES.map(function (g, i) {
    const p = trouverProduit(g.slug) || {};
    const image = p.image || "images/logo.png";
    const achetable = !!p.prix;
    return '<article class="guide" id="' + g.slug + '" aria-labelledby="titre-' + g.slug + '">' +
      '<div class="guide-video"><div class="telephone-maquette fixe"><div class="telephone-ecran">' + ecranVideo(g, image) + "</div></div></div>" +
      '<div class="guide-texte">' +
        '<p class="guide-num">Produit ' + (i + 1) + " sur " + GUIDES.length + "</p>" +
        '<h2 id="titre-' + g.slug + '">' + echapper(g.nom) + "</h2>" +
        '<p class="guide-intro">' + echapper(g.intro) + "</p>" +
        '<ol class="etapes">' + g.etapes.map(function (e) { return "<li>" + echapper(e) + "</li>"; }).join("") + "</ol>" +
        (g.astuce ? '<p class="encadre encadre-astuce">' + icone("eclat") + "<span><b>Astuce :</b> " + echapper(g.astuce) + "</span></p>" : "") +
        (g.attention ? '<p class="encadre encadre-attention">' + icone("info") + "<span><b>Attention :</b> " + echapper(g.attention) + "</span></p>" : "") +
        (achetable
          ? '<a class="lien-guide" href="produit?p=' + encodeURIComponent(g.slug) + '">Voir le produit · ' + formaterPrix(p.prix) + icone("fleche") + "</a>"
          : '<a class="lien-guide" href="./#packs">Offerts dans tous nos packs' + icone("fleche") + "</a>") +
      "</div>" +
    "</article>";
  }).join("");

  /* Pastilles en haut : une par produit */
  choix.innerHTML = GUIDES.map(function (g) {
    const p = trouverProduit(g.slug) || {};
    return '<a href="#' + g.slug + '" data-cible="' + g.slug + '"><img src="' + echapper(p.image || "") + '" alt="" width="32" height="32">' + echapper(g.nom) + "</a>";
  }).join("");

  /* La pastille du produit qu'on regarde devient bleue */
  if ("IntersectionObserver" in window) {
    const obs = new IntersectionObserver(function (entrees) {
      entrees.forEach(function (e) {
        if (!e.isIntersecting) return;
        choix.querySelectorAll("a").forEach(function (a) {
          const actif = a.dataset.cible === e.target.id;
          a.classList.toggle("actif", actif);
          if (actif) a.scrollIntoView({ block: "nearest", inline: "center", behavior: "smooth" });
        });
      });
    }, { rootMargin: "-45% 0px -50% 0px" });
    zone.querySelectorAll(".guide").forEach(function (g) { obs.observe(g); });
  }

  /* YouTube : on remplace l'image par la vidéo au premier toucher */
  zone.addEventListener("click", function (e) {
    const b = e.target.closest("[data-youtube]");
    if (!b) return;
    b.outerHTML = '<iframe src="https://www.youtube-nocookie.com/embed/' + b.dataset.youtube + '?autoplay=1&rel=0&playsinline=1" title="Vidéo" allow="autoplay; encrypted-media; picture-in-picture" allowfullscreen></iframe>';
  });

  /* Une seule vidéo à la fois */
  zone.addEventListener("play", function (e) {
    zone.querySelectorAll("video").forEach(function (v) { if (v !== e.target) v.pause(); });
  }, true);

  /* ---------- Recherche : les guides trouvés montent tout en haut ----------
     Cherche dans le nom, les mots-clés (mots: dans guides-data.js), l'intro
     et les étapes. Le nom compte plus que le reste pour le classement. */
  const formRech = document.querySelector("[data-guides-recherche]");
  const resultat = document.querySelector("[data-guides-resultat]");
  if (formRech) {
    const champRech = formRech.q;
    const articles = Array.prototype.slice.call(zone.querySelectorAll(".guide"));
    const pastilles = Array.prototype.slice.call(choix.querySelectorAll("a"));
    const aucun = document.createElement("div");
    aucun.className = "guides-aucun";
    aucun.hidden = true;
    zone.appendChild(aucun);
    function simplifier(t) { return (t || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim(); }
    const textes = GUIDES.map(function (g) {
      return {
        nom: simplifier(g.nom + " " + g.slug.replace(/-/g, " ")),
        mots: simplifier(g.mots),
        reste: simplifier(g.intro + " " + g.etapes.join(" ") + " " + (g.astuce || ""))
      };
    });
    function points(t, mot) {
      if ((" " + t.nom).indexOf(" " + mot) >= 0) return 10;   // début d'un mot du nom (« hydro »)
      if (t.nom.indexOf(mot) >= 0) return 6;
      if ((" " + t.mots).indexOf(" " + mot) >= 0) return 4;
      if (mot.length >= 3 && t.reste.indexOf(mot) >= 0) return 1;
      return 0;
    }
    function chercher() {
      const mots = simplifier(champRech.value).split(" ").filter(function (m) { return m.length >= 2; });
      if (!mots.length) {
        articles.forEach(function (a) { a.hidden = false; zone.insertBefore(a, aucun); });
        pastilles.forEach(function (p) { p.hidden = false; });
        choix.parentElement.hidden = false;
        aucun.hidden = true;
        resultat.hidden = true;
        return 0;
      }
      const notes = textes.map(function (t, i) {
        let total = 0;
        mots.forEach(function (m) { total += points(t, m); });
        return { i: i, total: total };
      }).filter(function (n) { return n.total > 0; })
        .sort(function (a, b) { return b.total - a.total || a.i - b.i; });
      const garde = {};
      notes.forEach(function (n) { garde[n.i] = true; zone.insertBefore(articles[n.i], aucun); });
      articles.forEach(function (a, i) { a.hidden = !garde[i]; if (!garde[i]) zone.insertBefore(a, aucun); });
      pastilles.forEach(function (p, i) { p.hidden = !garde[i]; });
      choix.parentElement.hidden = !notes.length;   // bande des pastilles vide : on la cache
      aucun.hidden = notes.length > 0;
      if (!notes.length) {
        aucun.innerHTML = "<p>Aucune explication trouvée pour « " + echapper(champRech.value.trim()) + " ».</p>" +
          '<a class="btn btn-whatsapp" href="' + echapper(lienWhatsApp("Bonjour SORETOUL MARKET, j'ai besoin d'aide pour utiliser : " + champRech.value.trim())) + '" target="_blank" rel="noopener">' + icone("whatsapp") + "Demander sur WhatsApp</a>" +
          '<button class="btn btn-contour" type="button" data-tout-voir>Voir tous les produits</button>';
      }
      resultat.innerHTML = notes.length
        ? notes.length + (notes.length > 1 ? " produits trouvés" : " produit trouvé") + ' · <button type="button" data-tout-voir>Tout afficher</button>'
        : "";
      resultat.hidden = !notes.length;
      return notes.length;
    }
    function toutVoir() { champRech.value = ""; chercher(); champRech.focus(); }
    champRech.addEventListener("input", chercher);
    formRech.addEventListener("submit", function (e) {
      e.preventDefault();
      chercher();
      champRech.blur();   // ferme le clavier du téléphone
      if (!champRech.value.trim()) return;
      const premier = articles.filter(function (a) { return !a.hidden; })[0];
      (premier || aucun).scrollIntoView({ behavior: "smooth" });
    });
    document.addEventListener("click", function (e) { if (e.target.closest("[data-tout-voir]")) toutVoir(); });
  }

  /* Arrivée par un lien guides.html#produit : on va au bon endroit une fois la page construite */
  if (location.hash) {
    const cible = document.getElementById(location.hash.slice(1));
    if (cible) setTimeout(function () { cible.scrollIntoView(); }, 60);
  }
})();
