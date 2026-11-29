-- BeyaBear's : ce qui est réservé aux membres du Club. Le refus porte le code BB001.
-- Laisser un message (proche ou peluche) et relier une peluche de plus. Rien n'est retiré à une famille
-- qui cesse d'être membre : elle lit toujours ses messages et garde ses peluches.

create or replace function public.message_preparer(p_sorte text, p_duree integer, p_poids integer, p_type text, p_proche uuid default null,
  p_jeton text default null, p_peluche uuid default null, p_secret text default null, p_parent uuid default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare q beya.acces := beya.qui(p_jeton, p_peluche, p_secret, p_parent);
  v_proche uuid; v_sens text; v_id uuid := gen_random_uuid(); v_chemin text; v_ancien uuid;
begin
  if q.role = 'parent' then
    raise exception 'envoi_reserve' using errcode = '42501';
  end if;
  -- Laisser un message fait partie du Club.
  if not beya.est_membre(q.famille) then
    raise exception 'club' using errcode = 'BB001';
  end if;
  if p_sorte is null or p_sorte not in ('video', 'voix')
     or p_duree is null or p_duree < 1 or p_duree > 60
     or p_poids is null or p_poids < 1 or p_poids > 8388608
     or p_type is null or p_type not in ('video/mp4', 'video/webm', 'audio/mp4', 'audio/webm')
     or (p_sorte = 'video') <> (p_type like 'video/%') then
    raise exception 'message_invalide' using errcode = '22023';
  end if;
  if q.role = 'proche' then
    v_sens := 'vers_enfant';
    v_proche := q.proche;
  else
    v_sens := 'vers_proche';
    if p_proche is null then raise exception 'proche_manquant' using errcode = '22023'; end if;
    select id into v_proche from public.proches where id = p_proche and famille_id = q.famille;
    if not found then raise exception 'proche_introuvable' using errcode = 'P0002'; end if;
  end if;
  -- Une famille à la fois : les comptages ci-dessous ne doivent pas se croiser.
  perform 1 from public.familles where id = q.famille for update;
  if (select count(*) from public.messages where famille_id = q.famille and sens = v_sens
        and (v_sens = 'vers_proche' or proche_id = v_proche) and cree_le > now() - interval '24 hours') >= 20 then
    raise exception 'trop_d_envois' using errcode = '57014';
  end if;
  if (select coalesce(sum((metadata ->> 'size')::bigint), 0) from storage.objects where bucket_id = 'messages') >= 800 * 1024 * 1024 then
    raise warning 'beya : stockage des messages presque plein, envois refusés';
    raise exception 'stockage_plein' using errcode = '54000';
  end if;
  -- 30 messages gardés par famille : le plus ancien déjà regardé cède sa place, sinon la boîte est pleine.
  if (select count(*) from public.messages where famille_id = q.famille) >= 30 then
    select id into v_ancien from public.messages where famille_id = q.famille and lu_le is not null order by cree_le limit 1;
    if not found then raise exception 'boite_pleine' using errcode = '54000'; end if;
    delete from public.messages where id = v_ancien;
  end if;
  v_chemin := q.famille::text || '/' || v_id::text || case when p_type like '%/mp4' then '.mp4' else '.webm' end;
  insert into public.messages (id, famille_id, proche_id, sens, sorte, duree_s, poids, type, chemin)
  values (v_id, q.famille, v_proche, v_sens, p_sorte, p_duree, p_poids, p_type, v_chemin);
  return jsonb_build_object('id', v_id, 'chemin', v_chemin);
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
    -- Une peluche pour tous ; les suivantes font partie du Club.
    if exists (select 1 from public.peluches where famille_id = v_famille) and not beya.est_membre(v_famille) then
      raise exception 'club' using errcode = 'BB001';
    end if;
    insert into public.peluches (id, famille_id, nom, secret_empreinte) values (p_id, v_famille, v_nom, beya.empreinte(v_secret));
  end if;
  return jsonb_build_object('id', p_id, 'secret', v_secret);
end $$;
