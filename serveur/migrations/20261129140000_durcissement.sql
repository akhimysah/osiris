-- BeyaBear's : durcissement après relecture.
-- 1. Le canal d'une famille change dès qu'une peluche est retirée ou redésignée : l'ancien appareil,
--    qui connaissait ce canal, n'entend plus rien. Les peluches restantes sont prévenues (« change »).
-- 2. Pendant qu'un proche fait sonner la peluche, un autre proche est refusé : la ligne est occupée.
-- 3. Quand un proche décroche, ses autres appareils cessent de sonner.

create function beya.changer_canal(p_famille uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v_ancien text;
begin
  select canal into v_ancien from public.familles where id = p_famille for update;
  update public.familles set canal = 'beya-' || beya.secret() where id = p_famille;
  perform realtime.send('{}'::jsonb, 'change', v_ancien, false);
end $$;
revoke all on function beya.changer_canal(uuid) from public, anon, authenticated;

create or replace function public.retirer_peluche(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v_famille uuid := beya.ma_famille_id();
begin
  delete from public.peluches where id = p_id and famille_id = v_famille;
  if not found then raise exception 'peluche_introuvable' using errcode = 'P0002'; end if;
  perform beya.changer_canal(v_famille);
end $$;

create or replace function public.designer_peluche(p_id uuid, p_nom text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_famille uuid := beya.ma_famille_id(); v_nom text := beya.prenom(p_nom); v_secret text := beya.secret(); v_autre uuid;
begin
  if p_id is null then raise exception 'peluche_invalide' using errcode = '22023'; end if;
  select famille_id into v_autre from public.peluches where id = p_id;
  if found and v_autre <> v_famille then
    raise exception 'peluche_introuvable' using errcode = 'P0002';
  elsif found then
    -- Nouveau secret : celui qui tenait l'ancien perd aussi le canal.
    update public.peluches set nom = v_nom, secret_empreinte = beya.empreinte(v_secret) where id = p_id;
    perform beya.changer_canal(v_famille);
  else
    if (select count(*) from public.peluches where famille_id = v_famille) >= 5 then
      raise exception 'trop_de_peluches' using errcode = '54000';
    end if;
    insert into public.peluches (id, famille_id, nom, secret_empreinte) values (p_id, v_famille, v_nom, beya.empreinte(v_secret));
  end if;
  return jsonb_build_object('id', p_id, 'secret', v_secret);
end $$;

create or replace function public.proche_sonner(p_jeton text, p_appel uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v public.proches := beya.proche(p_jeton); v_famille public.familles;
begin
  select * into v_famille from public.familles where id = v.famille_id for update;
  -- Un autre proche est déjà en train de faire sonner la peluche.
  if beya.sonnerie_en_cours(v_famille.sonnerie) is not null and v_famille.sonnerie ->> 'proche' <> v.id::text then
    raise exception 'occupe' using errcode = '55006';
  end if;
  perform beya.pas_trop_vite(v_famille.sonnerie);
  perform beya.noter_appel(p_appel, v.famille_id);
  update public.familles set sonnerie = jsonb_build_object('appel', p_appel, 'proche', v.id, 'nom', v.prenom, 'le', now()) where id = v.famille_id;
  perform realtime.send(jsonb_build_object('appel', p_appel, 'proche', v.id, 'nom', v.prenom), 'sonne', v_famille.canal, false);
end $$;

create or replace function public.proche_repondre(p_jeton text, p_appel uuid, p_accepte boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare v public.proches := beya.proche(p_jeton);
begin
  update public.proches set sonnerie = null where id = v.id and sonnerie ->> 'appel' = p_appel::text;
  if not found then return; end if;
  perform realtime.send(jsonb_build_object('appel', p_appel), case when p_accepte then 'pris' else 'refuse' end, beya.canal_appel(p_appel), false);
  -- Les autres appareils du même proche cessent de sonner.
  perform realtime.send(jsonb_build_object('appel', p_appel), 'pris', beya.canal_proche(v.jeton_empreinte), false);
  if not p_accepte then delete from public.appels where id = p_appel; end if;
end $$;

-- 4. Retirer un proche arrête aussi la sonnerie qu'il avait lancée vers la peluche.
create or replace function public.retirer_proche(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v_famille uuid := beya.ma_famille_id(); v_canal text; v_appel text;
begin
  delete from public.proches where id = p_id and famille_id = v_famille;
  if not found then raise exception 'proche_introuvable' using errcode = 'P0002'; end if;
  select canal, sonnerie ->> 'appel' into v_canal, v_appel from public.familles where id = v_famille and sonnerie ->> 'proche' = p_id::text for update;
  if found then
    update public.familles set sonnerie = null where id = v_famille;
    perform realtime.send(jsonb_build_object('appel', v_appel), 'annule', v_canal, false);
  end if;
end $$;
