# SORETOUL MARKET — Mettre le site en ligne

Ce guide se suit dans l'ordre, une seule fois. Compte environ 1 heure.
À la fin : ton site est en ligne, les commandes arrivent dans ta page Admin,
et tu peux faire des changements en écrivant à Claude.

Tu as reçu **2 fichiers** :

| Fichier | Quoi | Où le mettre |
|---|---|---|
| `Soretoul_Site.zip` | Le site complet | Dézippe-le dans **Documents** |
| `SORETOUL_PRIVE.zip` | Tes coûts d'achat, tes ventes, ta caisse | Dézippe-le **ailleurs** (ex. Bureau). **Jamais** dans le dossier du site, **jamais** sur GitHub |

---

## Étape 1 — Installer les outils (sur ton ordinateur)

1. **VS Code** : https://code.visualstudio.com → Télécharger → installer.
2. **Git** (pour envoyer le code sur GitHub) :
   - Windows : https://git-scm.com → Download → installer (garde tous les choix proposés).
   - Mac : rien à faire, le Mac le proposera tout seul la première fois.
3. **Compte GitHub** : https://github.com → Sign up (gratuit). Choisis un pseudo simple,
   par exemple `soretoulmarket` : il apparaîtra dans l'adresse du site.

---

## Étape 2 — Mettre le code sur GitHub (depuis VS Code)

1. Ouvre VS Code → **File / Fichier → Open Folder / Ouvrir le dossier** → choisis le dossier `Soretoul_Site`.
2. À gauche, clique sur l'icône **Source Control** (3 petits ronds reliés par des traits).
3. Clique sur **Publish to GitHub** (Publier sur GitHub).
   - Connecte-toi à GitHub si on te le demande (autorise VS Code).
   - Choisis **Publish to GitHub public repository** (dépôt **public**).
     Public est obligatoire pour l'hébergement gratuit. Ce n'est pas un problème :
     il n'y a aucun secret dans ce dossier (tes coûts sont dans le dossier privé).
   - Nom : `soretoul-site`.
   - Si VS Code te montre une liste de fichiers à inclure : laisse tout coché.
4. Si un message parle de **user.name / user.email** : en haut, menu **Terminal → New Terminal**,
   tape ces 2 lignes (avec ton nom et ton e-mail GitHub), puis recommence l'étape 3 :
   ```
   git config --global user.name "Ton Nom"
   git config --global user.email "ton-email@exemple.com"
   ```

Ton code est maintenant sur `https://github.com/TON-PSEUDO/soretoul-site`.

## Étape 3 — Allumer le site (GitHub Pages, gratuit)

1. Sur github.com, ouvre ton dépôt `soretoul-site` → **Settings** (Paramètres) → **Pages** (menu de gauche).
2. **Source** : *Deploy from a branch*. **Branch** : `main` et `/ (root)` → **Save**.
3. Attends 1 à 2 minutes, recharge la page : l'adresse de ton site s'affiche, du style
   **`https://TON-PSEUDO.github.io/soretoul-site/`**

Le site marche déjà : les commandes partent sur WhatsApp.
La base de données (comptes clients, Admin, caisse) se branche à l'étape 4.

---

## Étape 4 — La base de données (Supabase, gratuit)

### 4a. Créer le projet
1. https://supabase.com → **Start your project** → connecte-toi avec ton compte GitHub.
2. **New project** :
   - Name : `soretoul-market`
   - Database password : clique sur **Generate**, puis **note-le** dans un endroit sûr.
   - Region : **West EU (Paris)** (la plus proche du Sénégal).
   - Plan : **Free** → **Create new project**. Attends 2 minutes.

### 4b. Installer les tables
1. Menu de gauche → **SQL Editor** → **New query**.
2. Dans VS Code, ouvre `supabase/01_installation_soretoul.sql`, sélectionne tout (Ctrl+A / Cmd+A), copie.
3. Colle dans Supabase → **Run**. Tu dois voir **Success**.

### 4c. Dire à Supabase où est ton site (pour les e-mails de confirmation)
1. **Authentication → URL Configuration**.
2. **Site URL** : `https://TON-PSEUDO.github.io/soretoul-site/`
3. **Redirect URLs** → Add URL : `https://TON-PSEUDO.github.io/soretoul-site/**` → Save.

### 4d. Brancher le site à la base
1. Dans Supabase : **Project Settings → API** (ou **API Keys**).
2. Copie **Project URL** et la clé **anon public** (elle peut s'appeler **publishable**).
   ⚠️ Jamais la clé **service_role** / **secret**.
3. Dans VS Code, ouvre `js/config.js` et colle-les entre les guillemets :
   ```js
   const SUPABASE_URL = "https://xxxxxxxx.supabase.co";
   const SUPABASE_CLE_ANON = "eyJ...";
   ```
4. Enregistre (Ctrl+S / Cmd+S). Puis **Source Control** → écris un message (ex. « Branchement base ») →
   **Commit** → **Sync Changes**. Le site se met à jour en 1 à 2 minutes.

### 4e. Devenir admin
1. Sur ton site → icône bonhomme (**Mon compte**) → crée ton compte avec ton e-mail.
2. Clique sur le lien de confirmation reçu par e-mail.
3. Supabase → **SQL Editor** → New query → colle cette ligne avec **ton** e-mail → **Run** :
   ```sql
   update public.profiles set role = 'admin' where email = 'ton-email@exemple.com';
   ```

### 4f. Tes chiffres réels (fichiers privés)
Dans **SQL Editor**, une New query pour chaque fichier, **dans cet ordre** :
1. `02_couts_prives.sql` (tes coûts de revient) → Run.
2. `03_ventes_reelles.sql` (tes 3 ventes et ta caisse du Google Sheet) → Run.

### 4g. Vérifier
Ouvre `https://TON-PSEUDO.github.io/soretoul-site/admin.html` → connecte-toi.
Tu dois voir : Mon CA **32 300 F**, bénéfice **17 174 F**, caisse **371 100 F**.
Puis passe une commande test depuis ton téléphone : elle arrive dans Admin → Commandes
(tu peux l'annuler ensuite).

> ⚠️ Plan gratuit : si personne n'utilise le site pendant 7 jours, Supabase met le projet
> **en pause**. Les données ne sont pas perdues : ouvre supabase.com → ton projet →
> **Restore / Resume**. Une fois le site lancé avec des visites, ça n'arrive plus.

---

## Étape 5 — Faire des changements avec Claude

### Sur ordinateur : Claude dans VS Code
1. VS Code → icône **Extensions** (4 petits carrés) → cherche **Claude Code** (éditeur : **Anthropic**) → **Install**.
2. Clique sur l'icône Claude qui apparaît → connecte-toi avec ton compte Claude
   (il faut un abonnement Claude payant, Pro ou Max).
3. Écris ta demande en français, comme ici. Exemples :
   - « Ajoute la vidéo YouTube https://youtu.be/XXXX dans le guide de l'hydropulseur »
   - « Change le prix barré du Pack Complet à 26 000 F sur la page d'accueil »
4. Claude modifie les fichiers et te montre ce qu'il a changé. Si c'est bon :
   **Source Control → Commit → Sync Changes**. Le site en ligne se met à jour en 1 à 2 minutes.

### Sur téléphone : Claude Code sur claude.ai
1. Une seule fois : https://claude.ai/connect-github → connecte ton GitHub et autorise le dépôt `soretoul-site`.
2. Ouvre **Claude Code** dans l'app Claude (ou https://claude.ai/code), choisis le dépôt `soretoul-site`, écris ta demande.
3. Claude fait le changement et te propose de l'envoyer sur GitHub (une « pull request »).
   Sur github.com, ouvre la pull request → **Merge** → le site se met à jour.

> Les prix et les stocks, eux, se changent directement dans ta page **Admin** (pas besoin de Claude).

---

## Les vidéos des guides

Tant qu'une vidéo est vide, la page Utilisation affiche « Vidéo bientôt disponible ».
Le plus simple : mets la vidéo sur **YouTube** en « **Non répertoriée** », puis demande à Claude :
« Ajoute cette vidéo YouTube au guide de [produit] : [lien] ».
(Tu peux aussi le faire toi-même dans `js/guides-data.js` : les explications sont en haut du fichier.)
Évite de mettre de grosses vidéos dans le dossier `videos/` : GitHub refuse les fichiers de plus de 100 Mo.

---

## Plus tard : ton nom de domaine soretoulmarket.com

Quand tu l'auras acheté : GitHub → Settings → **Pages → Custom domain** → `soretoulmarket.com`,
puis suis les réglages DNS que GitHub affiche, chez le vendeur du domaine.
Ensuite, dans Supabase (étape 4c), remplace l'adresse par `https://soretoulmarket.com/` et `https://soretoulmarket.com/**`.
