-- BeyaBear's : messages vidéo et vocaux entre un proche et l'enfant.
-- Les fichiers sont dans un stockage privé ; personne n'y accède sans une adresse signée, délivrée par la
-- fonction « messages » après vérification de l'accès. Les fiches ne sont atteintes que par les fonctions ci-dessous.

create extension if not exists pg_cron;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('messages', 'messages', false, 8388608, array['video/mp4', 'video/webm', 'audio/mp4', 'audio/webm'])
on conflict (id) do nothing;

create table public.messages (
  id uuid primary key default gen_random_uuid(),
  famille_id uuid not null references public.familles (id) on delete cascade,
  -- Le proche concerné : l'expéditeur (vers_enfant) ou le destinataire (vers_proche).
  proche_id uuid not null references public.proches (id) on delete cascade,
  sens text not null check (sens in ('vers_enfant', 'vers_proche')),
  sorte text not null check (sorte in ('video', 'voix')),
  duree_s integer not null check (duree_s between 1 and 60),
  poids integer not null,
  type text not null,
  chemin text not null unique,
  pret boolean not null default false,
  cree_le timestamptz not null default now(),
  lu_le timestamptz
);
create index messages_famille on public.messages (famille_id, cree_le);
create index messages_proche on public.messages (proche_id);
alter table public.messages enable row level security;
revoke all on public.messages from public, anon, authenticated;

-- Fichiers à effacer du stockage : alimentée à chaque suppression de fiche, vidée par la fonction « messages ».
create table beya.fichiers_a_effacer (chemin text primary key, le timestamptz not null default now());
create function beya.noter_fichier_a_effacer() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into beya.fichiers_a_effacer (chemin) values (old.chemin) on conflict do nothing;
  return old;
end $$;
create trigger messages_fichier after delete on public.messages
  for each row execute function beya.noter_fichier_a_effacer();

-- Qui appelle ? Un proche (jeton), une peluche (secret) ou un parent (session, ou identifiant transmis par le serveur).
create type beya.acces as (role text, famille uuid, proche uuid);
create function beya.qui(p_jeton text, p_peluche uuid, p_secret text, p_parent uuid default null) returns beya.acces
language plpgsql stable security definer set search_path = '' as $$
declare v_parent uuid; v_famille uuid; v_proche public.proches;
begin
  if p_jeton is not null then
    v_proche := beya.proche(p_jeton);
    return row('proche', v_proche.famille_id, v_proche.id)::beya.acces;
  elsif p_peluche is not null then
    return row('peluche', (beya.peluche(p_peluche, p_secret)).famille_id, null)::beya.acces;
  end if;
  v_parent := coalesce(p_parent, (select auth.uid()));
  select id into v_famille from public.familles where parent = v_parent;
  if v_parent is null or v_famille is null then
    raise exception 'acces_inconnu' using errcode = 'P0002';
  end if;
  return row('parent', v_famille, null)::beya.acces;
end $$;

-- ---------- Envoyer ----------

create function public.message_preparer(p_sorte text, p_duree integer, p_poids integer, p_type text, p_proche uuid default null,
  p_jeton text default null, p_peluche uuid default null, p_secret text default null, p_parent uuid default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare q beya.acces := beya.qui(p_jeton, p_peluche, p_secret, p_parent);
  v_proche uuid; v_sens text; v_id uuid := gen_random_uuid(); v_chemin text; v_ancien uuid;
begin
  if q.role = 'parent' then
    raise exception 'envoi_reserve' using errcode = '42501';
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

-- Le fichier est déposé : le message devient visible et le destinataire est prévenu.
create function public.message_confirmer(p_id uuid, p_jeton text default null, p_peluche uuid default null, p_secret text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare q beya.acces := beya.qui(p_jeton, p_peluche, p_secret); m public.messages; v_poids bigint; v_canal text;
begin
  select * into m from public.messages where id = p_id and famille_id = q.famille and not pret
    and ((q.role = 'proche' and sens = 'vers_enfant' and proche_id = q.proche) or (q.role = 'peluche' and sens = 'vers_proche'));
  if not found then raise exception 'message_introuvable' using errcode = 'P0002'; end if;
  select (metadata ->> 'size')::bigint into v_poids from storage.objects where bucket_id = 'messages' and name = m.chemin;
  if not found then raise exception 'fichier_absent' using errcode = 'P0002'; end if;
  update public.messages set pret = true, poids = coalesce(v_poids, poids) where id = p_id;
  if m.sens = 'vers_enfant' then
    select canal into v_canal from public.familles where id = m.famille_id;
  else
    select beya.canal_proche(jeton_empreinte) into v_canal from public.proches where id = m.proche_id;
  end if;
  perform realtime.send(jsonb_build_object('id', p_id), 'message', v_canal, false);
end $$;

-- ---------- Lister, lire, supprimer ----------

create function public.messages_liste(p_jeton text default null, p_peluche uuid default null, p_secret text default null) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare q beya.acces := beya.qui(p_jeton, p_peluche, p_secret);
begin
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', m.id, 'sens', m.sens, 'sorte', m.sorte, 'duree_s', m.duree_s, 'cree_le', m.cree_le, 'lu', m.lu_le is not null,
      'a_moi', (q.role = 'peluche' and m.sens = 'vers_enfant') or (q.role = 'proche' and m.sens = 'vers_proche'),
      'proche', jsonb_build_object('id', p.id, 'prenom', p.prenom)) order by m.cree_le desc, m.id)
    from public.messages m join public.proches p on p.id = m.proche_id
    where m.famille_id = q.famille and m.pret and (q.role <> 'proche' or m.proche_id = q.proche)), '[]'::jsonb);
end $$;

create function public.message_lire(p_id uuid, p_jeton text default null, p_peluche uuid default null, p_secret text default null, p_parent uuid default null) returns text
language plpgsql security definer set search_path = '' as $$
declare q beya.acces := beya.qui(p_jeton, p_peluche, p_secret, p_parent); m public.messages;
begin
  select * into m from public.messages where id = p_id and famille_id = q.famille and pret and (q.role <> 'proche' or proche_id = q.proche);
  if not found then raise exception 'message_introuvable' using errcode = 'P0002'; end if;
  -- Seul le destinataire le fait passer à « regardé » ; le parent regarde sans laisser de trace.
  if m.lu_le is null and ((q.role = 'peluche' and m.sens = 'vers_enfant') or (q.role = 'proche' and m.sens = 'vers_proche')) then
    update public.messages set lu_le = now() where id = p_id;
  end if;
  return m.chemin;
end $$;

create function public.message_supprimer(p_id uuid, p_jeton text default null, p_peluche uuid default null, p_secret text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare q beya.acces := beya.qui(p_jeton, p_peluche, p_secret);
begin
  delete from public.messages where id = p_id and famille_id = q.famille
    and (q.role = 'parent' or (q.role = 'proche' and sens = 'vers_enfant' and proche_id = q.proche) or (q.role = 'peluche' and sens = 'vers_proche'));
  if not found then raise exception 'message_introuvable' using errcode = 'P0002'; end if;
end $$;

-- ---------- Ménage des fichiers ----------

create function public.fichiers_a_effacer() returns text[]
language sql stable security definer set search_path = '' as $$
  select coalesce(array(select chemin from beya.fichiers_a_effacer order by le limit 50), '{}');
$$;
create function public.fichiers_effaces(p_chemins text[]) returns void
language sql security definer set search_path = '' as $$
  delete from beya.fichiers_a_effacer where chemin = any (p_chemins);
$$;

-- Chaque nuit : les messages de plus de 30 jours et les envois jamais terminés.
create function beya.menage_messages() returns void
language sql security definer set search_path = '' as $$
  delete from public.messages where cree_le < now() - interval '30 days' or (not pret and cree_le < now() - interval '1 hour');
$$;
select cron.schedule('beya-menage-messages', '17 3 * * *', 'select beya.menage_messages()');

revoke all on all functions in schema beya from public, anon, authenticated;
revoke all on function public.message_preparer(text, integer, integer, text, uuid, text, uuid, text, uuid), public.message_lire(uuid, text, uuid, text, uuid),
  public.fichiers_a_effacer(), public.fichiers_effaces(text[]), public.message_confirmer(uuid, text, uuid, text),
  public.messages_liste(text, uuid, text), public.message_supprimer(uuid, text, uuid, text) from public, anon, authenticated;
grant execute on function public.message_preparer(text, integer, integer, text, uuid, text, uuid, text, uuid), public.message_lire(uuid, text, uuid, text, uuid),
  public.fichiers_a_effacer(), public.fichiers_effaces(text[]) to service_role;
grant execute on function public.message_confirmer(uuid, text, uuid, text), public.messages_liste(text, uuid, text),
  public.message_supprimer(uuid, text, uuid, text) to anon, authenticated;
