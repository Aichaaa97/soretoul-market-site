/* =====================================================================
   SORETOUL MARKET — Catalogue de secours
   ---------------------------------------------------------------------
   Quand Supabase sera branché, les produits (prix, stock) viendront de
   la base de données. Cette liste sert pour la maquette, et de secours
   si la base ne répond pas : le site s'affiche toujours.
   « separe » = prix normal (barré), affiché à côté du prix promo
   (sert à afficher « au lieu de … » et le pourcentage d'économie).
   Pour les packs :
     teinte   = couleur du pack (nuit, cyan, ardoise, acier) → chaque pack
                a sa couleur pour qu'on les distingue d'un coup d'œil
     accroche = à quoi sert le pack, en une phrase simple
     contenu  = ce qu'il y a dans la boîte (affiché en petites étiquettes)
     articles = nombre d'articles dans la boîte (les sticks comptent pour 1)
     court    = nom court (tableau « Quel pack choisir ? »)
     pieces   = produits du pack, dans l'ordre de la galerie de la page pack
   imageLarge = photo au format large (galerie de la page produit)
   partenaire = produit d'un partenaire, vendu en commission (Lampe LED,
                Masseur) : stock indicatif, pas de « Plus que N en stock ».
                Les clients voient un produit normal ; la commission
                (2 000 F par vente) se gère dans la page Admin.
   ===================================================================== */

const CATEGORIES = [
  { id: "packs", nom: "Packs", icone: "cadeau" },
  { id: "hygiene", nom: "Hygiène dentaire", icone: "eclat" },
  { id: "bien-etre", nom: "Bien-être & maison", icone: "coeur" }
];

const CATALOGUE = [
  { slug: "pack-complet", nom: "Pack Complet", categorie: "packs", prix: 17900, separe: 21900, badge: "Le plus complet",
    image: "images/produits/pack-complet.jpg", stock: 3,   /* limité par le stérilisateur (3 en stock) */
    resume: "Hydropulseur + Brosse électrique + Gratte-langue + Stérilisateur + 3 sticks offerts",
    articles: 5, court: "Complet", pieces: ["hydropulseur", "brosse-electrique", "gratte-langue", "sterilisateur", "sticks"],
    teinte: "nuit", accroche: "Tout le kit, avec le stérilisateur de brosses",
    contenu: ["Hydropulseur", "Brosse électrique", "Gratte-langue", "Stérilisateur", "3 sticks offerts"] },
  { slug: "pack-essentiel", nom: "Pack Essentiel", categorie: "packs", prix: 14900, separe: 16900, badge: "Best-seller",
    image: "images/produits/pack-essentiel.jpg", stock: 27,
    resume: "Hydropulseur + Brosse électrique + Gratte-langue + 3 sticks offerts",
    articles: 4, court: "Essentiel", pieces: ["hydropulseur", "brosse-electrique", "gratte-langue", "sticks"],
    teinte: "cyan", accroche: "Les 3 indispensables pour une bouche propre",
    contenu: ["Hydropulseur", "Brosse électrique", "Gratte-langue", "3 sticks offerts"] },
  { slug: "pack-duo-hydro-brosse", nom: "Pack Duo Hydropulseur + Brosse", categorie: "packs", prix: 13500, separe: 15000,
    image: "images/produits/pack-duo-hydro-brosse.jpg", stock: 36,
    resume: "Hydropulseur + Brosse électrique + 3 sticks offerts",
    articles: 3, court: "Duo Brosse", pieces: ["hydropulseur", "brosse-electrique", "sticks"],
    teinte: "ardoise", accroche: "Pour des dents bien propres, même entre les dents",
    contenu: ["Hydropulseur", "Brosse électrique", "3 sticks offerts"] },
  { slug: "pack-duo-hydro-gratte", nom: "Pack Duo Hydropulseur + Gratte-langue", categorie: "packs", prix: 14000, separe: 15500,
    image: "images/produits/pack-duo-hydro-gratte.jpg", stock: 27,
    resume: "Hydropulseur + Gratte-langue + 3 sticks offerts",
    articles: 3, court: "Duo Gratte", pieces: ["hydropulseur", "gratte-langue", "sticks"],
    teinte: "acier", accroche: "Pour une haleine fraîche toute la journée",
    contenu: ["Hydropulseur", "Gratte-langue", "3 sticks offerts"] },

  { slug: "hydropulseur", nom: "Hydropulseur dentaire", categorie: "hygiene", prix: 10900, separe: 11500,
    image: "images/produits/hydropulseur.jpg", imageLarge: "images/produits/large/hydropulseur.jpg", stock: 43, resume: "Rechargeable · 3 modes · 4 embouts" },
  { slug: "brosse-electrique", nom: "Brosse à dents électrique", categorie: "hygiene", prix: 3900, separe: 4300,
    image: "images/produits/brosse.jpg", imageLarge: "images/produits/large/brosse.jpg", stock: 36, resume: "Rechargeable · 4 têtes · minuterie 2 min" },
  { slug: "gratte-langue", nom: "Gratte-langue 3 en 1 inoxydable", categorie: "hygiene", prix: 4500, separe: 5000,
    image: "images/produits/gratte-langue.jpg", imageLarge: "images/produits/large/gratte-langue.jpg", stock: 27, resume: "3 formes + étui de rangement" },
  { slug: "sterilisateur", nom: "Stérilisateur de brosses à dents", categorie: "hygiene", prix: 5000,
    image: "images/produits/sterilisateur.jpg", imageLarge: "images/produits/large/sterilisateur.jpg", stock: 3, /* réassort prévu */ resume: "Lumière UV + distributeur de dentifrice" },

  { slug: "masseur", nom: "Masseur chauffant", categorie: "bien-etre", prix: 13500, separe: 15000,
    image: "images/produits/masseur.jpg", imageLarge: "images/produits/large/masseur.jpg", stock: 10, partenaire: true, resume: "Genou, épaule, coude · chaleur + massage" },
  { slug: "lampe-led", nom: "Lampe LED projecteur", categorie: "bien-etre", prix: 7900, separe: 9900,
    image: "images/produits/lampe-led.jpg", imageLarge: "images/produits/large/lampe-led.jpg", stock: 10, partenaire: true, resume: "Effet aurore boréale pour votre chambre" }
];

/* Les sticks ne se vendent pas seuls : ils sont offerts dans les packs */
const PIECES_OFFERTES = {
  sticks: { slug: "sticks", nom: "3 sticks bain de bouche (offerts)", image: "images/produits/sticks.jpg", imageLarge: "images/produits/large/sticks.jpg" }
};

/* Retrouve un produit par son slug (ou null) */
function trouverProduit(slug) {
  return CATALOGUE.find(function (p) { return p.slug === slug; }) || PIECES_OFFERTES[slug] || null;
}
