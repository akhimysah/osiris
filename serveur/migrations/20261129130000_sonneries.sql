-- BeyaBear's : accès des peluches et des proches (sans compte), sonneries et appels en cours.
-- Une peluche présente son identifiant et son secret ; un proche présente le jeton de son lien.
-- Faire sonner passe toujours par ici : la base vérifie l'appelant, puis publie elle-même sur le canal
-- du destinataire. Un proche ne connaît donc jamais le canal de la famille.

-- ---------- Outils internes ----------

create function beya.canal_proche(p_empreinte text) returns text
language sql immutable set search_path = '' as $$
  select 'beya-' || beya.empreinte('canal:' || p_empreinte);
$$;
create function beya.canal_appel(p_appel uuid) returns text
language sql immutable set search_path = '' as $$
  select 'beya-appel-' || p_appel::text;
$$;
-- Une sonnerie compte pendant 45 secondes.
create function beya.sonnerie_en_cours(p_sonnerie jsonb) returns jsonb
language sql stable set search_path = '' as $$
  select case when p_sonnerie is not null and (p_sonnerie ->> 'le')::timestamptz > now() - interval '45 seconds' then p_sonnerie end;
$$;
-- Refuse une seconde sonnerie vers la même cible à moins de 3 secondes de la précédente.
create function beya.pas_trop_vite(p_sonnerie jsonb) returns void
language plpgsql stable set search_path = '' as $$
begin
  if p_sonnerie is not null and (p_sonnerie ->> 'le')::timestamptz > now() - interval '3 seconds' then
    raise exception 'trop_vite' using errcode = '57014';
  end if;
end $$;
create function beya.peluche(p_id uuid, p_secret text) returns public.peluches
language plpgsql stable security definer set search_path = '' as $$
declare v public.peluches;
begin
  select * into v from public.peluches where id = p_id and secret_empreinte = beya.empreinte(p_secret);
  if not found or p_secret is null then
    raise exception 'peluche_introuvable' using errcode = 'P0002';
  end if;
  return v;
end $$;
create function beya.proche(p_jeton text) returns public.proches
language plpgsql stable security definer set search_path = '' as $$
declare v public.proches;
begin
  select * into v from public.proches where jeton_empreinte = beya.empreinte(p_jeton);
  if not found or p_jeton is null then
    raise exception 'proche_introuvable' using errcode = 'P0002';
  end if;
  return v;
end $$;
create function beya.noter_appel(p_appel uuid, p_famille uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if p_appel is null then raise exception 'appel_invalide' using errcode = '22023'; end if;
  delete from public.appels where cree_le < now() - interval '6 hours';
  insert into public.appels (id, famille_id) values (p_appel, p_famille) on conflict (id) do nothing;
end $$;

-- ---------- État ----------

create function public.peluche_etat(p_id uuid, p_secret text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v public.peluches := beya.peluche(p_id, p_secret);
begin
  return (
    select jsonb_build_object(
      'id', v.id, 'nom', v.nom, 'enfant', f.prenom_enfant, 'canal', f.canal,
      'proches', coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'prenom', p.prenom) order by p.cree_le, p.id) from public.proches p where p.famille_id = f.id), '[]'::jsonb),
      'sonnerie', beya.sonnerie_en_cours(f.sonnerie))
    from public.familles f where f.id = v.famille_id);
end $$;

create function public.proche_etat(p_jeton text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v public.proches := beya.proche(p_jeton);
begin
  return (
    select jsonb_build_object('id', v.id, 'prenom', v.prenom, 'enfant', f.prenom_enfant, 'sonnerie', beya.sonnerie_en_cours(v.sonnerie))
    from public.familles f where f.id = v.famille_id);
end $$;

-- ---------- Sonner ----------

create function public.peluche_sonner(p_id uuid, p_secret text, p_proche uuid, p_appel uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v public.peluches := beya.peluche(p_id, p_secret); v_proche public.proches;
begin
  select * into v_proche from public.proches where id = p_proche and famille_id = v.famille_id for update;
  if not found then raise exception 'proche_introuvable' using errcode = 'P0002'; end if;
  perform beya.pas_trop_vite(v_proche.sonnerie);
  perform beya.noter_appel(p_appel, v.famille_id);
  update public.proches set sonnerie = jsonb_build_object('appel', p_appel, 'le', now()) where id = p_proche;
  perform realtime.send(jsonb_build_object('appel', p_appel, 'nom', 'BeyaBear’s'), 'sonne', beya.canal_proche(v_proche.jeton_empreinte), false);
end $$;

create function public.proche_sonner(p_jeton text, p_appel uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v public.proches := beya.proche(p_jeton); v_famille public.familles;
begin
  select * into v_famille from public.familles where id = v.famille_id for update;
  perform beya.pas_trop_vite(v_famille.sonnerie);
  perform beya.noter_appel(p_appel, v.famille_id);
  update public.familles set sonnerie = jsonb_build_object('appel', p_appel, 'proche', v.id, 'nom', v.prenom, 'le', now()) where id = v.famille_id;
  perform realtime.send(jsonb_build_object('appel', p_appel, 'proche', v.id, 'nom', v.prenom), 'sonne', v_famille.canal, false);
end $$;

-- ---------- Répondre ou refuser ----------

create function public.peluche_repondre(p_id uuid, p_secret text, p_appel uuid, p_accepte boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare v public.peluches := beya.peluche(p_id, p_secret); v_canal text;
begin
  update public.familles set sonnerie = null where id = v.famille_id and sonnerie ->> 'appel' = p_appel::text returning canal into v_canal;
  if not found then return; end if;
  perform realtime.send(jsonb_build_object('appel', p_appel), case when p_accepte then 'pris' else 'refuse' end, beya.canal_appel(p_appel), false);
  -- Les autres peluches de la famille cessent de sonner.
  perform realtime.send(jsonb_build_object('appel', p_appel), 'pris', v_canal, false);
  if not p_accepte then delete from public.appels where id = p_appel; end if;
end $$;

create function public.proche_repondre(p_jeton text, p_appel uuid, p_accepte boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare v public.proches := beya.proche(p_jeton);
begin
  update public.proches set sonnerie = null where id = v.id and sonnerie ->> 'appel' = p_appel::text;
  if not found then return; end if;
  perform realtime.send(jsonb_build_object('appel', p_appel), case when p_accepte then 'pris' else 'refuse' end, beya.canal_appel(p_appel), false);
  if not p_accepte then delete from public.appels where id = p_appel; end if;
end $$;

-- ---------- Renoncer (l'appelant raccroche avant la réponse) ----------

create function public.peluche_annuler(p_id uuid, p_secret text, p_proche uuid, p_appel uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v public.peluches := beya.peluche(p_id, p_secret); v_empreinte text;
begin
  update public.proches set sonnerie = null where id = p_proche and famille_id = v.famille_id and sonnerie ->> 'appel' = p_appel::text returning jeton_empreinte into v_empreinte;
  if not found then return; end if;
  perform realtime.send(jsonb_build_object('appel', p_appel), 'annule', beya.canal_proche(v_empreinte), false);
  delete from public.appels where id = p_appel;
end $$;

create function public.proche_annuler(p_jeton text, p_appel uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v public.proches := beya.proche(p_jeton); v_canal text;
begin
  update public.familles set sonnerie = null where id = v.famille_id and sonnerie ->> 'appel' = p_appel::text returning canal into v_canal;
  if not found then return; end if;
  perform realtime.send(jsonb_build_object('appel', p_appel), 'annule', v_canal, false);
  delete from public.appels where id = p_appel;
end $$;

-- ---------- Appel par lien ponctuel ----------

create function public.ouvrir_appel(p_appel uuid, p_peluche uuid default null, p_secret text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare v_famille uuid;
begin
  if p_peluche is not null then
    v_famille := (beya.peluche(p_peluche, p_secret)).famille_id;
  else
    v_famille := beya.ma_famille_id();
  end if;
  perform beya.noter_appel(p_appel, v_famille);
end $$;

create function public.fermer_appel(p_appel uuid) returns void
language sql security definer set search_path = '' as $$
  delete from public.appels where id = p_appel or cree_le < now() - interval '6 hours';
$$;

-- Le relais vidéo n'est ouvert qu'à un appel en cours, un proche ou une peluche. Réservé au serveur.
create function public.acces_relais(p_appel uuid default null, p_jeton text default null, p_peluche uuid default null, p_secret text default null) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.appels where id = p_appel)
      or exists (select 1 from public.proches where p_jeton is not null and jeton_empreinte = beya.empreinte(p_jeton))
      or exists (select 1 from public.peluches where p_secret is not null and id = p_peluche and secret_empreinte = beya.empreinte(p_secret));
$$;

revoke all on all functions in schema beya from public, anon, authenticated;
revoke all on function public.peluche_etat(uuid, text), public.proche_etat(text), public.peluche_sonner(uuid, text, uuid, uuid), public.proche_sonner(text, uuid),
  public.peluche_repondre(uuid, text, uuid, boolean), public.proche_repondre(text, uuid, boolean), public.peluche_annuler(uuid, text, uuid, uuid),
  public.proche_annuler(text, uuid), public.ouvrir_appel(uuid, uuid, text), public.fermer_appel(uuid), public.acces_relais(uuid, text, uuid, text) from public, anon, authenticated;
grant execute on function public.peluche_etat(uuid, text), public.proche_etat(text), public.peluche_sonner(uuid, text, uuid, uuid), public.proche_sonner(text, uuid),
  public.peluche_repondre(uuid, text, uuid, boolean), public.proche_repondre(text, uuid, boolean), public.peluche_annuler(uuid, text, uuid, uuid),
  public.proche_annuler(text, uuid), public.ouvrir_appel(uuid, uuid, text), public.fermer_appel(uuid) to anon, authenticated;
grant execute on function public.acces_relais(uuid, text, uuid, text) to service_role;
