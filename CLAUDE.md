# SORETOUL MARKET — consignes pour Claude

Boutique en ligne (Rufisque / Dakar, Sénégal) : hygiène bucco-dentaire, bien-être, maison.
Site en ligne : https://aichaaa97.github.io/soretoul-market-site/ — lancement prévu en janvier 2027.

## Comment me parler
- En **français simple**, en me **tutoyant**.
- Je débute (Git, code) : explique **étape par étape**, une chose à la fois, sans sauter de détail.
- Dis-moi toujours **quel fichier** tu changes et **pourquoi**, en une phrase.
- Mes messages sont souvent dictés à la voix : certains mots peuvent être mal écrits.

## Le site
- HTML / CSS / JavaScript simples (pas de framework, pas de build). Hébergé sur **GitHub Pages**.
- Chemins **relatifs** obligatoires (`css/site.css`, jamais `/css/site.css`).
- `js/gabarit.js` : en-tête, menu, panier, pied de page communs à toutes les pages.
- `js/catalogue.js` : produits (secours si la base ne répond pas). `js/infos.js` : coordonnées.
- `js/guides-data.js` : page Utilisation (vidéos YouTube : mettre seulement l'identifiant, ex. `"AbCdEf12345"`).
- `js/admin.js` + `admin.html` : Espace admin. `js/compte.js` + `compte.html` : Mon compte.
- `css/site.css` : tout le style.

## Base de données (Supabase)
- `js/config.js` : URL du projet + clé **publishable** (publique, c'est normal).
- **Jamais** de clé `service_role` / `sb_secret_...` dans le site.
- `supabase/01_installation_soretoul.sql` : installation complète, peut être relancée sans casser les données.
  Tout changement de base = du SQL que je colle dans Supabase → SQL Editor → Run. Donne-le-moi prêt à coller.
- Sécurité dans la base : RLS partout, fonction `is_admin()`, coûts d'achat cachés aux clients.

## Design
- Bleu foncé `#0D2B8B`, blanc, gris, cyan `#00A8E8`.
- Boutons WhatsApp dans les pages : **cyan**. Plus de bouton rond flottant WhatsApp (retiré à sa demande, déc. 2026).
- Espace admin : **aucun rouge**.
- Tout doit bien marcher sur **téléphone** (la plupart des clientes commandent sur mobile).

## Règles importantes
- Le dossier `prive/` et mes fichiers privés (coûts d'achat, caisse, numéros des clients) ne vont **jamais** sur GitHub.
  Ne mets jamais de coûts réels ni de numéros de clients dans les fichiers du site.
- **N'invente jamais** d'avis clients : seulement de vrais avis que je te donne (dossier `images/avis/`).
- Ne fais pas `git commit` / `git push` sans me le demander. Quand je dis « envoie », fais :
  `git add -A`, `git commit -m "message clair en français"`, `git push`.
- Le site en ligne se met à jour 1 à 2 minutes après le push.
