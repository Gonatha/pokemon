-- Cardfolio — schéma de base pour la synchronisation cloud
-- À exécuter une fois dans Supabase : SQL Editor → coller → Run.
-- Crée une table "collections" (une ligne par utilisateur) et la sécurise
-- pour que chaque personne n'accède qu'à SA propre collection.

create table if not exists public.collections (
  user_id    uuid primary key references auth.users(id) on delete cascade,
  data       jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

-- Sécurité au niveau des lignes (Row Level Security)
alter table public.collections enable row level security;

-- Chaque utilisateur ne peut lire que sa propre ligne
drop policy if exists "read own collection" on public.collections;
create policy "read own collection"
  on public.collections for select
  using (auth.uid() = user_id);

-- ... créer sa propre ligne
drop policy if exists "insert own collection" on public.collections;
create policy "insert own collection"
  on public.collections for insert
  with check (auth.uid() = user_id);

-- ... et mettre à jour uniquement sa propre ligne
drop policy if exists "update own collection" on public.collections;
create policy "update own collection"
  on public.collections for update
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);
