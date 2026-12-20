/* =====================================================================
   SORETOUL MARKET — Contenu de la page « Utilisation » (guides.html)
   ---------------------------------------------------------------------
   Un bloc { ... } = un produit. Pour changer un texte, change-le ici,
   entre les guillemets. L'ordre des blocs = l'ordre sur la page.
   slug = le même que dans js/catalogue.js (lien guides.html#hydropulseur)

   >>> AJOUTER UNE VIDÉO (2 façons) <<<
   A. Ta vidéo en fichier MP4 (le plus simple, recommandé) :
      1. Mets le fichier dans le dossier  videos/  (ex. videos/hydropulseur.mp4)
         → vidéo verticale (format TikTok), moins de 15 Mo si possible.
      2. Écris  video: "videos/hydropulseur.mp4"
   B. Ta vidéo sur YouTube (mise en « Non répertoriée ») :
      1. Copie son lien, par exemple : https://youtu.be/AbCdEf12345
      2. Colle SEULEMENT la fin :  video: "AbCdEf12345"
   mots = d'autres mots que la cliente peut taper dans la recherche
   (séparés par des virgules). Le nom du produit est déjà cherché.
   Tant que video est vide (""), la page affiche « Vidéo bientôt disponible ».
   ===================================================================== */

const GUIDES = [
  {
    slug: "hydropulseur",
    nom: "Hydropulseur",
    mots: "jet d'eau, hydro, irrigateur, eau, gencives, entre les dents, fil dentaire",
    video: "",
    intro: "Le jet d'eau nettoie entre les dents et sous les gencives, là où la brosse ne passe pas.",
    etapes: [
      "Avant la première utilisation, chargez-le complètement avec le câble USB.",
      "Remplissez le réservoir d'eau tiède (jamais chaude). Vous pouvez ajouter un peu de bain de bouche. Refermez bien.",
      "Clipsez un embout. Chaque personne de la famille garde son propre embout (il y en a 4).",
      "Penchez-vous au-dessus du lavabo et mettez l'embout dans votre bouche AVANT d'allumer. Gardez les lèvres entrouvertes pour que l'eau s'écoule.",
      "Commencez par le mode le plus doux. Passez le jet le long des gencives, dent par dent.",
      "1 à 2 minutes suffisent, une fois par jour (le soir, c'est l'idéal). Éteignez avant de sortir l'embout de votre bouche."
    ],
    astuce: "Après chaque utilisation, videz le réservoir et laissez-le sécher ouvert.",
    attention: ""
  },
  {
    slug: "brosse-electrique",
    nom: "Brosse électrique",
    mots: "brosse à dents, électrique, brossage, dents, recharge",
    video: "",
    intro: "Un brossage plus efficace qu'une brosse manuelle, sans forcer.",
    etapes: [
      "Avant la première utilisation, chargez-la complètement.",
      "Fixez une tête de brosse, mouillez-la et mettez un peu de dentifrice (la taille d'un petit pois).",
      "Posez la brosse sur vos dents AVANT de l'allumer, pour éviter les éclaboussures.",
      "Choisissez votre mode. Inclinez la brosse légèrement vers la gencive et laissez-la travailler : inutile de frotter fort.",
      "Brossez 2 minutes. La brosse fait une petite pause toutes les 30 secondes : c'est le signal pour passer à une autre partie de la bouche.",
      "Éteignez, rincez la tête sous l'eau et laissez sécher debout."
    ],
    astuce: "Changez la tête de brosse tous les 3 mois (4 têtes de rechange sont fournies).",
    attention: ""
  },
  {
    slug: "gratte-langue",
    nom: "Gratte-langue 3 en 1",
    mots: "langue, haleine, mauvaise haleine, racloir, nettoyeur de langue",
    video: "",
    intro: "Enlève les dépôts sur la langue, première cause de mauvaise haleine. Vous avez 3 formes : choisissez celle qui vous convient.",
    etapes: [
      "Le matin, avant de vous brosser les dents, rincez le gratte-langue à l'eau.",
      "Tirez la langue et posez le gratte-langue le plus loin possible, sans aller jusqu'au haut-le-cœur.",
      "Appuyez doucement et tirez vers l'avant, jusqu'au bout de la langue.",
      "Rincez le gratte-langue et recommencez 3 à 5 fois, sur toute la langue.",
      "Rincez votre bouche, puis brossez vos dents comme d'habitude."
    ],
    astuce: "Lavez-le à l'eau et au savon, séchez-le et rangez-le dans son étui. L'acier inoxydable ne rouille pas.",
    attention: ""
  },
  {
    slug: "sterilisateur",
    nom: "Stérilisateur",
    mots: "stériliser, désinfecter, UV, porte-brosse, distributeur de dentifrice, dentifrice, microbes",
    video: "",
    intro: "Désinfecte vos brosses à dents avec la lumière UV et distribue le dentifrice proprement.",
    etapes: [
      "Choisissez un mur propre et sec près du lavabo. Nettoyez l'endroit, collez l'adhésif et appuyez fort 30 secondes.",
      "Attendez quelques heures que la colle prenne avant d'accrocher l'appareil.",
      "Chargez-le avec le câble USB (le petit panneau solaire l'aide aussi à se recharger).",
      "Placez les brosses dans les emplacements et refermez le capot : la désinfection UV se lance.",
      "Pour le dentifrice : installez le tube dans son support, puis appuyez votre brosse contre le distributeur."
    ],
    astuce: "Essuyez l'intérieur avec un chiffon sec une fois par semaine.",
    attention: "Ne regardez pas directement la lumière UV."
  },
  {
    slug: "sticks",
    nom: "Sticks bain de bouche",
    mots: "bain de bouche, bâtonnets, haleine, fraîcheur, voyage",
    video: "",
    intro: "Offerts dans tous les packs : une haleine fraîche, même en déplacement.",
    etapes: [
      "Ouvrez le stick en déchirant le haut.",
      "Versez tout le contenu dans votre bouche.",
      "Faites-le circuler dans toute la bouche pendant environ 30 secondes.",
      "Recrachez. N'avalez pas."
    ],
    astuce: "Après la brosse et le gratte-langue, c'est la touche finale pour une haleine fraîche toute la journée.",
    attention: "Ne convient pas aux jeunes enfants."
  },
  {
    slug: "masseur",
    nom: "Masseur chauffant",
    mots: "massage, chauffant, chaleur, genou, épaule, coude, douleur, articulation",
    video: "",
    intro: "Chaleur + massage pour soulager le genou, l'épaule ou le coude.",
    etapes: [
      "Avant la première utilisation, chargez-le complètement.",
      "Placez-le sur le genou, l'épaule ou le coude et fermez les scratchs. Il doit bien tenir, sans trop serrer.",
      "Allumez-le, puis choisissez le niveau de chaleur et le mode de massage.",
      "Commencez par le niveau le plus bas, puis augmentez si vous voulez.",
      "Une séance d'environ 15 minutes suffit, 1 à 2 fois par jour."
    ],
    astuce: "Ne le mettez pas dans l'eau. Nettoyez le tissu avec un chiffon légèrement humide.",
    attention: "Ne dormez pas avec et ne le posez pas sur une plaie. Femme enceinte, pacemaker ou problème de santé : demandez d'abord l'avis d'un médecin."
  },
  {
    slug: "lampe-led",
    nom: "Lampe LED projecteur",
    mots: "lampe, LED, projecteur, lumière, veilleuse, aurore boréale, ciel, chambre, ambiance",
    video: "",
    intro: "Transforme votre chambre en ciel d'aurore boréale, pour une ambiance douce.",
    etapes: [
      "Branchez le câble USB sur un adaptateur secteur ou un ordinateur.",
      "Posez la lampe sur une table, orientée vers le plafond.",
      "Éteignez la lumière de la pièce : plus il fait sombre, plus l'effet est beau.",
      "Appuyez sur les boutons pour changer les couleurs, les effets et la rotation."
    ],
    astuce: "Dépoussiérez-la avec un chiffon sec, lampe débranchée.",
    attention: "Gardez-la loin de l'eau."
  }
];
