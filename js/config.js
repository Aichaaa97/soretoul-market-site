/* =====================================================================
   SORETOUL MARKET — Branchement à Supabase (base de données)
   ---------------------------------------------------------------------
   Tant que ces 2 lignes sont vides, le site marche quand même :
   les commandes partent sur WhatsApp, les prix viennent de js/catalogue.js,
   et les pages « Mon compte » et « Admin » montrent un aperçu d'exemple.

   Pour brancher la base :
   1. Supabase > ton projet > Project Settings > API
   2. Copie « Project URL » dans SUPABASE_URL
   3. Copie la clé « anon public » dans SUPABASE_CLE_ANON
      (cette clé peut être publique : la sécurité est dans la base).
   ⚠️ Ne mets JAMAIS ici la clé « service_role » : elle donne tous les droits.
   ===================================================================== */

const SUPABASE_URL = "https://zifpfyixgjpwseefmyto.supabase.co";        // ex. "https://abcdefghijk.supabase.co"
const SUPABASE_CLE_ANON = "sb_publishable_e_Rbpdblu03FNaOh8IdWpg_KDoBLCd3";   // ex. "eyJhbGciOiJIUzI1NiIsInR5cCI6..."

/* ---------------------------------------------------------------------
   Compteur de visites (Cloudflare Web Analytics, gratuit, sans cookies)
   Colle ici le « token » donné par Cloudflare (c'est un code public, pas un secret).
   Vide = pas de compteur. Il est ajouté par js/gabarit.js sur les pages
   de la boutique (pas sur l'Admin ni l'Espace livreur).
   --------------------------------------------------------------------- */
const CLOUDFLARE_ANALYTICS_JETON = "4f47d92482634172ab8993f729978b5e";
