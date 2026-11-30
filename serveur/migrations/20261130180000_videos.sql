-- BeyaBear's : Beya Vidéos. Deux rayons : « Ma famille » (vidéos ajoutées par l'organisateur pour son cercle) et
-- « BeyaBear's » (le catalogue, le même pour tous, tenu par le fondateur). L'enfant ne voit que ce qu'un adulte a
-- mis pour lui : aucune recherche ouverte. Les fichiers sont dans un stockage privé à part ; les fiches ne sont
-- atteintes que par les fonctions ci-dessous.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('videos', 'videos', false, 52428800, array['video/mp4', 'video/webm', 'video/quicktime', 'image/jpeg'])
on conflict (id) do nothing;

create table public.videos (
  id uuid primary key default gen_random_uuid(),
  -- Nul : une vidéo du catalogue BeyaBear's.
  famille_id uuid references public.familles (id) on delete cascade,
  titre text not null check (char_length(titre) between 1 and 60),
  sorte text not null check (sorte in ('longue', 'courte')),
  rayon text check (rayon in ('comptines', 'histoires', 'decouvertes')),
  duree_s integer not null check (duree_s between 1 and 900),
  -- Dans le stockage privé, ou « statique:… » pour un clip livré avec l'application.
  chemin text not null unique,
  vignette text,
  pret boolean not null default false,
  cree_le timestamptz not null default now(),
  check ((famille_id is null) = (rayon is not null)),
  check (sorte = 'longue' or duree_s <= 60)
);
create index videos_famille on public.videos (famille_id, cree_le desc);
alter table public.videos enable row level security;
revoke all on public.videos from public, anon, authenticated;

-- Une vidéo du catalogue que l'organisateur ne veut pas pour son enfant ; les préférées de l'enfant.
create table public.videos_masquees (
  famille_id uuid not null references public.familles (id) on delete cascade,
  video_id uuid not null references public.videos (id) on delete cascade,
  primary key (famille_id, video_id)
);
create table public.videos_coeurs (
  famille_id uuid not null references public.familles (id) on delete cascade,
  video_id uuid not null references public.videos (id) on delete cascade,
  primary key (famille_id, video_id)
);
create index videos_masquees_video on public.videos_masquees (video_id);
create index videos_coeurs_video on public.videos_coeurs (video_id);
alter table public.videos_masquees enable row level security;
alter table public.videos_coeurs enable row level security;
revoke all on public.videos_masquees, public.videos_coeurs from public, anon, authenticated;

-- Le temps de vidéo par jour sur la peluche (nul : pas de limite).
alter table public.familles add column videos_minutes smallint check (videos_minutes between 5 and 240);

-- Les comptes qui tiennent le catalogue. Désignés à la main, jamais par l'application.
create table beya.fondateurs (user_id uuid primary key references auth.users (id) on delete cascade);
alter table beya.fondateurs enable row level security;
revoke all on beya.fondateurs from public, anon, authenticated;
create function beya.est_fondateur(p_user uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select p_user is not null and exists (select 1 from beya.fondateurs where user_id = p_user);
$$;

-- Prévient les peluches du cercle que leurs vidéos ont changé. Ce n'est qu'un signal.
create function beya.videos_signaler(p_famille uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v_canal text := (select canal from public.familles where id = p_famille);
begin
  if v_canal is not null then perform realtime.send('{}'::jsonb, 'videos', v_canal, false); end if;
exception when others then
  raise warning 'beya : vidéos non signalées (%)', sqlerrm;
end $$;

-- ---------- Ajouter (réservé à la fonction « videos » du serveur, qui délivre ensuite les adresses de dépôt) ----------

create function public.video_preparer(p_titre text, p_duree integer, p_poids integer, p_type text, p_catalogue boolean, p_rayon text, p_parent uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare q beya.acces := beya.qui(null, null, null, p_parent); v_id uuid := gen_random_uuid(); v_titre text := btrim(coalesce(p_titre, ''));
  v_dossier text; v_catalogue boolean := coalesce(p_catalogue, false);
begin
  if char_length(v_titre) < 1 or char_length(v_titre) > 60 or p_duree is null or p_duree < 1 or p_duree > 900
     or p_poids is null or p_poids < 1 or p_poids > 52428800 or p_type is null or p_type not in ('video/mp4', 'video/webm', 'video/quicktime')
     or (v_catalogue and (p_rayon is null or p_rayon not in ('comptines', 'histoires', 'decouvertes'))) then
    raise exception 'video_invalide' using errcode = '22023';
  end if;
  delete from public.videos where not pret and cree_le < now() - interval '2 hours';
  if v_catalogue then
    if not beya.est_fondateur(p_parent) then raise exception 'reserve' using errcode = '42501'; end if;
  else
    -- Regarder est ouvert à tous ; ajouter des vidéos de famille fait partie du Club. Quarante vidéos par cercle.
    if not beya.est_membre(q.famille) then raise exception 'club' using errcode = 'BB001'; end if;
    perform 1 from public.familles where id = q.famille for update;
    if (select count(*) from public.videos where famille_id = q.famille) >= 40 then
      raise exception 'trop_de_videos' using errcode = '57014';
    end if;
  end if;
  if (select coalesce(sum((metadata ->> 'size')::bigint), 0) from storage.objects where bucket_id = 'videos') >= 900 * 1024 * 1024 then
    raise warning 'beya : stockage des vidéos presque plein';
    raise exception 'stockage_plein' using errcode = '54000';
  end if;
  v_dossier := case when v_catalogue then 'catalogue' else q.famille::text end || '/' || v_id::text;
  insert into public.videos (id, famille_id, titre, sorte, rayon, duree_s, chemin, vignette)
  values (v_id, case when v_catalogue then null else q.famille end, v_titre, case when p_duree <= 60 then 'courte' else 'longue' end,
    case when v_catalogue then p_rayon end, p_duree,
    v_dossier || case p_type when 'video/mp4' then '.mp4' when 'video/webm' then '.webm' else '.mov' end, v_dossier || '.jpg');
  return jsonb_build_object('id', v_id, 'chemin', (select chemin from public.videos where id = v_id), 'vignette', v_dossier || '.jpg');
end $$;

-- Le fichier est déposé : la vidéo devient visible.
create function public.video_confirmer(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare q beya.acces := beya.qui(null, null, null); v public.videos; v_poids bigint; v_type text;
begin
  select * into v from public.videos where id = p_id and not pret
    and (famille_id = q.famille or (famille_id is null and beya.est_fondateur((select auth.uid()))));
  if not found then raise exception 'video_introuvable' using errcode = 'P0002'; end if;
  select (metadata ->> 'size')::bigint, metadata ->> 'mimetype' into v_poids, v_type from storage.objects where bucket_id = 'videos' and name = v.chemin;
  if not found then raise exception 'fichier_absent' using errcode = 'P0002'; end if;
  if coalesce(v_type, '') not in ('video/mp4', 'video/webm', 'video/quicktime') or coalesce(v_poids, 0) > 52428800 then
    raise exception 'video_invalide' using errcode = '22023';
  end if;
  update public.videos set pret = true, cree_le = now(),
    vignette = case when exists (select 1 from storage.objects where bucket_id = 'videos' and name = v.vignette and metadata ->> 'mimetype' = 'image/jpeg') then v.vignette end
  where id = p_id;
  if v.famille_id is not null then perform beya.videos_signaler(v.famille_id); end if;
end $$;

-- Retirer : l'organisateur pour son cercle, le fondateur pour le catalogue. Rend les fichiers à effacer du stockage.
create function public.video_retirer(p_id uuid, p_parent uuid) returns text[]
language plpgsql security definer set search_path = '' as $$
declare q beya.acces := beya.qui(null, null, null, p_parent); v public.videos;
begin
  delete from public.videos where id = p_id and (famille_id = q.famille or (famille_id is null and beya.est_fondateur(p_parent))) returning * into v;
  if not found then raise exception 'video_introuvable' using errcode = 'P0002'; end if;
  if v.famille_id is not null then perform beya.videos_signaler(v.famille_id); end if;
  return array(select x from unnest(array[v.chemin, v.vignette]) x where x is not null and x not like 'statique:%');
end $$;

-- ---------- Lire (réservé à la fonction « videos », qui remplace chaque chemin par une adresse signée) ----------

create function beya.videos_json(p_famille uuid, p_tout boolean) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', v.id, 'titre', v.titre, 'sorte', v.sorte, 'rayon', v.rayon, 'duree_s', v.duree_s,
      'chemin', v.chemin, 'vignette', v.vignette, 'famille', v.famille_id is not null, 'masquee', m.video_id is not null, 'coeur', c.video_id is not null)
    order by v.famille_id is null, v.cree_le desc, v.id), '[]'::jsonb)
  from public.videos v
    left join public.videos_masquees m on m.video_id = v.id and m.famille_id = p_famille
    left join public.videos_coeurs c on c.video_id = v.id and c.famille_id = p_famille
  where v.pret and (v.famille_id is null or v.famille_id = p_famille) and (p_tout or m.video_id is null);
$$;

-- Les vidéos du cercle de l'appelant et le catalogue. L'organisateur voit aussi ce qu'il a masqué.
create function public.videos_liste(p_jeton text default null, p_peluche uuid default null, p_secret text default null, p_parent uuid default null) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare q beya.acces := beya.qui(p_jeton, p_peluche, p_secret, p_parent);
begin
  return jsonb_build_object('role', q.role, 'club', beya.est_membre(q.famille), 'minutes', (select videos_minutes from public.familles where id = q.famille),
    'fondateur', q.role = 'parent' and beya.est_fondateur(p_parent), 'videos', beya.videos_json(q.famille, q.role = 'parent'));
end $$;

-- Sans compte : le catalogue seul.
create function public.videos_catalogue() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('role', 'visiteur', 'club', false, 'minutes', null, 'fondateur', false, 'videos', beya.videos_json(null, false));
$$;

-- ---------- Les gestes de l'organisateur et de l'enfant ----------

-- Masquer une vidéo du catalogue pour son enfant, ou la lui rendre.
create function public.video_masquer(p_id uuid, p_masquer boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare q beya.acces := beya.qui(null, null, null);
begin
  perform 1 from public.videos where id = p_id and famille_id is null and pret;
  if not found then raise exception 'video_introuvable' using errcode = 'P0002'; end if;
  if coalesce(p_masquer, true) then
    insert into public.videos_masquees (famille_id, video_id) values (q.famille, p_id) on conflict do nothing;
    delete from public.videos_coeurs where famille_id = q.famille and video_id = p_id;
  else
    delete from public.videos_masquees where famille_id = q.famille and video_id = p_id;
  end if;
  perform beya.videos_signaler(q.famille);
end $$;

-- Le cœur : une vidéo que l'enfant veut retrouver.
create function public.video_coeur(p_id uuid, p_oui boolean, p_jeton text default null, p_peluche uuid default null, p_secret text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare q beya.acces := beya.qui(p_jeton, p_peluche, p_secret);
begin
  perform 1 from public.videos v where v.id = p_id and v.pret and (v.famille_id = q.famille
    or (v.famille_id is null and not exists (select 1 from public.videos_masquees m where m.video_id = v.id and m.famille_id = q.famille)));
  if not found then raise exception 'video_introuvable' using errcode = 'P0002'; end if;
  if coalesce(p_oui, true) then
    insert into public.videos_coeurs (famille_id, video_id) values (q.famille, p_id) on conflict do nothing;
  else
    delete from public.videos_coeurs where famille_id = q.famille and video_id = p_id;
  end if;
end $$;

create function public.videos_regler(p_minutes integer default null) returns void
language plpgsql security definer set search_path = '' as $$
declare q beya.acces := beya.qui(null, null, null);
begin
  if p_minutes is not null and (p_minutes < 5 or p_minutes > 240) then raise exception 'reglage_invalide' using errcode = '22023'; end if;
  update public.familles set videos_minutes = p_minutes where id = q.famille;
  perform beya.videos_signaler(q.famille);
end $$;

-- Les fichiers restés sans fiche (envoi abandonné, cercle supprimé) : la fonction « videos » les efface.
create function public.videos_orphelins() returns text[]
language sql stable security definer set search_path = '' as $$
  select coalesce(array(
    select o.name from storage.objects o
    where o.bucket_id = 'videos' and o.created_at < now() - interval '3 hours'
      and not exists (select 1 from public.videos v where v.chemin = o.name or v.vignette = o.name)
    limit 100), '{}');
$$;

-- ---------- Le catalogue de départ : les sept clips livrés avec l'application ----------

insert into public.videos (famille_id, titre, sorte, rayon, duree_s, chemin, vignette, pret) values
  (null, 'Les oursons s’envolent', 'courte', 'decouvertes', 15, 'statique:clips/ballon.mp4', 'statique:clips/ballon.jpg', true),
  (null, 'BeyaBear’s dans le ciel', 'courte', 'decouvertes', 15, 'statique:clips/ciel.mp4', 'statique:clips/ciel.jpg', true),
  (null, 'Le tour du monde', 'courte', 'decouvertes', 15, 'statique:clips/internet.mp4', 'statique:clips/internet.jpg', true),
  (null, 'La carte au trésor', 'courte', 'decouvertes', 15, 'statique:clips/localisation.mp4', 'statique:clips/localisation.jpg', true),
  (null, 'Un message pour toi', 'courte', 'decouvertes', 15, 'statique:clips/messages.mp4', 'statique:clips/messages.jpg', true),
  (null, 'Clic, la photo !', 'courte', 'decouvertes', 15, 'statique:clips/photo.mp4', 'statique:clips/photo.jpg', true),
  (null, 'Le livre des souvenirs', 'courte', 'decouvertes', 15, 'statique:clips/souvenirs.mp4', 'statique:clips/souvenirs.jpg', true);

revoke all on all functions in schema beya from public, anon, authenticated;
revoke all on function public.video_preparer(text, integer, integer, text, boolean, text, uuid), public.video_confirmer(uuid), public.video_retirer(uuid, uuid),
  public.videos_liste(text, uuid, text, uuid), public.videos_catalogue(), public.video_masquer(uuid, boolean), public.video_coeur(uuid, boolean, text, uuid, text),
  public.videos_regler(integer), public.videos_orphelins() from public, anon, authenticated;
grant execute on function public.video_preparer(text, integer, integer, text, boolean, text, uuid), public.video_retirer(uuid, uuid),
  public.videos_liste(text, uuid, text, uuid), public.videos_catalogue(), public.videos_orphelins() to service_role;
grant execute on function public.video_confirmer(uuid), public.video_masquer(uuid, boolean), public.videos_regler(integer) to authenticated;
grant execute on function public.video_coeur(uuid, boolean, text, uuid, text) to anon, authenticated;
