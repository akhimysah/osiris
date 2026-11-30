-- BeyaBear's : Messages, version 2, étape 1.
-- Autocollants, réactions, dictée de la peluche (écrits plus longs), et notifications pour l'organisateur.

-- ---------- Autocollants et réactions ----------

-- Un autocollant est un écrit dont le texte porte l'identifiant de l'image.
alter table public.ecrits
  add column sorte text not null default 'texte' check (sorte in ('texte', 'autocollant')),
  -- Une réaction par écrit, posée par son destinataire.
  add column reaction text check (reaction in ('coeur', 'rire', 'bravo', 'waouh', 'bisou')),
  add column reaction_le timestamptz;

create function beya.autocollants() returns text[]
language sql immutable set search_path = '' as $$
  select array['coucou', 'rire', 'amour', 'dodo', 'fort', 'soleil', 'musique', 'jeu', 'histoire', 'appel', 'photo', 'jarrive'];
$$;

-- Un écrit tel que l'application le reçoit.
create function beya.ecrit_json(e public.ecrits, p_role text, p_proche uuid) returns jsonb
language sql immutable set search_path = '' as $$
  select jsonb_build_object('id', e.id, 'de', e.de, 'sorte', e.sorte, 'texte', e.texte, 'cree_le', e.cree_le,
    'a_moi', e.de = p_role and e.de_proche is not distinct from p_proche, 'lu', e.lu_le is not null, 'reaction', e.reaction);
$$;

-- ---------- Écrire ----------

drop function public.ecrit_envoyer(text, text, uuid, text, uuid, text);
create function public.ecrit_envoyer(p_vers text, p_texte text, p_vers_proche uuid default null, p_jeton text default null, p_peluche uuid default null, p_secret text default null, p_sorte text default 'texte') returns jsonb
language plpgsql security definer set search_path = '' as $$
declare q beya.acces := beya.qui(p_jeton, p_peluche, p_secret); v_texte text := btrim(coalesce(p_texte, '')); v public.ecrits; v_notifier boolean; v_nom text;
begin
  perform beya.ecrit_permis(q, p_vers, p_vers_proche);
  if p_sorte is null or p_sorte not in ('texte', 'autocollant') or (p_sorte = 'autocollant' and not (v_texte = any (beya.autocollants()))) then
    raise exception 'texte_invalide' using errcode = '22023';
  end if;
  -- La peluche n'a pas de clavier : l'enfant dicte, ou choisit un mot tout prêt.
  if char_length(v_texte) < 1 or char_length(v_texte) > (case when q.role = 'peluche' then 300 else 500 end) then
    raise exception 'texte_invalide' using errcode = '22023';
  end if;
  -- Un seul envoi à la fois par expéditeur : deux envois simultanés ne passent pas tous deux sous la limite.
  perform pg_advisory_xact_lock(hashtextextended('ecrit:' || q.famille::text || ':' || q.role || ':' || coalesce(q.proche::text, ''), 0));
  if (select count(*) from beya.ecrit_envois where famille_id = q.famille and de = q.role and de_proche is not distinct from q.proche
        and le > now() - interval '24 hours') >= 200 then
    raise exception 'trop_d_ecrits' using errcode = '57014';
  end if;
  -- Une rafale au même destinataire ne donne qu'une notification, tant qu'il n'a pas lu ce qui précède.
  v_notifier := not (
    exists (select 1 from beya.ecrit_envois where famille_id = q.famille and de = q.role and de_proche is not distinct from q.proche
      and vers = p_vers and vers_proche is not distinct from p_vers_proche and notifie and le > now() - interval '2 minutes')
    and exists (select 1 from public.ecrits where famille_id = q.famille and de = q.role and de_proche is not distinct from q.proche
      and vers = p_vers and vers_proche is not distinct from p_vers_proche and lu_le is null and supprime_le is null));
  insert into public.ecrits (famille_id, de, de_proche, vers, vers_proche, texte, sorte)
    values (q.famille, q.role, q.proche, p_vers, p_vers_proche, v_texte, p_sorte) returning * into v;
  insert into beya.ecrit_envois (famille_id, de, de_proche, vers, vers_proche, notifie)
    values (q.famille, q.role, q.proche, p_vers, p_vers_proche, v_notifier);
  perform beya.ecrit_signaler(q.famille, p_vers, p_vers_proche);
  if v_notifier then
    v_nom := case q.role
      when 'proche' then (select prenom from public.proches where id = q.proche)
      when 'peluche' then coalesce(nullif((select prenom_enfant from public.familles where id = q.famille), ''), 'BeyaBear’s')
      else coalesce(nullif((select prenom_parent from public.familles where id = q.famille), ''), 'BeyaBear’s') end;
    -- Même notification que pour un message vidéo ou vocal : « Nouveau message de (prénom) ».
    -- Les appareils de l'organisateur sont visés par l'identifiant de sa famille (voir push_cibles).
    perform beya.notifier(case when p_vers = 'parent' then q.famille else p_vers_proche end, case when p_vers = 'peluche' then q.famille end,
      jsonb_build_object('type', 'message', 'de', v_nom));
  end if;
  return jsonb_build_object('id', v.id, 'cree_le', v.cree_le);
end $$;

-- Le destinataire d'un écrit y pose un signe, le change, ou le retire (p_signe nul).
create function public.ecrit_reagir(p_id uuid, p_signe text default null, p_jeton text default null, p_peluche uuid default null, p_secret text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare q beya.acces := beya.qui(p_jeton, p_peluche, p_secret); v public.ecrits;
begin
  if p_signe is not null and p_signe not in ('coeur', 'rire', 'bravo', 'waouh', 'bisou') then
    raise exception 'signe_invalide' using errcode = '22023';
  end if;
  select * into v from public.ecrits
    where id = p_id and famille_id = q.famille and supprime_le is null and vers = q.role and vers_proche is not distinct from q.proche for update;
  if not found then raise exception 'ecrit_introuvable' using errcode = 'P0002'; end if;
  perform beya.ecrit_permis(q, v.de, v.de_proche);
  if v.reaction is not distinct from p_signe then return; end if;
  update public.ecrits set reaction = p_signe, reaction_le = case when p_signe is null then null else now() end where id = p_id;
  perform beya.ecrit_signaler(q.famille, v.de, v.de_proche);
  if v.de = 'peluche' or v.vers = 'peluche' then perform beya.ecrit_signaler(q.famille, 'parent', null); end if;
end $$;

-- ---------- Lire ----------

-- Les personnes à qui l'appelant peut écrire, chacune avec son dernier écrit, ses non-lus, et la dernière réaction
-- reçue sur l'un de ses propres écrits. Pour l'organisateur, en plus : les conversations de l'enfant.
create or replace function public.ecrits_conversations(p_jeton text default null, p_peluche uuid default null, p_secret text default null) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare q beya.acces := beya.qui(p_jeton, p_peluche, p_secret); f public.familles; v_conversations jsonb; v_enfant jsonb := '[]'::jsonb;
begin
  select * into f from public.familles where id = q.famille;
  with bouts as (
    select 'parent'::text as avec, null::uuid as proche, f.prenom_parent as prenom, 0 as rang, null::timestamptz as le where q.role <> 'parent'
    union all
    select 'peluche', null, f.prenom_enfant, 1, null where q.role <> 'peluche'
    union all
    select 'proche', p.id, p.prenom, 2, p.cree_le from public.proches p
      where p.famille_id = q.famille and p.id is distinct from q.proche and (q.role <> 'proche' or f.appels_membres)
  )
  select coalesce(jsonb_agg(jsonb_build_object('avec', b.avec, 'proche', b.proche, 'prenom', b.prenom,
      'dernier', (select jsonb_build_object('texte', e.texte, 'sorte', e.sorte, 'cree_le', e.cree_le, 'a_moi', e.de = q.role and e.de_proche is not distinct from q.proche)
        from public.ecrits e
        where e.famille_id = q.famille and e.supprime_le is null and beya.ecrit_entre(e, q.role, q.proche, b.avec, b.proche)
        order by e.cree_le desc, e.id limit 1),
      'non_lus', (select count(*) from public.ecrits e
        where e.famille_id = q.famille and e.supprime_le is null and e.lu_le is null
          and e.vers = q.role and e.vers_proche is not distinct from q.proche and e.de = b.avec and e.de_proche is not distinct from b.proche),
      'reaction', (select jsonb_build_object('signe', e.reaction, 'le', e.reaction_le, 'ecrit', e.id) from public.ecrits e
        where e.famille_id = q.famille and e.supprime_le is null and e.reaction is not null
          and e.de = q.role and e.de_proche is not distinct from q.proche and e.vers = b.avec and e.vers_proche is not distinct from b.proche
        order by e.reaction_le desc limit 1))
    order by b.rang, b.le, b.proche), '[]'::jsonb)
  into v_conversations from bouts b;
  if q.role = 'parent' then
    select coalesce(jsonb_agg(jsonb_build_object('proche', p.id, 'prenom', p.prenom,
        'dernier', (select jsonb_build_object('texte', e.texte, 'sorte', e.sorte, 'cree_le', e.cree_le, 'de', e.de)
          from public.ecrits e
          where e.famille_id = q.famille and e.supprime_le is null and beya.ecrit_entre(e, 'peluche', null, 'proche', p.id)
          order by e.cree_le desc, e.id limit 1),
        'total', (select count(*) from public.ecrits e where e.famille_id = q.famille and beya.ecrit_entre(e, 'peluche', null, 'proche', p.id)))
      order by p.cree_le, p.id), '[]'::jsonb)
    into v_enfant from public.proches p where p.famille_id = q.famille;
  end if;
  return jsonb_build_object('moi', q.role, 'conversations', v_conversations, 'enfant', v_enfant);
end $$;

create or replace function public.ecrits_lire(p_avec text, p_avec_proche uuid default null, p_avant timestamptz default null, p_jeton text default null, p_peluche uuid default null, p_secret text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare q beya.acces := beya.qui(p_jeton, p_peluche, p_secret); v jsonb;
begin
  perform beya.ecrit_permis(q, p_avec, p_avec_proche);
  with page as (
    select e as ligne, row_number() over (order by e.cree_le desc, e.id) as rang from public.ecrits e
    where e.famille_id = q.famille and e.supprime_le is null and beya.ecrit_entre(e, q.role, q.proche, p_avec, p_avec_proche)
      and (p_avant is null or e.cree_le < p_avant)
    order by e.cree_le desc, e.id limit 51
  )
  select jsonb_build_object(
    'messages', coalesce(jsonb_agg(beya.ecrit_json(ligne, q.role, q.proche) order by rang) filter (where rang <= 50), '[]'::jsonb),
    'suite', count(*) > 50)
  into v from page;
  if q.role <> 'peluche' then
    update public.ecrits e set lu_le = now()
    where e.famille_id = q.famille and e.lu_le is null and e.vers = q.role and e.vers_proche is not distinct from q.proche
      and e.de = p_avec and e.de_proche is not distinct from p_avec_proche;
  end if;
  return v;
end $$;

create or replace function public.ecrits_enfant(p_proche uuid, p_avant timestamptz default null) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare q beya.acces := beya.qui(null, null, null); v jsonb;
begin
  perform 1 from public.proches where id = p_proche and famille_id = q.famille;
  if not found then raise exception 'proche_introuvable' using errcode = 'P0002'; end if;
  with page as (
    select e as ligne, row_number() over (order by e.cree_le desc, e.id) as rang from public.ecrits e
    where e.famille_id = q.famille and beya.ecrit_entre(e, 'peluche', null, 'proche', p_proche) and (p_avant is null or e.cree_le < p_avant)
    order by e.cree_le desc, e.id limit 51
  )
  select jsonb_build_object(
    'messages', coalesce(jsonb_agg(beya.ecrit_json(ligne, '', null) || jsonb_build_object('supprime', (ligne).supprime_le is not null) order by rang)
      filter (where rang <= 50), '[]'::jsonb),
    'suite', count(*) > 50)
  into v from page;
  return v;
end $$;

-- ---------- Notifications pour l'organisateur ----------

-- Un abonnement appartient à un proche, à une peluche, ou à l'organisateur de la famille.
alter table public.abonnements_push add column parent boolean not null default false;
do $$
declare c record;
begin
  for c in select conname from pg_constraint where conrelid = 'public.abonnements_push'::regclass and contype = 'c' loop
    execute format('alter table public.abonnements_push drop constraint %I', c.conname);
  end loop;
end $$;
alter table public.abonnements_push add constraint abonnements_push_proprietaire
  check ((proche_id is not null)::int + (peluche_id is not null)::int + parent::int = 1);

create or replace function public.push_abonner(p_endpoint text, p_p256dh text, p_auth text, p_jeton text default null, p_peluche uuid default null, p_secret text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare q beya.acces := beya.qui(p_jeton, p_peluche, p_secret);
begin
  -- Seuls les services de notification des navigateurs sont acceptés comme destination.
  if p_endpoint is null or char_length(p_endpoint) > 1000
     or p_endpoint !~ '^https://([a-z0-9-]+\.)*(fcm\.googleapis\.com|android\.googleapis\.com|web\.push\.apple\.com|push\.apple\.com|updates\.push\.services\.mozilla\.com|notify\.windows\.com)/'
     or p_p256dh is null or p_p256dh !~ '^[A-Za-z0-9_-]{80,100}$'
     or p_auth is null or p_auth !~ '^[A-Za-z0-9_-]{16,40}$' then
    raise exception 'abonnement_invalide' using errcode = '22023';
  end if;
  -- Un appareil n'a qu'un propriétaire : s'il change de lien, il suit le nouveau.
  delete from public.abonnements_push where endpoint = p_endpoint;
  insert into public.abonnements_push (famille_id, proche_id, peluche_id, parent, endpoint, p256dh, auth)
  values (q.famille, q.proche, case when q.role = 'peluche' then p_peluche end, q.role = 'parent', p_endpoint, p_p256dh, p_auth);
  -- Cinq appareils au plus : les plus anciens cèdent la place.
  delete from public.abonnements_push a where a.id in (
    select id from public.abonnements_push
    where (q.role = 'proche' and proche_id = q.proche) or (q.role = 'peluche' and peluche_id = p_peluche)
      or (q.role = 'parent' and parent and famille_id = q.famille)
    order by cree_le desc, id offset 5);
end $$;

create or replace function public.push_desabonner(p_endpoint text, p_jeton text default null, p_peluche uuid default null, p_secret text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare q beya.acces := beya.qui(p_jeton, p_peluche, p_secret);
begin
  delete from public.abonnements_push where endpoint = p_endpoint
    and ((q.role = 'proche' and proche_id = q.proche) or (q.role = 'peluche' and peluche_id = p_peluche)
      or (q.role = 'parent' and parent and famille_id = q.famille));
end $$;

create or replace function public.push_etat(p_endpoint text, p_jeton text default null, p_peluche uuid default null, p_secret text default null) returns boolean
language plpgsql stable security definer set search_path = '' as $$
declare q beya.acces := beya.qui(p_jeton, p_peluche, p_secret);
begin
  return exists (select 1 from public.abonnements_push where endpoint = p_endpoint
    and ((q.role = 'proche' and proche_id = q.proche) or (q.role = 'peluche' and peluche_id = p_peluche)
      or (q.role = 'parent' and parent and famille_id = q.famille)));
end $$;

-- Les appareils à prévenir : ceux d'un proche, ceux des peluches d'une famille, ou ceux de l'organisateur.
-- La fonction « notifier » ne connaît que deux adresses (proche, famille) : pour l'organisateur, la base met
-- l'identifiant de sa famille à la place de celui du proche. Un identifiant de famille n'est jamais celui d'un proche.
create or replace function public.push_cibles(p_proche uuid, p_famille uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', id, 'endpoint', endpoint, 'p256dh', p256dh, 'auth', auth)), '[]'::jsonb)
  from public.abonnements_push
  where (p_proche is not null and (proche_id = p_proche or (parent and famille_id = p_proche)))
     or (p_proche is null and p_famille is not null and famille_id = p_famille and peluche_id is not null);
$$;

revoke all on all functions in schema beya from public, anon, authenticated;
revoke all on function public.ecrit_envoyer(text, text, uuid, text, uuid, text, text), public.ecrit_reagir(uuid, text, text, uuid, text) from public, anon, authenticated;
grant execute on function public.ecrit_envoyer(text, text, uuid, text, uuid, text, text), public.ecrit_reagir(uuid, text, text, uuid, text) to anon, authenticated;
