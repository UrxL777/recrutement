-- ════════════════════════════════════════════════════════════════
--  RECRUTEMENT : la base de données (Supabase, PostgreSQL)
-- ════════════════════════════════════════════════════════════════


-- ════════════════════════════════════════════════════════════════
--  Partie 1 : les lieux de résidence et les profils
-- ════════════════════════════════════════════════════════════════

-- pgvector : ranger les embeddings (le « sens » des passages de CV) pour la recherche sémantique
create extension if not exists vector;

-- ─── Les suggestions de lieux de résidence (la liste qui se déroule sur le site) ───
-- L'utilisateur peut aussi taper un autre lieu : cette liste ne sert qu'à proposer
-- et à savoir dans quelle ville se trouve une commune (ex. Yopougon → Abidjan).
create table public.lieux_residence (
  id     serial primary key,
  nom    text not null unique,
  ville  text not null
);

insert into public.lieux_residence (nom, ville) values
  -- Les communes d'Abidjan
  ('Abobo', 'Abidjan'), ('Adjamé', 'Abidjan'), ('Attécoubé', 'Abidjan'), ('Cocody', 'Abidjan'),
  ('Koumassi', 'Abidjan'), ('Marcory', 'Abidjan'), ('Plateau', 'Abidjan'), ('Port-Bouët', 'Abidjan'),
  ('Treichville', 'Abidjan'), ('Yopougon', 'Abidjan'), ('Anyama', 'Abidjan'), ('Bingerville', 'Abidjan'),
  ('Songon', 'Abidjan'),
  -- Les principales villes
  ('Bouaké', 'Bouaké'), ('Yamoussoukro', 'Yamoussoukro'), ('Daloa', 'Daloa'), ('San-Pédro', 'San-Pédro'),
  ('Korhogo', 'Korhogo'), ('Man', 'Man'), ('Danané', 'Danané'), ('Gagnoa', 'Gagnoa'),
  ('Abengourou', 'Abengourou'), ('Divo', 'Divo'), ('Soubré', 'Soubré'), ('Grand-Bassam', 'Grand-Bassam'),
  ('Dabou', 'Dabou'), ('Agboville', 'Agboville'), ('Bondoukou', 'Bondoukou'), ('Odienné', 'Odienné'),
  ('Séguéla', 'Séguéla'), ('Ferkessédougou', 'Ferkessédougou'), ('Duékoué', 'Duékoué'), ('Sassandra', 'Sassandra');

-- ─── Les profils : un par compte, candidats et recruteurs dans la même table ───
-- (l'e-mail et le mot de passe sont gérés par Supabase Auth, dans auth.users)
create table public.profils (
  id              uuid primary key references auth.users (id) on delete cascade,
  role            text not null check (role in ('candidat', 'recruteur')),
  nom             text not null,
  prenom          text not null,
  lieu_residence  text not null,       -- choisi dans la liste ou tapé librement
  telephone       text,                -- facultatif, rempli plus tard dans le profil
  entreprise      text,                -- recruteur uniquement
  site_web        text,                -- recruteur uniquement, facultatif
  cree_le         timestamptz not null default now(),
  -- Un recruteur doit indiquer son entreprise
  constraint entreprise_du_recruteur check (role <> 'recruteur' or coalesce(trim(entreprise), '') <> '')
);

-- ─── À l'inscription : le profil est créé automatiquement ───
-- Le site envoie le rôle, le nom, le prénom… avec l'inscription (Supabase Auth) ;
-- ce trigger les range dans profils. S'il manque une information obligatoire, l'inscription est refusée.
create or replace function public.creer_profil()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  infos jsonb := new.raw_user_meta_data;
begin
  insert into public.profils (id, role, nom, prenom, lieu_residence, entreprise, site_web)
  values (
    new.id,
    infos->>'role',
    trim(infos->>'nom'),
    trim(infos->>'prenom'),
    trim(infos->>'lieu_residence'),
    nullif(trim(infos->>'entreprise'), ''),
    nullif(trim(infos->>'site_web'), '')
  );
  return new;
end;
$$;

create trigger trigger_creer_profil
  after insert on auth.users
  for each row execute function public.creer_profil();


-- ════════════════════════════════════════════════════════════════
--  Partie 2 : les CV
-- ════════════════════════════════════════════════════════════════

-- ─── Chaque CV déposé par un candidat ───
create table public.cvs (
  id               bigint generated always as identity primary key,
  candidat_id      uuid not null references public.profils (id) on delete cascade,
  nom_fichier      text not null,
  type_fichier     text not null check (type_fichier in ('pdf', 'docx')),
  taille           int,                            -- en octets
  chemin_stockage  text not null,                  -- où le fichier est rangé dans le stockage Supabase
  texte_complet    text,                           -- tout le texte du CV, extrait du fichier
  statut           text not null default 'en_attente'
                   check (statut in ('en_attente', 'analyse', 'erreur')),
  erreur           text,                           -- la raison, si l'analyse a échoué
  actif            boolean not null default true,  -- le CV actuel du candidat
  cree_le          timestamptz not null default now()
);

-- Un seul CV actif par candidat (les anciens restent dans l'historique)
create unique index un_seul_cv_actif on public.cvs (candidat_id) where actif;

-- ─── La fiche : ce que l'IA a extrait du CV, vérifié par Python ───
create table public.fiches_cv (
  cv_id                bigint primary key references public.cvs (id) on delete cascade,
  -- L'identité trouvée dans le CV
  nom                  text,
  prenom               text,
  date_naissance       date,
  age                  smallint check (age between 16 and 80),   -- seulement si le CV donne l'âge sans la date de naissance
  email                text,
  telephone            text,
  localisation         text,
  -- Le profil
  titre                text,                         -- le métier principal
  experiences          jsonb not null default '[]',  -- [{poste, entreprise, debut, fin, periode, duree}]
  annees_experience    numeric(5, 2),                -- calculées par Python à partir des dates (2 décimales : les mois justes)
  liens                jsonb not null default '[]',  -- [{type, url}] : GitHub, portfolio, LinkedIn…
  -- Les informations importantes pour la recherche, chacune dans sa colonne (vérifiées par Python : écrites dans le CV)
  competences          text[] not null default '{}', -- langages, outils, logiciels, savoir-faire, chacun une fois
  formations           jsonb not null default '[]',  -- diplômes et formations : [{intitule, etablissement, periode}]
  certifications       jsonb not null default '[]',  -- [{intitule, organisme, periode}]
  projets              jsonb not null default '[]',  -- [{titre, description, outils}]
  langues              jsonb not null default '[]',  -- [{langue, niveau}]
  -- Le « surplus » : tout le reste du CV, par rubrique (qualités, loisirs, permis, habitudes…) : [{titre, contenu}]
  autres_informations  jsonb not null default '[]',
  valide_par_candidat  boolean not null default false,  -- le candidat a relu et confirmé sa fiche
  analyse_le           timestamptz not null default now()
);

-- ─── Le CV découpé en passages, chacun avec son embedding (recherche par le sens) ───
create table public.cv_morceaux (
  id         bigint generated always as identity primary key,
  cv_id      bigint not null references public.cvs (id) on delete cascade,
  section    text,                 -- ex. experience, projet, formation, loisirs
  contenu    text not null,        -- le passage, tel qu'écrit dans le CV
  embedding  vector(384)           -- le « sens » du passage (modèle multilingual-e5-small)
);

-- Index pour retrouver vite les passages les plus proches d'une demande
create index cv_morceaux_embedding on public.cv_morceaux
  using hnsw (embedding vector_cosine_ops);

  

-- ════════════════════════════════════════════════════════════════
--  Partie 3 : le contact (le recruteur contacte un candidat)
-- ════════════════════════════════════════════════════════════════

-- ─── Chaque prise de contact : un message du recruteur + le suivi de la candidature ───
-- Le message n'est pas un vrai e-mail : il s'affiche dans la page « Mes candidatures » du candidat.
create table public.contacts (
  id              bigint generated always as identity primary key,
  recruteur_id    uuid not null references public.profils (id) on delete cascade,
  candidat_id     uuid not null references public.profils (id) on delete cascade,
  poste           text not null,                 -- ex. Data analyst junior
  message         text not null,                 -- le message du recruteur
  date_entretien  timestamptz,                   -- facultative
  statut          text not null default 'en_attente'
                  check (statut in ('en_attente', 'entretien_planifie', 'accepte', 'refuse')),
  lu              boolean not null default false,  -- le candidat a-t-il ouvert le message ?
  cree_le         timestamptz not null default now(),
  mis_a_jour_le   timestamptz not null default now()  -- dernière modification du statut
);

-- Retrouver vite les contacts d'un candidat (page « Mes candidatures ») et ceux d'un recruteur
create index contacts_du_candidat on public.contacts (candidat_id, cree_le desc);
create index contacts_du_recruteur on public.contacts (recruteur_id, cree_le desc);



-- ════════════════════════════════════════════════════════════════
--  Partie 4 : la sécurité (qui peut lire et modifier quoi)
--  Python utilise la clé de service : il n'est pas concerné par ces règles.
-- ════════════════════════════════════════════════════════════════

-- ─── Deux petites fonctions utilisées par les règles ───
-- Le rôle de l'utilisateur connecté (candidat ou recruteur)
create or replace function public.mon_role()
returns text
language sql stable security definer set search_path = public
as $$ select role from public.profils where id = auth.uid() $$;

-- L'utilisateur connecté est-il un recruteur ?
create or replace function public.est_recruteur()
returns boolean
language sql stable security definer set search_path = public
as $$ select coalesce(public.mon_role() = 'recruteur', false) $$;

-- ─── Activer la sécurité sur toutes les tables ───
alter table public.lieux_residence enable row level security;
alter table public.profils         enable row level security;
alter table public.cvs             enable row level security;
alter table public.fiches_cv       enable row level security;
alter table public.cv_morceaux     enable row level security;  -- aucune règle : seul Python y accède
alter table public.contacts        enable row level security;

-- ─── lieux_residence : tout le monde peut lire la liste ───
create policy "Lire les lieux" on public.lieux_residence
  for select using (true);

-- ─── profils ───
create policy "Lire son profil" on public.profils
  for select using (id = auth.uid());

create policy "Le recruteur lit les profils des candidats" on public.profils
  for select using (public.est_recruteur() and role = 'candidat');

create policy "Le candidat lit les recruteurs qui l'ont contacté" on public.profils
  for select using (
    role = 'recruteur'
    and exists (select 1 from public.contacts c
                where c.recruteur_id = profils.id and c.candidat_id = auth.uid())
  );

create policy "Modifier son profil, sans changer de rôle" on public.profils
  for update using (id = auth.uid())
  with check (id = auth.uid() and role = public.mon_role());

-- ─── cvs ───
create policy "Le candidat lit ses CV" on public.cvs
  for select using (candidat_id = auth.uid());

create policy "Le recruteur lit les CV actifs" on public.cvs
  for select using (public.est_recruteur() and actif);

create policy "Le candidat dépose ses CV" on public.cvs
  for insert with check (candidat_id = auth.uid() and public.mon_role() = 'candidat');

create policy "Le candidat met à jour ses CV" on public.cvs
  for update using (candidat_id = auth.uid()) with check (candidat_id = auth.uid());

-- ─── fiches_cv ───
create policy "Le candidat lit sa fiche" on public.fiches_cv
  for select using (exists (select 1 from public.cvs
                            where cvs.id = fiches_cv.cv_id and cvs.candidat_id = auth.uid()));

create policy "Le recruteur lit les fiches des CV actifs" on public.fiches_cv
  for select using (public.est_recruteur()
                    and exists (select 1 from public.cvs where cvs.id = fiches_cv.cv_id and cvs.actif));

create policy "Le candidat corrige et valide sa fiche" on public.fiches_cv
  for update
  using (exists (select 1 from public.cvs where cvs.id = fiches_cv.cv_id and cvs.candidat_id = auth.uid()))
  with check (exists (select 1 from public.cvs where cvs.id = fiches_cv.cv_id and cvs.candidat_id = auth.uid()));

-- ─── contacts ───
create policy "Le recruteur lit ses contacts" on public.contacts
  for select using (recruteur_id = auth.uid());

create policy "Le candidat lit les contacts qui le concernent" on public.contacts
  for select using (candidat_id = auth.uid());

create policy "Le recruteur contacte un candidat" on public.contacts
  for insert with check (
    recruteur_id = auth.uid() and public.est_recruteur()
    and exists (select 1 from public.profils p where p.id = candidat_id and p.role = 'candidat')
  );

create policy "Le recruteur change le statut de ses contacts" on public.contacts
  for update using (recruteur_id = auth.uid()) with check (recruteur_id = auth.uid());

-- Le candidat peut seulement marquer un message comme lu (il ne peut pas changer le statut)
create or replace function public.marquer_contact_lu(contact_id bigint)
returns void
language sql security definer set search_path = public
as $$ update public.contacts set lu = true where id = contact_id and candidat_id = auth.uid() $$;

-- La date de mise à jour se remplit toute seule à chaque modification d'un contact
create or replace function public.maj_date_contact()
returns trigger
language plpgsql
as $$ begin new.mis_a_jour_le := now(); return new; end; $$;

create trigger trigger_maj_date_contact
  before update on public.contacts
  for each row execute function public.maj_date_contact();

-- ─── Le stockage des CV : un dossier privé « cvs » ───
-- Chaque candidat range ses fichiers dans son propre sous-dossier (son identifiant).
insert into storage.buckets (id, name, public) values ('cvs', 'cvs', false)
on conflict (id) do nothing;

create policy "Le candidat dépose ses fichiers" on storage.objects
  for insert with check (bucket_id = 'cvs' and (storage.foldername(name))[1] = auth.uid()::text);

create policy "Le candidat lit ses fichiers" on storage.objects
  for select using (bucket_id = 'cvs' and (storage.foldername(name))[1] = auth.uid()::text);

create policy "Le recruteur ouvre les CV" on storage.objects
  for select using (bucket_id = 'cvs' and public.est_recruteur());

-- ════════════════════════════════════════════════════════════════
--  Partie 5 : la recherche par le sens (utilisée seulement par le serveur Python)
-- ════════════════════════════════════════════════════════════════

-- Les passages de CV les plus proches d'une demande (le « sens » le plus proche en premier).
-- Seuls les CV actifs sont cherchés.
create or replace function public.passages_proches(vecteur vector(384), nombre int default 40)
returns table (cv_id bigint, contenu text, similarite double precision)
language sql stable
set search_path = public, extensions
as $$
  select m.cv_id, m.contenu, 1 - (m.embedding <=> vecteur) as similarite
  from public.cv_morceaux m
  join public.cvs c on c.id = m.cv_id
  where c.actif and m.embedding is not null
  order by m.embedding <=> vecteur
  limit nombre;
$$;

-- Réservée au serveur (clé de service) : le site ne peut pas l'appeler
revoke execute on function public.passages_proches(vector, int) from public, anon, authenticated;
grant execute on function public.passages_proches(vector, int) to service_role;


-- ════════════════════════════════════════════════════════════════
--  Mise à jour (déjà incluse plus haut pour une nouvelle base) :
--  les années d'expérience gardent 2 décimales, pour afficher les mois justes (« 4 mois », pas « 0,3 an »).
-- ════════════════════════════════════════════════════════════════
alter table public.fiches_cv alter column annees_experience type numeric(5, 2);

-- ─── Migration (25/11/2026), déjà appliquée, gardée pour l'historique : la fiche par rubriques ───
-- (à ne pas relancer : elle retirait les colonnes que la migration du 30/11 remet)
-- alter table public.fiches_cv
--   add column if not exists age smallint check (age between 16 and 80),
--   add column if not exists rubriques jsonb not null default '[]',
--   drop column if exists formations, drop column if exists competences, drop column if exists langues,
--   drop column if exists certifications, drop column if exists projets, drop column if exists autres_infos;

-- ─── Migration (27/11/2026) : la fiche d'identité n'a plus de résumé ───
alter table public.fiches_cv drop column if exists resume;


-- ─── Migration (30/11/2026) : les informations importantes du CV, chacune dans sa colonne ───
-- Compétences, formations, certifications, projets et langues ont leur colonne (recherche précise possible) ;
-- tout le reste (qualités, loisirs, habitudes…) va dans autres_informations (l'ancienne colonne rubriques).
-- Les CV déjà publiés gardent leurs informations dans autres_informations jusqu'à leur prochaine publication.
-- (on peut la relancer sans risque : chaque étape vérifie d'abord ce qui existe)
do $$
begin
  if exists (select 1 from information_schema.columns
             where table_schema = 'public' and table_name = 'fiches_cv' and column_name = 'rubriques') then
    alter table public.fiches_cv rename column rubriques to autres_informations;
  end if;
end $$;
alter table public.fiches_cv
  add column if not exists autres_informations jsonb not null default '[]',
  add column if not exists competences    text[] not null default '{}',
  add column if not exists formations     jsonb not null default '[]',
  add column if not exists certifications jsonb not null default '[]',
  add column if not exists projets        jsonb not null default '[]',
  add column if not exists langues        jsonb not null default '[]';


-- ════════════════════════════════════════════════════════════════
--  Migration (04/12/2026) : les offres, les réponses du candidat et la messagerie
--  (on peut la relancer sans risque)
-- ════════════════════════════════════════════════════════════════

-- ─── 1. Les statuts d'une offre (table contacts) ───
--   en_attente          l'offre est envoyée, le candidat n'a pas encore répondu
--   accepte / refuse    la réponse du candidat
--   entretien_planifie, retenu, non_retenu   le suivi, décidé par le recruteur
alter table public.contacts drop constraint if exists contacts_statut_check;
alter table public.contacts add constraint contacts_statut_check
  check (statut in ('en_attente', 'accepte', 'refuse', 'entretien_planifie', 'retenu', 'non_retenu'));

-- Le candidat répond à une offre (accepter ou refuser) : seulement à une offre qui le concerne et qui attend sa réponse.
-- Une fonction plutôt qu'un droit de modifier la ligne : le candidat ne peut toucher à rien d'autre.
create or replace function public.repondre_offre(contact_id bigint, reponse text)
returns void
language plpgsql security definer set search_path = public
as $$
begin
  if reponse not in ('accepte', 'refuse') then
    raise exception 'Réponse inconnue : %', reponse;
  end if;
  update public.contacts set statut = reponse, lu = true
  where id = contact_id and candidat_id = auth.uid() and statut = 'en_attente';
  if not found then
    raise exception 'Cette offre n''attend plus de réponse.';
  end if;
end;
$$;
revoke execute on function public.repondre_offre(bigint, text) from public, anon;
grant execute on function public.repondre_offre(bigint, text) to authenticated;

-- ─── 2. La messagerie : les messages échangés au sujet d'une offre ───
create table if not exists public.messages (
  id          bigint generated always as identity primary key,
  contact_id  bigint not null references public.contacts (id) on delete cascade,
  auteur_id   uuid not null references public.profils (id) on delete cascade,
  texte       text not null check (length(trim(texte)) between 1 and 4000),
  lu          boolean not null default false,   -- l'autre personne l'a-t-elle lu ?
  cree_le     timestamptz not null default now()
);
create index if not exists messages_du_contact on public.messages (contact_id, cree_le);
alter table public.messages enable row level security;

-- La personne connectée fait-elle partie de cette offre (le recruteur ou le candidat) ?
create or replace function public.participe_au_contact(contact_id bigint)
returns boolean
language sql stable security definer set search_path = public
as $$ select exists (select 1 from public.contacts c where c.id = contact_id and auth.uid() in (c.recruteur_id, c.candidat_id)) $$;

drop policy if exists "Lire les messages de ses offres" on public.messages;
create policy "Lire les messages de ses offres" on public.messages
  for select using (public.participe_au_contact(contact_id));

-- Écrire : seulement en son nom, et pas tant que le candidat n'a pas accepté (ni après un refus)
drop policy if exists "Écrire dans ses conversations" on public.messages;
create policy "Écrire dans ses conversations" on public.messages
  for insert with check (
    auteur_id = auth.uid() and public.participe_au_contact(contact_id)
    and exists (select 1 from public.contacts c where c.id = contact_id and c.statut not in ('en_attente', 'refuse'))
  );

-- Marquer comme lus les messages reçus dans une conversation
create or replace function public.marquer_messages_lus(contact_id bigint)
returns void
language sql security definer set search_path = public
as $$ update public.messages m set lu = true
      where m.contact_id = marquer_messages_lus.contact_id and m.auteur_id <> auth.uid() and not m.lu
        and public.participe_au_contact(m.contact_id) $$;
revoke execute on function public.marquer_messages_lus(bigint) from public, anon;
grant execute on function public.marquer_messages_lus(bigint) to authenticated;

-- ─── 3. Le recruteur voit les CV de ses candidats contactés (même s'il les a remplacés depuis) ───
-- (la règle « Le recruteur lit les CV actifs » suffit pour l'instant : un candidat n'a qu'un CV actif)



-- ════════════════════════════════════════════════════════════════
--  Migration (05/12/2026) : le nom donné à l'inscription arrive toujours dans profils
--  (on peut la relancer sans risque)
-- ════════════════════════════════════════════════════════════════
-- Le problème : on s'inscrit avec une adresse qui a déjà un compte NON CONFIRMÉ (inscription commencée plus tôt).
-- Supabase ne crée pas de nouveau compte : il remet à jour l'ancien (nouveau nom, nouveau mot de passe) et renvoie
-- l'e-mail de confirmation. Mais le trigger creer_profil ne joue qu'à la CRÉATION du compte : profils gardait l'ancien nom.
-- La correction : quand les informations d'inscription changent sur un compte pas encore confirmé, profils suit.

create or replace function public.maj_profil_inscription()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  infos jsonb := new.raw_user_meta_data;
begin
  if old.email_confirmed_at is null and infos ? 'nom' and infos ? 'prenom' then
    update public.profils set
      role           = coalesce(infos->>'role', role),
      nom            = trim(infos->>'nom'),
      prenom         = trim(infos->>'prenom'),
      lieu_residence = coalesce(trim(infos->>'lieu_residence'), lieu_residence),
      entreprise     = nullif(trim(infos->>'entreprise'), ''),
      site_web       = nullif(trim(infos->>'site_web'), '')
    where id = new.id;
  end if;
  return new;
end;
$$;

drop trigger if exists trigger_maj_profil_inscription on auth.users;
create trigger trigger_maj_profil_inscription
  after update of raw_user_meta_data on auth.users
  for each row execute function public.maj_profil_inscription();

-- ═══════════════════════════════════════════════════════════════════════════════
-- Migration (07/12/2026) : l'historique des recherches des recruteurs
-- ═══════════════════════════════════════════════════════════════════════════════
-- Chaque recherche est gardée : qui a cherché, ce qu'il a tapé, ce que l'agent a compris, les résultats,
-- et la date à la seconde près. Le serveur s'en sert aussi de mémoire : la même demande, sans nouveau CV
-- publié depuis, reprend le résultat déjà calculé (aucun token d'IA dépensé).
-- statut : complete (résultat sûr, réutilisable) · incomplete (IA saturée : des CV non vérifiés)
--          incomprise (l'agent n'a trouvé aucun critère) · erreur (la recherche a échoué ; la cause est dans erreur)
-- Seul le serveur écrit (clé de service) ; un recruteur ne peut lire que ses propres recherches.
-- Relançable sans risque.

create table if not exists public.recherches (
  id               bigint generated always as identity primary key,
  recruteur_id     uuid not null references public.profils (id) on delete cascade,
  texte            text not null,                       -- ce que le recruteur a tapé
  texte_normalise  text not null,                       -- sans majuscules, accents ni ponctuation : pour retrouver la même demande
  message          text,                                -- la reformulation de l'agent
  criteres         jsonb not null default '[]'::jsonb,  -- les critères compris
  resultats        jsonb not null default '[]'::jsonb,  -- les candidats trouvés (scores et preuves)
  nb_resultats     int not null default 0,
  statut           text not null check (statut in ('complete', 'incomplete', 'incomprise', 'erreur')),
  erreur           text,
  reprise_de       bigint references public.recherches (id) on delete set null,  -- résultat repris d'une recherche précédente
  cree_le          timestamptz not null default now()   -- date et heure, à la seconde (et plus)
);

create index if not exists recherches_du_recruteur on public.recherches (recruteur_id, cree_le desc);
create index if not exists recherches_meme_demande on public.recherches (texte_normalise, cree_le desc);

alter table public.recherches enable row level security;

drop policy if exists "Le recruteur lit ses recherches" on public.recherches;
create policy "Le recruteur lit ses recherches" on public.recherches
  for select using (auth.uid() = recruteur_id);


-- ═══════════════════════════════════════════════════════════════════════════════
-- Migration (07/12/2026, suite) : les conversations avec l'assistant
-- ═══════════════════════════════════════════════════════════════════════════════
-- Une conversation par sujet, pour les recruteurs comme pour les candidats.
-- Elle disparaît 30 jours après son dernier message (le serveur efface les anciennes à chaque message ;
-- en attendant, elles ne sont déjà plus lisibles), ou quand l'utilisateur la supprime.
-- Le serveur écrit (clé de service) ; chacun lit et supprime seulement ses propres conversations.
-- Relançable sans risque.

create table if not exists public.conversations_assistant (
  id              bigint generated always as identity primary key,
  utilisateur_id  uuid not null references public.profils (id) on delete cascade,
  titre           text not null default 'Nouvelle conversation',   -- le début du premier message
  cree_le         timestamptz not null default now(),
  mis_a_jour_le   timestamptz not null default now()               -- le dernier message : point de départ des 30 jours
);

create table if not exists public.messages_assistant (
  id               bigint generated always as identity primary key,
  conversation_id  bigint not null references public.conversations_assistant (id) on delete cascade,
  role             text not null check (role in ('utilisateur', 'assistant')),
  contenu          text not null,
  cree_le          timestamptz not null default now()
);

create index if not exists conversations_assistant_de on public.conversations_assistant (utilisateur_id, mis_a_jour_le desc);
create index if not exists messages_assistant_de on public.messages_assistant (conversation_id, cree_le);

alter table public.conversations_assistant enable row level security;
alter table public.messages_assistant      enable row level security;

drop policy if exists "Lire ses conversations récentes" on public.conversations_assistant;
create policy "Lire ses conversations récentes" on public.conversations_assistant
  for select using (utilisateur_id = auth.uid() and mis_a_jour_le > now() - interval '30 days');

drop policy if exists "Supprimer ses conversations" on public.conversations_assistant;
create policy "Supprimer ses conversations" on public.conversations_assistant
  for delete using (utilisateur_id = auth.uid());

drop policy if exists "Lire les messages de ses conversations" on public.messages_assistant;
create policy "Lire les messages de ses conversations" on public.messages_assistant
  for select using (exists (
    select 1 from public.conversations_assistant c
    where c.id = messages_assistant.conversation_id
      and c.utilisateur_id = auth.uid() and c.mis_a_jour_le > now() - interval '30 days'));


-- ════════════════════════════════════════════════════════════════
--  Migration (08/12/2026) : le résumé du CV en phrases (on peut la relancer sans risque)
--  L'IA l'écrit au dépôt, dans le même appel que la fiche ; le candidat le voit en premier et peut le corriger.
--  resume_modifie : le candidat a corrigé ou complété le résumé (la recherche lit alors ses phrases).
-- ════════════════════════════════════════════════════════════════
alter table public.fiches_cv
  add column if not exists resume         text,
  add column if not exists resume_modifie boolean not null default false;
