-- BeyaBear's : familles, peluches, proches et appels en cours.
-- Personne n'écrit directement dans ces tables : tout passe par les fonctions ci-dessous,
-- qui vérifient qui appelle. Les secrets (lien d'un proche, accès d'une peluche) ne sont gardés qu'en empreinte.

create schema if not exists beya;
revoke all on schema beya from public, anon, authenticated;

create table public.familles (
  id uuid primary key default gen_random_uuid(),
  parent uuid not null unique references auth.users (id) on delete cascade,
  prenom_parent text not null default '',
  prenom_enfant text not null default '',
  canal text not null default 'beya-' || encode(extensions.gen_random_bytes(32), 'hex'),
  sonnerie jsonb,
  cree_le timestamptz not null default now()
);
create table public.peluches (
  id uuid primary key,
  famille_id uuid not null references public.familles (id) on delete cascade,
  nom text not null default '',
  secret_empreinte text not null,
  cree_le timestamptz not null default now()
);
create table public.proches (
  id uuid primary key default gen_random_uuid(),
  famille_id uuid not null references public.familles (id) on delete cascade,
  prenom text not null,
  jeton_empreinte text not null unique,
  sonnerie jsonb,
  cree_le timestamptz not null default now()
);
create table public.appels (
  id uuid primary key,
  famille_id uuid not null references public.familles (id) on delete cascade,
  cree_le timestamptz not null default now()
);
create index peluches_famille on public.peluches (famille_id);
create index proches_famille on public.proches (famille_id);
create index appels_famille on public.appels (famille_id);

alter table public.familles enable row level security;
alter table public.peluches enable row level security;
alter table public.proches enable row level security;
alter table public.appels enable row level security;

revoke all on public.familles, public.peluches, public.proches, public.appels from public, anon, authenticated;
-- Le parent peut relire sa famille, jamais les empreintes ni le canal.
grant select (id, prenom_parent, prenom_enfant, cree_le) on public.familles to authenticated;
grant select (id, famille_id, nom, cree_le) on public.peluches to authenticated;
grant select (id, famille_id, prenom, cree_le) on public.proches to authenticated;
create policy famille_du_parent on public.familles for select to authenticated using (parent = (select auth.uid()));
create policy peluches_du_parent on public.peluches for select to authenticated
  using (famille_id in (select id from public.familles where parent = (select auth.uid())));
create policy proches_du_parent on public.proches for select to authenticated
  using (famille_id in (select id from public.familles where parent = (select auth.uid())));

-- ---------- Outils internes ----------

create function beya.empreinte(p_secret text) returns text
language sql immutable set search_path = '' as $$
  select encode(sha256(convert_to(coalesce(p_secret, ''), 'utf8')), 'hex');
$$;
create function beya.secret() returns text
language sql volatile set search_path = '' as $$
  select encode(extensions.gen_random_bytes(32), 'hex');
$$;
create function beya.prenom(p_prenom text) returns text
language plpgsql immutable set search_path = '' as $$
declare v text := btrim(coalesce(p_prenom, ''));
begin
  if char_length(v) < 1 or char_length(v) > 30 then
    raise exception 'prenom_invalide' using errcode = '22023';
  end if;
  return v;
end $$;
-- La famille du parent connecté, ou une erreur.
create function beya.ma_famille_id() returns uuid
language plpgsql stable security definer set search_path = '' as $$
declare v uuid;
begin
  if (select auth.uid()) is null then
    raise exception 'non_connecte' using errcode = '28000';
  end if;
  select id into v from public.familles where parent = (select auth.uid());
  if v is null then
    raise exception 'famille_introuvable' using errcode = 'P0002';
  end if;
  return v;
end $$;

-- ---------- Fonctions du parent ----------

create function public.ma_famille(p_prenom_parent text default null, p_prenom_enfant text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_id uuid; v_parent text := left(btrim(coalesce(p_prenom_parent, '')), 30); v_enfant text := left(btrim(coalesce(p_prenom_enfant, '')), 30);
begin
  if (select auth.uid()) is null then
    raise exception 'non_connecte' using errcode = '28000';
  end if;
  insert into public.familles (parent, prenom_parent, prenom_enfant) values ((select auth.uid()), v_parent, v_enfant)
  on conflict (parent) do update set
    prenom_parent = case when v_parent = '' then public.familles.prenom_parent else v_parent end,
    prenom_enfant = case when v_enfant = '' then public.familles.prenom_enfant else v_enfant end
  returning id into v_id;
  return (
    select jsonb_build_object(
      'id', f.id, 'prenom_parent', f.prenom_parent, 'prenom_enfant', f.prenom_enfant,
      'proches', coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'prenom', p.prenom) order by p.cree_le, p.id) from public.proches p where p.famille_id = f.id), '[]'::jsonb),
      'peluches', coalesce((select jsonb_agg(jsonb_build_object('id', q.id, 'nom', q.nom) order by q.cree_le, q.id) from public.peluches q where q.famille_id = f.id), '[]'::jsonb))
    from public.familles f where f.id = v_id);
end $$;

create function public.ajouter_proche(p_prenom text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_famille uuid := beya.ma_famille_id(); v_prenom text := beya.prenom(p_prenom); v_jeton text := beya.secret(); v_id uuid;
begin
  if (select count(*) from public.proches where famille_id = v_famille) >= 20 then
    raise exception 'trop_de_proches' using errcode = '54000';
  end if;
  insert into public.proches (famille_id, prenom, jeton_empreinte) values (v_famille, v_prenom, beya.empreinte(v_jeton)) returning id into v_id;
  return jsonb_build_object('id', v_id, 'prenom', v_prenom, 'jeton', v_jeton);
end $$;

create function public.renommer_proche(p_id uuid, p_prenom text) returns void
language plpgsql security definer set search_path = '' as $$
declare v_famille uuid := beya.ma_famille_id(); v_prenom text := beya.prenom(p_prenom);
begin
  update public.proches set prenom = v_prenom where id = p_id and famille_id = v_famille;
  if not found then raise exception 'proche_introuvable' using errcode = 'P0002'; end if;
end $$;

create function public.retirer_proche(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v_famille uuid := beya.ma_famille_id();
begin
  delete from public.proches where id = p_id and famille_id = v_famille;
  if not found then raise exception 'proche_introuvable' using errcode = 'P0002'; end if;
end $$;

create function public.nouveau_lien(p_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_famille uuid := beya.ma_famille_id(); v_jeton text := beya.secret(); v_prenom text;
begin
  update public.proches set jeton_empreinte = beya.empreinte(v_jeton), sonnerie = null where id = p_id and famille_id = v_famille returning prenom into v_prenom;
  if not found then raise exception 'proche_introuvable' using errcode = 'P0002'; end if;
  return jsonb_build_object('id', p_id, 'prenom', v_prenom, 'jeton', v_jeton);
end $$;

create function public.designer_peluche(p_id uuid, p_nom text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_famille uuid := beya.ma_famille_id(); v_nom text := beya.prenom(p_nom); v_secret text := beya.secret(); v_autre uuid;
begin
  if p_id is null then raise exception 'peluche_invalide' using errcode = '22023'; end if;
  select famille_id into v_autre from public.peluches where id = p_id;
  if found and v_autre <> v_famille then
    raise exception 'peluche_introuvable' using errcode = 'P0002';
  elsif found then
    update public.peluches set nom = v_nom, secret_empreinte = beya.empreinte(v_secret) where id = p_id;
  else
    if (select count(*) from public.peluches where famille_id = v_famille) >= 5 then
      raise exception 'trop_de_peluches' using errcode = '54000';
    end if;
    insert into public.peluches (id, famille_id, nom, secret_empreinte) values (p_id, v_famille, v_nom, beya.empreinte(v_secret));
  end if;
  return jsonb_build_object('id', p_id, 'secret', v_secret);
end $$;

create function public.retirer_peluche(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v_famille uuid := beya.ma_famille_id();
begin
  delete from public.peluches where id = p_id and famille_id = v_famille;
  if not found then raise exception 'peluche_introuvable' using errcode = 'P0002'; end if;
end $$;

-- Efface le compte du parent connecté ; la famille, les proches et les peluches partent avec lui.
create function public.supprimer_mon_compte() returns void
language plpgsql security definer set search_path = '' as $$
begin
  if (select auth.uid()) is null then
    raise exception 'non_connecte' using errcode = '28000';
  end if;
  delete from auth.users where id = (select auth.uid());
end $$;

revoke all on all functions in schema beya from public, anon, authenticated;
revoke all on function public.ma_famille(text, text), public.ajouter_proche(text), public.renommer_proche(uuid, text), public.retirer_proche(uuid),
  public.nouveau_lien(uuid), public.designer_peluche(uuid, text), public.retirer_peluche(uuid), public.supprimer_mon_compte() from public, anon;
grant execute on function public.ma_famille(text, text), public.ajouter_proche(text), public.renommer_proche(uuid, text), public.retirer_proche(uuid),
  public.nouveau_lien(uuid), public.designer_peluche(uuid, text), public.retirer_peluche(uuid), public.supprimer_mon_compte() to authenticated;
