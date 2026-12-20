-- Garde-fous de sécurité du schéma, lus dans le catalogue réel de PostgreSQL.
-- Ils protègent contre l'oubli, à l'ajout d'une table ou d'une fonction, de ce qui rend
-- la clé anon publique sans danger : RLS partout, search_path figé, droits retirés à anon.
-- Exécuté par tests/sql/run.sh juste après supabase-setup.sql.
-- Pour ajouter une exception, il faut l'écrire ici en clair, avec sa raison.
\set ON_ERROR_STOP 1

do $$
declare
  bad text;
begin
  -- 1. Toute table de public a la RLS activée (sinon la clé anon lit et écrit tout).
  select string_agg(c.relname, ', ' order by c.relname) into bad
    from pg_class c join pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'public' and c.relkind in ('r', 'p') and not c.relrowsecurity;
  if bad is not null then raise exception 'ÉCHEC : tables sans RLS : %', bad; end if;

  -- 2. Une table sans aucune politique n'est accessible à personne en direct : seulement
  --    voulu pour les tables lues/écrites par des fonctions de confiance.
  --    events (journal anonyme, via log_events), admins et admin_emails (via is_admin).
  select string_agg(c.relname, ', ' order by c.relname) into bad
    from pg_class c join pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'public' and c.relkind in ('r', 'p')
     and not exists (select 1 from pg_policy pol where pol.polrelid = c.oid)
     and c.relname not in ('events', 'admins', 'admin_emails');
  if bad is not null then raise exception 'ÉCHEC : tables sans politique RLS (inaccessibles, ou oubli ?) : %', bad; end if;

  -- 3. Pas de vue dans public : une vue contourne la RLS des tables qu'elle lit.
  select string_agg(c.relname, ', ' order by c.relname) into bad
    from pg_class c join pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'public' and c.relkind in ('v', 'm');
  if bad is not null then raise exception 'ÉCHEC : vues dans public (contournent la RLS) : %', bad; end if;

  -- 4. Toute fonction security definer fige son search_path (sinon détournable).
  select string_agg(p.proname, ', ' order by p.proname) into bad
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.prosecdef
     and not exists (select 1 from unnest(coalesce(p.proconfig, '{}')) x where x like 'search_path=%');
  if bad is not null then raise exception 'ÉCHEC : fonctions security definer sans search_path : %', bad; end if;

  -- 5. Un visiteur non connecté (anon) ne peut appeler que les fonctions prévues pour lui :
  --    get_shared (page partagée par lien), can_see (visibilité d'un profil), log_events
  --    (journal d'usage anonyme). Toute autre fonction ou procédure doit être retirée à public
  --    et anon. On compare la signature complète : une surcharge de ces noms serait signalée.
  --    (has_function_privilege tient compte des droits donnés à PUBLIC.)
  select string_agg(p.oid::regprocedure::text, ', ' order by 1) into bad
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.prokind in ('f', 'p')
     and has_function_privilege('anon', p.oid, 'execute')
     and p.oid::regprocedure::text not in ('get_shared(text)', 'can_see(uuid)', 'log_events(text,jsonb,text)');
  if bad is not null then raise exception 'ÉCHEC : fonctions ouvertes à anon sans raison : %', bad; end if;
end $$;
