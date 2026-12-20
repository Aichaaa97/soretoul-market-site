/* =====================================================================
   SORETOUL MARKET — Recherche par photo (chargé seulement quand on
   touche l'appareil photo dans la barre de recherche)
   ---------------------------------------------------------------------
   Un petit programme de reconnaissance d'images (MobileNet, de Google)
   tourne DANS le téléphone de la cliente : sa photo n'est envoyée
   nulle part. Il compare sa photo aux photos des produits du site et
   renvoie seulement ceux qui ressemblent BEAUCOUP. Sinon : « aucun
   produit ne ressemble », et la cliente peut nous envoyer la photo.
   Il reconnaît bien NOS photos (capture TikTok, statut, site) ; une
   autre marque du même genre de produit n'est souvent pas reconnue.
   - Première fois : environ 5,5 Mo à télécharger, ensuite c'est gardé.
   - Les « empreintes » des photos des produits sont gardées dans le
     téléphone : la 2e recherche est beaucoup plus rapide.
   - Un nouveau produit est pris en compte tout seul (rien à faire).
   ===================================================================== */
(function () {
  "use strict";
  const LIBS = [
    "https://cdn.jsdelivr.net/npm/@tensorflow/tfjs@4.22.0/dist/tf.min.js",
    "https://cdn.jsdelivr.net/npm/@tensorflow-models/mobilenet@2.1.1/dist/mobilenet.min.js"
  ];
  const CLE = "soretoul_empreintes_v1";
  /* Note de ressemblance de 0 à 1. On n'affiche un produit que s'il
     ressemble BEAUCOUP à la photo. Tests (déc. 2026) :
     - captures d'écran TikTok / statut / site de nos produits : 0,77 à 0,91
     - objets sans rapport (tasse, coupe-ongles, chaussure, téléphone…) : 0,74 au plus
     Si des objets sans rapport sortent encore, monte SEUIL un peu (ex. 0.78).
     Si de vraies photos de nos produits ne sortent pas, baisse-le un peu (ex. 0.72). */
  const SEUIL = 0.75;
  const ECART = 0.04;   // on montre aussi les produits presque aussi ressemblants que le 1er
  let modele = null;

  function chargerScript(src) {
    return new Promise(function (ok, ko) {
      const s = document.createElement("script");
      s.src = src; s.async = true; s.crossOrigin = "anonymous";
      s.onload = ok; s.onerror = function () { ko(new Error("Chargement impossible")); };
      document.head.appendChild(s);
    });
  }

  function chargerModele() {
    if (!modele) {
      modele = LIBS.reduce(function (p, src) { return p.then(function () { return chargerScript(src); }); }, Promise.resolve())
        .then(function () { return window.mobilenet.load({ version: 1, alpha: 0.5 }); })
        .catch(function (e) { modele = null; throw e; });
    }
    return modele;
  }

  function image(src) {
    return new Promise(function (ok, ko) {
      const i = new Image();
      i.crossOrigin = "anonymous";
      i.onload = function () { ok(i); };
      i.onerror = function () { ko(new Error("Image illisible")); };
      i.src = src;
    });
  }

  // Empreinte d'une image : une liste de nombres qui résume ce qu'on y voit
  function empreinte(m, el) {
    return window.tf.tidy(function () {
      const v = m.infer(el, true).flatten();
      return v.div(v.norm()).arraySync();
    });
  }

  function ressemblance(a, b) {
    let s = 0;
    for (let k = 0; k < a.length; k++) s += a[k] * b[k];
    return s;
  }

  function lireMemoire() {
    try { return JSON.parse(localStorage.getItem(CLE)) || {}; } catch (e) { return {}; }
  }
  function ecrireMemoire(m) {
    try { localStorage.setItem(CLE, JSON.stringify(m)); } catch (e) { /* mémoire pleine : tant pis */ }
  }

  /* photo : un fichier image (choisi par la cliente)
     produits : la liste du catalogue
     Renvoie [{ produit, note }] du plus ressemblant au moins ressemblant (3 au plus). */
  window.chercherParPhoto = async function (photo, produits) {
    const m = await chargerModele();
    const url = URL.createObjectURL(photo);
    let vPhoto;
    try { vPhoto = empreinte(m, await image(url)); } finally { URL.revokeObjectURL(url); }

    const memoire = lireMemoire();
    const garder = {};
    const notes = [];
    for (const p of produits) {
      if (!p.image) continue;
      let v = memoire[p.image];
      if (!v) {
        try {
          v = empreinte(m, await image(p.image)).map(function (x) { return Math.round(x * 1000) / 1000; });
        } catch (e) { continue; }   // photo du produit introuvable : on passe
      }
      garder[p.image] = v;
      notes.push({ produit: p, note: ressemblance(vPhoto, v) });
    }
    ecrireMemoire(garder);   // seulement les photos actuelles (les anciennes sont oubliées)

    notes.sort(function (a, b) { return b.note - a.note; });
    if (!notes.length || notes[0].note < SEUIL) return [];
    const meilleure = notes[0].note;
    return notes.filter(function (n) { return n.note >= SEUIL && n.note >= meilleure - ECART; }).slice(0, 3);
  };
})();
