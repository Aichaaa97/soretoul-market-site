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
   Tant que video est vide (""), la page affiche « Vidéo bientôt disponible ».
   ===================================================================== */

const GUIDES = [
  {
    slug: "hydropulseur",
    nom: "Hydropulseur",
    video: "",
    intro: "Le jet d'eau nettoie entre les dents et sous les gencives, là où la brosse ne passe pas.",
    etapes: [
      "Avant la première utilisation, charge-le complètement avec le câble USB.",
      "Remplis le réservoir d'eau tiède (jamais chaude). Tu peux ajouter un peu de bain de bouche. Referme bien.",
      "Clipse un embout. Chaque personne de la famille garde son propre embout (il y en a 4).",
      "Penche-toi au-dessus du lavabo et mets l'embout dans ta bouche AVANT d'allumer. Garde les lèvres entrouvertes pour que l'eau s'écoule.",
      "Commence par le mode le plus doux. Passe le jet le long des gencives, dent par dent.",
      "1 à 2 minutes suffisent, une fois par jour (le soir, c'est l'idéal). Éteins avant de sortir l'embout de ta bouche."
    ],
    astuce: "Après chaque utilisation, vide le réservoir et laisse-le sécher ouvert.",
    attention: ""
  },
  {
    slug: "brosse-electrique",
    nom: "Brosse électrique",
    video: "",
    intro: "Un brossage plus efficace qu'une brosse manuelle, sans forcer.",
    etapes: [
      "Avant la première utilisation, charge-la complètement.",
      "Fixe une tête de brosse, mouille-la et mets un peu de dentifrice (la taille d'un petit pois).",
      "Pose la brosse sur tes dents AVANT de l'allumer, pour éviter les éclaboussures.",
      "Choisis ton mode. Incline la brosse légèrement vers la gencive et laisse-la travailler : inutile de frotter fort.",
      "Brosse 2 minutes. La brosse fait une petite pause toutes les 30 secondes : c'est le signal pour passer à une autre partie de la bouche.",
      "Éteins, rince la tête sous l'eau et laisse sécher debout."
    ],
    astuce: "Change la tête de brosse tous les 3 mois (4 têtes de rechange sont fournies).",
    attention: ""
  },
  {
    slug: "gratte-langue",
    nom: "Gratte-langue 3 en 1",
    video: "",
    intro: "Enlève les dépôts sur la langue, première cause de mauvaise haleine. Tu as 3 formes : choisis celle qui te convient.",
    etapes: [
      "Le matin, avant de te brosser les dents, rince le gratte-langue à l'eau.",
      "Tire la langue et pose le gratte-langue le plus loin possible, sans aller jusqu'au haut-le-cœur.",
      "Appuie doucement et tire vers l'avant, jusqu'au bout de la langue.",
      "Rince le gratte-langue et recommence 3 à 5 fois, sur toute la langue.",
      "Rince ta bouche, puis brosse tes dents comme d'habitude."
    ],
    astuce: "Lave-le à l'eau et au savon, sèche-le et range-le dans son étui. L'acier inoxydable ne rouille pas.",
    attention: ""
  },
  {
    slug: "sterilisateur",
    nom: "Stérilisateur",
    video: "",
    intro: "Désinfecte tes brosses à dents avec la lumière UV et distribue le dentifrice proprement.",
    etapes: [
      "Choisis un mur propre et sec près du lavabo. Nettoie l'endroit, colle l'adhésif et appuie fort 30 secondes.",
      "Attends quelques heures que la colle prenne avant d'accrocher l'appareil.",
      "Charge-le avec le câble USB (le petit panneau solaire l'aide aussi à se recharger).",
      "Place les brosses dans les emplacements et referme le capot : la désinfection UV se lance.",
      "Pour le dentifrice : installe le tube dans son support, puis appuie ta brosse contre le distributeur."
    ],
    astuce: "Essuie l'intérieur avec un chiffon sec une fois par semaine.",
    attention: "Ne regarde pas directement la lumière UV."
  },
  {
    slug: "sticks",
    nom: "Sticks bain de bouche",
    video: "",
    intro: "Offerts dans tous les packs : une haleine fraîche, même en déplacement.",
    etapes: [
      "Ouvre le stick en déchirant le haut.",
      "Verse tout le contenu dans ta bouche.",
      "Fais-le circuler dans toute la bouche pendant environ 30 secondes.",
      "Recrache. N'avale pas."
    ],
    astuce: "Après la brosse et le gratte-langue, c'est la touche finale pour une haleine fraîche toute la journée.",
    attention: "Ne convient pas aux jeunes enfants."
  },
  {
    slug: "masseur",
    nom: "Masseur chauffant",
    video: "",
    intro: "Chaleur + massage pour soulager le genou, l'épaule ou le coude.",
    etapes: [
      "Avant la première utilisation, charge-le complètement.",
      "Place-le sur le genou, l'épaule ou le coude et ferme les scratchs. Il doit bien tenir, sans trop serrer.",
      "Allume-le, puis choisis le niveau de chaleur et le mode de massage.",
      "Commence par le niveau le plus bas, puis augmente si tu veux.",
      "Une séance d'environ 15 minutes suffit, 1 à 2 fois par jour."
    ],
    astuce: "Ne le mets pas dans l'eau. Nettoie le tissu avec un chiffon légèrement humide.",
    attention: "Ne dors pas avec et ne le pose pas sur une plaie. Femme enceinte, pacemaker ou problème de santé : demande d'abord l'avis d'un médecin."
  },
  {
    slug: "lampe-led",
    nom: "Lampe LED projecteur",
    video: "",
    intro: "Transforme ta chambre en ciel d'aurore boréale, pour une ambiance douce.",
    etapes: [
      "Branche le câble USB sur un adaptateur secteur ou un ordinateur.",
      "Pose la lampe sur une table, orientée vers le plafond.",
      "Éteins la lumière de la pièce : plus il fait sombre, plus l'effet est beau.",
      "Appuie sur les boutons pour changer les couleurs, les effets et la rotation."
    ],
    astuce: "Dépoussière-la avec un chiffon sec, lampe débranchée.",
    attention: "Garde-la loin de l'eau."
  }
];
