/* =====================================================================
   SORETOUL MARKET — En-tête, menu, panier et pied de page communs
   ---------------------------------------------------------------------
   Écrits UNE seule fois ici et ajoutés automatiquement sur chaque page.
   Pour ajouter un lien au menu : modifier PAGES_MENU.
   Dans chaque page HTML : <body data-page="accueil"> indique la page
   active (soulignée dans le menu).
   ===================================================================== */

const PAGES_MENU = [
  { id: "accueil", nom: "Accueil", lien: "./" },
  { id: "boutique", nom: "Boutique", lien: "boutique" },
  { id: "guides", nom: "Utilisation", lien: "guides" },
  { id: "a-propos", nom: "À propos", lien: "a-propos" },
  { id: "contact", nom: "Contact", lien: "contact" }
];

(function () {
  "use strict";
  const pageActive = document.body.dataset.page || "";
  const liens = PAGES_MENU.map(function (p) {
    return '<a href="' + p.lien + '"' + (p.id === pageActive ? ' aria-current="page"' : "") + ">" + p.nom + "</a>";
  }).join("");

  /* ---------- En-tête : logo | menu | compte + panier ---------- */
  const entete = `
  <header class="entete">
    <div class="conteneur entete-ligne">
      <a class="marque" href="./" aria-label="SORETOUL MARKET, accueil">
        <img src="images/logo-icone.png" alt="" width="52" height="44">
        <span>SORETOUL<small>MARKET</small></span>
      </a>
      <nav class="menu-principal" aria-label="Menu principal">${liens}</nav>
      <div class="actions-entete">
        <button class="action bouton-recherche" type="button" aria-label="Rechercher un produit" aria-expanded="false" aria-controls="barre-recherche">${icone("recherche")}</button>
        <a class="action action-favoris" href="favoris" aria-label="Mes favoris">${icone("coeur")}<b class="pastille" data-compteur-favoris hidden>0</b></a>
        <a class="action" href="compte" aria-label="Mon compte">${icone("compte")}</a>
        <a class="action bouton-panier" href="panier" data-ouvrir-panier aria-label="Voir mon panier">
          ${icone("panier")}<b class="pastille" data-compteur-panier hidden>0</b>
        </a>
        <button class="action bouton-menu" type="button" aria-label="Ouvrir le menu" aria-expanded="false" aria-controls="menu-mobile">${icone("menu")}</button>
      </div>
    </div>
    <!-- Barre de recherche : s'ouvre sous l'en-tête quand on touche la loupe -->
    <div class="barre-recherche" id="barre-recherche" hidden>
      <form class="conteneur recherche" action="boutique" role="search">
        ${icone("recherche")}
        <input type="search" name="q" placeholder="Rechercher un produit (hydropulseur, masseur…)" aria-label="Rechercher un produit" autocomplete="off">
        <label class="recherche-photo" title="Chercher avec une photo">${icone("photo")}<span class="visuellement-cache">Chercher avec une photo</span><input type="file" accept="image/*" data-photo-recherche hidden></label>
        <button class="btn btn-principal" type="submit">Rechercher</button>
      </form>
      <ul class="conteneur suggestions" aria-label="Suggestions"></ul>
      <!-- Recherche par photo : la photo reste sur le téléphone (js/recherche-photo.js) -->
      <div class="conteneur photo-recherche" data-photo-panneau hidden>
        <div class="photo-tete">
          <img alt="Votre photo" data-photo-apercu>
          <div>
            <p class="photo-etat" data-photo-etat aria-live="polite"></p>
            <button class="photo-fermer" type="button" data-photo-annuler>${icone("fermer")}Fermer</button>
          </div>
        </div>
        <ul class="suggestions photo-resultats" data-photo-resultats></ul>
        <div class="photo-secours" data-photo-secours hidden>
          <p>Vous ne trouvez pas ? Envoyez-nous la photo, on vous répond vite.</p>
          <button class="btn btn-whatsapp" type="button" data-photo-envoyer>${icone("whatsapp")}Envoyer la photo sur WhatsApp</button>
          <p class="photo-aide" data-photo-aide hidden>Dans WhatsApp, touchez le trombone 📎 puis choisissez votre photo.</p>
          <p class="photo-aide">Notre numéro n'est pas dans vos contacts ? <a data-lien="whatsapp" data-message="Bonjour SORETOUL MARKET, avez-vous ce produit ? Je vous envoie la photo." target="_blank" rel="noopener">Ouvrez notre discussion</a>, puis joignez la photo avec le trombone 📎.</p>
        </div>
      </div>
    </div>
  </header>

  <!-- Menu mobile plein écran -->
  <div class="menu-mobile" id="menu-mobile" aria-hidden="true">
    <nav aria-label="Menu mobile">${liens}<a href="favoris">Mes favoris <b class="compte-favoris" data-compteur-favoris hidden>0</b></a><a href="compte">Mon compte</a></nav>
    <a class="menu-mobile-appel" data-lien="telephone">${icone("telephone")}<span data-texte="telephone"></span></a>
  </div>
  <div class="voile" data-fermer-panier></div>`;

  /* ---------- Tiroir panier ---------- */
  const tiroir = `
  <aside class="tiroir" id="tiroir-panier" aria-hidden="true" aria-labelledby="titre-panier" role="dialog">
    <div class="tiroir-tete">
      <h2 id="titre-panier">Mon panier</h2>
      <button class="bouton-icone tiroir-fermer" type="button" data-fermer-panier aria-label="Fermer le panier">${icone("fermer")}</button>
    </div>
    <div class="tiroir-corps">
      <div id="panier-vide" class="panier-vide">
        ${icone("panier")}<p>Votre panier est vide.</p>
        <div id="panier-envoye" class="panier-envoye" hidden>
          <p>${icone("coche")}<span><b>Votre commande a été préparée dans WhatsApp.</b> Vous ne l'avez pas encore envoyée&nbsp;? Vous pouvez remettre votre panier.</span></p>
          <button class="btn btn-contour" type="button" data-remettre-panier>Remettre mon panier</button>
        </div>
        <a class="btn btn-principal" href="boutique">Voir les produits</a>
      </div>
      <ul id="panier-liste" class="panier-liste"></ul>
      <!-- Suggestion de pack (js/panier.js) : « Remplacez par le pack et économisez… » -->
      <div id="panier-suggestion" class="panier-suggestion" hidden></div>
      <form id="form-commande" class="form-commande" novalidate>
        <div id="panier-commande">
          <h3>Vos informations de livraison</h3>
          <p class="legende-obligatoire"><span class="obligatoire" aria-hidden="true">*</span> Champ obligatoire</p>
          <div class="champs-duo">
            <label>Prénom<span class="obligatoire" aria-hidden="true">*</span><input name="prenom" required autocomplete="given-name"></label>
            <label>Nom<span class="obligatoire" aria-hidden="true">*</span><input name="nom" required autocomplete="family-name"></label>
          </div>
          <label>Téléphone<span class="obligatoire" aria-hidden="true">*</span><input name="telephone" type="tel" inputmode="tel" required autocomplete="tel" placeholder="77 123 45 67"></label>
          <label>E-mail (facultatif)<input name="email" type="email" inputmode="email" autocomplete="email" placeholder="ex : awa@gmail.com"></label>
          <label class="case-promos"><input type="checkbox" name="promos">Je veux recevoir les promos et nouveautés de SORETOUL MARKET</label>
          <label>Adresse de livraison<span class="obligatoire" aria-hidden="true">*</span><input name="adresse" required autocomplete="street-address" placeholder="Quartier, rue, point de repère"></label>
          <div class="champ-localisation">
            <label for="cmd-localisation">Ma localisation (facultatif)</label>
            <button class="btn btn-contour btn-position" type="button" data-ma-position>${icone("lieu")}Utiliser ma position</button>
            <input id="cmd-localisation" name="localisation" type="text" inputmode="url" maxlength="600" autocomplete="off" placeholder="ou collez ici votre lien Google Maps">
            <p class="aide-localisation" data-aide-localisation>Le livreur vous trouvera plus vite.</p>
          </div>
          <label>Zone de livraison<span class="obligatoire" aria-hidden="true">*</span><select id="cmd-zone" name="zone" required></select></label>
          <fieldset class="paiements">
            <legend>Paiement<span class="obligatoire" aria-hidden="true">*</span></legend>
            <label><input type="radio" name="paiement" value="Paiement à la livraison" checked>À la livraison</label>
            <label><input type="radio" name="paiement" value="Wave">Wave</label>
            <label><input type="radio" name="paiement" value="Orange Money">Orange Money</label>
          </fieldset>
          <p id="note-regions" class="note" hidden>${icone("info")}Pour les régions, on amène votre colis jusqu'à la voiture qui part dans votre ville : vous payez avant qu'on le remette au chauffeur. Les frais de transport vous seront confirmés sur WhatsApp.</p>
          <label>Note (facultatif)<input name="note" placeholder="Ex : livrer après 18h"></label>
          <dl class="totaux">
            <div><dt>Articles</dt><dd id="total-articles">0 F</dd></div>
            <div><dt>Livraison</dt><dd id="total-livraison">—</dd></div>
            <div class="total"><dt>Total</dt><dd id="total-general">0 F</dd></div>
          </dl>
          <!-- Notifications de la commande (montrée seulement si ce téléphone peut les recevoir : js/panier.js) -->
          <label class="case-promos case-notifs" data-case-notifs hidden><input type="checkbox" name="notifs" checked><span>${icone("cloche")}<b>Me prévenir sur ce téléphone</b> : commande reçue, en route, livrée</span></label>
          <!-- « Vous avez déjà commandé la même chose » (js/panier.js) -->
          <div class="doublon-commande" data-doublon role="alert" hidden></div>
          <p id="erreur-commande" class="erreur-form" role="alert" hidden></p>
          <button class="btn btn-whatsapp btn-large" type="submit">${icone("whatsapp")}Commander sur WhatsApp</button>
          <p class="aide-commande">Votre message sera prêt dans WhatsApp, vous n'avez plus qu'à l'envoyer.</p>
        </div>
      </form>
    </div>
  </aside>`;

  /* ---------- Pied de page ---------- */
  const pied = `
  <footer class="pied">
    <div class="conteneur pied-grille">
      <div>
        <a class="marque marque-blanche" href="./"><img src="images/logo-icone-blanc.png" alt="" width="52" height="44"><span>SORETOUL<small>MARKET</small></span></a>
        <p class="pied-texte">L'hygiène dentaire moderne, livrée chez vous partout au Sénégal.</p>
        <div class="reseaux">
          <a data-lien="tiktok" target="_blank" rel="noopener" aria-label="TikTok">${icone("tiktok")}</a>
          <a data-lien="instagram" target="_blank" rel="noopener" aria-label="Instagram">${icone("instagram")}</a>
          <a data-lien="whatsapp" target="_blank" rel="noopener" aria-label="WhatsApp">${icone("whatsapp")}</a>
          <a data-lien="mail" aria-label="Nous écrire par mail">${icone("mail")}</a>
        </div>
      </div>
      <div><h3>Navigation</h3><ul>${PAGES_MENU.map(function (p) { return '<li><a href="' + p.lien + '">' + p.nom + "</a></li>"; }).join("")}</ul></div>
      <div><h3>Aide</h3><ul>
        <li><a href="suivi">Où en est ma commande ?</a></li>
        <li><a href="contact#echanges">Échanges et retours</a></li>
        <li><a href="contact#livraison">Livraison et paiement</a></li>
        <li><a href="contact#faq">Questions fréquentes</a></li>
        <li><a href="guides">Comment utiliser mon produit</a></li>
        <li><a href="conditions">Conditions et confidentialité</a></li></ul></div>
      <div><h3>Contact</h3><ul class="pied-contact">
        <li>${icone("telephone")}<a data-lien="telephone"><span data-texte="telephone"></span></a></li>
        <li>${icone("mail")}<a data-lien="mail"><span data-texte="email"></span></a></li>
        <li>${icone("lieu")}<span data-texte="adresse"></span></li>
        <li>${icone("horloge")}<span data-texte="horaires"></span></li></ul></div>
    </div>
    <p class="pied-bas">© 2026 SORETOUL MARKET - Tous droits réservés</p>
  </footer>
  <a class="wa-flottant" data-lien="whatsapp" target="_blank" rel="noopener" aria-label="Nous écrire sur WhatsApp">${icone("whatsapp")}</a>`;

  document.body.insertAdjacentHTML("afterbegin", entete);
  document.body.insertAdjacentHTML("beforeend", tiroir + pied);
  remplirInfos();

  /* ---------- Recherche : ouverture + suggestions instantanées ---------- */
  const barre = document.getElementById("barre-recherche");
  const loupe = document.querySelector(".bouton-recherche");
  const champ = barre.querySelector("input");
  const listeSugg = barre.querySelector(".suggestions");
  function ouvrirRecherche(ouvert) {
    barre.hidden = !ouvert;
    loupe.setAttribute("aria-expanded", ouvert ? "true" : "false");
    loupe.innerHTML = icone(ouvert ? "fermer" : "recherche");
    if (ouvert) champ.focus();
  }
  loupe.addEventListener("click", function () { ouvrirRecherche(barre.hidden); });
  // Retire les accents pour que « sterilisateur » trouve « Stérilisateur »
  function simplifier(t) { return t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase(); }
  champ.addEventListener("input", function () {
    const q = simplifier(champ.value.trim());
    if (q.length < 2 || typeof CATALOGUE === "undefined") { listeSugg.innerHTML = ""; return; }
    const trouves = CATALOGUE.filter(function (p) { return simplifier(p.nom + " " + (p.resume || "")).includes(q); }).slice(0, 5);
    listeSugg.innerHTML = trouves.length ? trouves.map(function (p) {
      return '<li><a href="produit?p=' + encodeURIComponent(p.slug) + '"><img src="' + echapper(p.image) + '" alt="" width="44" height="44"><span>' + echapper(p.nom) + "</span><b>" + formaterPrix(p.prix) + "</b></a></li>";
    }).join("") : '<li class="aucun">Aucun produit trouvé.</li>';
  });

  /* ---------- Recherche par photo ----------
     La cliente choisit une photo (appareil photo ou galerie). Le fichier
     js/recherche-photo.js (chargé seulement à ce moment-là) la compare aux
     photos des produits, dans son téléphone : elle n'est envoyée nulle part.
     On affiche les produits qui ressemblent. En dessous, en secours :
     « Envoyer la photo sur WhatsApp » (partage du téléphone, ou notre
     discussion WhatsApp sur ordinateur). */
  const entreePhoto = barre.querySelector("[data-photo-recherche]");
  const panneauPhoto = barre.querySelector("[data-photo-panneau]");
  const apercuPhoto = barre.querySelector("[data-photo-apercu]");
  const etatPhoto = barre.querySelector("[data-photo-etat]");
  const resultatsPhoto = barre.querySelector("[data-photo-resultats]");
  const secoursPhoto = barre.querySelector("[data-photo-secours]");
  const aidePhoto = barre.querySelector("[data-photo-aide]");
  const textePhoto = "Bonjour SORETOUL MARKET, avez-vous ce produit ? Je vous envoie la photo.";
  let fichierPhoto = null;
  let tourPhoto = 0;   // si elle change de photo pendant la recherche, on ignore l'ancienne
  let scriptPhoto = null;
  function chargerRecherchePhoto() {
    if (!scriptPhoto) {
      scriptPhoto = new Promise(function (ok, ko) {
        const s = document.createElement("script");
        s.src = "js/recherche-photo.js";
        s.onload = ok;
        s.onerror = function () { scriptPhoto = null; ko(new Error("Chargement impossible")); };
        document.head.appendChild(s);
      });
    }
    return scriptPhoto;
  }
  function fermerPhoto() {
    tourPhoto++;
    if (apercuPhoto.src) URL.revokeObjectURL(apercuPhoto.src);
    apercuPhoto.removeAttribute("src");
    fichierPhoto = null;
    entreePhoto.value = "";
    resultatsPhoto.innerHTML = "";
    panneauPhoto.hidden = true;
  }
  entreePhoto.addEventListener("change", async function () {
    const f = entreePhoto.files && entreePhoto.files[0];
    if (!f || !/^image\//.test(f.type)) return;
    const tour = ++tourPhoto;
    if (apercuPhoto.src) URL.revokeObjectURL(apercuPhoto.src);
    fichierPhoto = f;
    apercuPhoto.src = URL.createObjectURL(f);
    listeSugg.innerHTML = "";
    resultatsPhoto.innerHTML = "";
    secoursPhoto.hidden = true;
    aidePhoto.hidden = true;
    etatPhoto.classList.add("en-cours");
    etatPhoto.innerHTML = "<b>Recherche en cours…</b><small>La première fois, cela peut prendre quelques secondes.</small>";
    panneauPhoto.hidden = false;
    let trouves = null;
    try {
      await chargerRecherchePhoto();
      const produits = (typeof CATALOGUE !== "undefined" ? CATALOGUE : []).filter(function (p) { return p.image && p.prix; });
      trouves = await window.chercherParPhoto(f, produits);
    } catch (e) { trouves = null; }
    if (tour !== tourPhoto) return;   // une autre photo a été choisie entre-temps
    etatPhoto.classList.remove("en-cours");
    if (trouves === null) {
      etatPhoto.innerHTML = "<b>La recherche n'a pas marché</b><small>Vérifiez votre connexion, ou envoyez-nous la photo.</small>";
    } else if (!trouves.length) {
      etatPhoto.innerHTML = "<b>Aucun produit ne ressemble à votre photo</b><small>Envoyez-la-nous : on vous dit si on peut l'avoir.</small>";
    } else {
      etatPhoto.innerHTML = "<b>" + (trouves.length > 1 ? "Produits qui ressemblent" : "Produit qui ressemble") + " à votre photo</b>";
      resultatsPhoto.innerHTML = trouves.map(function (t) {
        const p = t.produit;
        return '<li><a href="produit?p=' + encodeURIComponent(p.slug) + '"><img src="' + echapper(p.image) + '" alt="" width="44" height="44"><span>' + echapper(p.nom) + "</span><b>" + formaterPrix(p.prix) + "</b></a></li>";
      }).join("");
    }
    secoursPhoto.hidden = false;
  });
  barre.querySelector("[data-photo-annuler]").addEventListener("click", fermerPhoto);
  barre.querySelector("[data-photo-envoyer]").addEventListener("click", async function () {
    if (!fichierPhoto) return;
    if (navigator.canShare && navigator.canShare({ files: [fichierPhoto] })) {
      try {
        await navigator.share({ files: [fichierPhoto], text: textePhoto });
        return;
      } catch (e) {
        if (e && e.name === "AbortError") return;   // elle a fermé le partage
      }
    }
    window.open(lienWhatsApp(textePhoto), "_blank", "noopener");
    aidePhoto.hidden = false;
  });

  /* ---------- Menu burger ---------- */
  const menu = document.getElementById("menu-mobile");
  const bouton = document.querySelector(".bouton-menu");
  function basculer(ouvert) {
    document.body.classList.toggle("menu-ouvert", ouvert);
    menu.setAttribute("aria-hidden", ouvert ? "false" : "true");
    bouton.setAttribute("aria-expanded", ouvert ? "true" : "false");
    bouton.innerHTML = icone(ouvert ? "fermer" : "menu");
  }
  bouton.addEventListener("click", function () { basculer(!document.body.classList.contains("menu-ouvert")); });
  menu.addEventListener("click", function (e) { if (e.target.closest("a")) basculer(false); });
  document.addEventListener("keydown", function (e) { if (e.key === "Escape") { basculer(false); ouvrirRecherche(false); } });
})();

/* ---------- Lien vers une question de la FAQ (ex. contact#echanges) : on l'ouvre ---------- */
(function () {
  function ouvrir() {
    const id = decodeURIComponent(location.hash.slice(1));
    const el = id && document.getElementById(id);
    if (!el) return;
    if (el.tagName === "DETAILS") el.open = true;
    el.scrollIntoView({ block: "start" });
  }
  window.addEventListener("hashchange", ouvrir);
  if (location.hash) window.addEventListener("load", ouvrir);
})();

/* ---------- Compteur de visites (Cloudflare Web Analytics) ----------
   Seulement si le jeton est rempli dans js/config.js, et seulement sur le
   vrai site (pas en test sur l'ordinateur). Aucun cookie. */
(function () {
  if (typeof CLOUDFLARE_ANALYTICS_JETON === "undefined" || !CLOUDFLARE_ANALYTICS_JETON) return;
  if (!/^https:$/.test(location.protocol) || /^(localhost|127\.)/.test(location.hostname)) return;
  const s = document.createElement("script");
  s.defer = true;
  s.src = "https://static.cloudflareinsights.com/beacon.min.js";
  s.setAttribute("data-cf-beacon", JSON.stringify({ token: CLOUDFLARE_ANALYTICS_JETON }));
  document.head.appendChild(s);
})();

/* ---------- Compteur de visites de l'Admin (base Supabase) ----------
   Une ligne par page ouverte : un code au hasard gardé sur le téléphone
   (pour compter les personnes), la page, le produit regardé, et d'où vient
   le visiteur. Aucun nom, aucun numéro. Pas compté : le téléphone qui a
   ouvert l'Admin ou l'Espace livreur, et les tests sur l'ordinateur. */
(function () {
  if (typeof Base === "undefined" || !Base.active) return;
  if (!/^https:$/.test(location.protocol) || /^(localhost|127\.)/.test(location.hostname)) return;
  try {
    if (localStorage.getItem("soretoul_pas_compter")) return;
    let visiteur = localStorage.getItem("soretoul_visiteur");
    if (!visiteur || !/^[a-z0-9]{8,40}$/.test(visiteur)) {
      visiteur = (Math.random().toString(36).slice(2) + Date.now().toString(36)).slice(0, 20);
      localStorage.setItem("soretoul_visiteur", visiteur);
    }
    // D'où vient-il ? Retenu pour toute la visite (les pages suivantes viennent du site lui-même)
    let source = sessionStorage.getItem("soretoul_source");
    if (!source) {
      const utm = new URLSearchParams(location.search).get("utm_source") || "";
      let hote = "";
      try { hote = document.referrer ? new URL(document.referrer).hostname : ""; } catch (e) { hote = ""; }
      if (hote === location.hostname) hote = "";
      const t = (utm + " " + hote).toLowerCase();
      source = /google/.test(t) ? "Google" : /instagram/.test(t) ? "Instagram" : /facebook|fb\.|^fb/.test(t) ? "Facebook"
        : /tiktok/.test(t) ? "TikTok" : /whatsapp|wa\.me/.test(t) ? "WhatsApp" : /youtube|youtu\.be/.test(t) ? "YouTube"
        : /snapchat/.test(t) ? "Snapchat" : /bing/.test(t) ? "Bing"
        : (utm || hote.replace(/^www\./, "")).slice(0, 30) || "Direct / WhatsApp";
      sessionStorage.setItem("soretoul_source", source);
    }
    const page = document.querySelector(".page-introuvable") ? "404"
      : (location.pathname.split("/").pop() || "accueil").replace(/\.html$/, "").replace(/^index$/, "accueil");
    const produit = page === "produit" ? new URLSearchParams(location.search).get("p") : null;
    fetch(SUPABASE_URL + "/rest/v1/rpc/noter_visite", {
      method: "POST",
      keepalive: true,
      headers: {
        apikey: SUPABASE_CLE_ANON,
        Authorization: "Bearer " + (Base.jetonClient() || SUPABASE_CLE_ANON),
        "Content-Type": "application/json"
      },
      body: JSON.stringify({ p_visiteur: visiteur, p_page: page, p_produit: produit, p_source: source })
    }).catch(function () { /* pas grave */ });
  } catch (e) { /* navigation privée : pas grave */ }
})();

/* ---------- Appli sur l'écran d'accueil (voir sw.js) ---------- */
if ("serviceWorker" in navigator && location.protocol === "https:") {
  window.addEventListener("load", function () { navigator.serviceWorker.register("sw.js").catch(function () { /* pas grave */ }); });
}
