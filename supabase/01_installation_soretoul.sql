-- =====================================================================
--  SORETOUL MARKET — Script d'installation Supabase (version 4)
--  À coller en entier dans : Supabase > SQL Editor > New query > Run
--
--  Ce script peut être relancé sans danger : il ne supprime aucune donnée,
--  n'ajoute pas les produits en double et ne remet PAS à zéro les prix
--  ou les stocks que tu as changés dans ta page Admin.
--
--  Il crée :
--    1. les tables : profils clients, produits, contenu des packs,
--       zones de livraison, commandes et lignes de commande
--    2. les automatismes : profil créé à l'inscription, numéro de commande, dates
--    3. les fonctions sécurisées : passer une commande, valider, annuler, chiffres
--    4. la sécurité RLS : qui peut lire ou modifier quoi
--    5. tes produits, tes 4 packs et tes 4 zones de livraison
--    6. la caisse (mouvements d'argent notés dans l'Admin)
--
--  Version 3 : produits PARTENAIRES en commission (Lampe LED, Masseur).
--    - produit « propre »     : tout le prix de vente est ton chiffre d'affaires
--    - produit « commission » : tu gardes la commission (2 000 F par vente),
--                               le reste est « à reverser au partenaire »
--    - coût de revient de tes produits propres → bénéfice estimé
--      (coût d'achat + emballage/cadeaux par vente, comme ton Google Sheet)
--    - réduction accordée au client, notée quand la commande est livrée
--  Version 4 : ventes faites hors du site (WhatsApp, en main propre)
--    ajoutées depuis l'Admin, paiement en espèces, et la CAISSE
--    (argent compté au départ + ventes encaissées + entrées − sorties).
--  Le coût d'achat et la commission ne sont visibles QUE par l'admin.
--
--  Après l'exécution, il reste UNE étape (tout en bas du fichier) :
--  donner le rôle « admin » à ton compte.
-- =====================================================================


-- ---------------------------------------------------------------------
-- 1. TABLES
-- ---------------------------------------------------------------------

-- Profils clients (1 ligne par compte créé sur la page « Mon compte »)
create table if not exists public.profiles (
  id                uuid primary key references auth.users(id) on delete cascade,
  nom               text not null default '',
  telephone         text,
  quartier          text,                 -- adresse de livraison habituelle
  email             text,
  role              text not null default 'client' check (role in ('client', 'admin', 'livreur')),
  accepte_marketing boolean not null default false,  -- accord pour recevoir les promos
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);
alter table public.profiles add column if not exists zone text;   -- zone de livraison habituelle

-- Produits vendus (articles seuls ET packs)
create table if not exists public.produits (
  id            bigint generated always as identity primary key,
  slug          text not null unique,             -- identifiant court, le même que dans js/catalogue.js
  nom           text not null,
  description   text not null default '',
  prix          integer not null check (prix >= 0),               -- prix de vente en FCFA
  prix_barre    integer check (prix_barre is null or prix_barre > prix), -- prix barré (« au lieu de »), facultatif
  stock_restant integer not null default 0 check (stock_restant >= 0),   -- jamais négatif
  est_pack      boolean not null default false,   -- un pack n'a pas de stock propre (voir pack_composants)
  image         text,
  badge         text,                             -- ex : 'Best-seller', 'Le plus complet'
  guide         text,                             -- ancre de la page Utilisation (guides.html#…)
  actif         boolean not null default true,    -- false = caché de la boutique sans être supprimé
  ordre         integer not null default 100,     -- ordre d'affichage (petit = en premier)
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
alter table public.produits add column if not exists categorie text not null default 'hygiene';
-- 'propre' = ton produit, ton stock ; 'commission' = produit d'un partenaire (dépôt-vente)
alter table public.produits add column if not exists type_vente text not null default 'propre';
-- Ce que tu gagnes sur chaque produit partenaire vendu (ex. 2 000 F)
alter table public.produits add column if not exists commission_unitaire integer;
-- Ce que te coûte un produit propre (prix d'achat). Vide = pas encore renseigné.
alter table public.produits add column if not exists cout_achat integer;
-- Ce que coûte chaque vente en plus de l'article : sachet (180 F), sticks offerts dans les packs…
alter table public.produits add column if not exists cout_extra integer;
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'produits_type_vente_ok') then
    alter table public.produits add constraint produits_type_vente_ok
      check (type_vente in ('propre', 'commission'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'produits_commission_ok') then
    -- Un produit partenaire a toujours une commission, comprise entre 0 et son prix
    alter table public.produits add constraint produits_commission_ok
      check (type_vente <> 'commission'
             or (commission_unitaire is not null and commission_unitaire between 0 and prix));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'produits_cout_ok') then
    alter table public.produits add constraint produits_cout_ok
      check (cout_achat is null or cout_achat >= 0);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'produits_cout_extra_ok') then
    alter table public.produits add constraint produits_cout_extra_ok
      check (cout_extra is null or cout_extra >= 0);
  end if;
end $$;

-- Contenu des packs : quels produits, et combien de chacun
create table if not exists public.pack_composants (
  pack_id      bigint not null references public.produits(id) on delete cascade,
  composant_id bigint not null references public.produits(id) on delete restrict,
  quantite     integer not null default 1 check (quantite > 0),
  primary key (pack_id, composant_id),
  check (pack_id <> composant_id)
);

-- Zones de livraison (mêmes que dans js/infos.js). frais vide = « à confirmer ».
create table if not exists public.zones_livraison (
  id          text primary key,                   -- ex : 'rufisque'
  nom         text not null,
  frais       integer check (frais is null or frais >= 0),
  avant_envoi boolean not null default false,     -- true = paiement avant l'envoi (régions)
  ordre       integer not null default 100
);

-- Numéros de commande lisibles : SM-1001, SM-1002, ...
create sequence if not exists public.commande_numero_seq start 1001;

-- Commandes
create table if not exists public.commandes (
  id            uuid primary key default gen_random_uuid(),
  numero        text not null unique default ('SM-' || nextval('public.commande_numero_seq')),
  user_id       uuid references public.profiles(id) on delete set null,  -- vide si commande sans compte
  nom_client    text not null check (char_length(nom_client) between 2 and 100),
  telephone     text check (telephone ~ '^\+?[0-9]{8,15}$'),
  adresse       text check (char_length(adresse) between 3 and 300),
  email         text check (email is null or email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  mode_paiement text not null,   -- LIVRAISON, WAVE, ORANGE_MONEY ou ESPECES (voir plus bas)
  -- Statuts sans accent en base ; le site affiche « En attente », « Livrée », « Annulée »
  statut        text not null default 'EN_ATTENTE' check (statut in ('EN_ATTENTE', 'VALIDEE', 'ANNULEE')),
  total         integer not null default 0 check (total >= 0),  -- articles + livraison, calculé par la base
  note          text,
  validee_le    timestamptz,
  annulee_le    timestamptz,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
alter table public.commandes add column if not exists zone            text;     -- nom de la zone
alter table public.commandes add column if not exists sous_total      integer not null default 0;  -- articles seuls
alter table public.commandes add column if not exists frais_livraison integer;  -- vide = à confirmer (régions)
-- Le client a coché « Je veux recevoir les promos » en commandant (e-mails marketing)
alter table public.commandes add column if not exists accepte_marketing boolean not null default false;
-- Réduction accordée au client (ex. 600 F), notée par l'admin quand la commande est livrée
alter table public.commandes add column if not exists reduction integer not null default 0;
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'commandes_reduction_ok') then
    alter table public.commandes add constraint commandes_reduction_ok check (reduction >= 0);
  end if;
end $$;
-- Version 4 : d'où vient la vente. SITE = panier du site ; MANUEL = vente ajoutée
-- par toi dans l'Admin (WhatsApp, en main propre…), déjà livrée et encaissée.
alter table public.commandes add column if not exists canal text not null default 'SITE';
-- Une vente ajoutée à la main peut ne pas avoir de téléphone ni d'adresse
alter table public.commandes alter column telephone drop not null;
alter table public.commandes alter column adresse   drop not null;
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'commandes_canal_ok') then
    alter table public.commandes add constraint commandes_canal_ok check (canal in ('SITE', 'MANUEL'));
  end if;
  -- Paiement en espèces accepté (ancienne règle remplacée)
  if exists (select 1 from pg_constraint where conname = 'commandes_mode_paiement_check') then
    alter table public.commandes drop constraint commandes_mode_paiement_check;
  end if;
  if not exists (select 1 from pg_constraint where conname = 'commandes_mode_paiement_ok') then
    alter table public.commandes add constraint commandes_mode_paiement_ok
      check (mode_paiement in ('LIVRAISON', 'WAVE', 'ORANGE_MONEY', 'ESPECES'));
  end if;
end $$;

-- Caisse : chaque mouvement d'argent qui n'est PAS une vente.
--   DEPART      = argent compté dans la caisse (au départ, ou quand tu recomptes)
--   APPORT      = argent ajouté (+)
--   RETRAIT, ACHAT (marchandise), DEPENSE, REVERSEMENT (payé au partenaire) = (−)
-- Argent en caisse = dernier DEPART + ventes encaissées depuis + apports − sorties.
create table if not exists public.caisse_mouvements (
  id         bigint generated always as identity primary key,
  le         timestamptz not null default now(),
  type       text not null check (type in ('DEPART', 'APPORT', 'RETRAIT', 'ACHAT', 'DEPENSE', 'REVERSEMENT')),
  montant    integer not null check (montant >= 0),
  remarque   text check (remarque is null or char_length(remarque) <= 200),
  created_at timestamptz not null default now()
);
create index if not exists caisse_le_idx on public.caisse_mouvements (le);
-- Catégorie d'une dépense (Livraison, Publicité…), comme dans le Google Sheet
alter table public.caisse_mouvements add column if not exists categorie text;
-- Seuil d'alerte de stock propre à chaque produit (5 par défaut)
alter table public.produits add column if not exists seuil_alerte integer not null default 5;
-- Lien de carte envoyé par le client depuis le panier (facultatif)
alter table public.commandes add column if not exists localisation text;
-- Espace livreur : à qui la commande est confiée, et quand
alter table public.commandes add column if not exists livreur_id uuid references public.profiles(id) on delete set null;
alter table public.commandes add column if not exists confiee_le timestamptz;
-- « Je suis en route » (livreur) ou « En route / Colis envoyé » (admin) : la cliente le voit dans son suivi
alter table public.commandes add column if not exists en_route_le timestamptz;
-- « Injoignable / Reportée » (livreur) : motif, petite note et heure. La commande reste
-- « En attente » : elle n'est pas comptée comme livrée et le stock ne bouge pas.
alter table public.commandes add column if not exists signalement      text;
alter table public.commandes add column if not exists signalement_note text;
alter table public.commandes add column if not exists signale_le       timestamptz;
create index if not exists commandes_livreur_idx on public.commandes (livreur_id) where livreur_id is not null;
do $$
declare v_nom text;
begin
  -- Rôle « livreur » accepté dans les profils (en plus de client et admin)
  for v_nom in select conname from pg_constraint
                where conrelid = 'public.profiles'::regclass and contype = 'c'
                  and pg_get_constraintdef(oid) ilike '%role%'
                  and pg_get_constraintdef(oid) not ilike '%livreur%' loop
    execute format('alter table public.profiles drop constraint %I', v_nom);
  end loop;
  if not exists (select 1 from pg_constraint where conrelid = 'public.profiles'::regclass
                  and contype = 'c' and pg_get_constraintdef(oid) ilike '%livreur%') then
    alter table public.profiles add constraint profiles_role_check
      check (role in ('client', 'admin', 'livreur'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'commandes_signalement_ok') then
    alter table public.commandes add constraint commandes_signalement_ok check (
      (signalement is null or signalement in ('NE_REPOND_PAS', 'REPORTEE', 'CLIENT_ABSENT', 'ADRESSE_INTROUVABLE'))
      and (signalement_note is null or char_length(signalement_note) <= 200));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'commandes_localisation_ok') then
    alter table public.commandes add constraint commandes_localisation_ok
      check (localisation is null or (localisation ~* '^https?://' and char_length(localisation) <= 500));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'caisse_categorie_ok') then
    alter table public.caisse_mouvements add constraint caisse_categorie_ok
      check (categorie is null or char_length(categorie) <= 60);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'produits_seuil_ok') then
    alter table public.produits add constraint produits_seuil_ok check (seuil_alerte >= 0);
  end if;
end $$;

-- Lignes de commande (prix copié au moment de l'achat, pour garder l'historique juste)
create table if not exists public.commande_lignes (
  id            bigint generated always as identity primary key,
  commande_id   uuid not null references public.commandes(id) on delete cascade,
  produit_id    bigint references public.produits(id) on delete set null,
  nom_produit   text not null,
  prix_unitaire integer not null check (prix_unitaire >= 0),
  quantite      integer not null check (quantite between 1 and 50),
  sous_total    integer generated always as (prix_unitaire * quantite) stored
);

-- Copie, au moment de l'achat, du type de vente, de la commission et du coût :
-- si tu changes la commission plus tard, les anciennes ventes restent justes.
alter table public.commande_lignes add column if not exists type_vente          text;
alter table public.commande_lignes add column if not exists commission_unitaire integer;
alter table public.commande_lignes add column if not exists cout_unitaire       integer;
-- Ta part (chiffre d'affaires Soretoul Market) et la part du partenaire, calculées par la base
alter table public.commande_lignes add column if not exists part_soretoul integer generated always as (
  case when type_vente = 'commission' then coalesce(commission_unitaire, 0) * quantite
       else prix_unitaire * quantite end) stored;
alter table public.commande_lignes add column if not exists a_reverser integer generated always as (
  case when type_vente = 'commission' then (prix_unitaire - coalesce(commission_unitaire, 0)) * quantite
       else 0 end) stored;

create index if not exists commandes_user_idx       on public.commandes (user_id);
create index if not exists commandes_statut_idx     on public.commandes (statut, created_at desc);
create index if not exists commandes_date_idx       on public.commandes (created_at desc);
create index if not exists commandes_telephone_idx  on public.commandes (telephone, created_at desc);
create index if not exists lignes_commande_idx      on public.commande_lignes (commande_id);
create index if not exists lignes_produit_idx       on public.commande_lignes (produit_id);
create index if not exists pack_composants_comp_idx on public.pack_composants (composant_id);


-- ---------------------------------------------------------------------
-- 2. AUTOMATISMES (triggers)
-- ---------------------------------------------------------------------

-- Met à jour la colonne updated_at à chaque modification
create or replace function public.maj_updated_at()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end $$;

drop trigger if exists profiles_updated_at  on public.profiles;
drop trigger if exists produits_updated_at  on public.produits;
drop trigger if exists commandes_updated_at on public.commandes;
create trigger profiles_updated_at  before update on public.profiles  for each row execute function public.maj_updated_at();
create trigger produits_updated_at  before update on public.produits  for each row execute function public.maj_updated_at();
create trigger commandes_updated_at before update on public.commandes for each row execute function public.maj_updated_at();

-- Crée automatiquement le profil quand quelqu'un s'inscrit.
-- La page « Mon compte » envoie nom, téléphone, quartier, zone et
-- accepte_marketing dans options.data de supabase.auth.signUp().
create or replace function public.creer_profil_nouvel_utilisateur()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, nom, telephone, quartier, zone, email, accepte_marketing)
  values (
    new.id,
    left(coalesce(new.raw_user_meta_data ->> 'nom', ''), 100),
    left(new.raw_user_meta_data ->> 'telephone', 20),
    left(new.raw_user_meta_data ->> 'quartier', 200),
    left(new.raw_user_meta_data ->> 'zone', 40),
    new.email,
    coalesce(new.raw_user_meta_data ->> 'accepte_marketing', 'false') = 'true'
  )
  on conflict (id) do nothing;
  return new;
end $$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.creer_profil_nouvel_utilisateur();

-- Si un client change son e-mail de connexion, son profil suit
create or replace function public.synchroniser_email_profil()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  update public.profiles set email = new.email where id = new.id;
  return new;
end $$;

drop trigger if exists on_auth_user_email_updated on auth.users;
create trigger on_auth_user_email_updated
  after update of email on auth.users
  for each row execute function public.synchroniser_email_profil();


-- ---------------------------------------------------------------------
-- 3. FONCTIONS (appelées par le site)
-- ---------------------------------------------------------------------

-- Vrai si l'utilisateur connecté est administrateur.
-- « security definer » : la fonction lit profiles sans être bloquée par RLS.
create or replace function public.is_admin()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.profiles
    where id = (select auth.uid()) and role = 'admin'
  );
$$;

-- Stock réellement disponible d'un produit.
-- Pour un pack : nombre de packs réalisables avec le stock de ses composants
-- (ex. Pack Complet limité par le stérilisateur).
create or replace function public.stock_disponible(p_produit_id bigint)
returns integer language sql stable security definer set search_path = '' as $$
  select case
    when p.est_pack then coalesce((
      select min(c.stock_restant / pc.quantite)
      from public.pack_composants pc
      join public.produits c on c.id = pc.composant_id
      where pc.pack_id = p.id), 0)
    else p.stock_restant
  end
  from public.produits p
  where p.id = p_produit_id;
$$;

-- Coût de revient d'un produit propre, pour UNE vente :
--   article seul : coût d'achat (achat + transport) + emballage/cadeaux
--   pack         : coûts d'achat des articles du pack + emballage/cadeaux du pack
-- Vide si un coût d'achat n'est pas encore renseigné.
create or replace function public.cout_revient(p_produit_id bigint)
returns integer language sql stable security definer set search_path = '' as $$
  select case
    when p.type_vente = 'commission' then null
    when p.est_pack then (
      select case when count(*) = 0 or bool_or(c.cout_achat is null) then null
                  else sum(c.cout_achat * pc.quantite)::integer + coalesce(p.cout_extra, 0) end
      from public.pack_composants pc
      join public.produits c on c.id = pc.composant_id
      where pc.pack_id = p.id)
    when p.cout_achat is null then null
    else p.cout_achat + coalesce(p.cout_extra, 0)
  end
  from public.produits p
  where p.id = p_produit_id;
$$;

-- Vue lue par la boutique : produits actifs + stock disponible (packs compris).
-- Le site y lit les prix et les stocks à jour ; les photos et les textes
-- restent dans js/catalogue.js.
drop view if exists public.catalogue;
create view public.catalogue with (security_invoker = true) as
select p.id, p.slug, p.nom, p.description, p.prix, p.prix_barre, p.image, p.badge,
       p.guide, p.est_pack, p.categorie, p.ordre, p.type_vente,
       public.stock_disponible(p.id) as stock_disponible
from public.produits p
where p.actif;

-- Interne : quantités à retirer du stock pour une commande (packs éclatés)
create or replace function public.besoins_stock(p_commande_id uuid)
returns table (produit_id bigint, qte integer)
language sql stable security definer set search_path = '' as $$
  select coalesce(pc.composant_id, l.produit_id) as produit_id,
         sum(l.quantite * coalesce(pc.quantite, 1))::integer as qte
  from public.commande_lignes l
  join public.produits p on p.id = l.produit_id
  left join public.pack_composants pc on pc.pack_id = p.id and p.est_pack
  where l.commande_id = p_commande_id
  group by 1
  order by 1;
$$;

-- Interne : ajoute les articles à une commande (prix relus dans la base,
-- stock vérifié). Sert au panier du site ET aux ventes ajoutées dans l'Admin.
-- Rend {"sous_total": …, "lignes": [...]}.
create or replace function public.ajouter_lignes(p_commande_id uuid, p_articles jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_art    record;
  v_prod   public.produits;
  v_stock  integer;
  v_st     integer := 0;
  v_lignes jsonb := '[]'::jsonb;
begin
  if p_articles is null or jsonb_typeof(p_articles) <> 'array' or jsonb_array_length(p_articles) = 0 then
    raise exception 'Votre panier est vide.';
  end if;
  if jsonb_array_length(p_articles) > 20 then
    raise exception 'Trop d''articles différents dans le panier.';
  end if;
  -- Un produit envoyé deux fois est regroupé
  for v_art in
    select e ->> 'slug' as slug,
           sum((e ->> 'quantite')::integer)::integer as quantite
    from jsonb_array_elements(p_articles) e
    group by 1
  loop
    if v_art.quantite is null or v_art.quantite < 1 or v_art.quantite > 50 then
      raise exception 'Quantité invalide.';
    end if;

    select * into v_prod from public.produits where slug = v_art.slug and actif;
    if not found then
      raise exception 'Un produit du panier n''est plus disponible. Actualisez la page.';
    end if;

    v_stock := public.stock_disponible(v_prod.id);
    if v_stock < v_art.quantite then
      raise exception 'Stock insuffisant pour « % » (il en reste %).', v_prod.nom, v_stock;
    end if;

    insert into public.commande_lignes (commande_id, produit_id, nom_produit, prix_unitaire, quantite,
                                        type_vente, commission_unitaire, cout_unitaire)
    values (p_commande_id, v_prod.id, v_prod.nom, v_prod.prix, v_art.quantite,
            v_prod.type_vente,
            case when v_prod.type_vente = 'commission' then v_prod.commission_unitaire end,
            public.cout_revient(v_prod.id));

    v_st     := v_st + v_prod.prix * v_art.quantite;
    v_lignes := v_lignes || jsonb_build_object(
      'nom', v_prod.nom, 'quantite', v_art.quantite,
      'prix_unitaire', v_prod.prix, 'sous_total', v_prod.prix * v_art.quantite);
  end loop;
  return jsonb_build_object('sous_total', v_st, 'lignes', v_lignes);
end $$;

-- L'ancienne version (sans zone de livraison) est remplacée par celle du dessous
drop function if exists public.creer_commande(text, text, text, text, text, jsonb, text);
-- (version 3 sans l'accord promos : remplacée aussi)
drop function if exists public.creer_commande(text, text, text, text, text, jsonb, text, text);
-- (version 4 sans la localisation : remplacée aussi)
drop function if exists public.creer_commande(text, text, text, text, text, jsonb, text, text, boolean);

-- Passer une commande (client connecté OU sans compte).
-- Le navigateur envoie seulement les produits (par slug) et les quantités.
-- La base relit les vrais prix, les frais de la zone et calcule le total :
-- impossible de tricher sur le prix.
-- p_articles : [{"slug": "pack-essentiel", "quantite": 1}, ...]
create or replace function public.creer_commande(
  p_nom           text,
  p_telephone     text,
  p_adresse       text,
  p_zone          text,
  p_mode_paiement text,
  p_articles      jsonb,
  p_note          text default null,
  p_email         text default null,
  p_marketing     boolean default false,  -- case « Je veux recevoir les promos »
  p_localisation  text default null       -- lien de carte (Google Maps…), facultatif
)
returns json language plpgsql security definer set search_path = '' as $$
declare
  v_tel    text := regexp_replace(coalesce(p_telephone, ''), '[^0-9+]', '', 'g');
  v_loc    text := nullif(trim(coalesce(p_localisation, '')), '');
  v_zone   public.zones_livraison;
  v_cmd    public.commandes;
  v_res    jsonb;
  v_st     integer;
begin
  -- Vérifications de base
  if p_articles is null or jsonb_typeof(p_articles) <> 'array' or jsonb_array_length(p_articles) = 0 then
    raise exception 'Votre panier est vide.';
  end if;
  -- Numéro sénégalais à 9 chiffres saisi sans indicatif : on ajoute +221
  if v_tel ~ '^[0-9]{9}$' then
    v_tel := '+221' || v_tel;
  end if;
  if v_tel !~ '^\+?[0-9]{8,15}$' then
    raise exception 'Vérifiez votre numéro de téléphone.';
  end if;
  if char_length(trim(coalesce(p_adresse, ''))) < 3 then
    raise exception 'Indiquez votre adresse de livraison.';
  end if;
  if p_mode_paiement not in ('LIVRAISON', 'WAVE', 'ORANGE_MONEY') then
    raise exception 'Mode de paiement inconnu.';
  end if;
  if v_loc is not null and (v_loc !~* '^https?://[^[:space:]]+$' or char_length(v_loc) > 500) then
    raise exception 'Votre localisation doit être un lien de carte (il commence par https://).';
  end if;
  select * into v_zone from public.zones_livraison where id = p_zone;
  if not found then
    raise exception 'Choisissez votre zone de livraison.';
  end if;
  -- Régions : pas de paiement à la livraison
  if v_zone.avant_envoi and p_mode_paiement = 'LIVRAISON' then
    p_mode_paiement := 'WAVE';
  end if;

  -- Anti-spam : 5 commandes maximum par numéro et par heure
  if (select count(*) from public.commandes
      where telephone = v_tel and created_at > now() - interval '1 hour') >= 5 then
    raise exception 'Trop de commandes avec ce numéro. Réessayez plus tard ou écrivez-nous sur WhatsApp.';
  end if;

  insert into public.commandes (user_id, nom_client, telephone, adresse, localisation, zone, email, mode_paiement, note, accepte_marketing)
  values (
    auth.uid(),
    trim(p_nom),
    v_tel,
    trim(p_adresse),
    v_loc,
    v_zone.nom,
    -- e-mail tapé dans le panier, sinon celui du compte du client connecté
    coalesce(nullif(lower(trim(coalesce(p_email, ''))), ''),
             (select pr.email from public.profiles pr where pr.id = auth.uid())),
    p_mode_paiement,
    nullif(left(trim(coalesce(p_note, '')), 500), ''),
    coalesce(p_marketing, false)
  )
  returning * into v_cmd;

  v_res := public.ajouter_lignes(v_cmd.id, p_articles);
  v_st  := (v_res ->> 'sous_total')::integer;

  update public.commandes
     set sous_total = v_st,
         frais_livraison = v_zone.frais,
         total = v_st + coalesce(v_zone.frais, 0)
   where id = v_cmd.id;

  -- Le site utilise ce résumé pour écrire le message WhatsApp
  return json_build_object(
    'id', v_cmd.id, 'numero', v_cmd.numero,
    'sous_total', v_st, 'frais_livraison', v_zone.frais,
    'total', v_st + coalesce(v_zone.frais, 0),
    'mode_paiement', p_mode_paiement, 'lignes', v_res -> 'lignes');
end $$;

-- « Livrée » = statut VALIDEE + stock retiré (fonction interne, utilisée par
-- l'admin et par le livreur : jamais appelable directement depuis le site).
-- p_reduction : réduction accordée au client ; vide = garder celle déjà notée
create or replace function public.livrer_interne(p_commande_id uuid, p_reduction integer default null)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_statut text;
  v_st     integer;
  v_red    integer;
  r        record;
  v_reste  integer;
  v_nom    text;
begin
  -- « for update » bloque la commande : deux clics rapides ne retirent pas le stock deux fois
  select statut, sous_total, reduction into v_statut, v_st, v_red from public.commandes where id = p_commande_id for update;
  if not found then raise exception 'Commande introuvable.'; end if;
  p_reduction := coalesce(p_reduction, v_red, 0);
  if p_reduction < 0 or p_reduction > v_st then
    raise exception 'La réduction doit être entre 0 et % F.', v_st;
  end if;
  if v_statut <> 'EN_ATTENTE' then
    raise exception 'Cette commande n''est plus en attente (statut : %).', v_statut;
  end if;

  for r in select * from public.besoins_stock(p_commande_id) loop
    update public.produits
       set stock_restant = stock_restant - r.qte
     where id = r.produit_id and stock_restant >= r.qte;
    if not found then
      select nom, stock_restant into v_nom, v_reste from public.produits where id = r.produit_id;
      raise exception 'Stock insuffisant pour « % » : il en reste %, il en faut %.', v_nom, v_reste, r.qte;
    end if;
  end loop;

  -- Coût d'achat renseigné après la commande : on le reprend au moment de la livraison
  update public.commande_lignes l
     set cout_unitaire = public.cout_revient(l.produit_id)
   where l.commande_id = p_commande_id and l.cout_unitaire is null
     and coalesce(l.type_vente, 'propre') = 'propre' and l.produit_id is not null;

  update public.commandes
     set statut = 'VALIDEE', validee_le = now(), reduction = p_reduction
   where id = p_commande_id;
end $$;

-- ADMIN : « Livrée ». p_reduction : réduction accordée au client (0 si aucune)
drop function if exists public.valider_commande(uuid);
create or replace function public.valider_commande(p_commande_id uuid, p_reduction integer default 0)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then
    raise exception 'Accès refusé.' using errcode = '42501';
  end if;
  perform public.livrer_interne(p_commande_id, coalesce(p_reduction, 0));
end $$;

-- ADMIN : « Annuler ». Si la commande était déjà livrée, le stock est remis.
create or replace function public.annuler_commande(p_commande_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_statut text;
  r        record;
begin
  if not public.is_admin() then
    raise exception 'Accès refusé.' using errcode = '42501';
  end if;

  select statut into v_statut from public.commandes where id = p_commande_id for update;
  if not found then raise exception 'Commande introuvable.'; end if;
  if v_statut = 'ANNULEE' then raise exception 'Cette commande est déjà annulée.'; end if;

  if v_statut = 'VALIDEE' then
    for r in select * from public.besoins_stock(p_commande_id) loop
      update public.produits set stock_restant = stock_restant + r.qte where id = r.produit_id;
    end loop;
  end if;

  update public.commandes set statut = 'ANNULEE', annulee_le = now() where id = p_commande_id;
end $$;

-- ADMIN : vente faite hors du site (WhatsApp, en main propre…).
-- Elle est enregistrée directement comme livrée et encaissée : le stock est retiré.
-- p_articles : [{"slug": "hydropulseur", "quantite": 1}, ...]
-- p_date     : jour de la vente (vide = aujourd'hui) ; p_reduction : réduction accordée
create or replace function public.vente_directe(
  p_articles  jsonb,
  p_date      date    default null,
  p_reduction integer default 0,
  p_paiement  text    default 'ESPECES',
  p_nom       text    default null,
  p_telephone text    default null,
  p_note      text    default null
)
returns json language plpgsql security definer set search_path = '' as $$
declare
  v_auj   date := (now() at time zone 'Africa/Dakar')::date;
  v_jour  date := coalesce(p_date, v_auj);
  v_quand timestamptz;
  v_tel   text := nullif(regexp_replace(coalesce(p_telephone, ''), '[^0-9+]', '', 'g'), '');
  v_nom   text := coalesce(nullif(trim(coalesce(p_nom, '')), ''), 'Client');
  v_cmd   public.commandes;
  v_st    integer;
begin
  if not public.is_admin() then
    raise exception 'Accès refusé.' using errcode = '42501';
  end if;
  if v_jour > v_auj then raise exception 'La date de la vente ne peut pas être dans le futur.'; end if;
  if v_jour < v_auj - 3650 then raise exception 'Vérifie la date de la vente.'; end if;
  if coalesce(p_paiement, '') not in ('ESPECES', 'WAVE', 'ORANGE_MONEY', 'LIVRAISON') then
    raise exception 'Mode de paiement inconnu.';
  end if;
  if v_tel ~ '^[0-9]{9}$' then v_tel := '+221' || v_tel; end if;
  if v_tel is not null and v_tel !~ '^\+?[0-9]{8,15}$' then
    raise exception 'Vérifie le numéro de téléphone du client.';
  end if;
  if char_length(v_nom) < 2 or char_length(v_nom) > 100 then
    raise exception 'Le nom du client doit faire entre 2 et 100 lettres.';
  end if;
  -- Vente d'aujourd'hui : heure réelle. Vente d'un autre jour : midi ce jour-là.
  v_quand := case when v_jour = v_auj then now()
                  else (v_jour + time '12:00') at time zone 'Africa/Dakar' end;

  insert into public.commandes (nom_client, telephone, adresse, zone, mode_paiement, note, canal, created_at)
  values (v_nom, v_tel, null, null, p_paiement, nullif(left(trim(coalesce(p_note, '')), 500), ''), 'MANUEL', v_quand)
  returning * into v_cmd;

  v_st := (public.ajouter_lignes(v_cmd.id, p_articles) ->> 'sous_total')::integer;
  update public.commandes set sous_total = v_st, frais_livraison = 0, total = v_st where id = v_cmd.id;

  -- Livrée + stock retiré + réduction (mêmes contrôles que le bouton « Livrée »)
  perform public.valider_commande(v_cmd.id, coalesce(p_reduction, 0));
  update public.commandes set validee_le = v_quand where id = v_cmd.id;

  return json_build_object('id', v_cmd.id, 'numero', v_cmd.numero, 'total', v_st - coalesce(p_reduction, 0));
end $$;

-- ADMIN : chiffres du tableau de bord pour une période
-- p_periode : 'jour', 'semaine', 'mois' ou 'annee' (heure de Dakar)
-- ventes          = tout l'argent encaissé sur les articles (sans la livraison), réductions déduites
-- ca_soretoul     = produits propres au prix de vente + commissions des produits partenaires
--                   − réductions accordées (elles sortent de ta part)
-- a_reverser      = part des partenaires (prix encaissé − commission)
-- benefice_estime = ca_soretoul − coût de revient des produits propres, calculé sur
--                   les articles dont le coût est connu ; articles_sans_cout dit
--                   combien d'articles vendus n'ont pas encore de coût
drop function if exists public.stats_admin();
create or replace function public.stats_admin(p_periode text default 'mois')
returns json language plpgsql stable security definer set search_path = '' as $$
declare
  v_local  timestamp := now() at time zone 'Africa/Dakar';
  v_debut  timestamptz;
  v        record;
  v_red    integer;
begin
  if not public.is_admin() then
    raise exception 'Accès refusé.' using errcode = '42501';
  end if;
  v_debut := case p_periode
    when 'jour'    then date_trunc('day',   v_local)
    when 'semaine' then date_trunc('week',  v_local)   -- semaine du lundi au dimanche
    when 'annee'   then date_trunc('year',  v_local)
    else                date_trunc('month', v_local)
  end at time zone 'Africa/Dakar';

  select count(distinct c.id)                                         as commandes,
         coalesce(sum(l.sous_total), 0)                               as ventes,
         coalesce(sum(l.part_soretoul), 0)                            as ca_soretoul,
         coalesce(sum(l.a_reverser), 0)                               as a_reverser,
         coalesce(sum(l.part_soretoul) filter (where l.type_vente = 'commission'), 0) as commissions,
         coalesce(sum(l.quantite)      filter (where l.type_vente = 'commission'), 0) as articles_partenaires,
         coalesce(sum(l.cout_unitaire * l.quantite) filter (where coalesce(l.type_vente, 'propre') = 'propre'), 0) as cout_propre,
         coalesce(sum(l.part_soretoul - coalesce(l.cout_unitaire * l.quantite, 0))
                  filter (where l.type_vente = 'commission' or l.cout_unitaire is not null), 0) as benefice_connu,
         coalesce(sum(l.quantite) filter (where coalesce(l.type_vente, 'propre') = 'propre' and l.cout_unitaire is null), 0) as sans_cout
    into v
    from public.commandes c
    join public.commande_lignes l on l.commande_id = c.id
   where c.statut = 'VALIDEE' and c.validee_le >= v_debut;

  select coalesce(sum(reduction), 0) into v_red
    from public.commandes where statut = 'VALIDEE' and validee_le >= v_debut;
  v.ventes      := v.ventes - v_red;
  v.ca_soretoul := v.ca_soretoul - v_red;

  return json_build_object(
    'periode',              p_periode,
    'depuis',               v_debut,
    'commandes_livrees',    v.commandes,
    'reductions',           v_red,
    'ventes',               v.ventes,
    'ca_soretoul',          v.ca_soretoul,
    'a_reverser',           v.a_reverser,
    'commissions',          v.commissions,
    'articles_partenaires', v.articles_partenaires,
    'cout_propre',          v.cout_propre,
    'benefice_estime',      v.benefice_connu - v_red,
    'articles_sans_cout',   v.sans_cout,
    'panier_moyen',         case when v.commandes > 0 then round(v.ventes::numeric / v.commandes) else 0 end,
    'commandes_en_attente', (select count(*) from public.commandes where statut = 'EN_ATTENTE')
  );
end $$;

-- ADMIN : tous les produits avec les infos réservées à l'admin
-- (coût d'achat, commission, stock disponible des packs, coût de revient)
create or replace function public.produits_admin()
returns json language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_admin() then
    raise exception 'Accès refusé.' using errcode = '42501';
  end if;
  return coalesce((
    select json_agg(x order by x.ordre, x.id)
    from (select p.*,
                 public.stock_disponible(p.id) as stock_disponible,
                 public.cout_revient(p.id)     as cout_revient
            from public.produits p) x), '[]'::json);
end $$;

-- ADMIN : les commandes avec leurs lignes (et la part Soretoul / partenaire de chaque ligne)
create or replace function public.commandes_admin(p_limite integer default 2000)
returns json language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_admin() then
    raise exception 'Accès refusé.' using errcode = '42501';
  end if;
  return coalesce((
    select json_agg(x order by x.created_at desc)
    from (select c.*,
                 (select coalesce(json_agg(json_build_object(
                           'nom_produit', l.nom_produit, 'quantite', l.quantite,
                           'prix_unitaire', l.prix_unitaire, 'produit_id', l.produit_id,
                           'type_vente', coalesce(l.type_vente, 'propre'),
                           'commission_unitaire', l.commission_unitaire,
                           'cout_unitaire', l.cout_unitaire,
                           'part_soretoul', l.part_soretoul, 'a_reverser', l.a_reverser) order by l.id), '[]'::json)
                    from public.commande_lignes l where l.commande_id = c.id) as commande_lignes
            from public.commandes c
           order by c.created_at desc
           limit least(greatest(coalesce(p_limite, 2000), 1), 5000)) x), '[]'::json);
end $$;


-- ---------------------------------------------------------------------
-- 4. SÉCURITÉ : droits et Row Level Security (RLS)
-- ---------------------------------------------------------------------
-- Rappel : la clé « anon » est publique (elle est dans js/config.js).
-- La vraie protection, ce sont les règles ci-dessous.

alter table public.profiles        enable row level security;
alter table public.produits        enable row level security;
alter table public.pack_composants enable row level security;
alter table public.zones_livraison enable row level security;
alter table public.commandes       enable row level security;
alter table public.commande_lignes enable row level security;
alter table public.caisse_mouvements enable row level security;

-- 4a. Droits de base (défense en profondeur, en plus de RLS)
-- Un visiteur non connecté (anon) peut seulement LIRE les produits et les zones.
revoke insert, update, delete, truncate on all tables in schema public from anon;
-- Commandes : aucune écriture directe, tout passe par les fonctions ci-dessus.
revoke insert, update, delete, truncate on public.commandes, public.commande_lignes from authenticated;
-- Profils : un client peut modifier seulement ces colonnes,
-- donc jamais son rôle (pas d'auto-promotion « admin »).
revoke insert, update, delete, truncate on public.profiles from authenticated;
grant update (nom, telephone, quartier, zone, accepte_marketing) on public.profiles to authenticated;

-- Fonctions internes : pas appelables depuis le site
revoke execute on function public.besoins_stock(uuid)                   from public, anon, authenticated;
revoke execute on function public.livrer_interne(uuid, integer)         from public, anon, authenticated;
revoke execute on function public.cout_revient(bigint)                  from public, anon, authenticated;
revoke execute on function public.ajouter_lignes(uuid, jsonb)           from public, anon, authenticated;
revoke execute on function public.maj_updated_at()                      from public, anon, authenticated;
revoke execute on function public.creer_profil_nouvel_utilisateur()     from public, anon, authenticated;
revoke execute on function public.synchroniser_email_profil()           from public, anon, authenticated;
-- Fonctions utilisables depuis le site (chacune vérifie elle-même les droits)
grant execute on function public.creer_commande(text, text, text, text, text, jsonb, text, text, boolean, text) to anon, authenticated;
grant execute on function public.stock_disponible(bigint)  to anon, authenticated;
grant execute on function public.is_admin()                to anon, authenticated;
grant execute on function public.valider_commande(uuid, integer) to authenticated;
revoke execute on function public.valider_commande(uuid, integer) from public, anon;
grant execute on function public.annuler_commande(uuid)    to authenticated;
revoke execute on function public.annuler_commande(uuid) from public, anon;
grant execute on function public.stats_admin(text)         to authenticated;
grant execute on function public.produits_admin()          to authenticated;
grant execute on function public.commandes_admin(integer)  to authenticated;
grant execute on function public.vente_directe(jsonb, date, integer, text, text, text, text) to authenticated;
revoke execute on function public.vente_directe(jsonb, date, integer, text, text, text, text) from public, anon;
-- Caisse : jamais visible par un visiteur
revoke all on public.caisse_mouvements from anon;
revoke execute on function public.stats_admin(text), public.produits_admin(), public.commandes_admin(integer) from public, anon;
grant select on public.catalogue to anon, authenticated;

-- Colonnes secrètes : le coût d'achat et la commission ne sont lisibles
-- que par l'admin (via produits_admin et commandes_admin ci-dessus).
revoke select on public.produits from anon, authenticated;
grant select (id, slug, nom, description, prix, prix_barre, stock_restant, est_pack, image, badge,
              guide, actif, ordre, categorie, type_vente, created_at, updated_at)
  on public.produits to anon, authenticated;
revoke select on public.commande_lignes from anon, authenticated;
grant select (id, commande_id, produit_id, nom_produit, prix_unitaire, quantite, sous_total)
  on public.commande_lignes to authenticated;

-- 4b. PROFILES
drop policy if exists "profil : lecture du sien ou admin" on public.profiles;
create policy "profil : lecture du sien ou admin" on public.profiles
  for select to authenticated
  using (id = (select auth.uid()) or (select public.is_admin()));

drop policy if exists "profil : modification du sien" on public.profiles;
create policy "profil : modification du sien" on public.profiles
  for update to authenticated
  using (id = (select auth.uid()))
  with check (id = (select auth.uid()));
-- (La création du profil se fait par le trigger d'inscription, pas par le site.)

-- 4c. PRODUITS : lecture publique des produits actifs, écriture admin
drop policy if exists "produits : lecture publique" on public.produits;
create policy "produits : lecture publique" on public.produits
  for select to anon, authenticated
  using (actif or (select public.is_admin()));

drop policy if exists "produits : ajout admin" on public.produits;
create policy "produits : ajout admin" on public.produits
  for insert to authenticated with check ((select public.is_admin()));

drop policy if exists "produits : modification admin" on public.produits;
create policy "produits : modification admin" on public.produits
  for update to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));

drop policy if exists "produits : suppression admin" on public.produits;
create policy "produits : suppression admin" on public.produits
  for delete to authenticated using ((select public.is_admin()));

-- 4d. PACK_COMPOSANTS : lecture publique, écriture admin
drop policy if exists "packs : lecture publique" on public.pack_composants;
create policy "packs : lecture publique" on public.pack_composants
  for select to anon, authenticated using (true);

drop policy if exists "packs : gestion admin" on public.pack_composants;
create policy "packs : gestion admin" on public.pack_composants
  for all to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));

-- 4e. ZONES DE LIVRAISON : lecture publique, écriture admin
drop policy if exists "zones : lecture publique" on public.zones_livraison;
create policy "zones : lecture publique" on public.zones_livraison
  for select to anon, authenticated using (true);

drop policy if exists "zones : gestion admin" on public.zones_livraison;
create policy "zones : gestion admin" on public.zones_livraison
  for all to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));

-- 4f. COMMANDES : le client voit les siennes, l'admin voit tout
drop policy if exists "commandes : lecture des siennes ou admin" on public.commandes;
create policy "commandes : lecture des siennes ou admin" on public.commandes
  for select to authenticated
  using (user_id = (select auth.uid()) or (select public.is_admin()));

drop policy if exists "lignes : lecture des siennes ou admin" on public.commande_lignes;
create policy "lignes : lecture des siennes ou admin" on public.commande_lignes
  for select to authenticated
  using (
    (select public.is_admin())
    or exists (select 1 from public.commandes c
               where c.id = commande_id and c.user_id = (select auth.uid()))
  );

-- 4f bis. CAISSE : seulement l'admin (lire, ajouter, supprimer)
drop policy if exists "caisse : admin seulement" on public.caisse_mouvements;
create policy "caisse : admin seulement" on public.caisse_mouvements
  for all to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));

-- 4g. Temps réel : le client voit le statut de ses commandes changer,
-- et l'admin voit arriver les nouvelles commandes sans recharger.
-- (Supabase applique les mêmes règles RLS au temps réel.)
do $$
begin
  if not exists (select 1 from pg_publication_tables
                 where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'commandes') then
    alter publication supabase_realtime add table public.commandes;
  end if;
end $$;


-- ---------------------------------------------------------------------
-- 5. TES PRODUITS, TES PACKS ET TES ZONES
-- ---------------------------------------------------------------------
-- Les « slug » doivent rester les mêmes que dans js/catalogue.js.
-- Prix, prix barré et stock se changent ensuite dans ta page Admin.

-- 5a. Mise à jour d'une installation de la version 1 (ancien Pack Complet à 16 900 F) :
-- l'ancien « Pack Complet » devient le « Pack Essentiel », sans perdre ses commandes.
do $$
begin
  if exists (select 1 from public.produits where slug = 'pack-complet' and prix = 16900)
     and not exists (select 1 from public.produits where slug = 'pack-essentiel') then
    update public.produits
       set slug = 'pack-essentiel', nom = 'Pack Essentiel', prix_barre = 20800, badge = 'Best-seller',
           image = 'images/pack-essentiel.jpg', guide = 'hydropulseur', ordre = 2
     where slug = 'pack-complet';
    -- Packs Duo : prix barrés et nom court
    update public.produits set prix_barre = 15800, nom = 'Pack Duo Hydropulseur + Brosse', guide = 'hydropulseur', ordre = 3
     where slug = 'pack-duo-hydro-brosse' and prix_barre is null;
    update public.produits set prix_barre = 16500, guide = 'hydropulseur', ordre = 4
     where slug = 'pack-duo-hydro-gratte' and prix_barre is null;
  end if;
  -- Nouvelles adresses des photos et de la page Utilisation
  update public.produits set image = replace(image, 'images/', 'images/produits/')
   where image like 'images/%' and image not like 'images/produits/%';
  update public.produits set guide = 'brosse-electrique' where guide = 'brosse';
end $$;

-- 5b. Produits propres (stocks de départ)
insert into public.produits (slug, nom, description, prix, prix_barre, stock_restant, est_pack, image, badge, guide, categorie, ordre) values
  ('hydropulseur', 'Hydropulseur dentaire',
   'Un jet d''eau qui nettoie entre les dents et sous les gencives, là où la brosse ne passe pas. Rechargeable, 3 modes, 4 embouts.',
   11500, null, 43, false, 'images/produits/hydropulseur.jpg', null, 'hydropulseur', 'hygiene', 10),
  ('brosse-electrique', 'Brosse à dents électrique',
   'Brossage plus efficace qu''une brosse manuelle. Rechargeable, minuterie 2 minutes, 4 têtes de rechange.',
   4300, null, 36, false, 'images/produits/brosse.jpg', null, 'brosse-electrique', 'hygiene', 20),
  ('gratte-langue', 'Gratte-langue 3 en 1 inoxydable',
   'Enlève les dépôts sur la langue, principale cause de mauvaise haleine. 3 formes en acier inoxydable + étui.',
   5000, null, 27, false, 'images/produits/gratte-langue.jpg', null, 'gratte-langue', 'hygiene', 30),
  ('sterilisateur', 'Stérilisateur de brosses à dents',
   'Désinfecte les brosses à dents avec la lumière UV et distribue le dentifrice.',
   5000, null, 3, false, 'images/produits/sterilisateur.jpg', null, 'sterilisateur', 'hygiene', 40)
on conflict (slug) do nothing;

-- 5b bis. Produits PARTENAIRES en commission : 2 000 F pour toi à chaque vente,
-- le reste est à reverser au partenaire. Stock = stock indicatif en dépôt chez toi.
insert into public.produits (slug, nom, description, prix, prix_barre, stock_restant, est_pack, image, badge, guide, categorie, ordre,
                             type_vente, commission_unitaire) values
  ('masseur', 'Masseur chauffant',
   'Chaleur + massage pour le genou, l''épaule ou le coude.',
   15000, null, 10, false, 'images/produits/masseur.jpg', null, 'masseur', 'bien-etre', 50, 'commission', 2000),
  ('lampe-led', 'Lampe LED projecteur',
   'Effet aurore boréale pour une ambiance douce dans ta chambre.',
   9900, null, 10, false, 'images/produits/lampe-led.jpg', null, 'lampe-led', 'bien-etre', 60, 'commission', 2000)
on conflict (slug) do nothing;

-- Installation déjà faite (version 2) : Masseur et Lampe LED passent en commission,
-- une seule fois (si tu changes la commission ensuite, elle n'est pas écrasée).
-- La Lampe LED repart avec un stock indicatif de 10.
update public.produits
   set stock_restant = case when slug = 'lampe-led' then 10 else stock_restant end
 where slug in ('masseur', 'lampe-led') and type_vente = 'propre' and commission_unitaire is null;
update public.produits
   set type_vente = 'commission', commission_unitaire = 2000
 where slug in ('masseur', 'lampe-led') and type_vente = 'propre' and commission_unitaire is null;

-- Anciennes lignes de commande (avant la version 3) : on recopie le type de vente
update public.commande_lignes l
   set type_vente = p.type_vente,
       commission_unitaire = case when p.type_vente = 'commission' then p.commission_unitaire end
  from public.produits p
 where p.id = l.produit_id and l.type_vente is null;
update public.commande_lignes set type_vente = 'propre' where type_vente is null;

-- 5c. Packs (pas de stock propre : il dépend des produits qu'ils contiennent)
insert into public.produits (slug, nom, description, prix, prix_barre, stock_restant, est_pack, image, badge, guide, categorie, ordre) values
  ('pack-complet', 'Pack Complet',
   'Hydropulseur + Brosse électrique + Gratte-langue + Stérilisateur + 3 sticks bain de bouche offerts.',
   21900, 25800, 0, true, 'images/produits/pack-complet.jpg', 'Le plus complet', 'hydropulseur', 'packs', 1),
  ('pack-essentiel', 'Pack Essentiel',
   'Hydropulseur + Brosse électrique + Gratte-langue + 3 sticks bain de bouche offerts.',
   16900, 20800, 0, true, 'images/produits/pack-essentiel.jpg', 'Best-seller', 'hydropulseur', 'packs', 2),
  ('pack-duo-hydro-brosse', 'Pack Duo Hydropulseur + Brosse',
   'Hydropulseur + Brosse électrique + 3 sticks bain de bouche offerts.',
   15000, 15800, 0, true, 'images/produits/pack-duo-hydro-brosse.jpg', null, 'hydropulseur', 'packs', 3),
  ('pack-duo-hydro-gratte', 'Pack Duo Hydropulseur + Gratte-langue',
   'Hydropulseur + Gratte-langue 3 en 1 + 3 sticks bain de bouche offerts.',
   15500, 16500, 0, true, 'images/produits/pack-duo-hydro-gratte.jpg', null, 'hydropulseur', 'packs', 4)
on conflict (slug) do nothing;
update public.produits set categorie = 'packs' where est_pack and categorie <> 'packs';

-- 5d. Contenu des packs (les sticks offerts ne sont pas suivis en stock)
insert into public.pack_composants (pack_id, composant_id, quantite)
select p.id, c.id, 1
from (values
        ('pack-complet',          'hydropulseur'),
        ('pack-complet',          'brosse-electrique'),
        ('pack-complet',          'gratte-langue'),
        ('pack-complet',          'sterilisateur'),
        ('pack-essentiel',        'hydropulseur'),
        ('pack-essentiel',        'brosse-electrique'),
        ('pack-essentiel',        'gratte-langue'),
        ('pack-duo-hydro-brosse', 'hydropulseur'),
        ('pack-duo-hydro-brosse', 'brosse-electrique'),
        ('pack-duo-hydro-gratte', 'hydropulseur'),
        ('pack-duo-hydro-gratte', 'gratte-langue')
     ) as v(pack_slug, comp_slug)
join public.produits p on p.slug = v.pack_slug
join public.produits c on c.slug = v.comp_slug
on conflict do nothing;

-- 5e. Zones de livraison (les frais se changent ensuite ici ou dans la table)
insert into public.zones_livraison (id, nom, frais, avant_envoi, ordre) values
  ('rufisque',   'Rufisque',                             1000, false, 1),
  ('dakar',      'Dakar',                                2500, false, 2),
  ('dakar-loin', 'Dakar zones éloignées (Ngor, Ouakam…)', 3000, false, 3),
  ('regions',    'Régions (Thiès, Mbour, …)',            null, true,  4)
on conflict (id) do nothing;


-- =====================================================================
--  DERNIÈRE ÉTAPE : DEVENIR ADMINISTRATEUR
--  1. Crée ton compte sur le site (page « Mon compte »), avec ton e-mail,
--     et clique sur le lien de confirmation reçu par e-mail.
--  2. Reviens ici, remplace l'e-mail ci-dessous par le tien, enlève
--     les deux tirets « -- » au début de la ligne, puis clique sur Run.
-- =====================================================================
-- update public.profiles set role = 'admin' where email = 'TON-EMAIL@exemple.com';
--
--  3. Ensuite, si tu les as (fichiers privés, jamais sur GitHub) :
--     prive/02_couts_prives.sql  puis  prive/03_ventes_reelles.sql
--     (tes coûts de revient, puis tes ventes et ta caisse du Google Sheet)


-- =====================================================================
--  ADMIN : MODIFIER UNE COMMANDE (bouton « Modifier » de l'onglet Commandes)
--  Change les articles et les quantités, le client, le téléphone, l'adresse,
--  la zone de livraison, le mode de paiement, la réduction et la note.
--    EN_ATTENTE : le stock n'a pas encore été retiré → on remplace les lignes.
--    VALIDEE    : le stock a déjà été retiré → on remet l'ancien stock, on
--                 remplace les lignes, puis on retire le nouveau stock.
--                 S'il manque du stock, RIEN n'est changé (message clair).
--    ANNULEE    : refusé.
--  Un article déjà dans la commande garde son ancien prix (le prix commandé).
--  p_articles : [{"slug": "hydropulseur", "quantite": 1}, ...]
--  p_zone     : identifiant de la zone (ex. 'rufisque') ; vide possible
--               seulement pour une vente ajoutée à la main (pas de livraison)
--  p_date           : jour de la commande (vide = on ne change pas)
--  p_date_livraison : jour de livraison d'une commande du site déjà livrée
--                     (c'est ce jour-là que la vente compte dans le tableau de bord).
--                     Vente ajoutée à la main : la livraison suit p_date.
--  Jour inchangé = l'heure d'origine est gardée. Jour changé : aujourd'hui = maintenant,
--  autre jour = midi ce jour-là (comme « Ajouter une vente »).
-- =====================================================================
-- Ancienne version (sans les dates) remplacée par celle du dessous
drop function if exists public.modifier_commande(uuid, jsonb, text, text, text, text, text, integer, text);
create or replace function public.modifier_commande(
  p_commande_id    uuid,
  p_articles       jsonb,
  p_nom            text,
  p_telephone      text,
  p_adresse        text,
  p_zone           text,
  p_mode_paiement  text,
  p_reduction      integer default 0,
  p_note           text    default null,
  p_date           date    default null,
  p_date_livraison date    default null
)
returns json language plpgsql security definer set search_path = '' as $$
declare
  v_auj     date := (now() at time zone 'Africa/Dakar')::date;
  v_quand   timestamptz;
  v_livree  timestamptz;
  v_cmd     public.commandes;
  v_nom     text := trim(coalesce(p_nom, ''));
  v_tel     text := nullif(regexp_replace(coalesce(p_telephone, ''), '[^0-9+]', '', 'g'), '');
  v_adresse text := nullif(trim(coalesce(p_adresse, '')), '');
  v_zone    public.zones_livraison;
  v_frais   integer;
  v_anciens jsonb;
  v_st      integer;
  v_red     integer := coalesce(p_reduction, 0);
  r         record;
  v_nom_p   text;
  v_reste   integer;
begin
  if not public.is_admin() then
    raise exception 'Accès refusé.' using errcode = '42501';
  end if;

  -- « for update » : la commande est bloquée pendant la modification
  -- (deux clics rapides ne retirent pas le stock deux fois)
  select * into v_cmd from public.commandes where id = p_commande_id for update;
  if not found then raise exception 'Commande introuvable.'; end if;
  if v_cmd.statut = 'ANNULEE' then
    raise exception 'Cette commande est annulée : elle ne peut plus être modifiée.';
  end if;

  -- Vérifications
  if p_articles is null or jsonb_typeof(p_articles) <> 'array' or jsonb_array_length(p_articles) = 0 then
    raise exception 'La commande doit contenir au moins un article.';
  end if;
  if char_length(v_nom) < 2 or char_length(v_nom) > 100 then
    raise exception 'Le nom du client doit faire entre 2 et 100 lettres.';
  end if;
  -- Numéro sénégalais à 9 chiffres saisi sans indicatif : on ajoute +221
  if v_tel ~ '^[0-9]{9}$' then v_tel := '+221' || v_tel; end if;
  if v_tel is not null and v_tel !~ '^\+?[0-9]{8,15}$' then
    raise exception 'Vérifie le numéro de téléphone du client.';
  end if;
  if v_tel is null and v_cmd.canal = 'SITE' then
    raise exception 'Indique le numéro de téléphone du client.';
  end if;
  if v_adresse is not null and char_length(v_adresse) not between 3 and 300 then
    raise exception 'L''adresse doit faire entre 3 et 300 caractères.';
  end if;
  if v_adresse is null and v_cmd.canal = 'SITE' then
    raise exception 'Indique l''adresse de livraison.';
  end if;
  if coalesce(p_mode_paiement, '') not in ('LIVRAISON', 'WAVE', 'ORANGE_MONEY', 'ESPECES') then
    raise exception 'Mode de paiement inconnu.';
  end if;
  if nullif(trim(coalesce(p_zone, '')), '') is not null then
    select * into v_zone from public.zones_livraison where id = trim(p_zone);
    if not found then raise exception 'Zone de livraison inconnue.'; end if;
    v_frais := v_zone.frais;          -- vide = à confirmer (régions), comme creer_commande
  elsif v_cmd.canal = 'SITE' then
    raise exception 'Choisis la zone de livraison.';
  else
    v_frais := 0;                     -- vente ajoutée à la main, sans livraison
  end if;

  -- Dates
  v_quand  := v_cmd.created_at;
  v_livree := v_cmd.validee_le;
  if p_date is not null then
    if p_date > v_auj then raise exception 'La date de la commande ne peut pas être dans le futur.'; end if;
    if p_date < v_auj - 3650 then raise exception 'Vérifie la date de la commande.'; end if;
    if p_date <> (v_cmd.created_at at time zone 'Africa/Dakar')::date then
      v_quand := case when p_date = v_auj then now()
                      else (p_date + time '12:00') at time zone 'Africa/Dakar' end;
    end if;
  end if;
  if v_cmd.statut = 'VALIDEE' then
    if v_cmd.canal = 'MANUEL' then
      v_livree := v_quand;            -- vente ajoutée à la main : livrée le jour de la vente
    elsif p_date_livraison is not null then
      if p_date_livraison > v_auj then raise exception 'La date de livraison ne peut pas être dans le futur.'; end if;
      if v_livree is null or p_date_livraison <> (v_livree at time zone 'Africa/Dakar')::date then
        v_livree := case when p_date_livraison = v_auj then now()
                         else (p_date_livraison + time '12:00') at time zone 'Africa/Dakar' end;
      end if;
    end if;
    if (v_livree at time zone 'Africa/Dakar')::date < (v_quand at time zone 'Africa/Dakar')::date then
      raise exception 'La date de livraison ne peut pas être avant la date de la commande.';
    end if;
  end if;

  -- On garde les anciens prix de chaque produit (pour les remettre plus bas)
  select coalesce(jsonb_object_agg(l.produit_id::text, jsonb_build_object(
           'prix', l.prix_unitaire, 'type', l.type_vente,
           'commission', l.commission_unitaire, 'cout', l.cout_unitaire)), '{}'::jsonb)
    into v_anciens
    from (select distinct on (produit_id) produit_id, prix_unitaire, type_vente, commission_unitaire, cout_unitaire
            from public.commande_lignes
           where commande_id = p_commande_id and produit_id is not null
           order by produit_id, id) l;

  -- Commande déjà livrée : on remet d'abord en stock ce qu'elle avait retiré
  if v_cmd.statut = 'VALIDEE' then
    for r in select * from public.besoins_stock(p_commande_id) loop
      update public.produits set stock_restant = stock_restant + r.qte where id = r.produit_id;
    end loop;
  end if;

  -- Nouvelles lignes à la place des anciennes (prix relus, stock vérifié)
  delete from public.commande_lignes where commande_id = p_commande_id;
  perform public.ajouter_lignes(p_commande_id, p_articles);

  -- Un article qui était déjà dans la commande garde son ancien prix
  update public.commande_lignes l
     set prix_unitaire       = (o.a ->> 'prix')::integer,
         type_vente          = coalesce(o.a ->> 'type', l.type_vente),
         commission_unitaire = (o.a ->> 'commission')::integer,
         cout_unitaire       = coalesce((o.a ->> 'cout')::integer, l.cout_unitaire)
    from (select e.key::bigint as produit_id, e.value as a from jsonb_each(v_anciens) e) o
   where l.commande_id = p_commande_id and l.produit_id = o.produit_id;

  select coalesce(sum(sous_total), 0)::integer into v_st
    from public.commande_lignes where commande_id = p_commande_id;
  if v_red < 0 or v_red > v_st then
    raise exception 'La réduction doit être entre 0 et % F.', v_st;
  end if;

  -- Commande déjà livrée : on retire le stock des nouveaux articles
  if v_cmd.statut = 'VALIDEE' then
    for r in select * from public.besoins_stock(p_commande_id) loop
      update public.produits
         set stock_restant = stock_restant - r.qte
       where id = r.produit_id and stock_restant >= r.qte;
      if not found then
        select nom, stock_restant into v_nom_p, v_reste from public.produits where id = r.produit_id;
        raise exception 'Stock insuffisant pour « % » : il en reste %, il en faut %. Rien n''a été changé.', v_nom_p, v_reste, r.qte;
      end if;
    end loop;
    -- Coût de revient des nouveaux articles (comme au moment de « Livrée »)
    update public.commande_lignes l
       set cout_unitaire = public.cout_revient(l.produit_id)
     where l.commande_id = p_commande_id and l.cout_unitaire is null
       and coalesce(l.type_vente, 'propre') = 'propre' and l.produit_id is not null;
  end if;

  update public.commandes
     set nom_client      = v_nom,
         telephone       = v_tel,
         adresse         = v_adresse,
         zone            = v_zone.nom,
         mode_paiement   = p_mode_paiement,
         note            = nullif(left(trim(coalesce(p_note, '')), 500), ''),
         reduction       = v_red,
         sous_total      = v_st,
         frais_livraison = v_frais,
         total           = v_st + coalesce(v_frais, 0),
         created_at      = v_quand,
         validee_le      = v_livree
   where id = p_commande_id;

  return json_build_object(
    'id', v_cmd.id, 'numero', v_cmd.numero, 'statut', v_cmd.statut,
    'sous_total', v_st, 'frais_livraison', v_frais, 'reduction', v_red,
    'total', v_st + coalesce(v_frais, 0));
end $$;

revoke execute on function public.modifier_commande(uuid, jsonb, text, text, text, text, text, integer, text, date, date) from public, anon;
grant  execute on function public.modifier_commande(uuid, jsonb, text, text, text, text, text, integer, text, date, date) to authenticated;


-- =====================================================================
--  COPIE AUTOMATIQUE VERS GOOGLE SHEET (lecture seule)
--  Le Google Sheet « copie automatique » lit tes données avec une CLÉ
--  rangée dans son script (jamais sur le site, jamais sur GitHub).
--  Cette clé permet seulement de LIRE : elle ne peut rien modifier.
--  Créer ou changer la clé (l'ancienne ne marche plus) : dans le SQL Editor,
--      select public.nouvelle_cle_export();
--  puis copie le résultat dans le Google Sheet (menu Soretoul > Régler la clé).
-- =====================================================================

-- La base garde seulement l'empreinte de la clé (comme un mot de passe)
create table if not exists public.cles_export (
  id         bigint generated always as identity primary key,
  empreinte  text not null unique,
  created_at timestamptz not null default now()
);
alter table public.cles_export enable row level security;   -- aucune règle : personne ne la lit depuis le site
revoke all on public.cles_export from anon, authenticated;

-- Crée une nouvelle clé (à lancer dans le SQL Editor). Pas appelable depuis le site.
create or replace function public.nouvelle_cle_export()
returns text language plpgsql security definer set search_path = '' as $$
declare
  v_cle text := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
begin
  delete from public.cles_export where true;   -- une seule clé valable à la fois
  insert into public.cles_export (empreinte) values (encode(sha256(convert_to(v_cle, 'UTF8')), 'hex'));
  return v_cle;
end $$;
revoke execute on function public.nouvelle_cle_export() from public, anon, authenticated;

-- Tout ce dont le Google Sheet a besoin, en une seule lecture
create or replace function public.export_google_sheet(p_cle text)
returns json language plpgsql stable security definer set search_path = '' as $$
begin
  if p_cle is null or char_length(p_cle) < 32 or not exists (
       select 1 from public.cles_export
        where empreinte = encode(sha256(convert_to(p_cle, 'UTF8')), 'hex')) then
    raise exception 'Clé refusée.' using errcode = '42501';
  end if;
  return json_build_object(
    'genere_le', now(),
    'produits', coalesce((select json_agg(x order by x.ordre, x.id) from (
        select p.id, p.slug, p.nom, p.est_pack, p.categorie, p.type_vente, p.prix, p.prix_barre,
               p.cout_achat, p.cout_extra, p.commission_unitaire, p.stock_restant, p.seuil_alerte,
               p.actif, p.ordre,
               public.stock_disponible(p.id) as stock_disponible,
               public.cout_revient(p.id)     as cout_revient
          from public.produits p) x), '[]'::json),
    'commandes', coalesce((select json_agg(x order by x.created_at) from (
        select c.id, c.numero, c.created_at, c.validee_le, c.statut, c.canal, c.nom_client, c.telephone,
               c.adresse, c.localisation, c.zone, c.mode_paiement, c.sous_total, c.reduction, c.frais_livraison, c.total, c.note,
               (select nullif(coalesce(nullif(pr.nom, ''), pr.email), '') from public.profiles pr where pr.id = c.livreur_id) as livreur,
               (select coalesce(json_agg(json_build_object(
                         'produit_id', l.produit_id, 'nom_produit', l.nom_produit, 'quantite', l.quantite,
                         'prix_unitaire', l.prix_unitaire, 'sous_total', l.sous_total,
                         'type_vente', coalesce(l.type_vente, 'propre'),
                         'commission_unitaire', l.commission_unitaire, 'cout_unitaire', l.cout_unitaire,
                         'part_soretoul', l.part_soretoul, 'a_reverser', l.a_reverser,
                         'est_pack', coalesce((select pr.est_pack from public.produits pr where pr.id = l.produit_id), false)
                       ) order by l.id), '[]'::json)
                  from public.commande_lignes l where l.commande_id = c.id) as lignes
          from public.commandes c) x), '[]'::json),
    'caisse', coalesce((select json_agg(m order by m.le, m.id) from public.caisse_mouvements m), '[]'::json)
  );
end $$;
revoke execute on function public.export_google_sheet(text) from public;
grant  execute on function public.export_google_sheet(text) to anon, authenticated;

-- =====================================================================
--  ESPACE LIVREUR (page livreur.html)
--  - Toi (admin) : tu nommes un livreur avec l'e-mail de son compte.
--  - Chaque livreur voit TOUTES les commandes en attente pas encore prises
--    (quartier, articles, montant) et touche « Je suis en route » : elle
--    disparaît alors de la liste des autres livreurs. Le téléphone et la
--    localisation de la cliente s'affichent seulement une fois prise.
--  - Tu peux aussi donner une commande à un livreur depuis l'Admin.
--  - Jamais les coûts, les bénéfices ni la caisse.
--  - Il touche « Livrée » : même calcul que ton bouton (stock retiré).
-- =====================================================================

-- Vrai si l'utilisateur connecté est livreur
create or replace function public.is_livreur()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.profiles
    where id = (select auth.uid()) and role = 'livreur'
  );
$$;

-- ADMIN : nommer un livreur (il crée d'abord son compte sur la page « Mon compte »)
create or replace function public.nommer_livreur(p_email text)
returns json language plpgsql security definer set search_path = '' as $$
declare
  v_p public.profiles;
begin
  if not public.is_admin() then
    raise exception 'Accès refusé.' using errcode = '42501';
  end if;
  select * into v_p from public.profiles
   where lower(email) = lower(trim(coalesce(p_email, ''))) limit 1;
  if not found then
    raise exception 'Aucun compte avec cet e-mail. Le livreur doit d''abord créer son compte sur la page « Mon compte » du site (et confirmer son e-mail).';
  end if;
  if v_p.role = 'admin' then
    raise exception 'Ce compte est administrateur : il ne peut pas devenir livreur.';
  end if;
  update public.profiles set role = 'livreur' where id = v_p.id;
  return json_build_object('id', v_p.id, 'nom', v_p.nom, 'email', v_p.email, 'role', 'livreur');
end $$;

-- ADMIN : retirer un livreur (ses commandes pas encore livrées ne sont plus confiées)
create or replace function public.retirer_livreur(p_livreur_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then
    raise exception 'Accès refusé.' using errcode = '42501';
  end if;
  update public.profiles set role = 'client' where id = p_livreur_id and role = 'livreur';
  update public.commandes set livreur_id = null, confiee_le = null, en_route_le = null
   where livreur_id = p_livreur_id and statut = 'EN_ATTENTE';
end $$;

-- ADMIN : confier une commande à un livreur (vide = ne plus la confier)
create or replace function public.confier_commande(p_commande_id uuid, p_livreur_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_statut text;
begin
  if not public.is_admin() then
    raise exception 'Accès refusé.' using errcode = '42501';
  end if;
  select statut into v_statut from public.commandes where id = p_commande_id for update;
  if not found then raise exception 'Commande introuvable.'; end if;
  if v_statut <> 'EN_ATTENTE' then
    raise exception 'Seule une commande en attente peut être confiée à un livreur.';
  end if;
  if p_livreur_id is not null and not exists (
       select 1 from public.profiles where id = p_livreur_id and role = 'livreur') then
    raise exception 'Ce livreur n''existe plus.';
  end if;
  update public.commandes
     set livreur_id = p_livreur_id,
         confiee_le = case when p_livreur_id is null then null else now() end,
         en_route_le = null
   where id = p_commande_id;
end $$;

-- LIVREUR : les commandes en attente pas encore prises, les siennes,
-- et celles qu'il a livrées aujourd'hui (heure de Dakar)
create or replace function public.commandes_livreur()
returns json language plpgsql stable security definer set search_path = '' as $$
declare
  v_moi uuid := (select auth.uid());
begin
  if not public.is_livreur() then
    raise exception 'Accès refusé.' using errcode = '42501';
  end if;
  return json_build_object(
    'nom', (select nullif(nom, '') from public.profiles where id = v_moi),
    'commandes', coalesce((select json_agg(x order by x.statut, x.a_moi desc, x.created_at) from (
        select c.id, c.numero, c.statut, c.created_at, c.confiee_le, c.en_route_le, c.validee_le,
               c.signalement, c.signale_le, case when c.livreur_id = v_moi then c.signalement_note end as signalement_note,
               coalesce(c.livreur_id = v_moi, false) as a_moi,
               -- Pas encore prise : prénom seulement, ni téléphone ni localisation
               case when c.livreur_id = v_moi then c.nom_client else split_part(trim(c.nom_client), ' ', 1) end as nom_client,
               case when c.livreur_id = v_moi then c.telephone end as telephone,
               case when c.livreur_id = v_moi then c.localisation end as localisation,
               c.adresse, c.zone, c.mode_paiement, c.note,
               c.sous_total, c.reduction, c.frais_livraison, c.total,
               (select coalesce(json_agg(json_build_object('nom_produit', l.nom_produit, 'quantite', l.quantite)
                         order by l.id), '[]'::json)
                  from public.commande_lignes l where l.commande_id = c.id) as lignes
          from public.commandes c
         where (c.statut = 'EN_ATTENTE' and (c.livreur_id is null or c.livreur_id = v_moi))
            -- Toutes SES livraisons faites (les 1000 dernières), pour l'historique et les réclamations
            or c.id in (select d.id from public.commandes d
                         where d.livreur_id = v_moi and d.statut = 'VALIDEE'
                         order by d.validee_le desc nulls last limit 1000)
      ) x), '[]'::json)
  );
end $$;

-- LIVREUR : « Je suis en route » = il prend la commande (si aucun autre livreur ne l'a prise avant)
create or replace function public.prendre_commande(p_commande_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_c public.commandes;
begin
  if not public.is_livreur() then
    raise exception 'Accès refusé.' using errcode = '42501';
  end if;
  -- « for update » : si deux livreurs touchent en même temps, un seul l'obtient
  select * into v_c from public.commandes where id = p_commande_id for update;
  if not found then raise exception 'Commande introuvable.'; end if;
  if v_c.statut <> 'EN_ATTENTE' then
    raise exception 'Cette commande n''est plus en attente.';
  end if;
  if v_c.livreur_id = (select auth.uid()) then return; end if;
  if v_c.livreur_id is not null then
    raise exception 'Un autre livreur a déjà pris cette commande.';
  end if;
  update public.commandes set livreur_id = (select auth.uid()), confiee_le = now()
   where id = p_commande_id;
end $$;

-- LIVREUR : « Je ne peux pas la livrer » (elle revient dans la liste de tous)
create or replace function public.relacher_commande(p_commande_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_livreur() then
    raise exception 'Accès refusé.' using errcode = '42501';
  end if;
  update public.commandes set livreur_id = null, confiee_le = null, en_route_le = null
   where id = p_commande_id and livreur_id = (select auth.uid()) and statut = 'EN_ATTENTE';
  if not found then
    raise exception 'Cette commande n''est pas à toi ou n''est plus en attente.';
  end if;
end $$;

-- LIVREUR : « Livrée » (seulement une commande qui lui est confiée)
create or replace function public.livreur_livrer(p_commande_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_livreur() then
    raise exception 'Accès refusé.' using errcode = '42501';
  end if;
  if not exists (select 1 from public.commandes
                  where id = p_commande_id and livreur_id = (select auth.uid())) then
    raise exception 'Touche d''abord « Je suis en route » : cette commande n''est pas encore à toi.';
  end if;
  -- Même calcul que le bouton « Livrée » de l'admin ; la réduction déjà notée est gardée
  perform public.livrer_interne(p_commande_id, null);
end $$;

-- « Je suis en route » : le livreur (sa commande) ou l'admin (livraison
-- elle-même, colis envoyé en région). p_en_route = false pour annuler.
create or replace function public.marquer_en_route(p_commande_id uuid, p_en_route boolean default true)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_c public.commandes;
begin
  select * into v_c from public.commandes where id = p_commande_id for update;
  if not found then raise exception 'Commande introuvable.'; end if;
  if not public.is_admin() and not (public.is_livreur() and coalesce(v_c.livreur_id = (select auth.uid()), false)) then
    raise exception 'Touche d''abord « Je suis en route » : cette commande n''est pas encore à toi.' using errcode = '42501';
  end if;
  if v_c.statut <> 'EN_ATTENTE' then
    raise exception 'Cette commande n''est plus en attente.';
  end if;
  update public.commandes
     set en_route_le = case when coalesce(p_en_route, true) then coalesce(en_route_le, now()) end
   where id = p_commande_id;
end $$;

revoke execute on function public.marquer_en_route(uuid, boolean)    from public, anon;
grant  execute on function public.marquer_en_route(uuid, boolean)    to authenticated;

-- LIVREUR : « Injoignable / Reportée » sur SA commande en route (motif + note courte).
-- p_motif = null : il retire le signalement (erreur, ou la cliente a rappelé).
-- La commande reste « En attente » et chez lui : pas livrée, stock inchangé.
create or replace function public.livreur_signaler(p_commande_id uuid, p_motif text, p_note text default null)
returns json language plpgsql security definer set search_path = '' as $$
declare
  v_c    public.commandes;
  v_note text := nullif(trim(coalesce(p_note, '')), '');
begin
  if not public.is_livreur() then
    raise exception 'Accès refusé.' using errcode = '42501';
  end if;
  select * into v_c from public.commandes where id = p_commande_id for update;
  if not found or v_c.livreur_id is distinct from (select auth.uid()) then
    raise exception 'Touche d''abord « Je suis en route » : cette commande n''est pas encore à toi.';
  end if;
  if v_c.statut <> 'EN_ATTENTE' then
    raise exception 'Cette commande n''est plus en attente.';
  end if;
  if p_motif is not null and p_motif not in ('NE_REPOND_PAS', 'REPORTEE', 'CLIENT_ABSENT', 'ADRESSE_INTROUVABLE') then
    raise exception 'Choisis un motif.';
  end if;
  if char_length(v_note) > 200 then
    raise exception 'La note doit faire 200 caractères au plus.';
  end if;
  update public.commandes
     set signalement      = p_motif,
         signalement_note = case when p_motif is null then null else v_note end,
         signale_le       = case when p_motif is null then null else now() end
   where id = p_commande_id
   returning * into v_c;
  return json_build_object('signalement', v_c.signalement, 'signalement_note', v_c.signalement_note, 'signale_le', v_c.signale_le);
end $$;

revoke execute on function public.livreur_signaler(uuid, text, text) from public, anon;
grant  execute on function public.livreur_signaler(uuid, text, text) to authenticated;
revoke execute on function public.is_livreur()                      from public, anon;
revoke execute on function public.nommer_livreur(text)              from public, anon;
revoke execute on function public.retirer_livreur(uuid)             from public, anon;
revoke execute on function public.confier_commande(uuid, uuid)      from public, anon;
revoke execute on function public.commandes_livreur()               from public, anon;
revoke execute on function public.livreur_livrer(uuid)              from public, anon;
revoke execute on function public.prendre_commande(uuid)            from public, anon;
revoke execute on function public.relacher_commande(uuid)           from public, anon;
revoke execute on function public.livrer_interne(uuid, integer)     from public, anon, authenticated;
grant  execute on function public.is_livreur()                      to authenticated;
grant  execute on function public.nommer_livreur(text)              to authenticated;
grant  execute on function public.retirer_livreur(uuid)             to authenticated;
grant  execute on function public.confier_commande(uuid, uuid)      to authenticated;
grant  execute on function public.commandes_livreur()               to authenticated;
grant  execute on function public.livreur_livrer(uuid)              to authenticated;
grant  execute on function public.prendre_commande(uuid)            to authenticated;
grant  execute on function public.relacher_commande(uuid)           to authenticated;

-- =====================================================================
--  « PRÉVIENS-MOI » : une cliente laisse son numéro sur un produit épuisé.
--  Tu vois la liste dans l'Admin (Produits & stock) et tu la préviens
--  sur WhatsApp quand le produit revient. Personne d'autre ne la voit.
-- =====================================================================
create table if not exists public.alertes_stock (
  id          bigint generated always as identity primary key,
  produit_id  bigint not null references public.produits(id) on delete cascade,
  nom         text check (nom is null or char_length(nom) <= 60),
  telephone   text not null check (telephone ~ '^\+?[0-9]{8,15}$'),
  created_at  timestamptz not null default now(),
  prevenue_le timestamptz
);
create unique index if not exists alertes_stock_unique
  on public.alertes_stock (produit_id, telephone) where prevenue_le is null;
alter table public.alertes_stock enable row level security;
revoke all on public.alertes_stock from anon, authenticated;
grant select, update, delete on public.alertes_stock to authenticated;
drop policy if exists "alertes : admin seulement" on public.alertes_stock;
create policy "alertes : admin seulement" on public.alertes_stock
  for all to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));

-- Le site appelle cette fonction (même sans compte) : elle vérifie tout
create or replace function public.demander_alerte_stock(p_slug text, p_telephone text, p_nom text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_tel text := regexp_replace(coalesce(p_telephone, ''), '[^0-9+]', '', 'g');
  v_id  bigint;
begin
  if v_tel ~ '^[0-9]{9}$' then
    v_tel := '+221' || v_tel;
  end if;
  if v_tel !~ '^\+?[0-9]{8,15}$' then
    raise exception 'Vérifiez votre numéro de téléphone.';
  end if;
  select id into v_id from public.produits where slug = p_slug and actif;
  if not found then
    raise exception 'Ce produit n''existe plus.';
  end if;
  -- Anti-spam
  if (select count(*) from public.alertes_stock
       where telephone = v_tel and created_at > now() - interval '1 day') >= 10
     or (select count(*) from public.alertes_stock
          where created_at > now() - interval '1 hour') >= 200 then
    raise exception 'Trop de demandes pour le moment. Écrivez-nous plutôt sur WhatsApp.';
  end if;
  insert into public.alertes_stock (produit_id, nom, telephone)
  values (v_id, nullif(left(trim(coalesce(p_nom, '')), 60), ''), v_tel)
  on conflict (produit_id, telephone) where prevenue_le is null do nothing;
end $$;
revoke execute on function public.demander_alerte_stock(text, text, text) from public;
grant  execute on function public.demander_alerte_stock(text, text, text) to anon, authenticated;

-- =====================================================================
--  COMPTEUR DE VISITES (affiché dans l'Admin, Tableau de bord).
--  Chaque page de la boutique ouverte = une ligne. Aucun nom, aucun
--  numéro : seulement un code au hasard rangé sur le téléphone du
--  visiteur (pour compter les personnes, pas les pages), la page vue,
--  le produit regardé et d'où il vient (Google, Instagram…).
--  Tes visites (admin) et celles des livreurs ne sont pas comptées.
--  Les visites sont gardées pour toujours (« Total » dans l'Admin).
-- =====================================================================
create table if not exists public.visites (
  id         bigint generated always as identity primary key,
  visiteur   text not null check (visiteur ~ '^[a-z0-9]{8,40}$'),
  page       text not null check (char_length(page) <= 40),
  produit    text check (produit is null or char_length(produit) <= 80),
  source     text check (source is null or char_length(source) <= 30),
  created_at timestamptz not null default now()
);
create index if not exists visites_date_idx on public.visites (created_at);
create index if not exists visites_visiteur_idx on public.visites (visiteur, created_at);
alter table public.visites enable row level security;
revoke all on public.visites from anon, authenticated;
grant select on public.visites to authenticated;
drop policy if exists "visites : admin seulement" on public.visites;
create policy "visites : admin seulement" on public.visites
  for select to authenticated using ((select public.is_admin()));

-- Le site appelle cette fonction à chaque page (même sans compte)
create or replace function public.noter_visite(p_visiteur text, p_page text, p_produit text default null, p_source text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_vis  text := lower(left(coalesce(p_visiteur, ''), 40));
  v_page text := lower(left(regexp_replace(coalesce(p_page, ''), '[^a-zA-Z0-9_-]', '', 'g'), 40));
  v_prod text := nullif(left(regexp_replace(coalesce(p_produit, ''), '[^a-zA-Z0-9_-]', '', 'g'), 80), '');
  v_src  text := nullif(left(trim(coalesce(p_source, '')), 30), '');
begin
  if v_vis !~ '^[a-z0-9]{8,40}$' then return; end if;
  if public.is_admin() or public.is_livreur() then return; end if;
  if v_page = '' then v_page := 'accueil'; end if;
  if v_page <> 'produit' then v_prod := null; end if;
  -- Anti-abus : 300 pages par visiteur et par jour, 5 000 par heure en tout
  if (select count(*) from public.visites
       where visiteur = v_vis and created_at > now() - interval '1 day') >= 300
     or (select count(*) from public.visites
          where created_at > now() - interval '1 hour') >= 5000 then
    return;
  end if;
  insert into public.visites (visiteur, page, produit, source) values (v_vis, v_page, v_prod, v_src);
end $$;
revoke execute on function public.noter_visite(text, text, text, text) from public;
grant  execute on function public.noter_visite(text, text, text, text) to anon, authenticated;

-- Les chiffres pour l'Admin, pour une période :
--   'jour' (aujourd'hui), 'semaine' (depuis lundi), 'mois', 'annee', 'total' (depuis le début)
-- Heure de Dakar. Rien n'est jamais effacé : changer d'année remet seulement
-- « Cette année » à zéro, tout reste dans « Total ».
drop function if exists public.stats_visites();
create or replace function public.stats_visites(p_periode text default 'jour')
returns json language plpgsql stable security definer set search_path = '' as $$
declare
  v_local   timestamp := now() at time zone 'Africa/Dakar';
  v_premier timestamp := (select min(created_at) at time zone 'Africa/Dakar' from public.visites);
  v_debut   timestamp;
  v_fin     timestamp;
  v_pas     interval;
  v_depuis  timestamptz;
begin
  if not public.is_admin() then
    raise exception 'Accès refusé.' using errcode = '42501';
  end if;
  if p_periode = 'jour' then
    v_debut := date_trunc('day', v_local);   v_fin := v_debut + interval '1 day';   v_pas := interval '1 hour';
  elsif p_periode = 'semaine' then
    v_debut := date_trunc('week', v_local);  v_fin := v_debut + interval '7 days';  v_pas := interval '1 day';
  elsif p_periode = 'annee' then
    v_debut := date_trunc('year', v_local);  v_fin := v_debut + interval '1 year';  v_pas := interval '1 month';
  elsif p_periode = 'total' then
    v_debut := date_trunc('month', coalesce(v_premier, v_local));
    v_fin := date_trunc('month', v_local) + interval '1 month';                     v_pas := interval '1 month';
  else
    p_periode := 'mois';
    v_debut := date_trunc('month', v_local); v_fin := v_debut + interval '1 month'; v_pas := interval '1 day';
  end if;
  v_depuis := v_debut at time zone 'Africa/Dakar';
  return json_build_object(
    'periode', p_periode,
    'visiteurs', (select count(distinct visiteur) from public.visites where created_at >= v_depuis),
    'pages', (select count(*) from public.visites where created_at >= v_depuis),
    'total_visiteurs', (select count(distinct visiteur) from public.visites),
    'total_pages', (select count(*) from public.visites),
    'premiere', to_char(v_premier, 'YYYY-MM-DD'),
    'graphe', (select coalesce(json_agg(json_build_object('debut', to_char(g, 'YYYY-MM-DD"T"HH24:MI'), 'visiteurs',
                 (select count(distinct visiteur) from public.visites
                   where created_at >= g at time zone 'Africa/Dakar'
                     and created_at <  (g + v_pas) at time zone 'Africa/Dakar')) order by g), '[]'::json)
      from generate_series(v_debut, v_fin - v_pas, v_pas) g),
    'liste_pages', (select coalesce(json_agg(json_build_object('nom', t.page, 'vues', t.n) order by t.n desc), '[]'::json)
      from (select page, count(*) as n from public.visites
             where created_at >= v_depuis group by page order by n desc limit 8) t),
    'produits', (select coalesce(json_agg(json_build_object('nom', p.nom, 'vues', t.n) order by t.n desc), '[]'::json)
      from (select produit, count(*) as n from public.visites
             where created_at >= v_depuis and produit is not null
             group by produit order by n desc limit 20) t
      join public.produits p on p.slug = t.produit),
    'sources', (select coalesce(json_agg(json_build_object('nom', t.source, 'visiteurs', t.n) order by t.n desc), '[]'::json)
      from (select coalesce(source, 'Direct / WhatsApp') as source, count(distinct visiteur) as n from public.visites
             where created_at >= v_depuis group by 1 order by n desc limit 8) t)
  );
end $$;
revoke execute on function public.stats_visites(text) from public, anon;
grant  execute on function public.stats_visites(text) to authenticated;

-- =====================================================================
--  AVIS DES CLIENTES
--  Chaque commande a une clé secrète (avis_jeton). Dans l'Admin, le
--  bouton « Demander un avis » envoie à la cliente un lien avec cette clé.
--  Elle met des étoiles et un petit texte. RIEN n'est publié tant que tu
--  n'as pas touché « Publier » dans l'Admin (Commandes).
--  Un seul avis par commande, et seulement une commande livrée.
-- =====================================================================
alter table public.commandes add column if not exists avis_jeton uuid not null default gen_random_uuid();
create unique index if not exists commandes_avis_jeton_idx on public.commandes (avis_jeton);

create table if not exists public.avis (
  id          bigint generated always as identity primary key,
  commande_id uuid not null unique references public.commandes(id) on delete cascade,
  prenom      text not null check (char_length(prenom) between 1 and 40),
  note        smallint not null check (note between 1 and 5),
  texte       text check (texte is null or char_length(texte) <= 600),
  produits    text check (produits is null or char_length(produits) <= 300),  -- ex. « Pack Essentiel »
  slugs       text[] not null default '{}',                                  -- pour la page du produit
  statut      text not null default 'EN_ATTENTE' check (statut in ('EN_ATTENTE', 'PUBLIE', 'MASQUE')),
  created_at  timestamptz not null default now(),
  publie_le   timestamptz
);
create index if not exists avis_publies_idx on public.avis (publie_le desc) where statut = 'PUBLIE';
alter table public.avis enable row level security;
revoke all on public.avis from anon, authenticated;
grant select, update, delete on public.avis to authenticated;
drop policy if exists "avis : admin seulement" on public.avis;
create policy "avis : admin seulement" on public.avis
  for all to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));

-- La page avis.html lit la commande liée au lien (prénom et produits seulement)
create or replace function public.avis_commande(p_jeton uuid)
returns json language plpgsql stable security definer set search_path = '' as $$
declare
  v_c public.commandes;
begin
  select * into v_c from public.commandes where avis_jeton = p_jeton;
  if not found then return null; end if;
  return json_build_object(
    'numero', v_c.numero,
    'prenom', split_part(trim(v_c.nom_client), ' ', 1),
    'livree', v_c.statut = 'VALIDEE',
    'deja', exists (select 1 from public.avis a where a.commande_id = v_c.id),
    'produits', (select coalesce(json_agg(l.nom_produit order by l.id), '[]'::json)
                   from public.commande_lignes l where l.commande_id = v_c.id));
end $$;

create or replace function public.laisser_avis(p_jeton uuid, p_note integer, p_texte text default null, p_prenom text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_c public.commandes;
  v_prenom text;
begin
  select * into v_c from public.commandes where avis_jeton = p_jeton;
  if not found then
    raise exception 'Ce lien n''est pas valide. Écrivez-nous sur WhatsApp.';
  end if;
  if v_c.statut <> 'VALIDEE' then
    raise exception 'Vous pourrez donner votre avis une fois votre commande livrée.';
  end if;
  if p_note is null or p_note < 1 or p_note > 5 then
    raise exception 'Choisissez de 1 à 5 étoiles.';
  end if;
  if exists (select 1 from public.avis where commande_id = v_c.id) then
    raise exception 'Vous avez déjà donné votre avis pour cette commande. Merci !';
  end if;
  v_prenom := left(coalesce(nullif(trim(coalesce(p_prenom, '')), ''), split_part(trim(v_c.nom_client), ' ', 1)), 40);
  insert into public.avis (commande_id, prenom, note, texte, produits, slugs)
  values (v_c.id, v_prenom, p_note,
          nullif(left(trim(coalesce(p_texte, '')), 600), ''),
          (select left(string_agg(distinct l.nom_produit, ', '), 300) from public.commande_lignes l where l.commande_id = v_c.id),
          (select coalesce(array_agg(distinct p.slug), '{}') from public.commande_lignes l
             join public.produits p on p.id = l.produit_id where l.commande_id = v_c.id));
end $$;

-- Les avis publiés, affichés sur le site (prénom, étoiles, texte, produit)
create or replace function public.avis_publies(p_slug text default null)
returns json language sql stable security definer set search_path = '' as $$
  select coalesce(json_agg(x), '[]'::json) from (
    select a.prenom, a.note, a.texte, a.produits, a.slugs, a.publie_le
      from public.avis a
     where a.statut = 'PUBLIE' and (p_slug is null or p_slug = any (a.slugs))
     order by a.publie_le desc
     limit 30) x;
$$;

-- =====================================================================
--  SUIVI DE COMMANDE SANS COMPTE (page « Où en est ma commande ? »)
--  La cliente tape son numéro de commande ET son téléphone : il faut les
--  deux, pour que personne d'autre ne voie sa commande. On ne renvoie
--  ni son nom, ni son adresse : seulement l'étape et les articles.
--  Pendant la livraison, on renvoie aussi le prénom et le téléphone du
--  livreur (la cliente peut l'appeler). Plus après la livraison.
--  Trop d'essais ratés avec un même téléphone → bloqué pendant 1 heure.
-- =====================================================================
create table if not exists public.suivi_essais (
  telephone  text not null,
  created_at timestamptz not null default now()
);
create index if not exists suivi_essais_idx on public.suivi_essais (telephone, created_at);
alter table public.suivi_essais enable row level security;
revoke all on public.suivi_essais from anon, authenticated;

create or replace function public.suivre_commande(p_numero text, p_telephone text)
returns json language plpgsql security definer set search_path = '' as $$
declare
  v_tel  text := right(regexp_replace(coalesce(p_telephone, ''), '[^0-9]', '', 'g'), 9);
  v_num  text := 'SM-' || regexp_replace(coalesce(p_numero, ''), '[^0-9]', '', 'g');
  v_c    public.commandes;
begin
  if char_length(v_tel) < 8 then
    raise exception 'Vérifiez votre numéro de téléphone.';
  end if;
  if v_num = 'SM-' then
    raise exception 'Indiquez votre numéro de commande (ex. SM-1081).';
  end if;
  if (select count(*) from public.suivi_essais
       where telephone = v_tel and created_at > now() - interval '1 hour') >= 10 then
    raise exception 'Trop d''essais. Réessayez dans une heure ou écrivez-nous sur WhatsApp.';
  end if;
  select * into v_c from public.commandes
   where numero = v_num
     and right(regexp_replace(coalesce(telephone, ''), '[^0-9]', '', 'g'), 9) = v_tel;
  if not found then
    delete from public.suivi_essais where created_at < now() - interval '1 day';
    insert into public.suivi_essais (telephone) values (v_tel);
    return null;
  end if;
  return json_build_object(
    'numero', v_c.numero, 'statut', v_c.statut, 'created_at', v_c.created_at,
    'confiee_le', v_c.confiee_le, 'en_route_le', v_c.en_route_le, 'validee_le', v_c.validee_le, 'annulee_le', v_c.annulee_le,
    'zone', v_c.zone, 'frais_livraison', v_c.frais_livraison, 'total', v_c.total,
    'avis_jeton', case when v_c.statut = 'VALIDEE' then v_c.avis_jeton end,
    'avis_donne', exists (select 1 from public.avis a where a.commande_id = v_c.id),
    -- « Injoignable / Reportée » : le motif et l'heure (pas la note du livreur)
    'signalement', case when v_c.statut = 'EN_ATTENTE' and v_c.livreur_id is not null then v_c.signalement end,
    'signale_le',  case when v_c.statut = 'EN_ATTENTE' and v_c.livreur_id is not null then v_c.signale_le end,
    -- La cliente peut annuler tant qu'aucun livreur n'est parti
    'annulable', v_c.statut = 'EN_ATTENTE' and v_c.livreur_id is null and v_c.en_route_le is null,
    'annulee_par', v_c.annulee_par,
    -- Pendant la livraison seulement : prénom et téléphone du livreur (pour l'appeler)
    'livreur', case when v_c.statut = 'EN_ATTENTE' and v_c.livreur_id is not null then
      (select json_build_object('prenom', nullif(split_part(trim(coalesce(p.nom, '')), ' ', 1), ''), 'telephone', p.telephone)
         from public.profiles p where p.id = v_c.livreur_id) end,
    'lignes', (select coalesce(json_agg(json_build_object('nom', l.nom_produit, 'quantite', l.quantite) order by l.id), '[]'::json)
                 from public.commande_lignes l where l.commande_id = v_c.id));
end $$;

revoke execute on function public.suivre_commande(text, text), public.avis_commande(uuid),
  public.laisser_avis(uuid, integer, text, text), public.avis_publies(text) from public;
grant execute on function public.suivre_commande(text, text), public.avis_commande(uuid),
  public.laisser_avis(uuid, integer, text, text), public.avis_publies(text) to anon, authenticated;


-- =====================================================================
--  NOTIFICATIONS « NOUVELLE COMMANDE » (iPhone et Android)
--  ---------------------------------------------------------------------
--  L'admin et les livreurs touchent « Recevoir les notifications » sur
--  leur téléphone. À chaque nouvelle commande, la base réveille la
--  fonction Supabase « notifier-commande », qui envoie la notification.
--  - push_config      : les clés des notifications (créées par la page
--                       Admin la première fois) + un jeton secret. Personne
--                       ne peut lire cette table (seulement la fonction, avec le jeton).
--  - push_abonnements : les téléphones abonnés (admin et livreurs seulement).
--  - push_file        : les messages en attente d'envoi.
-- =====================================================================
do $$ begin
  create extension if not exists pg_net;
exception when others then
  raise notice 'pg_net indisponible ici : les notifications ne partiront pas';
end $$;

create table if not exists public.push_config (
  id           integer primary key default 1 check (id = 1),
  cle_publique text not null,
  cle_privee   jsonb not null,
  url_fonction text not null,
  jeton        uuid not null default gen_random_uuid(),
  created_at   timestamptz not null default now()
);
alter table public.push_config enable row level security;
revoke all on public.push_config from anon, authenticated;

create table if not exists public.push_abonnements (
  id         bigint generated always as identity primary key,
  user_id    uuid not null references public.profiles (id) on delete cascade,
  page       text not null default 'admin' check (page in ('admin', 'livreur')),
  endpoint   text not null unique check (endpoint like 'https://%' and char_length(endpoint) <= 1000),
  p256dh     text not null check (char_length(p256dh) <= 200),
  auth       text not null check (char_length(auth) <= 100),
  created_at timestamptz not null default now()
);
create index if not exists push_abonnements_user_idx on public.push_abonnements (user_id);
alter table public.push_abonnements enable row level security;
revoke all on public.push_abonnements from anon, authenticated;

create table if not exists public.push_file (
  id         bigint generated always as identity primary key,
  titre      text not null,
  texte      text,              -- vide = « Nouvelle commande … » écrit au moment de l'envoi
  commande_id uuid references public.commandes (id) on delete cascade,
  tag        text,
  pour       uuid,              -- vide = tout le monde ; sinon seulement cette personne (essai)
  envoye_le  timestamptz,
  created_at timestamptz not null default now()
);
alter table public.push_file add column if not exists commande_id uuid references public.commandes (id) on delete cascade;
alter table public.push_file alter column texte drop not null;
-- client = true : message pour les téléphones abonnés à CETTE commande (la cliente)
alter table public.push_file add column if not exists client boolean not null default false;

-- Téléphones des clientes abonnés à leur commande (sans compte)
create table if not exists public.push_clients (
  id          bigint generated always as identity primary key,
  commande_id uuid not null references public.commandes (id) on delete cascade,
  endpoint    text not null check (endpoint like 'https://%' and char_length(endpoint) <= 1000),
  p256dh      text not null check (char_length(p256dh) <= 200),
  auth        text not null check (char_length(auth) <= 100),
  created_at  timestamptz not null default now(),
  unique (commande_id, endpoint)
);
alter table public.push_clients enable row level security;
revoke all on public.push_clients from anon, authenticated;
alter table public.push_file enable row level security;
revoke all on public.push_file from anon, authenticated;

-- Réveiller la fonction d'envoi (sans rien bloquer si ça échoue)
create or replace function public.push_reveiller()
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_cfg public.push_config;
begin
  select * into v_cfg from public.push_config where id = 1;
  if not found or to_regproc('net.http_post') is null then
    return;
  end if;
  execute 'select net.http_post(url := $1, body := $2, headers := $3, timeout_milliseconds := 20000)'
    using v_cfg.url_fonction, jsonb_build_object('jeton', v_cfg.jeton), '{"Content-Type": "application/json"}'::jsonb;
exception when others then
  raise warning 'Notification non envoyée : %', sqlerrm;
end $$;
revoke execute on function public.push_reveiller() from public, anon, authenticated;

-- Chaque nouvelle commande du site -> un message « Nouvelle commande » pour tout le monde
create or replace function public.push_nouvelle_commande()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  -- « + Ajouter une vente » (Admin) : c'est toi qui l'ajoutes, déjà livrée → pas de notification
  if new.canal = 'MANUEL' or new.statut <> 'EN_ATTENTE' then
    return new;
  end if;
  begin
    -- Le texte est écrit au moment de l'envoi (le total est calculé juste après)
    insert into public.push_file (titre, commande_id, tag)
    values ('SORETOUL MARKET', new.id, new.numero);
    perform public.push_reveiller();
  exception when others then
    raise warning 'Notification non préparée : %', sqlerrm;  -- la commande passe quand même
  end;
  return new;
end $$;
revoke execute on function public.push_nouvelle_commande() from public, anon, authenticated;
drop trigger if exists commandes_push on public.commandes;
create trigger commandes_push after insert on public.commandes
  for each row execute function public.push_nouvelle_commande();

-- ADMIN / LIVREUR : la clé publique (pour abonner le téléphone)
create or replace function public.push_cle()
returns text language sql stable security definer set search_path = '' as $$
  select cle_publique from public.push_config
   where id = 1 and (public.is_admin() or public.is_livreur());
$$;

-- ADMIN : créer les clés la première fois (faites par la page Admin)
create or replace function public.push_creer_cles(p_cle_publique text, p_cle_privee jsonb, p_url_fonction text)
returns text language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then
    raise exception 'Accès refusé.' using errcode = '42501';
  end if;
  if p_url_fonction !~ '^https://[a-z0-9.-]+/functions/v1/notifier-commande$' then
    raise exception 'Adresse de la fonction incorrecte.';
  end if;
  insert into public.push_config (cle_publique, cle_privee, url_fonction)
  values (p_cle_publique, p_cle_privee, p_url_fonction)
  on conflict (id) do nothing;
  return (select cle_publique from public.push_config where id = 1);
end $$;

-- ADMIN / LIVREUR : abonner ce téléphone (ou le désabonner)
create or replace function public.push_abonner(p_endpoint text, p_p256dh text, p_auth text, p_page text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not (public.is_admin() or public.is_livreur()) then
    raise exception 'Réservé à l''admin et aux livreurs.' using errcode = '42501';
  end if;
  insert into public.push_abonnements (user_id, page, endpoint, p256dh, auth)
  values (auth.uid(), case when p_page = 'livreur' then 'livreur' else 'admin' end, p_endpoint, p_p256dh, p_auth)
  on conflict (endpoint) do update
    set user_id = excluded.user_id, page = excluded.page, p256dh = excluded.p256dh, auth = excluded.auth;
end $$;

create or replace function public.push_desabonner(p_endpoint text)
returns void language sql security definer set search_path = '' as $$
  delete from public.push_abonnements where endpoint = p_endpoint and user_id = auth.uid();
$$;

-- ADMIN / LIVREUR : savoir si ce téléphone est abonné
create or replace function public.push_suis_abonne(p_endpoint text)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.push_abonnements where endpoint = p_endpoint and user_id = auth.uid());
$$;

-- ADMIN / LIVREUR : s'envoyer une notification d'essai
create or replace function public.push_essai()
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not (public.is_admin() or public.is_livreur()) then
    raise exception 'Réservé à l''admin et aux livreurs.' using errcode = '42501';
  end if;
  if (select count(*) from public.push_file where pour = auth.uid() and created_at > now() - interval '1 minute') >= 3 then
    raise exception 'Attends une minute avant un nouvel essai.';
  end if;
  insert into public.push_file (titre, texte, tag, pour)
  values ('SORETOUL MARKET', 'Essai réussi ✓ Les nouvelles commandes arriveront comme ça.', 'essai', auth.uid());
  perform public.push_reveiller();
end $$;

-- FONCTION D'ENVOI (avec le jeton) : messages à envoyer + téléphones + clés.
-- Chaque message est donné UNE FOIS PAR DESTINATAIRE (« pour ») : la fonction
-- Supabase envoie un message seulement aux téléphones dont user_id = « pour ».
--   - admin / livreurs : « pour » = leur identifiant
--   - cliente          : « pour » = 'commande:' + id de sa commande
create or replace function public.push_a_envoyer(p_jeton uuid)
returns json language plpgsql security definer set search_path = '' as $$
declare
  v_cfg public.push_config;
  v_messages json;
  v_commandes uuid[];
begin
  select * into v_cfg from public.push_config where id = 1;
  if not found or v_cfg.jeton is distinct from p_jeton then
    raise exception 'Accès refusé.' using errcode = '42501';
  end if;
  delete from public.push_file where created_at < now() - interval '7 days';
  -- Clientes : plus de nouvelles après la livraison / l'annulation (ou 30 jours)
  delete from public.push_clients pc
   using public.commandes c
   where c.id = pc.commande_id
     and ((c.statut <> 'EN_ATTENTE' and c.updated_at < now() - interval '1 day')
          or pc.created_at < now() - interval '30 days');
  -- On prend les messages récents pas encore envoyés (et on les marque : jamais deux fois)
  with pris as (
    update public.push_file set envoye_le = now()
     where envoye_le is null and created_at > now() - interval '1 hour'
    returning id, titre, texte, commande_id, tag, pour, client
  ), msgs as (
    select f.id, f.titre, f.tag, f.pour, f.client, f.commande_id,
           coalesce(f.texte, 'Nouvelle commande ' || c.numero
                     || coalesce(' · ' || nullif(c.zone, ''), '')
                     || ' · ' || replace(to_char(c.total, 'FM999G999G999'), ',', ' ') || ' F') as texte
      from pris f left join public.commandes c on c.id = f.commande_id
     where f.texte is not null or c.id is not null
  ), equipe as (
    select distinct a.user_id from public.push_abonnements a
      join public.profiles p on p.id = a.user_id
     where p.role in ('admin', 'livreur')
  )
  select coalesce(json_agg(json_build_object('titre', m.titre, 'tag', m.tag, 'texte', m.texte, 'pour', d.pour)
           order by m.id), '[]'::json),
         array_agg(distinct m.commande_id) filter (where m.client)
    into v_messages, v_commandes
    from msgs m
    cross join lateral (
      select 'commande:' || m.commande_id::text as pour where m.client
      union all select m.pour::text where not m.client and m.pour is not null
      union all select e.user_id::text from equipe e where not m.client and m.pour is null
    ) d;
  return json_build_object(
    'cle_publique', v_cfg.cle_publique,
    'cle_privee', v_cfg.cle_privee,
    'messages', v_messages,
    'abonnements', (select coalesce(json_agg(x), '[]'::json) from (
        select a.id, a.user_id::text as user_id, a.page, a.endpoint, a.p256dh, a.auth
          from public.push_abonnements a
          join public.profiles p on p.id = a.user_id
         where p.role in ('admin', 'livreur')
        union all
        -- Téléphones des clientes concernées (id négatif : pour les reconnaître au retrait)
        select -pc.id, 'commande:' || pc.commande_id::text, 'client', pc.endpoint, pc.p256dh, pc.auth
          from public.push_clients pc
         where pc.commande_id = any (coalesce(v_commandes, '{}'))) x));
end $$;

-- FONCTION D'ENVOI : retirer les téléphones désabonnés (id négatif = téléphone d'une cliente)
create or replace function public.push_retirer(p_jeton uuid, p_ids bigint[])
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.push_config where id = 1 and jeton = p_jeton) then
    raise exception 'Accès refusé.' using errcode = '42501';
  end if;
  delete from public.push_abonnements where id = any (p_ids);
  delete from public.push_clients where -id = any (p_ids);
end $$;

revoke execute on function public.push_cle(), public.push_creer_cles(text, jsonb, text),
  public.push_abonner(text, text, text, text), public.push_desabonner(text), public.push_suis_abonne(text),
  public.push_essai(), public.push_a_envoyer(uuid), public.push_retirer(uuid, bigint[]) from public, anon;
grant execute on function public.push_cle(), public.push_creer_cles(text, jsonb, text),
  public.push_abonner(text, text, text, text), public.push_desabonner(text), public.push_suis_abonne(text),
  public.push_essai() to authenticated;
-- La fonction d'envoi appelle avec la clé publishable : protégée par le jeton secret
grant execute on function public.push_a_envoyer(uuid), public.push_retirer(uuid, bigint[]) to anon;


-- =====================================================================
--  NOTIFICATIONS POUR LES CLIENTES (sans compte)
--  ---------------------------------------------------------------------
--  En commandant (ou sur « Suivre ma commande »), la cliente accepte les
--  notifications sur son téléphone (Android : dans le navigateur ;
--  iPhone : site ajouté à l'écran d'accueil). Elle reçoit ensuite :
--    1. « commande reçue »  2. « en cours de livraison »
--    3. « Injoignable / Reportée » si le livreur le signale  4. « livrée »
--  Elle prouve que c'est sa commande avec le N° + son téléphone (comme le suivi).
-- =====================================================================

-- La clé publique des notifications (publique par nature)
create or replace function public.push_cle_publique()
returns text language sql stable security definer set search_path = '' as $$
  select cle_publique from public.push_config where id = 1;
$$;

-- Le message envoyé à la cliente selon l'étape de sa commande (null = rien à dire)
create or replace function public.push_client_texte(p_c public.commandes, p_etape text)
returns text language sql stable security definer set search_path = '' as $$
  select case p_etape
    when 'recue' then 'Votre commande ' || p_c.numero || ' est bien reçue ✓ Nous vous préviendrons à chaque étape.'
    when 'en_cours' then 'Votre commande ' || p_c.numero || ' est en cours de livraison 🛵'
      || coalesce(' ' || (select nullif(split_part(trim(coalesce(p.nom, '')), ' ', 1), '')
                            from public.profiles p where p.id = p_c.livreur_id) || ', votre livreur, est en route.', ' Le livreur est en route.')
    when 'signal' then p_c.numero || ' : ' || case p_c.signalement
      when 'NE_REPOND_PAS' then 'le livreur a essayé de vous appeler, sans réponse. Appelez-le ou répondez à son prochain appel.'
      when 'REPORTEE' then 'votre livraison est reportée. Le livreur vous recontacte pour convenir d''un nouveau moment.'
      when 'CLIENT_ABSENT' then 'le livreur est passé, mais personne n''était là. Appelez-le pour convenir d''une autre heure.'
      when 'ADRESSE_INTROUVABLE' then 'le livreur ne trouve pas votre adresse. Appelez-le, ou envoyez-lui votre position sur WhatsApp.'
    end
    when 'livree' then 'Votre commande ' || p_c.numero || ' est livrée ✓ Merci pour votre confiance ! Donnez-nous votre avis en 1 minute.'
  end;
$$;
revoke execute on function public.push_client_texte(public.commandes, text) from public, anon, authenticated;

-- Mettre un message dans la file pour les téléphones de la cliente
create or replace function public.push_client_envoyer(p_c public.commandes, p_etape text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_texte text := public.push_client_texte(p_c, p_etape);
begin
  if v_texte is null or not exists (select 1 from public.push_clients where commande_id = p_c.id) then
    return;
  end if;
  insert into public.push_file (titre, texte, commande_id, tag, client)
  values ('SORETOUL MARKET', v_texte, p_c.id, 'suivi:' || p_c.numero, true);
  perform public.push_reveiller();
end $$;
revoke execute on function public.push_client_envoyer(public.commandes, text) from public, anon, authenticated;

-- CLIENTE : abonner ce téléphone à sa commande (N° + téléphone de la commande)
create or replace function public.push_client_abonner(p_numero text, p_telephone text,
  p_endpoint text, p_p256dh text, p_auth text)
returns json language plpgsql security definer set search_path = '' as $$
declare
  v_tel     text := right(regexp_replace(coalesce(p_telephone, ''), '[^0-9]', '', 'g'), 9);
  v_num     text := 'SM-' || regexp_replace(coalesce(p_numero, ''), '[^0-9]', '', 'g');
  v_c       public.commandes;
  v_nouveau boolean;
begin
  if char_length(v_tel) < 8 or v_num = 'SM-' then
    raise exception 'Vérifiez le numéro de commande et le téléphone.';
  end if;
  if (select count(*) from public.suivi_essais
       where telephone = v_tel and created_at > now() - interval '1 hour') >= 10 then
    raise exception 'Trop d''essais. Réessayez dans une heure ou écrivez-nous sur WhatsApp.';
  end if;
  select * into v_c from public.commandes
   where numero = v_num
     and right(regexp_replace(coalesce(telephone, ''), '[^0-9]', '', 'g'), 9) = v_tel;
  if not found then
    -- Pas d'erreur ici (elle effacerait l'essai noté) : on répond « introuvable »
    insert into public.suivi_essais (telephone) values (v_tel);
    return json_build_object('erreur', 'Commande introuvable avec ce numéro et ce téléphone.');
  end if;
  if v_c.statut <> 'EN_ATTENTE' then
    raise exception 'Cette commande est déjà livrée ou annulée.';
  end if;
  if p_endpoint is null or p_endpoint !~ '^https://' or char_length(p_endpoint) > 1000
     or char_length(coalesce(p_p256dh, '')) not between 1 and 200 or char_length(coalesce(p_auth, '')) not between 1 and 100 then
    raise exception 'Notifications impossibles sur ce téléphone.';
  end if;
  if (select count(*) from public.push_clients where commande_id = v_c.id and endpoint <> p_endpoint) >= 5 then
    raise exception 'Trop de téléphones pour cette commande.';
  end if;
  insert into public.push_clients (commande_id, endpoint, p256dh, auth)
  values (v_c.id, p_endpoint, p_p256dh, p_auth)
  on conflict (commande_id, endpoint) do update set p256dh = excluded.p256dh, auth = excluded.auth
  returning (xmax = 0) into v_nouveau;
  -- Premier abonnement : un message tout de suite (« reçue » ou « en cours »)
  if v_nouveau then
    perform public.push_client_envoyer(v_c,
      case when v_c.livreur_id is not null or v_c.en_route_le is not null then 'en_cours' else 'recue' end);
  end if;
  return json_build_object('numero', v_c.numero, 'nouveau', v_nouveau);
end $$;

-- CLIENTE : ce téléphone est-il abonné ? / arrêter
create or replace function public.push_client_abonne(p_numero text, p_endpoint text)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.push_clients pc join public.commandes c on c.id = pc.commande_id
                  where c.numero = upper(trim(p_numero)) and pc.endpoint = p_endpoint);
$$;
create or replace function public.push_client_desabonner(p_numero text, p_endpoint text)
returns void language sql security definer set search_path = '' as $$
  delete from public.push_clients pc using public.commandes c
   where c.id = pc.commande_id and c.numero = upper(trim(p_numero)) and pc.endpoint = p_endpoint;
$$;

-- Chaque étape de la commande -> un message pour la cliente
create or replace function public.push_client_etape()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_etape text;
begin
  if new.canal = 'MANUEL' then
    return new;
  end if;
  if new.statut = 'VALIDEE' and old.statut is distinct from 'VALIDEE' then
    v_etape := 'livree';
  elsif new.statut = 'EN_ATTENTE' then
    if new.signalement is not null
       and (new.signalement is distinct from old.signalement or new.signale_le is distinct from old.signale_le) then
      v_etape := 'signal';
    elsif (new.livreur_id is not null or new.en_route_le is not null)
          and not (old.livreur_id is not null or old.en_route_le is not null) then
      v_etape := 'en_cours';
    end if;
  end if;
  if v_etape is not null then
    begin
      perform public.push_client_envoyer(new, v_etape);
    exception when others then
      raise warning 'Notification cliente non préparée : %', sqlerrm;  -- la commande change quand même
    end;
  end if;
  return new;
end $$;
revoke execute on function public.push_client_etape() from public, anon, authenticated;
drop trigger if exists commandes_push_client on public.commandes;
create trigger commandes_push_client after update on public.commandes
  for each row execute function public.push_client_etape();

revoke execute on function public.push_cle_publique(), public.push_client_abonner(text, text, text, text, text),
  public.push_client_abonne(text, text), public.push_client_desabonner(text, text) from public;
grant execute on function public.push_cle_publique(), public.push_client_abonner(text, text, text, text, text),
  public.push_client_abonne(text, text), public.push_client_desabonner(text, text) to anon, authenticated;


-- =====================================================================
--  ANNULATION PAR LA CLIENTE (« Suivre ma commande »)
--  ---------------------------------------------------------------------
--  Possible seulement tant qu'aucun livreur n'a pris la commande (« Je suis
--  en route ») et que l'Admin ne l'a pas mise « En route / Colis envoyé ».
--  La cliente prouve que c'est sa commande avec le N° + son téléphone.
--  L'admin et les livreurs reçoivent une notification. Le stock ne bouge pas
--  (une commande en attente n'a encore rien retiré du stock).
-- =====================================================================
alter table public.commandes add column if not exists annulee_par      text;   -- 'CLIENTE' (vide = l'admin)
alter table public.commandes add column if not exists annulation_motif text;
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'commandes_annulation_ok') then
    alter table public.commandes add constraint commandes_annulation_ok check (
      (annulee_par is null or annulee_par = 'CLIENTE')
      and (annulation_motif is null or annulation_motif in ('ERREUR', 'DOUBLE', 'PAS_DISPONIBLE', 'AUTRE')));
  end if;
end $$;

create or replace function public.annuler_par_cliente(p_numero text, p_telephone text, p_motif text)
returns json language plpgsql security definer set search_path = '' as $$
declare
  v_tel text := right(regexp_replace(coalesce(p_telephone, ''), '[^0-9]', '', 'g'), 9);
  v_num text := 'SM-' || regexp_replace(coalesce(p_numero, ''), '[^0-9]', '', 'g');
  v_c   public.commandes;
begin
  if char_length(v_tel) < 8 or v_num = 'SM-' then
    raise exception 'Vérifiez le numéro de commande et le téléphone.';
  end if;
  if coalesce(p_motif, '') not in ('ERREUR', 'DOUBLE', 'PAS_DISPONIBLE', 'AUTRE') then
    raise exception 'Choisissez la raison de l''annulation.';
  end if;
  if (select count(*) from public.suivi_essais
       where telephone = v_tel and created_at > now() - interval '1 hour') >= 10 then
    raise exception 'Trop d''essais. Réessayez dans une heure ou écrivez-nous sur WhatsApp.';
  end if;
  select * into v_c from public.commandes
   where numero = v_num
     and right(regexp_replace(coalesce(telephone, ''), '[^0-9]', '', 'g'), 9) = v_tel
   for update;
  if not found then
    -- Pas d'erreur ici (elle effacerait l'essai noté) : on répond « introuvable »
    insert into public.suivi_essais (telephone) values (v_tel);
    return json_build_object('erreur', 'Commande introuvable avec ce numéro et ce téléphone.');
  end if;
  if v_c.statut = 'ANNULEE' then
    return json_build_object('numero', v_c.numero, 'statut', v_c.statut);   -- déjà fait
  end if;
  if v_c.statut <> 'EN_ATTENTE' then
    raise exception 'Cette commande est déjà livrée : elle ne peut plus être annulée.';
  end if;
  if v_c.livreur_id is not null or v_c.en_route_le is not null then
    raise exception 'Le livreur est déjà en route : appelez-le ou écrivez-nous sur WhatsApp pour annuler.';
  end if;
  update public.commandes
     set statut = 'ANNULEE', annulee_le = now(), annulee_par = 'CLIENTE', annulation_motif = p_motif
   where id = v_c.id;
  -- Notification pour l'admin et les livreurs (jamais bloquante)
  begin
    insert into public.push_file (titre, texte, commande_id, tag)
    values ('SORETOUL MARKET', v_c.numero || ' annulée par la cliente ('
      || case p_motif when 'ERREUR' then 'erreur de commande' when 'DOUBLE' then 'commandée deux fois'
                      when 'PAS_DISPONIBLE' then 'plus disponible' else 'autre raison' end || ')',
      v_c.id, 'annulee:' || v_c.numero);
    perform public.push_reveiller();
  exception when others then
    raise warning 'Notification non préparée : %', sqlerrm;
  end;
  return json_build_object('numero', v_c.numero, 'statut', 'ANNULEE');
end $$;

revoke execute on function public.annuler_par_cliente(text, text, text) from public;
grant  execute on function public.annuler_par_cliente(text, text, text) to anon, authenticated;
