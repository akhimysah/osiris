-- BeyaBear's : Beya Vidéos, après relecture.
-- 1. Les vignettes ont leur propre stockage, limité à 300 Ko : la place d'une vignette ne peut plus recevoir une vidéo.
-- 2. Chaque cercle a un budget de place (300 Mo) qui compte aussi les envois en cours ; trois envois en cours au plus.
-- 3. Une vidéo dont l'envoi n'est pas terminé ne se retire pas à la main (son adresse de dépôt vit encore) : elle
--    expire seule au bout de deux heures.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('vignettes', 'vignettes', false, 307200, array['image/jpeg'])
on conflict (id) do nothing;
update storage.buckets set allowed_mime_types = array['video/mp4', 'video/webm', 'video/quicktime'] where id = 'videos';

-- Le poids annoncé à la préparation, puis le poids réel une fois le fichier déposé.
alter table public.videos add column poids bigint not null default 0;

create or replace function public.video_preparer(p_titre text, p_duree integer, p_poids integer, p_type text, p_catalogue boolean, p_rayon text, p_parent uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare q beya.acces := beya.qui(null, null, null, p_parent); v_id uuid := gen_random_uuid(); v_titre text := btrim(coalesce(p_titre, ''));
  v_dossier text; v_catalogue boolean := coalesce(p_catalogue, false); v_famille uuid;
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
    -- Regarder est ouvert à tous ; ajouter des vidéos de famille fait partie du Club.
    if not beya.est_membre(q.famille) then raise exception 'club' using errcode = 'BB001'; end if;
    v_famille := q.famille;
    perform 1 from public.familles where id = q.famille for update;
    -- Par cercle : quarante vidéos et 300 Mo, envois en cours compris.
    if (select count(*) from public.videos where famille_id = q.famille) >= 40
       or (select coalesce(sum(poids), 0) from public.videos where famille_id = q.famille) + p_poids > 300 * 1024 * 1024 then
      raise exception 'trop_de_videos' using errcode = '57014';
    end if;
  end if;
  -- Trois envois en cours au plus (par cercle, ou pour le catalogue).
  if (select count(*) from public.videos where famille_id is not distinct from v_famille and not pret) >= 3 then
    raise exception 'trop_d_envois' using errcode = '57014';
  end if;
  if (select coalesce(sum((metadata ->> 'size')::bigint), 0) from storage.objects where bucket_id = 'videos')
     + (select coalesce(sum(poids), 0) from public.videos where not pret) + p_poids >= 900 * 1024 * 1024 then
    raise warning 'beya : stockage des vidéos presque plein';
    raise exception 'stockage_plein' using errcode = '54000';
  end if;
  v_dossier := case when v_catalogue then 'catalogue' else q.famille::text end || '/' || v_id::text;
  insert into public.videos (id, famille_id, titre, sorte, rayon, duree_s, poids, chemin, vignette)
  values (v_id, v_famille, v_titre, case when p_duree <= 60 then 'courte' else 'longue' end, case when v_catalogue then p_rayon end, p_duree, p_poids,
    v_dossier || case p_type when 'video/mp4' then '.mp4' when 'video/webm' then '.webm' else '.mov' end, v_dossier || '.jpg');
  return jsonb_build_object('id', v_id, 'chemin', (select chemin from public.videos where id = v_id), 'vignette', v_dossier || '.jpg');
end $$;

create or replace function public.video_confirmer(p_id uuid) returns void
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
  update public.videos set pret = true, cree_le = now(), poids = coalesce(v_poids, poids),
    vignette = case when exists (select 1 from storage.objects where bucket_id = 'vignettes' and name = v.vignette) then v.vignette end
  where id = p_id;
  if v.famille_id is not null then perform beya.videos_signaler(v.famille_id); end if;
end $$;

create or replace function public.video_retirer(p_id uuid, p_parent uuid) returns text[]
language plpgsql security definer set search_path = '' as $$
declare q beya.acces := beya.qui(null, null, null, p_parent); v public.videos;
begin
  delete from public.videos where id = p_id and pret and (famille_id = q.famille or (famille_id is null and beya.est_fondateur(p_parent))) returning * into v;
  if not found then raise exception 'video_introuvable' using errcode = 'P0002'; end if;
  if v.famille_id is not null then perform beya.videos_signaler(v.famille_id); end if;
  return array(select x from unnest(array[v.chemin, v.vignette]) x where x is not null and x not like 'statique:%');
end $$;

-- Les fichiers restés sans fiche, dans les deux stockages.
drop function public.videos_orphelins();
create function public.videos_orphelins() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'videos', coalesce((select jsonb_agg(name) from (select o.name from storage.objects o
      where o.bucket_id = 'videos' and o.created_at < now() - interval '3 hours'
        and not exists (select 1 from public.videos v where v.chemin = o.name) limit 100) a), '[]'::jsonb),
    'vignettes', coalesce((select jsonb_agg(name) from (select o.name from storage.objects o
      where o.bucket_id = 'vignettes' and o.created_at < now() - interval '3 hours'
        and not exists (select 1 from public.videos v where v.vignette = o.name) limit 100) b), '[]'::jsonb));
$$;
revoke all on function public.videos_orphelins() from public, anon, authenticated;
grant execute on function public.videos_orphelins() to service_role;
