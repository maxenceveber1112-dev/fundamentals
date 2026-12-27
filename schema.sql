-- ═══════════════════════════════════════════════════════════════════
-- FUNDAMENTALS : schéma complet de la base (projet Supabase neuf)
--
-- Un seul fichier, à exécuter une fois sur une base vide. Il remplace
-- l'ancien schema.sql, migration_v2.sql et supervision.sql.
--
-- Trois principes :
--   1. chacun ne lit et n'écrit que ses propres lignes (RLS) ;
--   2. tout droit est donné explicitement : un projet Supabase récent
--      n'ouvre plus aucune table au site sans « grant » ;
--   3. ce qui s'écrit sans compte (avis, erreurs) est borné en taille
--      et en nombre.
--
-- sauvegarde.test.html compare ce fichier à PROFIL_COLONNES (supabase.js).
-- ═══════════════════════════════════════════════════════════════════

begin;

-- Fonctions internes : ce schéma n'est pas exposé par l'API.
create schema if not exists prive;
revoke all on schema prive from public;


-- ─── 1. PROFIL ─────────────────────────────────────────────────────
-- Une ligne par personne. Un champ absent de cette liste n'est pas
-- perdu : supabase.js le range dans brick_data, brique « _profil ».

create table if not exists public.profiles (
  id                        uuid primary key references auth.users(id) on delete cascade,

  -- Questionnaire de départ
  age_group                 text,
  status_pro                text,
  revenu_sentiment          text,
  stress_budget             integer,
  logement_situation        text,
  logement_projet           text,
  objectifs                 text[],
  dettes_types              text[],
  retards_paiement          text,
  produits_detenu           text[],
  confort_numerique         text,
  fraude_experience         text,
  urgence_principale        text,
  briques_recommandees      text[],

  -- Épargne
  montant_livrets           numeric,
  montant_assurance_vie     numeric,
  epargne_liquide_total     numeric,

  -- Budget
  revenus_nets_mensuel      numeric,
  aides_mensuelles          numeric,
  charges_fixes_total       numeric,
  depenses_variables_total  numeric,
  reste_a_vivre             numeric,
  engagement_budget         jsonb,
  abonnements_mensuel       numeric,
  credits_mensuel           numeric,
  charges_vitales_total     numeric,

  -- Découvert
  decouvert_jours_mois      integer,
  decouvert_montant_max     numeric,
  decouvert_frais_type      text,
  decouvert_cout_mensuel    numeric,
  decouvert_plan_choisi     text,
  decouvert_engagement_jours integer,
  decouvert_alerte_seuil    numeric,

  -- Paiements fractionnés
  bnpl_mensualite_total     numeric,
  bnpl_engagement_count     integer,
  bnpl_date_liberation      date,
  bnpl_strategie_choisie    text,
  bnpl_taux_effort          numeric,

  -- Fonds d'urgence
  fonds_urgence_objectif    numeric,
  fonds_urgence_actuel      numeric,
  fonds_urgence_rythme_mensuel numeric,
  fonds_urgence_source      text,
  fonds_urgence_date_estimee date,

  -- Banque
  banque_type               text,
  notifications_activees    boolean,
  abonnements_verifies      boolean,

  completed_at              timestamptz,
  created_at                timestamptz default now(),
  updated_at                timestamptz default now()
);
alter table public.profiles
  add constraint profil_taille check (octet_length(profiles::text) <= 60000);


-- ─── 2. PARCOURS ───────────────────────────────────────────────────

create table if not exists public.user_dashboard (
  user_id                   uuid primary key references auth.users(id) on delete cascade,
  briques                   jsonb default '[]'::jsonb,
  brique_active_id          text,
  engagements               jsonb default '[]'::jsonb,
  insights                  jsonb default '[]'::jsonb,
  simulateurs               jsonb default '[]'::jsonb,
  modules_completes         integer default 0,
  streak                    integer default 0,
  derniere_activite         timestamptz default now(),
  updated_at                timestamptz default now()
);
alter table public.user_dashboard
  add constraint parcours_taille check (octet_length(user_dashboard::text) <= 200000);


-- ─── 3. BRIQUES ────────────────────────────────────────────────────
-- Une ligne par personne et par brique : saisie en cours, puis résultats.

create table if not exists public.brick_data (
  user_id                   uuid not null references auth.users(id) on delete cascade,
  brick_id                  text not null,
  data                      jsonb default '{}'::jsonb,
  completed                 boolean default false,
  screen_courant            integer default 0,
  started_at                timestamptz default now(),
  completed_at              timestamptz,
  created_at                timestamptz default now(),
  updated_at                timestamptz default now(),
  primary key (user_id, brick_id)
);
alter table public.brick_data
  add constraint brique_nom    check (brick_id ~ '^[a-z0-9_]{1,60}$'),
  add constraint brique_taille check (octet_length(data::text) <= 200000);


-- ─── 4. AVIS ───────────────────────────────────────────────────────
-- Ouvert aux visiteurs sans compte. Conservé 24 mois.

create table if not exists public.feedbacks (
  id                        bigint generated always as identity primary key,
  user_id                   uuid references auth.users(id) on delete cascade,
  page                      text not null,
  rating                    integer,
  message                   text,
  user_agent                text,
  theme                     text,
  device                    text,
  screen                    text,
  path                      text,
  console_error             text,
  created_at                timestamptz not null default now()
);
alter table public.feedbacks
  add constraint avis_note   check (rating between 1 and 5),
  add constraint avis_taille check (
    length(page) <= 120
    and coalesce(length(message), 0)       <= 4000
    and coalesce(length(user_agent), 0)    <= 1000
    and coalesce(length(theme), 0)         <= 40
    and coalesce(length(device), 0)        <= 200
    and coalesce(length(screen), 0)        <= 200
    and coalesce(length(path), 0)          <= 500
    and coalesce(length(console_error), 0) <= 4000);
create index if not exists feedbacks_created_at_idx on public.feedbacks (created_at desc);
create index if not exists feedbacks_user_id_idx    on public.feedbacks (user_id);


-- ─── 5. ERREURS TECHNIQUES ─────────────────────────────────────────
-- Aucun identifiant de personne : une erreur décrit du code.
-- La signature regroupe les occurrences d'un même défaut.
-- Conservé 90 jours.

create table if not exists public.js_errors (
  id                        bigint generated always as identity primary key,
  cree_le                   timestamptz not null default now(),
  signature                 text not null,
  message                   text not null,
  fichier                   text,
  ligne                     integer,
  colonne                   integer,
  pile                      text,
  chemin                    text,
  brique                    text,
  ecran                     text,
  theme                     text,
  appareil                  text,
  navigateur                text,
  version                   text
);
alter table public.js_errors
  add constraint erreur_taille check (octet_length(js_errors::text) <= 12000);
create index if not exists js_errors_signature_idx on public.js_errors (signature, cree_le desc);
create index if not exists js_errors_cree_le_idx   on public.js_errors (cree_le desc);


-- ─── 6. AUTOMATISMES ───────────────────────────────────────────────

create or replace function prive.dater_modification()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create trigger profiles_date   before update on public.profiles
  for each row execute function prive.dater_modification();
create trigger parcours_date   before update on public.user_dashboard
  for each row execute function prive.dater_modification();
create trigger brique_date     before update on public.brick_data
  for each row execute function prive.dater_modification();

-- La date de fin est celle de la première fois.
create or replace function prive.dater_fin_de_brique()
returns trigger language plpgsql set search_path = '' as $$
begin
  if new.completed and new.completed_at is null then
    new.completed_at = now();
  end if;
  return new;
end;
$$;

create trigger brique_fin before insert or update on public.brick_data
  for each row execute function prive.dater_fin_de_brique();

-- Avis et erreurs s'écrivent sans compte : sans plafond, un script
-- remplirait la base. Le même passage efface ce qui a dépassé sa durée
-- de conservation.
create or replace function prive.limiter_avis()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  delete from public.feedbacks where created_at < now() - interval '24 months';
  if (select count(*) from public.feedbacks where created_at > now() - interval '1 hour') >= 200
     or (new.user_id is not null and
         (select count(*) from public.feedbacks
           where user_id = new.user_id and created_at > now() - interval '1 hour') >= 20) then
    raise exception 'Trop d''avis envoyés, réessaie plus tard.';
  end if;
  new.created_at = now();
  return new;
end;
$$;

create trigger avis_limite before insert on public.feedbacks
  for each row execute function prive.limiter_avis();

-- Au-delà du plafond, l'erreur est ignorée sans bruit : on sait déjà
-- qu'elle existe, et la page de la personne n'a pas à en souffrir.
create or replace function prive.limiter_erreurs()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  delete from public.js_errors where cree_le < now() - interval '90 days';
  if (select count(*) from public.js_errors where cree_le > now() - interval '1 hour') >= 1000
     or (select count(*) from public.js_errors
          where signature = new.signature and cree_le > now() - interval '1 hour') >= 50 then
    return null;
  end if;
  new.cree_le = now();
  return new;
end;
$$;

create trigger erreurs_limite before insert on public.js_errors
  for each row execute function prive.limiter_erreurs();


-- ─── 7. QUI A LE DROIT DE QUOI ─────────────────────────────────────

alter table public.profiles       enable row level security;
alter table public.user_dashboard enable row level security;
alter table public.brick_data     enable row level security;
alter table public.feedbacks      enable row level security;
alter table public.js_errors      enable row level security;

-- On retire tout, puis on rend le strict nécessaire.
revoke all on public.profiles, public.user_dashboard, public.brick_data,
              public.feedbacks, public.js_errors from anon, authenticated;

grant select, insert, update, delete
  on public.profiles, public.user_dashboard, public.brick_data to authenticated;
grant insert on public.feedbacks, public.js_errors to anon, authenticated;
grant select on public.feedbacks, public.js_errors to authenticated;

create policy profil_personnel on public.profiles
  for all to authenticated
  using ((select auth.uid()) = id) with check ((select auth.uid()) = id);

create policy parcours_personnel on public.user_dashboard
  for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

create policy briques_personnelles on public.brick_data
  for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

-- On ne peut pas signer un avis du nom de quelqu'un d'autre.
create policy avis_envoi on public.feedbacks
  for insert to anon, authenticated
  with check (user_id is null or user_id = (select auth.uid()));

-- Lecture : les siens, ou tous pour l'administration.
create policy avis_lecture on public.feedbacks
  for select to authenticated
  using (user_id = (select auth.uid())
         or (select auth.jwt()) -> 'app_metadata' ->> 'role' = 'admin');

create policy erreurs_envoi on public.js_errors
  for insert to anon, authenticated
  with check (true);

create policy erreurs_lecture on public.js_errors
  for select to authenticated
  using ((select auth.jwt()) -> 'app_metadata' ->> 'role' = 'admin');


-- ─── 8. SUPPRIMER SON COMPTE ───────────────────────────────────────
-- Le navigateur n'a pas le droit de toucher à auth.users. Cette fonction
-- le fait pour lui, et seulement pour le compte connecté : elle ne prend
-- aucun paramètre. Le reste part en cascade (profil, parcours, briques,
-- avis).

create or replace function public.supprimer_mon_compte()
returns void language plpgsql security definer set search_path = '' as $$
begin
  if (select auth.uid()) is null then
    raise exception 'Non connecté' using errcode = '28000';
  end if;
  delete from auth.users where id = (select auth.uid());
end;
$$;

revoke all on function public.supprimer_mon_compte() from public, anon;
grant execute on function public.supprimer_mon_compte() to authenticated;

commit;


-- ─── DEVENIR ADMINISTRATEUR ────────────────────────────────────────
-- Pour lire les erreurs dans supervision.html avec son propre compte.
-- À exécuter à la main, une fois le compte créé, puis se reconnecter :
--
--   update auth.users
--      set raw_app_meta_data = coalesce(raw_app_meta_data, '{}') || '{"role":"admin"}'
--    where email = 'TON-ADRESSE';
