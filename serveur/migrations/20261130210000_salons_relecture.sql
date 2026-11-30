-- BeyaBear's : appels de groupe, après relecture.
-- 1. Pas de rafale d'appels : quinze secondes entre deux appels de groupe d'un cercle, douze par heure, quarante par jour.
-- 2. Un appel de groupe dure deux heures au plus.
-- 3. Seul l'appareil qui est dans l'appel donne un signe de vie ; un autre appareil de la même personne (une
--    seconde peluche, un second téléphone) qui regarde ou refuse ne change rien pour le premier.

create or replace function beya.salon_ranger(p_famille uuid) returns void
language sql security definer set search_path = '' as $$
  update public.salons s set fin_le = now()
  where s.famille_id = p_famille and s.fin_le is null and (s.cree_le < now() - interval '2 hours'
    or (s.cree_le < now() - interval '60 seconds'
      and not exists (select 1 from public.salon_membres m where m.salon_id = s.id and m.etat = 'dedans' and m.vu_le > now() - interval '30 seconds')));
$$;

create or replace function public.salon_ouvrir(p_id uuid, p_invites text[], p_jeton text default null, p_peluche uuid default null, p_secret text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare q beya.acces := beya.qui(p_jeton, p_peluche, p_secret); v_moi text := beya.salon_cle(q.role, q.proche); v_nom text; i text; v_bout text; v_proche uuid;
begin
  if not beya.est_membre(q.famille) then raise exception 'club' using errcode = 'BB001'; end if;
  if p_id is null or p_invites is null or cardinality(p_invites) < 1 or cardinality(p_invites) > 3
     or (select count(distinct x) from unnest(p_invites) x) <> cardinality(p_invites) or v_moi = any (p_invites) then
    raise exception 'invites_invalides' using errcode = '22023';
  end if;
  perform 1 from public.familles where id = q.famille for update;
  perform beya.salon_ranger(q.famille);
  if exists (select 1 from public.salons where famille_id = q.famille and fin_le is null) then
    raise exception 'salon_occupe' using errcode = '55P03';
  end if;
  if exists (select 1 from public.salons where famille_id = q.famille and cree_le > now() - interval '15 seconds')
     or (select count(*) from public.salons where famille_id = q.famille and cree_le > now() - interval '1 hour') >= 12
     or (select count(*) from public.salons where famille_id = q.famille and cree_le > now() - interval '24 hours') >= 40 then
    raise exception 'trop_d_appels' using errcode = '57014';
  end if;
  insert into public.salons (id, famille_id) values (p_id, q.famille);
  insert into public.salon_membres (salon_id, bout, proche_id, cle, hote, etat, vu_le) values (p_id, q.role, q.proche, v_moi, true, 'dedans', now());
  foreach i in array p_invites loop
    v_bout := split_part(i, ':', 1);
    v_proche := case when v_bout = 'proche' and split_part(i, ':', 2) ~ '^[0-9a-f-]{36}$' then split_part(i, ':', 2)::uuid end;
    if v_bout not in ('parent', 'proche', 'peluche') or i <> beya.salon_cle(v_bout, v_proche)
       or (v_bout = 'proche' and not exists (select 1 from public.proches where id = v_proche and famille_id = q.famille))
       or (v_bout = 'peluche' and not exists (select 1 from public.peluches where famille_id = q.famille)) then
      raise exception 'invites_invalides' using errcode = '22023';
    end if;
    if v_bout = 'proche' and q.role = 'proche' and not (select appels_membres from public.familles where id = q.famille) then
      raise exception 'entre_membres_coupe' using errcode = '42501';
    end if;
    insert into public.salon_membres (salon_id, bout, proche_id, cle) values (p_id, v_bout, v_proche, i);
  end loop;
  perform beya.salon_signaler(p_id);
  v_nom := beya.nom_auteur(q.famille, q.role, q.proche);
  for i, v_bout, v_proche in select cle, bout, proche_id from public.salon_membres where salon_id = p_id and not hote loop
    perform beya.notifier(case when v_bout = 'parent' then q.famille else v_proche end, case when v_bout = 'peluche' then q.famille end,
      jsonb_build_object('type', 'appel', 'de', v_nom, 'appel', p_id));
  end loop;
  return beya.salon_json(p_id, v_moi);
end $$;

-- Le salon en cours pour l'appelant. p_vivant : cet appareil est dans l'appel et donne son signe de vie.
drop function public.salon_etat(text, uuid, text);
create function public.salon_etat(p_jeton text default null, p_peluche uuid default null, p_secret text default null, p_vivant boolean default false) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare q beya.acces := beya.qui(p_jeton, p_peluche, p_secret); v_moi text := beya.salon_cle(q.role, q.proche); v_salon uuid;
begin
  perform beya.salon_ranger(q.famille);
  select s.id into v_salon from public.salons s join public.salon_membres m on m.salon_id = s.id and m.cle = v_moi
    where s.famille_id = q.famille and s.fin_le is null order by s.cree_le desc limit 1;
  if v_salon is null then return null; end if;
  if coalesce(p_vivant, false) then
    update public.salon_membres set vu_le = now() where salon_id = v_salon and cle = v_moi and etat = 'dedans';
  end if;
  return beya.salon_json(v_salon, v_moi);
end $$;

create or replace function public.salon_repondre(p_id uuid, p_accepte boolean, p_jeton text default null, p_peluche uuid default null, p_secret text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare q beya.acces := beya.qui(p_jeton, p_peluche, p_secret); v_moi text := beya.salon_cle(q.role, q.proche); v_ailleurs boolean;
begin
  perform beya.salon_ranger(q.famille);
  -- Cette personne est déjà dans l'appel sur un autre appareil : elle n'y entre pas deux fois, et un refus
  -- venu du second appareil ne fait pas sortir le premier.
  v_ailleurs := exists (select 1 from public.salon_membres where salon_id = p_id and cle = v_moi and etat = 'dedans' and vu_le > now() - interval '10 seconds');
  if v_ailleurs and coalesce(p_accepte, false) then raise exception 'deja_dedans' using errcode = '55P03'; end if;
  if v_ailleurs then return beya.salon_json(p_id, v_moi); end if;
  update public.salon_membres m set etat = case when coalesce(p_accepte, false) then 'dedans' else 'refuse' end,
      vu_le = case when coalesce(p_accepte, false) then now() else m.vu_le end
    where m.salon_id = p_id and m.cle = v_moi
      and exists (select 1 from public.salons s where s.id = p_id and s.famille_id = q.famille and s.fin_le is null);
  if not found then raise exception 'salon_introuvable' using errcode = 'P0002'; end if;
  perform beya.salon_signaler(p_id);
  return beya.salon_json(p_id, v_moi);
end $$;

create or replace function public.salon_quitter(p_id uuid, p_jeton text default null, p_peluche uuid default null, p_secret text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare q beya.acces := beya.qui(p_jeton, p_peluche, p_secret); v_moi text := beya.salon_cle(q.role, q.proche);
begin
  update public.salon_membres m set etat = 'parti'
    where m.salon_id = p_id and m.cle = v_moi and m.etat <> 'parti'
      and exists (select 1 from public.salons s where s.id = p_id and s.famille_id = q.famille and s.fin_le is null);
  if not found then return; end if;
  update public.salons s set fin_le = now() where s.id = p_id and s.fin_le is null
    and not exists (select 1 from public.salon_membres m where m.salon_id = p_id and m.etat = 'dedans' and m.vu_le > now() - interval '30 seconds');
  perform beya.salon_signaler(p_id);
end $$;

revoke all on all functions in schema beya from public, anon, authenticated;
revoke all on function public.salon_etat(text, uuid, text, boolean) from public, anon, authenticated;
grant execute on function public.salon_etat(text, uuid, text, boolean) to anon, authenticated;
