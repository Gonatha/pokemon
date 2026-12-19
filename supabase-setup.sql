-- Cardfolio — schéma de base pour les comptes, la sauvegarde en ligne et les échanges.
-- À exécuter dans Supabase : SQL Editor → coller tout le fichier → Run.
-- Le script peut être relancé sans risque (il met à jour le schéma existant sans effacer de données).
--
-- Contenu :
--   collections         une ligne par utilisateur : sa collection complète (privée)
--   collection_backups  copies automatiques quotidiennes de la collection (30 dernières), pour restaurer
--   account_details     prénom, nom, date de naissance (privés : lisibles par la personne seule)
--   profiles            pseudo, visibilité (privé / amis / public), lien de partage, code ami
--   offers / wants      listes publiées : doubles à échanger, cartes manquantes (selon la visibilité)
--   friendships         demandes d'ami et amis
--   blocks / reports    blocage et signalement d'un utilisateur
--   trades              propositions d'échange et leur suivi
--   admins / events     administrateurs, journal d'utilisation anonyme et tableau de bord
-- La sécurité est assurée par Row Level Security : personne ne lit ni n'écrit ce qui ne le concerne pas.

/* ============================== Collections ============================== */
create table if not exists public.collections (
  user_id    uuid primary key references auth.users(id) on delete cascade,
  data       jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);
alter table public.collections enable row level security;

drop policy if exists "read own collection" on public.collections;
create policy "read own collection" on public.collections for select using (auth.uid() = user_id);
drop policy if exists "insert own collection" on public.collections;
create policy "insert own collection" on public.collections for insert with check (auth.uid() = user_id);
drop policy if exists "update own collection" on public.collections;
create policy "update own collection" on public.collections for update
  using (auth.uid() = user_id) with check (auth.uid() = user_id);

/* ============================== Sauvegardes ============================== */
create table if not exists public.collection_backups (
  id         bigint generated always as identity primary key,
  user_id    uuid not null references auth.users(id) on delete cascade,
  data       jsonb not null,
  created_at timestamptz not null default now()
);
create index if not exists collection_backups_user_idx on public.collection_backups (user_id, created_at desc);
alter table public.collection_backups enable row level security;
drop policy if exists "read own backups" on public.collection_backups;
create policy "read own backups" on public.collection_backups for select using (auth.uid() = user_id);

-- Avant une modification, garde une copie de la version précédente si la dernière copie a plus de 20 h.
-- Conserve les 30 copies les plus récentes.
create or replace function public.backup_collection() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  snap jsonb := case when tg_op = 'UPDATE' then old.data else new.data end;
begin
  if snap is null or snap = '{}'::jsonb then return new; end if;
  if not exists (select 1 from collection_backups
                 where user_id = new.user_id and created_at > now() - interval '20 hours') then
    insert into collection_backups (user_id, data) values (new.user_id, snap);
    delete from collection_backups
     where user_id = new.user_id
       and id not in (select id from collection_backups where user_id = new.user_id
                      order by created_at desc, id desc limit 30);
  end if;
  return new;
end $$;
drop trigger if exists collections_backup on public.collections;
create trigger collections_backup before insert or update on public.collections
  for each row execute function public.backup_collection();

/* ============================== Profils ============================== */
create table if not exists public.profiles (
  user_id        uuid primary key references auth.users(id) on delete cascade,
  pseudo         text not null check (pseudo ~ '^[A-Za-z0-9_-]{3,20}$'),
  visibility     text not null default 'private' check (visibility in ('private', 'friends', 'public')),
  accepts_trades boolean not null default true,
  share_enabled  boolean not null default false,
  share_token    text not null default replace(gen_random_uuid()::text, '-', '') check (length(share_token) >= 24),
  friend_code    text not null default upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8)) check (friend_code ~ '^[A-Z0-9]{8}$'),
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);
create unique index if not exists profiles_pseudo_lower on public.profiles (lower(pseudo));
create unique index if not exists profiles_share_token on public.profiles (share_token);
create unique index if not exists profiles_friend_code on public.profiles (friend_code);
alter table public.profiles enable row level security;

/* ============================== Informations personnelles ============================== */
-- Prénom, nom et date de naissance : saisis à l'inscription, jamais montrés aux autres utilisateurs
-- (contrairement au profil d'échange, lisible selon sa visibilité).
create table if not exists public.account_details (
  user_id    uuid primary key references auth.users(id) on delete cascade,
  first_name text not null check (length(btrim(first_name)) between 1 and 50),
  last_name  text not null check (length(btrim(last_name)) between 1 and 50),
  birth_date date not null check (birth_date >= date '1900-01-01'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.account_details enable row level security;
drop policy if exists "read own details" on public.account_details;
create policy "read own details" on public.account_details for select using (auth.uid() = user_id);
drop policy if exists "insert own details" on public.account_details;
create policy "insert own details" on public.account_details for insert with check (auth.uid() = user_id);
drop policy if exists "update own details" on public.account_details;
create policy "update own details" on public.account_details for update
  using (auth.uid() = user_id) with check (auth.uid() = user_id);
-- Date de naissance dans le futur refusée (current_date n'est pas permis dans une contrainte check)
create or replace function public.check_account_details() returns trigger
language plpgsql set search_path = public as $$
begin
  if new.birth_date > current_date then raise exception 'invalid birth date'; end if;
  new.first_name := btrim(new.first_name);
  new.last_name := btrim(new.last_name);
  return new;
end $$;
drop trigger if exists account_details_check on public.account_details;
create trigger account_details_check before insert or update on public.account_details
  for each row execute function public.check_account_details();

-- À l'inscription : les informations saisies dans le formulaire (métadonnées du compte) créent
-- les informations personnelles et le profil d'échange. Une donnée invalide ou un pseudo déjà pris
-- ne bloque jamais l'inscription : l'app redemande ce qui manque à la première connexion.
create or replace function public.create_account_from_signup() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  m jsonb := coalesce(new.raw_user_meta_data, '{}'::jsonb);
begin
  begin
    if coalesce(m ->> 'first_name', '') <> '' and coalesce(m ->> 'last_name', '') <> '' and coalesce(m ->> 'birth_date', '') <> '' then
      insert into account_details (user_id, first_name, last_name, birth_date)
        values (new.id, m ->> 'first_name', m ->> 'last_name', (m ->> 'birth_date')::date)
        on conflict (user_id) do nothing;
    end if;
  exception when others then null;
  end;
  begin
    if coalesce(m ->> 'pseudo', '') ~ '^[A-Za-z0-9_-]{3,20}$' then
      insert into profiles (user_id, pseudo) values (new.id, m ->> 'pseudo') on conflict (user_id) do nothing;
    end if;
  exception when others then null;
  end;
  return new;
end $$;
drop trigger if exists auth_user_signup on auth.users;
create trigger auth_user_signup after insert on auth.users for each row execute function public.create_account_from_signup();

/* ============================== Amis, blocages, signalements ============================== */
create table if not exists public.friendships (
  requester  uuid not null references auth.users(id) on delete cascade,
  addressee  uuid not null references auth.users(id) on delete cascade,
  status     text not null default 'pending' check (status in ('pending', 'accepted')),
  created_at timestamptz not null default now(),
  primary key (requester, addressee),
  check (requester <> addressee)
);
create index if not exists friendships_addressee_idx on public.friendships (addressee);
alter table public.friendships enable row level security;
drop policy if exists "see own friendships" on public.friendships;
create policy "see own friendships" on public.friendships for select using (auth.uid() in (requester, addressee));
drop policy if exists "delete own friendships" on public.friendships;
create policy "delete own friendships" on public.friendships for delete using (auth.uid() in (requester, addressee));

create table if not exists public.blocks (
  blocker    uuid not null references auth.users(id) on delete cascade,
  blocked    uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (blocker, blocked),
  check (blocker <> blocked)
);
alter table public.blocks enable row level security;
drop policy if exists "see own blocks" on public.blocks;
create policy "see own blocks" on public.blocks for select using (auth.uid() = blocker);
drop policy if exists "unblock" on public.blocks;
create policy "unblock" on public.blocks for delete using (auth.uid() = blocker);

create table if not exists public.reports (
  id         bigint generated always as identity primary key,
  reporter   uuid not null references auth.users(id) on delete cascade,
  reported   uuid not null references auth.users(id) on delete cascade,
  reason     text not null check (length(reason) between 1 and 500),
  trade_id   uuid,
  created_at timestamptz not null default now()
);
alter table public.reports enable row level security;
drop policy if exists "report someone" on public.reports;
create policy "report someone" on public.reports for insert
  with check (auth.uid() = reporter and reporter <> reported);

/* ============================== Qui voit quoi ============================== */
create or replace function public.are_friends(a uuid, b uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from friendships
                 where status = 'accepted'
                   and ((requester = a and addressee = b) or (requester = b and addressee = a)));
$$;

create or replace function public.is_blocked(a uuid, b uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from blocks where (blocker = a and blocked = b) or (blocker = b and blocked = a));
$$;

-- L'utilisateur connecté peut-il voir le profil et les listes de owner ?
-- (toujours évalué pour auth.uid() : impossible de sonder les relations entre deux autres personnes)
drop function if exists public.can_see(uuid, uuid);
create or replace function public.can_see(owner uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select auth.uid() = owner
      or (auth.uid() is not null and not is_blocked(auth.uid(), owner) and exists (
            select 1 from profiles p where p.user_id = owner
               and (p.visibility = 'public' or (p.visibility = 'friends' and are_friends(auth.uid(), owner)))));
$$;

drop policy if exists "read visible profiles" on public.profiles;
create policy "read visible profiles" on public.profiles for select using (can_see(user_id));
drop policy if exists "create own profile" on public.profiles;
create policy "create own profile" on public.profiles for insert with check (auth.uid() = user_id);
drop policy if exists "update own profile" on public.profiles;
create policy "update own profile" on public.profiles for update
  using (auth.uid() = user_id) with check (auth.uid() = user_id);

/* ============================== Listes publiées ============================== */
create table if not exists public.offers (
  user_id  uuid not null references auth.users(id) on delete cascade,
  card_id  text not null check (length(card_id) between 1 and 64),
  qty      int  not null default 1 check (qty between 1 and 999),
  cond     text not null default '' check (cond in ('', 'MT', 'NM', 'EX', 'GD', 'LP', 'PL', 'PO')),
  name     text not null default '',
  set_name text not null default '',
  set_id   text not null default '',
  num      text not null default '',
  img      text,
  primary key (user_id, card_id)
);
create index if not exists offers_card_idx on public.offers (card_id);

create table if not exists public.wants (
  user_id  uuid not null references auth.users(id) on delete cascade,
  card_id  text not null check (length(card_id) between 1 and 64),
  name     text not null default '',
  set_name text not null default '',
  set_id   text not null default '',
  num      text not null default '',
  img      text,
  priority boolean not null default false,
  primary key (user_id, card_id)
);
create index if not exists wants_card_idx on public.wants (card_id);

alter table public.offers enable row level security;
alter table public.wants  enable row level security;
drop policy if exists "read visible offers" on public.offers;
create policy "read visible offers" on public.offers for select using (can_see(user_id));
drop policy if exists "read visible wants" on public.wants;
create policy "read visible wants" on public.wants for select using (can_see(user_id));
drop policy if exists "write own offers" on public.offers;
create policy "write own offers" on public.offers for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
drop policy if exists "write own wants" on public.wants;
create policy "write own wants" on public.wants for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- Remplace d'un coup les deux listes de l'utilisateur connecté.
create or replace function public.publish_lists(p_offers jsonb, p_wants jsonb) returns void
language plpgsql security invoker set search_path = public as $$
declare me uuid := auth.uid();
begin
  if me is null then raise exception 'not authenticated'; end if;
  if jsonb_array_length(coalesce(p_offers, '[]')) > 5000 or jsonb_array_length(coalesce(p_wants, '[]')) > 20000 then
    raise exception 'lists too long';
  end if;
  delete from offers where user_id = me;
  delete from wants  where user_id = me;
  insert into offers (user_id, card_id, qty, cond, name, set_name, set_id, num, img)
  select distinct on (x.card_id) me, x.card_id, greatest(1, least(999, coalesce(x.qty, 1))), coalesce(x.cond, ''),
         left(coalesce(x.name, ''), 120), left(coalesce(x.set_name, ''), 120), left(coalesce(x.set_id, ''), 64),
         left(coalesce(x.num, ''), 20), left(x.img, 300)
    from jsonb_to_recordset(coalesce(p_offers, '[]')) as x(card_id text, qty int, cond text, name text, set_name text, set_id text, num text, img text)
   where x.card_id is not null;
  insert into wants (user_id, card_id, name, set_name, set_id, num, img, priority)
  select distinct on (x.card_id) me, x.card_id, left(coalesce(x.name, ''), 120), left(coalesce(x.set_name, ''), 120),
         left(coalesce(x.set_id, ''), 64), left(coalesce(x.num, ''), 20), left(x.img, 300), coalesce(x.priority, false)
    from jsonb_to_recordset(coalesce(p_wants, '[]')) as x(card_id text, name text, set_name text, set_id text, num text, img text, priority boolean)
   where x.card_id is not null;
end $$;

-- Listes d'un utilisateur (si visible) : { profile, offers, wants }
create or replace function public.get_user_lists(p_user uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not can_see(p_user) then return null; end if;
  return (select jsonb_build_object(
    'profile', jsonb_build_object('user_id', p.user_id, 'pseudo', p.pseudo, 'accepts_trades', p.accepts_trades,
                                  'is_friend', are_friends(auth.uid(), p.user_id)),
    'offers', coalesce((select jsonb_agg(to_jsonb(o) - 'user_id' order by o.card_id) from offers o where o.user_id = p_user), '[]'),
    'wants',  coalesce((select jsonb_agg(to_jsonb(w) - 'user_id' order by w.card_id) from wants  w where w.user_id = p_user), '[]'))
    from profiles p where p.user_id = p_user);
end $$;

-- Page partagée par lien (accessible sans compte) : même format que get_user_lists
create or replace function public.get_shared(p_token text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare owner uuid;
begin
  select user_id into owner from profiles where share_token = p_token and share_enabled;
  if owner is null then return null; end if;
  if auth.uid() is not null and is_blocked(auth.uid(), owner) then return null; end if;
  return (select jsonb_build_object(
    'profile', jsonb_build_object('user_id', p.user_id, 'pseudo', p.pseudo, 'accepts_trades', p.accepts_trades,
                                  'is_friend', are_friends(auth.uid(), p.user_id)),
    'offers', coalesce((select jsonb_agg(to_jsonb(o) - 'user_id' order by o.card_id) from offers o where o.user_id = owner), '[]'),
    'wants',  coalesce((select jsonb_agg(to_jsonb(w) - 'user_id' order by w.card_id) from wants  w where w.user_id = owner), '[]'))
    from profiles p where p.user_id = owner);
end $$;

-- Partenaires possibles : utilisateurs visibles qui acceptent les échanges, avec le nombre de cartes
-- qu'ils ont et qu'il me manque (they_have) et que j'ai et qu'il leur manque (i_have).
create or replace function public.find_matches() returns table (
  user_id uuid, pseudo text, is_friend boolean, they_have int, i_have int)
language sql stable security definer set search_path = public as $$
  with me as (select auth.uid() as id),
  th as (select o.user_id, count(*)::int n from offers o join wants w on w.card_id = o.card_id
          where w.user_id = (select id from me) and o.user_id <> (select id from me) group by o.user_id),
  ih as (select w.user_id, count(*)::int n from wants w join offers o on o.card_id = w.card_id
          where o.user_id = (select id from me) and w.user_id <> (select id from me) group by w.user_id)
  select p.user_id, p.pseudo, are_friends((select id from me), p.user_id),
         coalesce(th.n, 0), coalesce(ih.n, 0)
    from profiles p
    left join th on th.user_id = p.user_id
    left join ih on ih.user_id = p.user_id
   where (select id from me) is not null
     and p.user_id <> (select id from me)
     and p.accepts_trades
     and (th.n is not null or ih.n is not null)
     and can_see(p.user_id)
   order by least(coalesce(th.n, 0), coalesce(ih.n, 0)) desc, coalesce(th.n, 0) + coalesce(ih.n, 0) desc, p.pseudo
   limit 50;
$$;

/* ============================== Amis : actions ============================== */
-- Envoie une demande d'ami à partir d'un code ami (accepte directement si l'autre l'avait déjà demandé)
create or replace function public.request_friend(p_code text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); other profiles;
begin
  if me is null then raise exception 'not authenticated'; end if;
  if not exists (select 1 from profiles where user_id = me) then raise exception 'profile required'; end if;
  select * into other from profiles where friend_code = upper(trim(p_code));
  if other.user_id is null then raise exception 'unknown code'; end if;
  if other.user_id = me then raise exception 'cannot befriend yourself'; end if;
  if is_blocked(me, other.user_id) then raise exception 'unknown code'; end if;
  if exists (select 1 from friendships where requester = other.user_id and addressee = me) then
    update friendships set status = 'accepted' where requester = other.user_id and addressee = me;
    return jsonb_build_object('user_id', other.user_id, 'pseudo', other.pseudo, 'status', 'accepted');
  end if;
  insert into friendships (requester, addressee) values (me, other.user_id) on conflict do nothing;
  return jsonb_build_object('user_id', other.user_id, 'pseudo', other.pseudo,
    'status', (select status from friendships where requester = me and addressee = other.user_id));
end $$;

create or replace function public.respond_friend(p_requester uuid, p_accept boolean) returns void
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid();
begin
  if p_accept then
    update friendships set status = 'accepted' where requester = p_requester and addressee = me and status = 'pending';
    if not found then raise exception 'no pending request'; end if;
  else
    delete from friendships where requester = p_requester and addressee = me;
  end if;
end $$;

-- Mes amis et demandes, avec les pseudos (direction : 'incoming' / 'outgoing' pour les demandes)
create or replace function public.my_friends() returns table (user_id uuid, pseudo text, status text, direction text)
language sql stable security definer set search_path = public as $$
  select case when f.requester = auth.uid() then f.addressee else f.requester end,
         p.pseudo, f.status,
         case when f.requester = auth.uid() then 'outgoing' else 'incoming' end
    from friendships f
    join profiles p on p.user_id = case when f.requester = auth.uid() then f.addressee else f.requester end
   where auth.uid() in (f.requester, f.addressee)
   order by f.status, p.pseudo;
$$;

-- Bloque un utilisateur : supprime l'amitié et annule les échanges en cours
create or replace function public.block_user(p_user uuid) returns void
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid();
begin
  if me is null or p_user = me then raise exception 'invalid'; end if;
  insert into blocks (blocker, blocked) values (me, p_user) on conflict do nothing;
  delete from friendships where (requester = me and addressee = p_user) or (requester = p_user and addressee = me);
  update trades set status = 'cancelled', updated_at = now()
   where status in ('pending', 'accepted')
     and ((proposer = me and recipient = p_user) or (proposer = p_user and recipient = me));
end $$;

/* ============================== Échanges ============================== */
create table if not exists public.trades (
  id                uuid primary key default gen_random_uuid(),
  proposer          uuid not null references auth.users(id) on delete cascade,
  recipient         uuid not null references auth.users(id) on delete cascade,
  give              jsonb not null default '[]'::jsonb,   -- cartes données par le proposant
  receive           jsonb not null default '[]'::jsonb,   -- cartes reçues par le proposant
  status            text not null default 'pending'
                    check (status in ('pending', 'accepted', 'declined', 'cancelled', 'countered', 'completed')),
  parent_id         uuid references public.trades(id) on delete set null,
  proposer_done     boolean not null default false,
  recipient_done    boolean not null default false,
  proposer_applied  boolean not null default false,
  recipient_applied boolean not null default false,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  check (proposer <> recipient)
);
create index if not exists trades_proposer_idx  on public.trades (proposer, updated_at desc);
create index if not exists trades_recipient_idx on public.trades (recipient, updated_at desc);
alter table public.trades enable row level security;
drop policy if exists "see own trades" on public.trades;
create policy "see own trades" on public.trades for select using (auth.uid() in (proposer, recipient));
-- Aucune écriture directe : tout passe par propose_trade / respond_trade.

-- Nettoie une liste de cartes d'échange envoyée par le navigateur (champs connus, tailles bornées)
create or replace function public.clean_trade_cards(p jsonb) returns jsonb
language sql immutable set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
           'card_id', left(x.card_id, 64), 'name', left(coalesce(x.name, ''), 120),
           'set_name', left(coalesce(x.set_name, ''), 120), 'set_id', left(coalesce(x.set_id, ''), 64),
           'num', left(coalesce(x.num, ''), 20), 'img', left(x.img, 300), 'cond', coalesce(x.cond, ''),
           'value', case when x.value >= 0 and x.value < 100000 then round(x.value, 2) end))), '[]'::jsonb)
    from jsonb_to_recordset(coalesce(p, '[]')) as x(card_id text, name text, set_name text, set_id text,
                                                   num text, img text, cond text, value numeric)
   where x.card_id is not null;
$$;

-- Propose un échange (ou une contre-proposition avec p_parent).
-- Les cartes données doivent être dans mes doubles publiés, les cartes reçues dans ceux du destinataire.
-- (Pas de message libre : l'app ne propose pas de messagerie entre utilisateurs.)
create or replace function public.propose_trade(p_to uuid, p_give jsonb, p_receive jsonb,
                                                p_parent uuid default null, p_token text default null) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  me uuid := auth.uid();
  g jsonb := clean_trade_cards(p_give);
  r jsonb := clean_trade_cards(p_receive);
  par trades;
  new_id uuid;
begin
  if me is null then raise exception 'not authenticated'; end if;
  if p_to is null or p_to = me then raise exception 'invalid recipient'; end if;
  if not exists (select 1 from profiles where user_id = me) then raise exception 'profile required'; end if;
  if is_blocked(me, p_to) then raise exception 'recipient unavailable'; end if;
  if not exists (select 1 from profiles where user_id = p_to and accepts_trades) then
    raise exception 'recipient does not accept trades';
  end if;
  if jsonb_array_length(g) = 0 and jsonb_array_length(r) = 0 then raise exception 'empty trade'; end if;
  if jsonb_array_length(g) > 50 or jsonb_array_length(r) > 50 then raise exception 'too many cards'; end if;

  if p_parent is not null then
    select * into par from trades where id = p_parent for update;
    if par.id is null or par.status <> 'pending' or par.recipient <> me or par.proposer <> p_to then
      raise exception 'cannot counter this trade';
    end if;
  elsif not (can_see(p_to)
             or exists (select 1 from profiles where user_id = p_to and share_enabled and share_token = p_token)) then
    raise exception 'recipient unavailable';
  end if;

  if exists (select 1 from jsonb_array_elements(g) e
              where not exists (select 1 from offers o where o.user_id = me and o.card_id = e->>'card_id')) then
    raise exception 'card not in your trade list';
  end if;
  if exists (select 1 from jsonb_array_elements(r) e
              where not exists (select 1 from offers o where o.user_id = p_to and o.card_id = e->>'card_id')) then
    raise exception 'card not in their trade list';
  end if;
  if (select count(*) from trades where proposer = me and status = 'pending') >= 20 then
    raise exception 'too many pending proposals';
  end if;

  insert into trades (proposer, recipient, give, receive, parent_id)
  values (me, p_to, g, r, p_parent)
  returning id into new_id;
  if p_parent is not null then
    update trades set status = 'countered', updated_at = now() where id = p_parent;
  end if;
  return new_id;
end $$;

-- Fait avancer une proposition : accept, decline, cancel, done (« échange fait »), applied (collection mise à jour)
create or replace function public.respond_trade(p_id uuid, p_action text) returns public.trades
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); t trades; is_p boolean; is_r boolean;
begin
  select * into t from trades where id = p_id for update;
  if t.id is null or me is null or me not in (t.proposer, t.recipient) then raise exception 'trade not found'; end if;
  is_p := me = t.proposer; is_r := me = t.recipient;

  if p_action = 'accept' and is_r and t.status = 'pending' then
    if is_blocked(t.proposer, t.recipient) then raise exception 'recipient unavailable'; end if;
    t.status := 'accepted';
  elsif p_action = 'decline' and is_r and t.status = 'pending' then
    t.status := 'declined';
  elsif p_action = 'cancel' and ((is_p and t.status = 'pending') or t.status = 'accepted') then
    t.status := 'cancelled';
  elsif p_action = 'done' and t.status = 'accepted' then
    if is_p then t.proposer_done := true; else t.recipient_done := true; end if;
    if t.proposer_done and t.recipient_done then t.status := 'completed'; end if;
  elsif p_action = 'applied' and t.status = 'completed'
        and not (case when is_p then t.proposer_applied else t.recipient_applied end) then
    -- une seule fois par personne : évite d'appliquer deux fois l'échange depuis deux appareils
    if is_p then t.proposer_applied := true; else t.recipient_applied := true; end if;
  else
    raise exception 'action % not allowed in status %', p_action, t.status;
  end if;

  update trades set status = t.status, proposer_done = t.proposer_done, recipient_done = t.recipient_done,
                    proposer_applied = t.proposer_applied, recipient_applied = t.recipient_applied, updated_at = now()
   where id = p_id
  returning * into t;
  return t;
end $$;

-- Mes échanges, avec le pseudo de l'autre personne
create or replace function public.my_trades() returns table (
  id uuid, proposer uuid, recipient uuid, partner_pseudo text, give jsonb, receive jsonb,
  status text, parent_id uuid, proposer_done boolean, recipient_done boolean,
  proposer_applied boolean, recipient_applied boolean, created_at timestamptz, updated_at timestamptz)
language sql stable security definer set search_path = public as $$
  select t.id, t.proposer, t.recipient, p.pseudo, t.give, t.receive, t.status, t.parent_id,
         t.proposer_done, t.recipient_done, t.proposer_applied, t.recipient_applied, t.created_at, t.updated_at
    from trades t
    left join profiles p on p.user_id = case when t.proposer = auth.uid() then t.recipient else t.proposer end
   where auth.uid() in (t.proposer, t.recipient)
   order by t.updated_at desc
   limit 200;
$$;

/* ============================== Données personnelles ============================== */
-- Efface toutes mes données en ligne (le compte de connexion reste ; le supprimer depuis le tableau Supabase)
create or replace function public.delete_my_data() returns void
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid();
begin
  if me is null then raise exception 'not authenticated'; end if;
  delete from trades where proposer = me or recipient = me;
  delete from friendships where requester = me or addressee = me;
  delete from blocks where blocker = me;
  delete from offers where user_id = me;
  delete from wants where user_id = me;
  delete from profiles where user_id = me;
  delete from account_details where user_id = me;
  delete from collection_backups where user_id = me;
  delete from collections where user_id = me;
end $$;

-- Supprime définitivement mon compte (exigé par l'App Store et Google Play) : toutes mes données
-- en ligne, puis le compte de connexion lui-même. Les tables liées à auth.users suivent
-- (on delete cascade) ; le journal d'usage, anonyme, garde ses lignes sans lien vers le compte.
create or replace function public.delete_my_account() returns void
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid();
begin
  if me is null then raise exception 'not authenticated'; end if;
  perform public.delete_my_data();
  delete from auth.users where id = me;
end $$;

/* ============================== Administration & statistiques ============================== */
-- Administrateurs : aucune lecture ni écriture directe. On devient admin par une ligne ajoutée ici
-- (ou par une adresse de admin_emails, appliquée automatiquement à la création du compte).
create table if not exists public.admins (
  user_id    uuid primary key references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);
alter table public.admins enable row level security;
create table if not exists public.admin_emails (email text primary key check (email = lower(email)));
alter table public.admin_emails enable row level security;

create or replace function public.grant_admin_from_email() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if exists (select 1 from admin_emails where email = lower(new.email)) then
    insert into admins (user_id) values (new.id) on conflict do nothing;
  end if;
  return new;
end $$;
drop trigger if exists auth_user_admin on auth.users;
create trigger auth_user_admin after insert on auth.users for each row execute function public.grant_admin_from_email();
-- Comptes déjà créés dont l'adresse est dans admin_emails
insert into public.admins (user_id)
  select u.id from auth.users u join public.admin_emails e on e.email = lower(u.email) on conflict do nothing;

create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from admins where user_id = auth.uid());
$$;

-- Journal d'utilisation : anonyme (identifiant d'appareil aléatoire, pas d'adresse IP, pas d'e-mail),
-- lisible uniquement par les admins, effacé au bout de 13 mois.
create table if not exists public.events (
  id         bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  device_id  text not null check (device_id ~ '^[a-z0-9]{16,40}$'),
  user_id    uuid references auth.users(id) on delete set null,
  name       text not null check (name ~ '^[a-z_]{2,40}$'),
  props      jsonb not null default '{}'::jsonb check (pg_column_size(props) < 2000),
  app_version text check (app_version is null or length(app_version) <= 20)
);
create index if not exists events_created_idx on public.events (created_at);
create index if not exists events_name_idx on public.events (name, created_at);
create index if not exists events_device_idx on public.events (device_id, created_at);
alter table public.events enable row level security;   -- aucune règle : accès uniquement par les fonctions

alter table public.reports add column if not exists status text not null default 'open';
alter table public.reports add column if not exists resolved_at timestamptz;
do $$ begin
  alter table public.reports add constraint reports_status_check check (status in ('open', 'resolved', 'dismissed'));
exception when duplicate_object then null; end $$;

-- Enregistre un lot d'événements (50 au plus). Les noms inconnus sont ignorés ; au-delà de 600 événements
-- par heure pour un appareil, le lot est ignoré (protection contre les abus).
create or replace function public.log_events(p_device text, p_events jsonb, p_version text default null) returns int
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  if p_device !~ '^[a-z0-9]{16,40}$' or jsonb_typeof(p_events) <> 'array' then raise exception 'invalid events'; end if;
  if jsonb_array_length(p_events) > 50 then raise exception 'too many events'; end if;
  if (select count(*) from events where device_id = p_device and created_at > now() - interval '1 hour') > 600 then return 0; end if;
  insert into events (device_id, user_id, name, props, created_at, app_version)
  select p_device, auth.uid(), e->>'name',
         case when jsonb_typeof(e->'props') = 'object' and pg_column_size(e->'props') < 2000 then e->'props' else '{}'::jsonb end,
         case when (e->>'at') ~ '^\d{4}-\d\d-\d\d[T ]\d\d:\d\d' and (e->>'at')::timestamptz between now() - interval '7 days' and now()
              then (e->>'at')::timestamptz else now() end,
         left(p_version, 20)
    from jsonb_array_elements(p_events) e
   where e->>'name' = any (array['app_open', 'set_open', 'card_owned', 'card_unowned', 'scan_success', 'scan_manual',
           'signin', 'signup', 'profile_created', 'share_enabled', 'visibility_changed', 'wants_view', 'partners_view',
           'partner_view', 'shared_view', 'trade_proposed', 'trade_action', 'friend_request', 'export', 'import',
           'backup_restored', 'install', 'print_missing', 'error']);
  get diagnostics n = row_count;
  if random() < 0.01 then delete from events where created_at < now() - interval '13 months'; end if;
  return n;
end $$;

-- Tableau de bord (admins) : indicateurs sur les p_days derniers jours, comparés à la période précédente.
create or replace function public.admin_dashboard(p_days int default 30) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  d int := greatest(1, least(coalesce(p_days, 30), 365));
  t1 timestamptz := now();
  t0 timestamptz := now() - make_interval(days => d);
  tp timestamptz := now() - make_interval(days => 2 * d);
  out jsonb;
begin
  if not is_admin() then raise exception 'admin only'; end if;
  with
  ev  as (select * from events where created_at >= tp),
  cur as (select * from ev where created_at >= t0),
  prv as (select * from ev where created_at < t0),
  tr  as (select * from trades where created_at >= t0),
  w_now  as (select distinct device_id from events where created_at >= now() - interval '7 days'),
  w_prev as (select distinct device_id from events where created_at >= now() - interval '14 days' and created_at < now() - interval '7 days')
  select jsonb_build_object(
    'period', jsonb_build_object('days', d, 'from', t0, 'to', t1),
    'active', jsonb_build_object(
      'devices', (select count(distinct device_id) from cur),
      'devices_prev', (select count(distinct device_id) from prv),
      'users', (select count(distinct user_id) from cur),
      'users_prev', (select count(distinct user_id) from prv),
      'dau_avg', round((select count(distinct (device_id, created_at::date)) from cur)::numeric / d, 1),
      'retention_w1', (select case when count(*) = 0 then null
                         else round(100.0 * count(*) filter (where device_id in (select device_id from w_now)) / count(*), 1) end from w_prev)),
    'daily', (select coalesce(jsonb_agg(jsonb_build_object('day', g.day, 'devices', coalesce(x.devices, 0), 'users', coalesce(x.users, 0)) order by g.day), '[]')
                from generate_series((t1 - make_interval(days => d - 1))::date, t1::date, interval '1 day') as g(day)
                left join (select created_at::date as day, count(distinct device_id) devices, count(distinct user_id) users
                             from cur group by 1) x on x.day = g.day),
    'accounts', jsonb_build_object(
      'total', (select count(*) from auth.users),
      'new', (select count(*) from auth.users where created_at >= t0),
      'new_prev', (select count(*) from auth.users where created_at >= tp and created_at < t0),
      'profiles', (select count(*) from profiles),
      'private', (select count(*) from profiles where visibility = 'private'),
      'friends', (select count(*) from profiles where visibility = 'friends'),
      'public', (select count(*) from profiles where visibility = 'public'),
      'share_enabled', (select count(*) from profiles where share_enabled),
      'friendships', (select count(*) from friendships where status = 'accepted')),
    'collections', jsonb_build_object(
      'count', (select count(*) from collections),
      'cards', (select coalesce(sum((select count(*) from jsonb_object_keys(coalesce(data->'owned', '{}'::jsonb)))), 0) from collections),
      'avg_cards', (select coalesce(round(avg((select count(*) from jsonb_object_keys(coalesce(data->'owned', '{}'::jsonb))))::numeric, 1), 0) from collections)),
    'lists', jsonb_build_object(
      'traders', (select count(distinct user_id) from offers),
      'offers', (select coalesce(sum(qty), 0) from offers),
      'wants', (select count(*) from wants)),
    'trades', jsonb_build_object(
      'proposed', (select count(*) from tr),
      'proposed_prev', (select count(*) from trades where created_at >= tp and created_at < t0),
      'accepted', (select count(*) from tr where status in ('accepted', 'completed')),
      'completed', (select count(*) from tr where status = 'completed'),
      'declined', (select count(*) from tr where status = 'declined'),
      'cancelled', (select count(*) from tr where status = 'cancelled'),
      'countered', (select count(*) from tr where status = 'countered'),
      'pending_now', (select count(*) from trades where status = 'pending'),
      'accept_rate', (select case when count(*) filter (where status in ('accepted', 'completed', 'declined', 'countered')) = 0 then null
                        else round(100.0 * count(*) filter (where status in ('accepted', 'completed'))
                                   / count(*) filter (where status in ('accepted', 'completed', 'declined', 'countered')), 1) end from tr),
      'completion_rate', (select case when count(*) filter (where status in ('accepted', 'completed')) = 0 then null
                            else round(100.0 * count(*) filter (where status = 'completed') / count(*) filter (where status in ('accepted', 'completed')), 1) end from tr),
      'median_hours', (select round((extract(epoch from percentile_cont(0.5) within group (order by updated_at - created_at)) / 3600)::numeric, 1)
                         from tr where status = 'completed'),
      'value', (select coalesce(sum(v), 0) from (select (select coalesce(sum((c->>'value')::numeric), 0) from jsonb_array_elements(give || receive) c) v
                                                   from tr where status = 'completed') s),
      'cards', (select coalesce(sum(jsonb_array_length(give) + jsonb_array_length(receive)), 0) from tr where status = 'completed')),
    'features', (select coalesce(jsonb_agg(jsonb_build_object('name', name, 'count', n, 'devices', dv) order by n desc), '[]')
                   from (select name, count(*) n, count(distinct device_id) dv from cur where name not in ('app_open', 'error') group by name) f),
    'top_sets', (select coalesce(jsonb_agg(jsonb_build_object('set', s, 'name', nm, 'opens', n) order by n desc), '[]')
                   from (select props->>'set' s, max(props->>'name') nm, count(*) n from cur where name = 'set_open' and props ? 'set'
                          group by 1 order by 3 desc limit 10) x),
    'errors', jsonb_build_object(
      'count', (select count(*) from cur where name = 'error'),
      'top', (select coalesce(jsonb_agg(jsonb_build_object('message', m, 'count', n, 'last', l) order by n desc), '[]')
                from (select left(props->>'msg', 160) m, count(*) n, max(created_at) l from cur where name = 'error' group by 1 order by 2 desc limit 8) e)),
    'moderation', jsonb_build_object(
      'reports_open', (select count(*) from reports where status = 'open'),
      'blocks', (select count(*) from blocks))
  ) into out;
  return out;
end $$;

-- Signalements (admins)
create or replace function public.admin_reports(p_status text default 'open') returns table (
  id bigint, created_at timestamptz, reporter text, reported text, reported_id uuid, reason text, trade_id uuid, status text)
language plpgsql stable security definer set search_path = public as $$
begin
  if not is_admin() then raise exception 'admin only'; end if;
  return query
    select r.id, r.created_at, pr.pseudo, pd.pseudo, r.reported, r.reason, r.trade_id, r.status
      from reports r
      left join profiles pr on pr.user_id = r.reporter
      left join profiles pd on pd.user_id = r.reported
     where p_status is null or r.status = p_status
     order by r.created_at desc limit 200;
end $$;

create or replace function public.admin_resolve_report(p_id bigint, p_status text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not is_admin() then raise exception 'admin only'; end if;
  if p_status not in ('resolved', 'dismissed', 'open') then raise exception 'invalid status'; end if;
  update reports set status = p_status, resolved_at = case when p_status = 'open' then null else now() end where id = p_id;
end $$;

-- Derniers événements du journal (admins), avec le pseudo si l'utilisateur en a un
create or replace function public.admin_events(p_name text default null, p_limit int default 100) returns table (
  id bigint, created_at timestamptz, name text, device text, pseudo text, props jsonb, app_version text)
language plpgsql stable security definer set search_path = public as $$
begin
  if not is_admin() then raise exception 'admin only'; end if;
  return query
    select e.id, e.created_at, e.name, left(e.device_id, 6), p.pseudo, e.props, e.app_version
      from events e left join profiles p on p.user_id = e.user_id
     where p_name is null or e.name = p_name
     order by e.created_at desc, e.id desc
     limit greatest(1, least(coalesce(p_limit, 100), 500));
end $$;

/* ============================== Droits ============================== */
revoke all on function public.backup_collection() from public, anon, authenticated;
-- Fonctions internes (appelées par les autres fonctions) : personne ne les appelle directement,
-- sinon on pourrait savoir qui est ami avec qui ou qui a bloqué qui.
revoke all on function public.are_friends(uuid, uuid), public.is_blocked(uuid, uuid) from public, anon, authenticated;
revoke all on function public.grant_admin_from_email() from public, anon, authenticated;
revoke all on function public.create_account_from_signup(), public.check_account_details() from public, anon, authenticated;
revoke execute on function public.is_admin(), public.admin_dashboard(int), public.admin_reports(text),
  public.admin_resolve_report(bigint, text), public.admin_events(text, int) from public, anon;
grant execute on function public.is_admin(), public.admin_dashboard(int), public.admin_reports(text),
  public.admin_resolve_report(bigint, text), public.admin_events(text, int) to authenticated;
-- Le journal d'utilisation accepte aussi les visiteurs sans compte
grant execute on function public.log_events(text, jsonb, text) to anon, authenticated;
revoke execute on function public.are_friends(uuid, uuid), public.is_blocked(uuid, uuid), public.can_see(uuid),
  public.publish_lists(jsonb, jsonb), public.get_user_lists(uuid), public.get_shared(text), public.find_matches(),
  public.request_friend(text), public.respond_friend(uuid, boolean), public.my_friends(), public.block_user(uuid),
  public.clean_trade_cards(jsonb), public.propose_trade(uuid, jsonb, jsonb, uuid, text),
  public.respond_trade(uuid, text), public.my_trades(), public.delete_my_data(), public.delete_my_account() from public, anon;
-- are_friends / is_blocked restent internes (appelées par les fonctions ci-dessous)
grant execute on function public.can_see(uuid),
  public.publish_lists(jsonb, jsonb), public.get_user_lists(uuid), public.get_shared(text), public.find_matches(),
  public.request_friend(text), public.respond_friend(uuid, boolean), public.my_friends(), public.block_user(uuid),
  public.clean_trade_cards(jsonb), public.propose_trade(uuid, jsonb, jsonb, uuid, text),
  public.respond_trade(uuid, text), public.my_trades(), public.delete_my_data(), public.delete_my_account() to authenticated;
-- La page partagée par lien est lisible sans compte ; can_see sert aux règles de lecture des tables
grant execute on function public.get_shared(text), public.can_see(uuid) to anon;
