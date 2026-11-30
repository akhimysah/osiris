-- BeyaBear's : Messages, version 2, après relecture.
-- 1. Traduction : chaque demande est comptée avant d'appeler le traducteur (supprimer l'écrit ne remet plus le compteur à zéro).
-- 2. Photos : un plafond par cercle, pour qu'un seul cercle ne remplisse pas le stockage de tous.
-- 3. Entre membres coupés : plus d'adresse de photo ni de traduction non plus.
-- 4. Heures calmes : la notification retenue n'est pas notée comme partie.
-- 5. Écrits programmés : remis dans l'ordre de leur heure, chacun avec son instant propre.

create table beya.traduction_essais (
  id bigint generated always as identity primary key,
  famille_id uuid not null references public.familles (id) on delete cascade,
  le timestamptz not null default now()
);
create index traduction_essais_famille on beya.traduction_essais (famille_id, le desc);
alter table beya.traduction_essais enable row level security;
revoke all on beya.traduction_essais from public, anon, authenticated;

-- L'écrit est-il lisible par l'appelant, là, maintenant ? Les deux personnes ; l'organisateur pour l'enfant ;
-- et, entre deux membres, seulement tant que l'organisateur le permet.
create function beya.ecrit_lisible(e public.ecrits, q beya.acces) returns boolean
language sql stable security definer set search_path = '' as $$
  select e.famille_id = q.famille and (
    (q.role = 'parent' and (e.de = 'peluche' or e.vers = 'peluche'))
    or (e.supprime_le is null
      and ((e.de = q.role and e.de_proche is not distinct from q.proche) or (e.vers = q.role and e.vers_proche is not distinct from q.proche))
      and not (q.role = 'proche' and e.de = 'proche' and e.vers = 'proche' and not (select appels_membres from public.familles where id = q.famille))));
$$;

create or replace function public.ecrit_a_traduire(p_id uuid, p_langue text, p_jeton text default null, p_peluche uuid default null, p_secret text default null, p_parent uuid default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare q beya.acces := beya.qui(p_jeton, p_peluche, p_secret, p_parent); e public.ecrits; v_deja text;
begin
  if p_langue is null or p_langue not in ('fr', 'en', 'es', 'ar', 'zh', 'de', 'it', 'pt', 'tr', 'ru', 'ja', 'ko', 'hi', 'nl') then
    raise exception 'langue_invalide' using errcode = '22023';
  end if;
  select * into e from public.ecrits where id = p_id and supprime_le is null and sorte = 'texte';
  if not found or not beya.ecrit_lisible(e, q) then raise exception 'ecrit_introuvable' using errcode = 'P0002'; end if;
  if not beya.est_membre(q.famille) then raise exception 'club' using errcode = 'BB001'; end if;
  select texte into v_deja from beya.ecrit_traductions where ecrit_id = p_id and langue = p_langue;
  if v_deja is not null then return jsonb_build_object('texte', e.texte, 'deja', v_deja); end if;
  -- Chaque appel au traducteur coûte : il est compté ici, avant de partir, 300 par cercle et par jour.
  perform pg_advisory_xact_lock(hashtextextended('traduction:' || q.famille::text, 0));
  if (select count(*) from beya.traduction_essais where famille_id = q.famille and le > now() - interval '24 hours') >= 300 then
    raise exception 'trop_de_traductions' using errcode = '57014';
  end if;
  insert into beya.traduction_essais (famille_id) values (q.famille);
  return jsonb_build_object('texte', e.texte, 'deja', null);
end $$;

create or replace function public.ecrit_photos_lire(p_ids uuid[], p_jeton text default null, p_peluche uuid default null, p_secret text default null, p_parent uuid default null) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare q beya.acces := beya.qui(p_jeton, p_peluche, p_secret, p_parent);
begin
  return (select coalesce(jsonb_agg(jsonb_build_object('id', e.id, 'chemin', e.chemin)), '[]'::jsonb) from public.ecrits e
    where e.id = any (p_ids[1:60]) and e.chemin is not null and beya.ecrit_lisible(e, q));
end $$;

create or replace function public.ecrit_photo_preparer(p_vers text, p_vers_proche uuid, p_poids integer, p_type text, p_jeton text default null, p_peluche uuid default null, p_secret text default null, p_parent uuid default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare q beya.acces := beya.qui(p_jeton, p_peluche, p_secret, p_parent); v_id uuid := gen_random_uuid(); v_chemin text;
begin
  perform beya.ecrit_permis(q, p_vers, p_vers_proche);
  if p_poids is null or p_poids < 1 or p_poids > 2097152 or p_type is null or p_type not in ('image/jpeg', 'image/webp', 'image/png') then
    raise exception 'photo_invalide' using errcode = '22023';
  end if;
  perform beya.ecrit_limite(q);
  perform 1 from public.familles where id = q.famille for update;
  delete from beya.ecrit_depots where cree_le < now() - interval '1 hour';
  -- Par personne : trois dépôts en cours. Par cercle : dix dépôts en cours, 60 photos par jour, 1500 photos gardées.
  if (select count(*) from beya.ecrit_depots where famille_id = q.famille and de = q.role and de_proche is not distinct from q.proche) >= 3
     or (select count(*) from beya.ecrit_depots where famille_id = q.famille) >= 10
     or (select count(*) from public.ecrits where famille_id = q.famille and chemin is not null and cree_le > now() - interval '24 hours') >= 60 then
    raise exception 'trop_d_envois' using errcode = '57014';
  end if;
  if (select count(*) from public.ecrits where famille_id = q.famille and chemin is not null) >= 1500
     or (select coalesce(sum((metadata ->> 'size')::bigint), 0) from storage.objects where bucket_id = 'messages') >= 800 * 1024 * 1024 then
    raise exception 'stockage_plein' using errcode = '54000';
  end if;
  v_chemin := q.famille::text || '/ecrit-' || v_id::text || case p_type when 'image/jpeg' then '.jpg' when 'image/webp' then '.webp' else '.png' end;
  insert into beya.ecrit_depots (id, famille_id, de, de_proche, vers, vers_proche, chemin)
    values (v_id, q.famille, q.role, q.proche, p_vers, p_vers_proche, v_chemin);
  return jsonb_build_object('id', v_id, 'chemin', v_chemin);
end $$;

create or replace function beya.ecrit_annoncer(v public.ecrits) returns void
language plpgsql security definer set search_path = '' as $$
declare v_notifier boolean; v_nom text;
begin
  -- Une rafale au même destinataire ne donne qu'une notification, tant qu'il n'a pas lu ce qui précède.
  -- Pendant les heures calmes, rien ne part vers la peluche (et rien n'est noté comme parti).
  v_notifier := not (v.vers = 'peluche' and beya.calme(v.famille_id)) and not (
    exists (select 1 from beya.ecrit_envois where famille_id = v.famille_id and de = v.de and de_proche is not distinct from v.de_proche
      and vers = v.vers and vers_proche is not distinct from v.vers_proche and notifie and le > now() - interval '2 minutes')
    and exists (select 1 from public.ecrits where famille_id = v.famille_id and de = v.de and de_proche is not distinct from v.de_proche
      and vers = v.vers and vers_proche is not distinct from v.vers_proche and lu_le is null and supprime_le is null and id <> v.id));
  insert into beya.ecrit_envois (famille_id, de, de_proche, vers, vers_proche, notifie)
    values (v.famille_id, v.de, v.de_proche, v.vers, v.vers_proche, v_notifier);
  perform beya.ecrit_signaler(v.famille_id, v.vers, v.vers_proche);
  if v_notifier then
    v_nom := case v.de
      when 'proche' then (select prenom from public.proches where id = v.de_proche)
      when 'peluche' then coalesce(nullif((select prenom_enfant from public.familles where id = v.famille_id), ''), 'BeyaBear’s')
      else coalesce(nullif((select prenom_parent from public.familles where id = v.famille_id), ''), 'BeyaBear’s') end;
    -- Les appareils de l'organisateur sont visés par l'identifiant de sa famille (voir push_cibles).
    perform beya.notifier(case when v.vers = 'parent' then v.famille_id else v.vers_proche end, case when v.vers = 'peluche' then v.famille_id end,
      jsonb_build_object('type', 'message', 'de', v_nom));
  end if;
end $$;

-- Chaque minute : les écrits dont l'heure est venue deviennent de vrais écrits, dans l'ordre de leur heure.
-- Entre deux membres, un écrit programmé avant que l'organisateur coupe les messages n'est pas remis.
create or replace function beya.remettre_ecrits_prevus() returns void
language plpgsql security definer set search_path = '' as $$
declare p beya.ecrits_prevus; v public.ecrits;
begin
  for p in select * from beya.ecrits_prevus where prevu_le <= now() order by prevu_le, cree_le, id limit 200 for update skip locked loop
    delete from beya.ecrits_prevus where id = p.id;
    continue when p.de = 'proche' and p.vers = 'proche' and not (select appels_membres from public.familles where id = p.famille_id);
    begin
      insert into public.ecrits (famille_id, de, de_proche, vers, vers_proche, texte, sorte, cree_le)
        values (p.famille_id, p.de, p.de_proche, p.vers, p.vers_proche, p.texte, p.sorte, clock_timestamp()) returning * into v;
      perform beya.ecrit_annoncer(v);
    exception when others then
      raise warning 'beya : écrit programmé non remis (%)', sqlerrm;
    end;
  end loop;
end $$;

-- Le ménage de chaque nuit range aussi le journal de la tâche qui tourne chaque minute.
create or replace function beya.menage_ecrits() returns void
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.ecrits where cree_le < now() - interval '1 year' or supprime_le < now() - interval '30 days';
  delete from beya.ecrit_envois where le < now() - interval '2 days';
  delete from beya.ecrit_depots where cree_le < now() - interval '2 hours';
  delete from beya.traduction_essais where le < now() - interval '2 days';
  begin
    delete from cron.job_run_details where end_time < now() - interval '3 days';
  exception when others then
    raise warning 'beya : journal des tâches non rangé (%)', sqlerrm;
  end;
end $$;

revoke all on all functions in schema beya from public, anon, authenticated;
