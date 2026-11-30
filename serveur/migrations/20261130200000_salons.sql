-- BeyaBear's : appels de groupe (« Famille »). Un salon réunit jusqu'à quatre appareils d'un même cercle : la
-- peluche, l'organisateur, des membres. Le serveur tient la liste (qui sonne, qui est dedans) et prévient chacun ;
-- l'image et le son passent directement d'un appareil à l'autre. Réservé au Club. Un seul salon actif par cercle.

create table public.salons (
  id uuid primary key,
  famille_id uuid not null references public.familles (id) on delete cascade,
  cree_le timestamptz not null default now(),
  fin_le timestamptz
);
create index salons_famille on public.salons (famille_id, cree_le desc);
create table public.salon_membres (
  salon_id uuid not null references public.salons (id) on delete cascade,
  bout text not null check (bout in ('parent', 'proche', 'peluche')),
  proche_id uuid references public.proches (id) on delete cascade,
  -- « bout:identifiant du proche » : ce qui désigne un participant, côté serveur comme côté appareil.
  cle text not null,
  hote boolean not null default false,
  etat text not null default 'sonne' check (etat in ('sonne', 'dedans', 'refuse', 'parti')),
  -- Dernier signe de vie d'un participant qui est dedans.
  vu_le timestamptz,
  primary key (salon_id, cle),
  check ((bout = 'proche') = (proche_id is not null))
);
create index salon_membres_proche on public.salon_membres (proche_id);
alter table public.salons enable row level security;
alter table public.salon_membres enable row level security;
revoke all on public.salons, public.salon_membres from public, anon, authenticated;

create function beya.salon_cle(p_bout text, p_proche uuid) returns text
language sql immutable set search_path = '' as $$ select p_bout || ':' || coalesce(p_proche::text, ''); $$;

-- Un salon vit tant que quelqu'un y est (signe de vie de moins de 30 secondes), ou pendant sa première minute.
create function beya.salon_ranger(p_famille uuid) returns void
language sql security definer set search_path = '' as $$
  update public.salons s set fin_le = now()
  where s.famille_id = p_famille and s.fin_le is null and s.cree_le < now() - interval '60 seconds'
    and not exists (select 1 from public.salon_membres m where m.salon_id = s.id and m.etat = 'dedans' and m.vu_le > now() - interval '30 seconds');
$$;

-- Prévient chaque participant que le salon a changé. Ce n'est qu'un signal : l'application relit le serveur.
create function beya.salon_signaler(p_salon uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare m record; v_canal text; v_famille uuid := (select famille_id from public.salons where id = p_salon);
begin
  for m in select bout, proche_id from public.salon_membres where salon_id = p_salon loop
    v_canal := case m.bout
      when 'peluche' then (select canal from public.familles where id = v_famille)
      when 'parent' then (select canal_parent from public.familles where id = v_famille)
      else (select beya.canal_proche(jeton_empreinte) from public.proches where id = m.proche_id) end;
    if v_canal is not null then perform realtime.send('{}'::jsonb, 'groupe', v_canal, false); end if;
  end loop;
exception when others then
  raise warning 'beya : salon non signalé (%)', sqlerrm;
end $$;

-- Le salon actif du cercle tel que le voit l'un de ses participants.
create function beya.salon_json(p_salon uuid, p_cle text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id', s.id, 'moi', p_cle, 'sonne', s.cree_le > now() - interval '45 seconds',
    'membres', (select jsonb_agg(jsonb_build_object('cle', m.cle, 'bout', m.bout, 'hote', m.hote,
        'nom', beya.nom_auteur(s.famille_id, m.bout, m.proche_id),
        'etat', case when m.etat = 'dedans' and m.vu_le < now() - interval '30 seconds' then 'parti' else m.etat end)
      order by m.hote desc, m.cle) from public.salon_membres m where m.salon_id = s.id))
  from public.salons s where s.id = p_salon;
$$;

-- Les personnes du cercle que l'appelant peut inviter (entre membres : seulement si l'organisateur le permet).
create function public.salon_invitables(p_jeton text default null, p_peluche uuid default null, p_secret text default null) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare q beya.acces := beya.qui(p_jeton, p_peluche, p_secret); f public.familles;
begin
  select * into f from public.familles where id = q.famille;
  return jsonb_build_object('club', beya.est_membre(q.famille), 'personnes', (
    select coalesce(jsonb_agg(jsonb_build_object('cle', beya.salon_cle(x.bout, x.proche), 'nom', beya.nom_auteur(q.famille, x.bout, x.proche)) order by x.rang, x.le, x.proche), '[]'::jsonb)
    from (
      select 'peluche'::text as bout, null::uuid as proche, 0 as rang, null::timestamptz as le
        where q.role <> 'peluche' and exists (select 1 from public.peluches where famille_id = q.famille)
      union all
      select 'parent', null, 1, null where q.role <> 'parent'
      union all
      select 'proche', p.id, 2, p.cree_le from public.proches p
        where p.famille_id = q.famille and p.id is distinct from q.proche and (q.role <> 'proche' or f.appels_membres)
    ) x));
end $$;

-- Ouvrir un salon et faire sonner les invités (un à trois).
create function public.salon_ouvrir(p_id uuid, p_invites text[], p_jeton text default null, p_peluche uuid default null, p_secret text default null) returns jsonb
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
  if (select count(*) from public.salons where famille_id = q.famille and cree_le > now() - interval '24 hours') >= 40 then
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
  -- La notification d'appel habituelle, pour un téléphone dont la page est fermée.
  v_nom := beya.nom_auteur(q.famille, q.role, q.proche);
  for i, v_bout, v_proche in select cle, bout, proche_id from public.salon_membres where salon_id = p_id and not hote loop
    perform beya.notifier(case when v_bout = 'parent' then q.famille else v_proche end, case when v_bout = 'peluche' then q.famille end,
      jsonb_build_object('type', 'appel', 'de', v_nom, 'appel', p_id));
  end loop;
  return beya.salon_json(p_id, v_moi);
end $$;

-- Le salon en cours pour l'appelant, s'il en fait partie. Sert aussi de signe de vie pendant l'appel.
create function public.salon_etat(p_jeton text default null, p_peluche uuid default null, p_secret text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare q beya.acces := beya.qui(p_jeton, p_peluche, p_secret); v_moi text := beya.salon_cle(q.role, q.proche); v_salon uuid;
begin
  perform beya.salon_ranger(q.famille);
  select s.id into v_salon from public.salons s join public.salon_membres m on m.salon_id = s.id and m.cle = v_moi
    where s.famille_id = q.famille and s.fin_le is null order by s.cree_le desc limit 1;
  if v_salon is null then return null; end if;
  update public.salon_membres set vu_le = now() where salon_id = v_salon and cle = v_moi and etat = 'dedans';
  return beya.salon_json(v_salon, v_moi);
end $$;

-- Répondre (ou rejoindre plus tard un appel qui dure encore), ou refuser.
create function public.salon_repondre(p_id uuid, p_accepte boolean, p_jeton text default null, p_peluche uuid default null, p_secret text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare q beya.acces := beya.qui(p_jeton, p_peluche, p_secret); v_moi text := beya.salon_cle(q.role, q.proche);
begin
  perform beya.salon_ranger(q.famille);
  -- Une même personne ne répond que sur un appareil à la fois (deux peluches, deux téléphones du même compte).
  if coalesce(p_accepte, false) and exists (select 1 from public.salon_membres where salon_id = p_id and cle = v_moi and etat = 'dedans' and vu_le > now() - interval '10 seconds') then
    raise exception 'deja_dedans' using errcode = '55P03';
  end if;
  update public.salon_membres m set etat = case when coalesce(p_accepte, false) then 'dedans' else 'refuse' end,
      vu_le = case when coalesce(p_accepte, false) then now() else m.vu_le end
    where m.salon_id = p_id and m.cle = v_moi
      and exists (select 1 from public.salons s where s.id = p_id and s.famille_id = q.famille and s.fin_le is null);
  if not found then raise exception 'salon_introuvable' using errcode = 'P0002'; end if;
  perform beya.salon_signaler(p_id);
  return beya.salon_json(p_id, v_moi);
end $$;

-- Raccrocher. Le dernier parti ferme le salon.
create function public.salon_quitter(p_id uuid, p_jeton text default null, p_peluche uuid default null, p_secret text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare q beya.acces := beya.qui(p_jeton, p_peluche, p_secret); v_moi text := beya.salon_cle(q.role, q.proche);
begin
  update public.salon_membres m set etat = 'parti'
    where m.salon_id = p_id and m.cle = v_moi and exists (select 1 from public.salons s where s.id = p_id and s.famille_id = q.famille);
  if not found then return; end if;
  update public.salons s set fin_le = now() where s.id = p_id and s.fin_le is null
    and not exists (select 1 from public.salon_membres m where m.salon_id = p_id and m.etat = 'dedans' and m.vu_le > now() - interval '30 seconds');
  perform beya.salon_signaler(p_id);
end $$;

-- Le ménage de chaque nuit : les salons de plus de sept jours.
create function beya.menage_salons() returns void
language sql security definer set search_path = '' as $$
  delete from public.salons where cree_le < now() - interval '7 days';
$$;
select cron.schedule('beya-menage-salons', '47 3 * * *', 'select beya.menage_salons()');

revoke all on all functions in schema beya from public, anon, authenticated;
revoke all on function public.salon_invitables(text, uuid, text), public.salon_ouvrir(uuid, text[], text, uuid, text), public.salon_etat(text, uuid, text),
  public.salon_repondre(uuid, boolean, text, uuid, text), public.salon_quitter(uuid, text, uuid, text) from public, anon, authenticated;
grant execute on function public.salon_invitables(text, uuid, text), public.salon_ouvrir(uuid, text[], text, uuid, text), public.salon_etat(text, uuid, text),
  public.salon_repondre(uuid, boolean, text, uuid, text), public.salon_quitter(uuid, text, uuid, text) to anon, authenticated;
