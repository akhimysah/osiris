-- BeyaBear's : le Fil du cercle. Photos et courtes vidéos partagées entre l'organisateur, les membres
-- (les « proches ») et la peluche, avec des cœurs et des commentaires. Rien n'est visible hors du cercle :
-- les fichiers sont dans le stockage privé des messages, et les fiches ne sont atteintes que par les
-- fonctions ci-dessous, qui vérifient l'accès (lien d'un membre, secret d'une peluche, session de l'organisateur).

update storage.buckets
set allowed_mime_types = array['video/mp4', 'video/webm', 'audio/mp4', 'audio/webm', 'image/jpeg', 'image/webp', 'image/png']
where id = 'messages';

-- Qui peut publier : tout le cercle, ou seulement l'organisateur.
alter table public.familles add column fil_publier text not null default 'tous' check (fil_publier in ('tous', 'organisateur'));

create table public.publications (
  id uuid primary key default gen_random_uuid(),
  famille_id uuid not null references public.familles (id) on delete cascade,
  auteur text not null check (auteur in ('proche', 'peluche', 'parent')),
  proche_id uuid references public.proches (id) on delete cascade,
  sorte text not null check (sorte in ('photo', 'video')),
  duree_s integer check (duree_s between 1 and 60),
  poids integer not null,
  type text not null,
  chemin text not null unique,
  legende text not null default '' check (char_length(legende) <= 200),
  pret boolean not null default false,
  cree_le timestamptz not null default now(),
  signale_le timestamptz,
  check ((auteur = 'proche') = (proche_id is not null)),
  check ((sorte = 'video') = (duree_s is not null))
);
create index publications_famille on public.publications (famille_id, cree_le desc);
create index publications_proche on public.publications (proche_id);
alter table public.publications enable row level security;
revoke all on public.publications from public, anon, authenticated;
create trigger publications_fichier after delete on public.publications
  for each row execute function beya.noter_fichier_a_effacer();

create table public.publication_coeurs (
  publication_id uuid not null references public.publications (id) on delete cascade,
  auteur text not null check (auteur in ('proche', 'peluche', 'parent')),
  proche_id uuid references public.proches (id) on delete cascade,
  le timestamptz not null default now(),
  check ((auteur = 'proche') = (proche_id is not null))
);
create unique index publication_coeurs_un on public.publication_coeurs (publication_id, auteur, coalesce(proche_id, '00000000-0000-0000-0000-000000000000'));
create index publication_coeurs_proche on public.publication_coeurs (proche_id);
alter table public.publication_coeurs enable row level security;
revoke all on public.publication_coeurs from public, anon, authenticated;

create table public.publication_commentaires (
  id uuid primary key default gen_random_uuid(),
  publication_id uuid not null references public.publications (id) on delete cascade,
  auteur text not null check (auteur in ('proche', 'parent')),
  proche_id uuid references public.proches (id) on delete cascade,
  texte text not null check (char_length(texte) between 1 and 300),
  cree_le timestamptz not null default now(),
  signale_le timestamptz,
  check ((auteur = 'proche') = (proche_id is not null))
);
create index publication_commentaires_pub on public.publication_commentaires (publication_id, cree_le);
create index publication_commentaires_proche on public.publication_commentaires (proche_id);
alter table public.publication_commentaires enable row level security;
revoke all on public.publication_commentaires from public, anon, authenticated;

-- Le journal des signalements : il reste même si le contenu est supprimé ensuite.
create table beya.signalements (
  id bigint generated always as identity primary key,
  famille_id uuid not null,
  publication_id uuid,
  commentaire_id uuid,
  par text not null,
  le timestamptz not null default now()
);

-- ---------- Outils ----------

create function beya.nom_auteur(p_famille uuid, p_auteur text, p_proche uuid) returns text
language sql stable security definer set search_path = '' as $$
  select case p_auteur
    when 'proche' then (select prenom from public.proches where id = p_proche)
    when 'peluche' then (select coalesce(nullif(prenom_enfant, ''), 'BeyaBear’s') from public.familles where id = p_famille)
    else (select coalesce(nullif(prenom_parent, ''), 'L’organisateur') from public.familles where id = p_famille)
  end;
$$;

-- Prévient en direct tous les appareils du cercle que le Fil a changé. Ce n'est qu'un signal : chacun relit le serveur.
create function beya.fil_diffuser(p_famille uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v record;
begin
  perform realtime.send('{}'::jsonb, 'fil', (select canal from public.familles where id = p_famille), false);
  for v in select jeton_empreinte from public.proches where famille_id = p_famille loop
    perform realtime.send('{}'::jsonb, 'fil', beya.canal_proche(v.jeton_empreinte), false);
  end loop;
exception when others then
  raise warning 'beya : fil non diffusé (%)', sqlerrm;
end $$;

-- ---------- Publier ----------

create function public.fil_preparer(p_sorte text, p_duree integer, p_poids integer, p_type text, p_legende text default '',
  p_jeton text default null, p_peluche uuid default null, p_secret text default null, p_parent uuid default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare q beya.acces := beya.qui(p_jeton, p_peluche, p_secret, p_parent);
  v_id uuid := gen_random_uuid(); v_chemin text; v_legende text := btrim(coalesce(p_legende, ''));
begin
  if q.role <> 'parent' and (select fil_publier from public.familles where id = q.famille) = 'organisateur' then
    raise exception 'publication_reservee' using errcode = '42501';
  end if;
  -- Publier fait partie du Club ; regarder reste ouvert à tous.
  if not beya.est_membre(q.famille) then
    raise exception 'club' using errcode = 'BB001';
  end if;
  if p_sorte is null or p_poids is null or p_poids < 1 or p_type is null or char_length(v_legende) > 200
     or (p_sorte = 'photo' and (p_type not in ('image/jpeg', 'image/webp', 'image/png') or p_poids > 3145728 or p_duree is not null))
     or (p_sorte = 'video' and (p_type not in ('video/mp4', 'video/webm') or p_poids > 8388608 or p_duree is null or p_duree < 1 or p_duree > 60))
     or p_sorte not in ('photo', 'video') then
    raise exception 'publication_invalide' using errcode = '22023';
  end if;
  perform 1 from public.familles where id = q.famille for update;
  -- Les envois jamais terminés ne comptent pas longtemps.
  delete from public.publications where famille_id = q.famille and not pret and cree_le < now() - interval '2 hours';
  if (select count(*) from public.publications where famille_id = q.famille and not pret) >= 5 then
    raise exception 'trop_d_envois' using errcode = '57014';
  end if;
  if (select count(*) from public.publications where famille_id = q.famille and pret and cree_le > now() - interval '24 hours'
        and auteur = q.role and proche_id is not distinct from q.proche) >= 10
     or (select count(*) from public.publications where famille_id = q.famille and pret and cree_le > now() - interval '24 hours') >= 40 then
    raise exception 'trop_d_envois' using errcode = '57014';
  end if;
  if (select coalesce(sum((metadata ->> 'size')::bigint), 0) from storage.objects where bucket_id = 'messages') >= 800 * 1024 * 1024 then
    raise warning 'beya : stockage presque plein, publications refusées';
    raise exception 'stockage_plein' using errcode = '54000';
  end if;
  -- 100 publications gardées par cercle : la plus ancienne cède sa place.
  delete from public.publications where id in (
    select id from public.publications where famille_id = q.famille and pret order by cree_le desc offset 99);
  v_chemin := q.famille::text || '/fil-' || v_id::text || case p_type
    when 'image/jpeg' then '.jpg' when 'image/webp' then '.webp' when 'image/png' then '.png' when 'video/mp4' then '.mp4' else '.webm' end;
  insert into public.publications (id, famille_id, auteur, proche_id, sorte, duree_s, poids, type, chemin, legende)
  values (v_id, q.famille, q.role, q.proche, p_sorte, p_duree, p_poids, p_type, v_chemin, v_legende);
  return jsonb_build_object('id', v_id, 'chemin', v_chemin);
end $$;

-- Le fichier est déposé : la publication devient visible et le cercle est prévenu.
create function public.fil_confirmer(p_id uuid, p_jeton text default null, p_peluche uuid default null, p_secret text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare q beya.acces := beya.qui(p_jeton, p_peluche, p_secret); p public.publications; v_poids bigint; v_nom text; v record;
begin
  select * into p from public.publications where id = p_id and famille_id = q.famille and not pret
    and auteur = q.role and proche_id is not distinct from q.proche;
  if not found then raise exception 'publication_introuvable' using errcode = 'P0002'; end if;
  select (metadata ->> 'size')::bigint into v_poids from storage.objects where bucket_id = 'messages' and name = p.chemin;
  if not found then raise exception 'fichier_absent' using errcode = 'P0002'; end if;
  update public.publications set pret = true, poids = coalesce(v_poids, poids), cree_le = now() where id = p_id;
  perform beya.fil_diffuser(q.famille);
  -- Une notification pour chaque membre sauf l'auteur, et pour la peluche si ce n'est pas elle qui publie.
  v_nom := beya.nom_auteur(q.famille, q.role, q.proche);
  for v in select id from public.proches where famille_id = q.famille and id is distinct from q.proche loop
    perform beya.notifier(v.id, null, jsonb_build_object('type', 'fil', 'de', v_nom));
  end loop;
  if q.role <> 'peluche' then
    perform beya.notifier(null, q.famille, jsonb_build_object('type', 'fil', 'de', v_nom));
  end if;
end $$;

-- ---------- Regarder ----------

-- Une page du Fil, de la plus récente à la plus ancienne. Réservée au serveur, qui y ajoute les adresses signées.
create function public.fil_liste(p_avant timestamptz default null, p_jeton text default null, p_peluche uuid default null,
  p_secret text default null, p_parent uuid default null) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare q beya.acces := beya.qui(p_jeton, p_peluche, p_secret, p_parent); f public.familles; v_pubs jsonb;
begin
  select * into f from public.familles where id = q.famille;
  select coalesce(jsonb_agg(x.fiche order by x.cree_le desc, x.id), '[]'::jsonb) into v_pubs from (
    select p.cree_le, p.id, jsonb_build_object(
      'id', p.id, 'sorte', p.sorte, 'duree_s', p.duree_s, 'legende', p.legende, 'cree_le', p.cree_le, 'chemin', p.chemin,
      'auteur', beya.nom_auteur(p.famille_id, p.auteur, p.proche_id),
      'a_moi', p.auteur = q.role and p.proche_id is not distinct from q.proche,
      'effacable', q.role = 'parent' or (p.auteur = q.role and p.proche_id is not distinct from q.proche),
      'signale', p.signale_le is not null,
      'aime', exists (select 1 from public.publication_coeurs c where c.publication_id = p.id and c.auteur = q.role and c.proche_id is not distinct from q.proche),
      'coeurs', coalesce((select jsonb_agg(beya.nom_auteur(p.famille_id, c.auteur, c.proche_id) order by c.le)
                          from public.publication_coeurs c where c.publication_id = p.id), '[]'::jsonb),
      'commentaires', coalesce((select jsonb_agg(jsonb_build_object(
          'id', k.id, 'auteur', beya.nom_auteur(p.famille_id, k.auteur, k.proche_id), 'texte', k.texte, 'cree_le', k.cree_le,
          'signale', k.signale_le is not null,
          'effacable', q.role = 'parent' or (k.auteur = q.role and k.proche_id is not distinct from q.proche)) order by k.cree_le, k.id)
        from public.publication_commentaires k
        where k.publication_id = p.id and (q.role <> 'peluche' or k.signale_le is null)), '[]'::jsonb)) as fiche
    from public.publications p
    where p.famille_id = q.famille and p.pret and (p_avant is null or p.cree_le < p_avant)
      -- Un contenu signalé n'est plus montré sur la peluche tant que l'organisateur n'a pas tranché.
      and (q.role <> 'peluche' or p.signale_le is null)
    order by p.cree_le desc, p.id limit 20) x;
  return jsonb_build_object(
    'role', q.role, 'reglage', f.fil_publier, 'publications', v_pubs,
    'publier', case when q.role <> 'parent' and f.fil_publier = 'organisateur' then 'organisateur'
                    when not beya.est_membre(q.famille) then 'club' else 'oui' end);
end $$;

-- ---------- Supprimer, aimer, commenter ----------

create function public.fil_supprimer(p_id uuid, p_jeton text default null, p_peluche uuid default null, p_secret text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare q beya.acces := beya.qui(p_jeton, p_peluche, p_secret);
begin
  delete from public.publications where id = p_id and famille_id = q.famille
    and (q.role = 'parent' or (auteur = q.role and proche_id is not distinct from q.proche));
  if not found then raise exception 'publication_introuvable' using errcode = 'P0002'; end if;
  perform beya.fil_diffuser(q.famille);
end $$;

create function public.fil_coeur(p_id uuid, p_mets boolean, p_jeton text default null, p_peluche uuid default null, p_secret text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare q beya.acces := beya.qui(p_jeton, p_peluche, p_secret);
begin
  perform 1 from public.publications where id = p_id and famille_id = q.famille and pret;
  if not found then raise exception 'publication_introuvable' using errcode = 'P0002'; end if;
  if coalesce(p_mets, true) then
    insert into public.publication_coeurs (publication_id, auteur, proche_id) values (p_id, q.role, q.proche) on conflict do nothing;
  else
    delete from public.publication_coeurs where publication_id = p_id and auteur = q.role and proche_id is not distinct from q.proche;
  end if;
  perform beya.fil_diffuser(q.famille);
end $$;

create function public.fil_commenter(p_id uuid, p_texte text, p_jeton text default null, p_peluche uuid default null, p_secret text default null) returns uuid
language plpgsql security definer set search_path = '' as $$
declare q beya.acces := beya.qui(p_jeton, p_peluche, p_secret); v_texte text := btrim(coalesce(p_texte, '')); v_id uuid;
begin
  -- La peluche ne tape pas de texte : elle répond par un cœur ou par une publication.
  if q.role = 'peluche' then raise exception 'commentaire_reserve' using errcode = '42501'; end if;
  if char_length(v_texte) < 1 or char_length(v_texte) > 300 then raise exception 'commentaire_invalide' using errcode = '22023'; end if;
  perform 1 from public.publications where id = p_id and famille_id = q.famille and pret for update;
  if not found then raise exception 'publication_introuvable' using errcode = 'P0002'; end if;
  if (select count(*) from public.publication_commentaires where publication_id = p_id) >= 50 then
    raise exception 'trop_de_commentaires' using errcode = '54000';
  end if;
  if (select count(*) from public.publication_commentaires k join public.publications p on p.id = k.publication_id
      where p.famille_id = q.famille and k.auteur = q.role and k.proche_id is not distinct from q.proche
        and k.cree_le > now() - interval '24 hours') >= 60 then
    raise exception 'trop_de_commentaires' using errcode = '57014';
  end if;
  insert into public.publication_commentaires (publication_id, auteur, proche_id, texte) values (p_id, q.role, q.proche, v_texte) returning id into v_id;
  perform beya.fil_diffuser(q.famille);
  return v_id;
end $$;

create function public.fil_commentaire_supprimer(p_id uuid, p_jeton text default null, p_peluche uuid default null, p_secret text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare q beya.acces := beya.qui(p_jeton, p_peluche, p_secret);
begin
  delete from public.publication_commentaires k using public.publications p
  where k.id = p_id and p.id = k.publication_id and p.famille_id = q.famille
    and (q.role = 'parent' or (k.auteur = q.role and k.proche_id is not distinct from q.proche));
  if not found then raise exception 'commentaire_introuvable' using errcode = 'P0002'; end if;
  perform beya.fil_diffuser(q.famille);
end $$;

-- ---------- Signaler ----------

-- N'importe quel membre peut signaler une publication ou un commentaire : l'organisateur le voit marqué et tranche.
create function public.fil_signaler(p_publication uuid default null, p_commentaire uuid default null,
  p_jeton text default null, p_peluche uuid default null, p_secret text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare q beya.acces := beya.qui(p_jeton, p_peluche, p_secret);
begin
  if (p_publication is null) = (p_commentaire is null) then raise exception 'signalement_invalide' using errcode = '22023'; end if;
  if p_publication is not null then
    update public.publications set signale_le = coalesce(signale_le, now()) where id = p_publication and famille_id = q.famille and pret;
  else
    update public.publication_commentaires k set signale_le = coalesce(k.signale_le, now()) from public.publications p
    where k.id = p_commentaire and p.id = k.publication_id and p.famille_id = q.famille;
  end if;
  if not found then raise exception 'contenu_introuvable' using errcode = 'P0002'; end if;
  insert into beya.signalements (famille_id, publication_id, commentaire_id, par)
  values (q.famille, p_publication, p_commentaire, q.role || coalesce(':' || q.proche::text, ''));
  perform beya.fil_diffuser(q.famille);
end $$;

-- L'organisateur garde un contenu signalé : la marque est retirée.
create function public.fil_garder(p_publication uuid default null, p_commentaire uuid default null) returns void
language plpgsql security definer set search_path = '' as $$
declare q beya.acces := beya.qui(null, null, null);
begin
  if p_publication is not null then
    update public.publications set signale_le = null where id = p_publication and famille_id = q.famille;
  else
    update public.publication_commentaires k set signale_le = null from public.publications p
    where k.id = p_commentaire and p.id = k.publication_id and p.famille_id = q.famille;
  end if;
  if not found then raise exception 'contenu_introuvable' using errcode = 'P0002'; end if;
  perform beya.fil_diffuser(q.famille);
end $$;

create function public.fil_regler(p_publier text) returns void
language plpgsql security definer set search_path = '' as $$
declare q beya.acces := beya.qui(null, null, null);
begin
  if p_publier is null or p_publier not in ('tous', 'organisateur') then raise exception 'reglage_invalide' using errcode = '22023'; end if;
  update public.familles set fil_publier = p_publier where id = q.famille;
  perform beya.fil_diffuser(q.famille);
end $$;

-- ---------- Ménage ----------

create or replace function public.fichiers_orphelins() returns text[]
language sql stable security definer set search_path = '' as $$
  select coalesce(array(
    select o.name from storage.objects o
    where o.bucket_id = 'messages' and o.created_at < now() - interval '3 hours'
      and not exists (select 1 from public.messages m where m.chemin = o.name)
      and not exists (select 1 from public.publications p where p.chemin = o.name)
    limit 100), '{}');
$$;

create or replace function beya.menage_messages() returns void
language sql security definer set search_path = '' as $$
  delete from public.messages where cree_le < now() - interval '30 days' or (not pret and cree_le < now() - interval '1 hour');
  delete from public.publications where cree_le < now() - interval '30 days' or (not pret and cree_le < now() - interval '1 hour');
$$;

revoke all on all functions in schema beya from public, anon, authenticated;
revoke all on function public.fil_preparer(text, integer, integer, text, text, text, uuid, text, uuid),
  public.fil_liste(timestamptz, text, uuid, text, uuid), public.fil_confirmer(uuid, text, uuid, text),
  public.fil_supprimer(uuid, text, uuid, text), public.fil_coeur(uuid, boolean, text, uuid, text),
  public.fil_commenter(uuid, text, text, uuid, text), public.fil_commentaire_supprimer(uuid, text, uuid, text),
  public.fil_signaler(uuid, uuid, text, uuid, text), public.fil_garder(uuid, uuid), public.fil_regler(text) from public, anon, authenticated;
grant execute on function public.fil_preparer(text, integer, integer, text, text, text, uuid, text, uuid),
  public.fil_liste(timestamptz, text, uuid, text, uuid) to service_role;
grant execute on function public.fil_confirmer(uuid, text, uuid, text), public.fil_supprimer(uuid, text, uuid, text),
  public.fil_coeur(uuid, boolean, text, uuid, text), public.fil_commenter(uuid, text, text, uuid, text),
  public.fil_commentaire_supprimer(uuid, text, uuid, text), public.fil_signaler(uuid, uuid, text, uuid, text) to anon, authenticated;
grant execute on function public.fil_garder(uuid, uuid), public.fil_regler(text) to authenticated;
