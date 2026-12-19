-- Tests du schéma Cardfolio (sécurité, sauvegardes, listes, amis, échanges).
-- Exécuté par tests/sql/run.sh après supabase-stub.sql et supabase-setup.sql.
\set ON_ERROR_STOP 1

/* ---------- Outils de test ---------- */
create schema if not exists t;
grant usage on schema t to anon, authenticated;
create or replace function t.ok(cond boolean, msg text) returns void language plpgsql as $$
begin
  if cond is distinct from true then raise exception 'ÉCHEC : %', msg; end if;
end $$;
-- La requête doit échouer avec un message contenant `pattern`
create or replace function t.throws(q text, pattern text, msg text) returns void language plpgsql as $$
begin
  begin
    execute q;
  exception when others then
    if sqlerrm not ilike '%' || pattern || '%' then
      raise exception 'ÉCHEC : % (erreur inattendue : %)', msg, sqlerrm;
    end if;
    return;
  end;
  raise exception 'ÉCHEC : % (aucune erreur)', msg;
end $$;
grant execute on all functions in schema t to anon, authenticated;
-- Se connecter en tant qu'utilisateur (comme le ferait le jeton Supabase)
create or replace function t.login(u text) returns void language sql as $$
  select set_config('request.jwt.claim.sub', coalesce(u, ''), false);
$$;
grant execute on function t.login(text) to anon, authenticated;

\set A 'aaaaaaaa-0000-0000-0000-000000000001'
\set B 'bbbbbbbb-0000-0000-0000-000000000002'
\set C 'cccccccc-0000-0000-0000-000000000003'
\set D 'dddddddd-0000-0000-0000-000000000004'
insert into auth.users (id) values (:'A'), (:'B'), (:'C'), (:'D');

/* ---------- Collections & sauvegardes ---------- */
select t.login(:'A'); set role authenticated;
insert into collections (user_id, data) values (:'A', '{"owned":{"x-1":true}}');
select t.ok((select count(*) from collection_backups) = 1, 'une sauvegarde à la création');
update collections set data = '{"owned":{"x-1":true,"x-2":true}}' where user_id = :'A';
select t.ok((select count(*) from collection_backups) = 1, 'pas de nouvelle sauvegarde le même jour');
select t.throws($$insert into collections (user_id, data) values ('bbbbbbbb-0000-0000-0000-000000000002', '{}')$$,
                'row-level security', 'impossible d''écrire la collection d''un autre');
select t.throws($$insert into collection_backups (user_id, data) values ('aaaaaaaa-0000-0000-0000-000000000001', '{}')$$,
                'row-level security', 'impossible de créer une sauvegarde à la main');
reset role;
-- La dernière sauvegarde date d'hier → la prochaine modification en crée une nouvelle (avec l'ancienne version)
update collection_backups set created_at = now() - interval '1 day';
select t.login(:'A'); set role authenticated;
update collections set data = '{"owned":{}}' where user_id = :'A';
select t.ok((select count(*) from collection_backups) = 2, 'nouvelle sauvegarde après 20 h');
select t.ok((select data from collection_backups order by created_at desc limit 1) = '{"owned":{"x-1":true,"x-2":true}}',
            'la sauvegarde contient la version d''avant la modification');
reset role;
-- Au plus 30 sauvegardes conservées
insert into collection_backups (user_id, data, created_at)
  select :'A', '{"n":1}', now() - (g || ' days')::interval from generate_series(2, 40) g;
update collection_backups set created_at = now() - interval '1 day' where created_at > now() - interval '1 day';
update collections set data = '{"owned":{"z":true}}' where user_id = :'A';
select t.ok((select count(*) from collection_backups where user_id = :'A') = 30, 'au plus 30 sauvegardes');
select t.login(:'B'); set role authenticated;
select t.ok((select count(*) from collections) = 0, 'B ne voit pas la collection de A');
select t.ok((select count(*) from collection_backups) = 0, 'B ne voit pas les sauvegardes de A');
reset role;

/* ---------- Profils ---------- */
select t.login(:'A'); set role authenticated;
insert into profiles (user_id, pseudo) values (:'A', 'Sacha');
select t.ok((select visibility from profiles where user_id = :'A') = 'private', 'profil privé par défaut');
select t.ok((select length(share_token) >= 24 and friend_code ~ '^[A-Z0-9]{8}$' from profiles where user_id = :'A'), 'jeton de partage et code ami générés');
select t.throws($$insert into profiles (user_id, pseudo) values ('bbbbbbbb-0000-0000-0000-000000000002', 'Pirate')$$,
                'row-level security', 'impossible de créer le profil d''un autre');
select t.login(:'B');
insert into profiles (user_id, pseudo, visibility) values (:'B', 'Ondine', 'public');
select t.login(:'C');
select t.throws($$insert into profiles (user_id, pseudo) values ('cccccccc-0000-0000-0000-000000000003', 'sacha')$$,
                'duplicate', 'pseudo unique sans tenir compte des majuscules');
select t.throws($$insert into profiles (user_id, pseudo) values ('cccccccc-0000-0000-0000-000000000003', 'a b')$$,
                'check', 'pseudo invalide refusé');
insert into profiles (user_id, pseudo, visibility) values (:'C', 'Pierre', 'friends');
select t.login(:'D');
insert into profiles (user_id, pseudo, visibility) values (:'D', 'Regis', 'public');

select t.login(:'A');
update profiles set pseudo = 'Volé' where user_id = :'B';
select t.login(:'B');
select t.ok((select pseudo from profiles where user_id = :'B') = 'Ondine', 'A ne peut pas modifier le profil de B');
select t.login(:'A');
select t.ok(exists (select 1 from profiles where user_id = :'B'), 'A voit le profil public de B');
select t.ok(not exists (select 1 from profiles where user_id = :'C'), 'A ne voit pas le profil « amis » de C');
select t.login(:'B');
select t.ok(not exists (select 1 from profiles where user_id = :'A'), 'B ne voit pas le profil privé de A');

/* ---------- Listes publiées ---------- */
select t.login(:'A');
select publish_lists('[{"card_id":"a1","qty":2,"cond":"EX","name":"Dracaufeu"},{"card_id":"a2"}]',
                     '[{"card_id":"b1","priority":true},{"card_id":"c1"},{"card_id":"d1"}]');
select t.ok((select count(*) from offers where user_id = :'A') = 2, 'A publie 2 doubles');
select publish_lists('[{"card_id":"a1","qty":2,"cond":"EX","name":"Dracaufeu"}]',
                     '[{"card_id":"b1","priority":true},{"card_id":"c1"},{"card_id":"d1"},{"card_id":"d1"}]');
select t.ok((select count(*) from offers where user_id = :'A') = 1, 'la publication remplace les listes');
select t.ok((select count(*) from wants where user_id = :'A') = 3, 'doublons ignorés');
select t.throws($$select publish_lists('[{"card_id":"x","cond":"WTF"}]', '[]')$$, 'check', 'état inconnu refusé');
select t.login(:'B');
select publish_lists('[{"card_id":"b1"},{"card_id":"b2"}]', '[{"card_id":"a1"}]');
select t.throws($$insert into offers (user_id, card_id) values ('aaaaaaaa-0000-0000-0000-000000000001', 'pirate')$$,
                'row-level security', 'impossible d''écrire dans la liste d''un autre');
select t.ok((select count(*) from offers where user_id = :'A') = 0, 'B ne voit pas les listes de A (privé)');
select t.ok(get_user_lists(:'A') is null, 'get_user_lists refuse un profil privé');
select t.login(:'C');
select publish_lists('[{"card_id":"c1"}]', '[{"card_id":"a1"}]');
select t.login(:'D');
select publish_lists('[{"card_id":"d1"},{"card_id":"b1"}]', '[]');

select t.login(:'A');
select t.ok((select count(*) from offers where user_id = :'B') = 2, 'A voit les doubles de B (public)');
select t.ok((select count(*) from offers where user_id = :'C') = 0, 'A ne voit pas les doubles de C (amis seulement)');
select t.ok((select get_user_lists(:'B') -> 'profile' ->> 'pseudo') = 'Ondine', 'get_user_lists d''un profil public');
select t.ok(jsonb_array_length(get_user_lists(:'B') -> 'offers') = 2, 'get_user_lists renvoie les doubles');
select t.ok((select count(*) from find_matches()) = 2, 'partenaires de A : B et D (C invisible)');
select t.ok((select they_have = 1 and i_have = 1 from find_matches() where pseudo = 'Ondine'), 'B : 1 carte dans chaque sens');
select t.ok((select they_have = 2 and i_have = 0 from find_matches() where pseudo = 'Regis'), 'D : 2 cartes pour A, rien en retour');
select t.ok((select pseudo from find_matches() limit 1) = 'Ondine', 'les échanges dans les deux sens d''abord');

/* ---------- Amis ---------- */
select t.login(:'C'); set role authenticated;
select t.throws($$select request_friend('ZZZZZZZZ')$$, 'unknown code', 'code ami inconnu');
reset role;
select friend_code as ccode from profiles where user_id = :'C' \gset
select friend_code as acode from profiles where user_id = :'A' \gset
select share_token as atoken from profiles where user_id = :'A' \gset
select t.login(:'A'); set role authenticated;
select t.throws(format('select request_friend(%L)', :'acode'), 'yourself', 'pas d''ami avec soi-même');
select t.ok((select request_friend(lower(:'ccode')) ->> 'status') = 'pending', 'demande d''ami envoyée (code insensible à la casse)');
select t.ok((select status from my_friends() where pseudo = 'Pierre') = 'pending', 'demande visible chez A');
select t.ok((select count(*) from offers where user_id = :'C') = 0, 'pas encore ami : listes de C invisibles');
select t.login(:'C');
select t.ok((select direction from my_friends() where pseudo = 'Sacha') = 'incoming', 'C reçoit la demande');
select t.throws(format('select respond_friend(%L, true)', :'D'), 'no pending request', 'impossible d''accepter une demande inexistante');
select respond_friend(:'A', true);
select t.login(:'A');
select t.ok((select status from my_friends() where pseudo = 'Pierre') = 'accepted', 'amis');
select t.ok((select count(*) from offers where user_id = :'C') = 1, 'ami : A voit les doubles de C');
select t.ok(exists (select 1 from find_matches() where pseudo = 'Pierre' and is_friend), 'C apparaît dans les partenaires');
select t.login(:'D');
select t.ok((select count(*) from friendships) = 0, 'D ne voit pas les amitiés des autres');
-- Demande croisée : si l'autre a déjà demandé, la demande est acceptée directement
select request_friend(:'acode');
select t.login(:'A');
select t.ok((select request_friend((select friend_code from profiles where user_id = :'D')) ->> 'status') = 'accepted', 'demande croisée acceptée');
reset role;
delete from friendships where :'D' in (requester, addressee);

/* ---------- Partage par lien ---------- */
select t.login(null); set role anon;
select t.ok(get_shared(:'atoken') is null, 'partage désactivé : rien');
reset role;
select t.login(:'A'); set role authenticated;
update profiles set share_enabled = true where user_id = :'A';
select t.login(null); reset role; set role anon;
select t.ok((get_shared(:'atoken') -> 'profile' ->> 'pseudo') = 'Sacha', 'lien de partage lisible sans compte');
select t.ok(jsonb_array_length(get_shared(:'atoken') -> 'wants') = 3, 'le lien montre ce qu''il me manque');
select t.ok(get_shared('mauvais-jeton-mauvais-jeton') is null, 'mauvais jeton : rien');
select t.ok((select count(*) from offers) = 0, 'sans compte : aucune liste lisible directement');
select t.throws('select find_matches()', 'permission denied', 'find_matches réservé aux comptes');
select t.throws('select are_friends(null, null)', 'permission denied', 'are_friends est interne');
reset role;

/* ---------- Échanges ---------- */
select t.login(:'A'); set role authenticated;
select propose_trade(:'B', '[{"card_id":"a1","value":12.5,"cond":"EX","extra":"ignoré"}]', '[{"card_id":"b1","value":11}]') as t1 \gset
select t.ok((select status from trades where id = :'t1') = 'pending', 'proposition créée');
select t.ok((select give -> 0 ->> 'extra' is null and (give -> 0 ->> 'value')::numeric = 12.5 from trades where id = :'t1'), 'cartes nettoyées');
select t.throws(format('select propose_trade(%L, %L, %L)', :'B', '[{"card_id":"zz"}]', '[{"card_id":"b1"}]'), 'not in your trade list', 'je ne donne que mes doubles');
select t.throws(format('select propose_trade(%L, %L, %L)', :'B', '[{"card_id":"a1"}]', '[{"card_id":"zz"}]'), 'not in their trade list', 'je ne reçois que leurs doubles');
select t.throws(format('select propose_trade(%L, %L, %L)', :'B', '[]', '[]'), 'empty trade', 'échange vide refusé');
select t.throws(format('select propose_trade(%L, %L, %L)', :'A', '[]', '[{"card_id":"a1"}]'), 'invalid recipient', 'pas d''échange avec soi-même');
select t.throws($$insert into trades (proposer, recipient) values ('aaaaaaaa-0000-0000-0000-000000000001', 'bbbbbbbb-0000-0000-0000-000000000002')$$,
                'row-level security', 'pas d''insertion directe');
update trades set status = 'completed' where id = :'t1';
select t.ok((select status from trades where id = :'t1') = 'pending', 'pas de modification directe');
select t.throws(format('select respond_trade(%L, %L)', :'t1', 'accept'), 'not allowed', 'le proposant ne peut pas accepter');

select t.login(:'B');
-- A est privé : B ne peut lui proposer un échange qu'avec son lien de partage
select t.throws(format('select propose_trade(%L, %L, %L)', :'A', '[{"card_id":"b1"}]', '[{"card_id":"a1"}]'), 'unavailable', 'profil privé : pas de proposition');
select propose_trade(:'A', '[{"card_id":"b1"}]', '[{"card_id":"a1"}]', null, :'atoken') as t0 \gset
select t.ok((select proposer from trades where id = :'t0') = :'B', 'proposition via le lien de partage');
select t.ok((select partner_pseudo from my_trades() where id = :'t1') = 'Sacha', 'my_trades donne le pseudo du partenaire');
select respond_trade(:'t1', 'accept');
select t.ok((select status from trades where id = :'t1') = 'accepted', 'acceptée');
select respond_trade(:'t1', 'done');
select t.ok((select status = 'accepted' and recipient_done from trades where id = :'t1'), 'B a fait sa part');
select t.throws(format('select respond_trade(%L, %L)', :'t1', 'applied'), 'not allowed', 'pas de mise à jour avant la fin');
select t.login(:'A');
select respond_trade(:'t1', 'done');
select t.ok((select status from trades where id = :'t1') = 'completed', 'terminée quand les deux ont confirmé');
select respond_trade(:'t1', 'applied');
select t.ok((select proposer_applied and not recipient_applied from trades where id = :'t1'), 'A a mis sa collection à jour');
select t.throws(format('select respond_trade(%L, %L)', :'t1', 'applied'), 'not allowed', 'la mise à jour ne s''applique qu''une fois');
select t.throws(format('select respond_trade(%L, %L)', :'t1', 'cancel'), 'not allowed', 'impossible d''annuler un échange terminé');

-- Contre-proposition
select propose_trade(:'B', '[{"card_id":"a1"}]', '[{"card_id":"b1"},{"card_id":"b2"}]') as t2 \gset
select t.login(:'C');
select t.ok((select count(*) from trades) = 0, 'C ne voit pas les échanges des autres');
select t.throws(format('select respond_trade(%L, %L)', :'t2', 'decline'), 'not found', 'C ne peut pas répondre');
select t.throws(format('select propose_trade(%L, %L, %L, %L)', :'A', '[{"card_id":"c1"}]', '[{"card_id":"a1"}]', :'t2'), 'cannot counter', 'seul le destinataire contre-propose');
select t.login(:'B');
select propose_trade(:'A', '[{"card_id":"b1"}]', '[{"card_id":"a1"}]', :'t2') as t3 \gset
select t.ok((select status from trades where id = :'t2') = 'countered', 'proposition d''origine marquée « contre-proposée »');
select t.ok((select parent_id = :'t2' and proposer = :'B' from trades where id = :'t3'), 'contre-proposition liée');
select t.throws(format('select respond_trade(%L, %L)', :'t2', 'accept'), 'not allowed', 'plus d''action sur une proposition remplacée');
select t.login(:'A');
select respond_trade(:'t3', 'decline');
select t.ok((select status from trades where id = :'t3') = 'declined', 'refusée');
select propose_trade(:'C', '[{"card_id":"a1"}]', '[{"card_id":"c1"}]') as t4 \gset
select respond_trade(:'t4', 'cancel');
select t.ok((select status from trades where id = :'t4') = 'cancelled', 'annulée par le proposant');
select propose_trade(:'B', '[{"card_id":"a1"}]', '[{"card_id":"b2"}]') as t5 \gset
select t.ok((select count(*) from trades where status = 'pending' and proposer = :'A') = 1, 'une proposition en attente');

/* ---------- Blocage & signalement ---------- */
select t.login(:'B');
select block_user(:'A');
select t.ok((select status from trades where id = :'t5') = 'cancelled', 'bloquer annule les propositions en cours');
select t.ok((select status from trades where id = :'t1') = 'completed', 'les échanges terminés restent');
select t.login(:'A');
select t.ok(not exists (select 1 from profiles where user_id = :'B'), 'bloqué : A ne voit plus B');
select t.ok(not exists (select 1 from find_matches() where pseudo = 'Ondine'), 'bloqué : B n''est plus proposé');
select t.ok(get_user_lists(:'B') is null, 'bloqué : listes de B inaccessibles');
select t.throws(format('select propose_trade(%L, %L, %L)', :'B', '[{"card_id":"a1"}]', '[{"card_id":"b1"}]'), 'unavailable', 'bloqué : pas de proposition');
select t.login(:'B');
select t.ok(get_shared(:'atoken') is null, 'bloqué : le lien de partage de A ne marche plus pour B');
select t.throws(format('select are_friends(%L, %L)', :'A', :'C'), 'permission denied', 'are_friends inaccessible aux comptes');
select t.throws(format('select is_blocked(%L, %L)', :'A', :'B'), 'permission denied', 'is_blocked inaccessible aux comptes');
select t.ok((select count(*) from blocks) = 1, 'B voit son blocage');
select t.login(:'A');
select t.ok((select count(*) from blocks) = 0, 'A ne voit pas qui l''a bloqué');
insert into reports (reporter, reported, reason) values (:'A', :'D', 'test');
select t.ok((select count(*) from reports) = 0, 'les signalements ne sont pas lisibles');
select t.throws(format('insert into reports (reporter, reported, reason) values (%L, %L, %L)', :'D', :'A', 'faux'), 'row-level security', 'impossible de signaler au nom d''un autre');

/* ---------- Effacement des données ---------- */
select t.login(:'D');
select delete_my_data();
reset role;
select t.ok(not exists (select 1 from profiles where user_id = :'D') and not exists (select 1 from offers where user_id = :'D'), 'données de D effacées');
select t.ok(exists (select 1 from profiles where user_id = :'A'), 'les autres comptes restent');

/* ---------- Journal d'utilisation & mode admin ---------- */
\set DEV 'devicedevice0001'
\set E 'eeeeeeee-0000-0000-0000-000000000005'
select t.login(null); set role anon;
select t.ok(log_events(:'DEV', '[{"name":"app_open","props":{"lang":"fr"}},{"name":"set_open","props":{"set":"sv01","name":"Écarlate"}},{"name":"pirate"},{"name":"error","props":{"msg":"boom"}}]') = 3,
            'visiteur sans compte : événements connus enregistrés, inconnus ignorés');
select t.throws($$select log_events('court', '[]')$$, 'invalid events', 'identifiant d''appareil invalide');
select t.throws(format('select log_events(%L, %L)', :'DEV', (select jsonb_agg(jsonb_build_object('name', 'app_open')) from generate_series(1, 51))), 'too many', '50 événements par lot au plus');
select t.ok((select count(*) from events) = 0, 'journal illisible sans compte');
select t.throws('select admin_dashboard(30)', 'permission denied', 'tableau de bord réservé');
reset role;
select t.login(:'A'); set role authenticated;
select log_events('devicedevice0002', '[{"name":"app_open"},{"name":"trade_proposed","props":{"cards":2}},{"name":"set_open","props":{"set":"sv01"}}]', '1.6.0');
select log_events('devicedevice0002', format('[{"name":"app_open","at":"%s"}]', (now() - interval '3 days')::text)::jsonb);
select t.ok((select count(*) from events) = 0, 'un utilisateur ne lit pas le journal');
select t.ok(is_admin() = false, 'pas admin par défaut');
select t.throws('select admin_dashboard(30)', 'admin only', 'tableau de bord refusé aux non-admins');
select t.throws('select * from admin_events()', 'admin only', 'journal refusé aux non-admins');
select t.throws('insert into admins (user_id) values (auth.uid())', 'row-level security', 'impossible de se déclarer admin');
reset role;
select t.ok((select user_id = :'A' and app_version = '1.6.0' from events where name = 'trade_proposed'), 'utilisateur connecté et version enregistrés');
select t.ok((select created_at < now() - interval '2 days' from events where device_id = 'devicedevice0002' order by created_at limit 1), 'date d''un événement hors-ligne conservée');
-- Protection contre les abus : au-delà de 600 événements/heure, le lot est ignoré
insert into events (device_id, name) select 'devicedevice0003', 'app_open' from generate_series(1, 601);
select t.ok(log_events('devicedevice0003', '[{"name":"app_open"}]') = 0, 'limite horaire par appareil');
delete from events where device_id = 'devicedevice0003';

-- Administrateur par adresse e-mail : appliqué à la création du compte
insert into admin_emails (email) values ('chef@example.test');
insert into auth.users (id, email) values (:'E', 'Chef@Example.test');
select t.ok(exists (select 1 from admins where user_id = :'E'), 'admin attribué automatiquement par adresse');
select t.login(:'E'); set role authenticated;
select t.ok(is_admin(), 'is_admin');
select admin_dashboard(30) as dash \gset
select t.ok((:'dash'::jsonb #>> '{active,devices}')::int = 2, 'appareils actifs');
select t.ok((:'dash'::jsonb #>> '{active,users}')::int = 1, 'utilisateurs connectés actifs');
select t.ok(jsonb_array_length(:'dash'::jsonb -> 'daily') = 30, 'une valeur par jour, jours vides compris');
select t.ok((:'dash'::jsonb #>> '{accounts,total}')::int = 5, 'comptes');
select t.ok((:'dash'::jsonb #>> '{trades,completed}')::int = 1, 'échanges terminés');
select t.ok((:'dash'::jsonb #>> '{trades,accept_rate}')::numeric = 33.3, 'taux d''acceptation : 1 acceptée sur 3 réponses (refus, contre-proposition)');
select t.ok((:'dash'::jsonb #>> '{trades,value}')::numeric = 23.5, 'valeur échangée');
select t.ok((:'dash'::jsonb -> 'top_sets' -> 0 ->> 'set') = 'sv01' and (:'dash'::jsonb -> 'top_sets' -> 0 ->> 'opens')::int = 2, 'extensions les plus ouvertes');
select t.ok((:'dash'::jsonb #>> '{errors,count}')::int = 1, 'erreurs comptées');
select t.ok((:'dash'::jsonb #>> '{moderation,reports_open}')::int = 1, 'signalements ouverts');
select t.ok((:'dash'::jsonb #>> '{collections,avg_cards}')::numeric = 1.0, 'cartes par collection');
select t.ok((select count(*) from admin_events()) = 7, 'journal lisible par l''admin');
select t.ok((select pseudo from admin_events('trade_proposed')) = 'Sacha', 'filtre par nom et pseudo');
select t.ok((select reported from admin_reports()) is null and (select count(*) from admin_reports()) = 1, 'signalements listés (pseudo effacé avec ses données)');
select admin_resolve_report((select id from admin_reports()), 'resolved');
select t.ok((select count(*) from admin_reports()) = 0 and (select count(*) from admin_reports(null)) = 1, 'signalement traité');
select t.throws(format('select admin_resolve_report(%s, %L)', (select id from admin_reports(null)), 'pwned'), 'invalid status', 'statut inconnu refusé');
reset role;

/* ---------- Inscription : informations personnelles et profil créés depuis le formulaire ---------- */
\set F 'ffffffff-0000-0000-0000-000000000006'
\set G '99999999-0000-0000-0000-000000000007'
insert into auth.users (id, email, raw_user_meta_data) values
  (:'F', 'f@example.test', '{"first_name":" Léa ","last_name":"Martin","birth_date":"2010-04-12","pseudo":"Lea_M"}'),
  -- pseudo déjà pris et date invalide : l'inscription passe quand même
  (:'G', 'g@example.test', '{"first_name":"Tom","last_name":"Durand","birth_date":"pas-une-date","pseudo":"sacha"}');
select t.ok((select first_name = 'Léa' and last_name = 'Martin' and birth_date = '2010-04-12' from account_details where user_id = :'F'), 'informations personnelles créées à l''inscription');
select t.ok((select pseudo from profiles where user_id = :'F') = 'Lea_M', 'profil d''échange créé à l''inscription');
select t.ok(not exists (select 1 from account_details where user_id = :'G') and not exists (select 1 from profiles where user_id = :'G'),
            'données invalides ignorées sans bloquer l''inscription');
select t.login(:'G'); set role authenticated;
select t.ok((select count(*) from account_details) = 0, 'les informations personnelles des autres sont illisibles');
select t.throws(format('insert into account_details (user_id, first_name, last_name, birth_date) values (%L, %L, %L, %L)', :'F', 'X', 'Y', '2000-01-01'),
                'row-level security', 'impossible d''écrire les informations d''un autre');
select t.throws(format('insert into account_details (user_id, first_name, last_name, birth_date) values (%L, %L, %L, %L)', :'G', 'Tom', 'Durand', (current_date + 1)::text),
                'invalid birth date', 'date de naissance dans le futur refusée');
select t.throws(format('insert into account_details (user_id, first_name, last_name, birth_date) values (%L, %L, %L, %L)', :'G', '  ', 'Durand', '2001-01-01'),
                'check', 'prénom vide refusé');
insert into account_details (user_id, first_name, last_name, birth_date) values (:'G', 'Tom', 'Durand', '2001-01-01');
update account_details set last_name = 'Dupont' where user_id = :'G';
select t.ok((select last_name from account_details) = 'Dupont', 'informations modifiables par la personne');
select t.login(:'F');
select t.ok((select count(*) from account_details) = 1, 'F ne voit que ses informations');
select delete_my_data();
select t.ok((select count(*) from account_details) = 0, 'effacées avec les données en ligne');
reset role;

/* ---------- Suppression définitive du compte (App Store / Google Play) ---------- */
\set H '88888888-0000-0000-0000-000000000008'
insert into auth.users (id, email) values (:'H', 'h@example.test');
select t.login(:'H'); set role authenticated;
insert into collections (user_id, data) values (:'H', '{"owned":{"x-9":true}}');
insert into profiles (user_id, pseudo) values (:'H', 'Hugo_H');
insert into reports (reporter, reported, reason) values (:'H', :'A', 'test');
select log_events('devicedevice0009', '[{"name":"app_open"}]');
select t.throws('delete from auth.users', 'permission denied', 'un utilisateur ne touche pas directement aux comptes');
select delete_my_account();
reset role;
select t.ok(not exists (select 1 from auth.users where id = :'H'), 'compte de connexion supprimé');
select t.ok(not exists (select 1 from collections where user_id = :'H') and not exists (select 1 from profiles where user_id = :'H')
            and not exists (select 1 from reports where reporter = :'H'), 'toutes ses données supprimées');
select t.ok(exists (select 1 from events where device_id = 'devicedevice0009' and user_id is null), 'journal anonyme gardé, sans lien vers le compte');
select t.ok(exists (select 1 from auth.users where id = :'A'), 'les autres comptes restent');
select t.login(null); set role anon;
select t.throws('select delete_my_account()', 'permission denied', 'interdit sans compte');
reset role;
