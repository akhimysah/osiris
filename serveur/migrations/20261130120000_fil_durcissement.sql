-- Le Fil et les appels entre membres, après relecture.
-- 1. Le fichier déposé est comparé à ce qui avait été annoncé (taille, type) ; un cercle ne peut pas remplir
--    à lui seul le stockage commun.
-- 2. Les notifications « a publié dans le Fil » sont espacées : publier puis supprimer en boucle ne dérange personne.
-- 3. Un cœur qui ne change rien ne réveille pas les autres appareils.
-- 4. Signaler : une fois que l'organisateur a gardé un contenu, il ne peut plus être masqué de nouveau ;
--    le nombre de signalements par personne est plafonné ; l'organisateur voit combien de contenus l'attendent.
-- 5. L'organisateur peut couper les appels entre membres.

alter table public.publications add column garde_le timestamptz;
alter table public.publication_commentaires add column garde_le timestamptz;
alter table public.familles add column appels_membres boolean not null default true;
alter table public.familles add column fil_notifie jsonb not null default '{}'::jsonb;
delete from beya.signalements s where not exists (select 1 from public.familles f where f.id = s.famille_id);
alter table beya.signalements add constraint signalements_famille foreign key (famille_id) references public.familles (id) on delete cascade;
create index signalements_famille_le on beya.signalements (famille_id, le);

create or replace function public.fil_preparer(p_sorte text, p_duree integer, p_poids integer, p_type text, p_legende text default '',
  p_jeton text default null, p_peluche uuid default null, p_secret text default null, p_parent uuid default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare q beya.acces := beya.qui(p_jeton, p_peluche, p_secret, p_parent);
  v_id uuid := gen_random_uuid(); v_chemin text; v_legende text := btrim(coalesce(p_legende, ''));
begin
  if q.role <> 'parent' and (select fil_publier from public.familles where id = q.famille) = 'organisateur' then
    raise exception 'publication_reservee' using errcode = '42501';
  end if;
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
  delete from public.publications where famille_id = q.famille and not pret and cree_le < now() - interval '2 hours';
  -- Les envois en attente sont comptés par personne : un membre ne bloque pas les autres.
  if (select count(*) from public.publications where famille_id = q.famille and not pret
        and auteur = q.role and proche_id is not distinct from q.proche) >= 3 then
    raise exception 'trop_d_envois' using errcode = '57014';
  end if;
  if (select count(*) from public.publications where famille_id = q.famille and pret and cree_le > now() - interval '24 hours'
        and auteur = q.role and proche_id is not distinct from q.proche) >= 10
     or (select count(*) from public.publications where famille_id = q.famille and pret and cree_le > now() - interval '24 hours') >= 40 then
    raise exception 'trop_d_envois' using errcode = '57014';
  end if;
  -- 150 Mo par cercle, et le plafond commun à tous.
  if (select coalesce(sum(poids), 0) from public.publications where famille_id = q.famille) + p_poids > 150 * 1024 * 1024 then
    raise exception 'cercle_plein' using errcode = '54000';
  end if;
  if (select coalesce(sum((metadata ->> 'size')::bigint), 0) from storage.objects where bucket_id = 'messages') >= 800 * 1024 * 1024 then
    raise warning 'beya : stockage presque plein, publications refusées';
    raise exception 'stockage_plein' using errcode = '54000';
  end if;
  delete from public.publications where id in (
    select id from public.publications where famille_id = q.famille and pret order by cree_le desc offset 99);
  v_chemin := q.famille::text || '/fil-' || v_id::text || case p_type
    when 'image/jpeg' then '.jpg' when 'image/webp' then '.webp' when 'image/png' then '.png' when 'video/mp4' then '.mp4' else '.webm' end;
  insert into public.publications (id, famille_id, auteur, proche_id, sorte, duree_s, poids, type, chemin, legende)
  values (v_id, q.famille, q.role, q.proche, p_sorte, p_duree, p_poids, p_type, v_chemin, v_legende);
  return jsonb_build_object('id', v_id, 'chemin', v_chemin);
end $$;

create or replace function public.fil_confirmer(p_id uuid, p_jeton text default null, p_peluche uuid default null, p_secret text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare q beya.acces := beya.qui(p_jeton, p_peluche, p_secret); p public.publications; v_poids bigint; v_max bigint; v_type text; v_nom text; v_cle text; v record;
begin
  select * into p from public.publications where id = p_id and famille_id = q.famille and not pret
    and auteur = q.role and proche_id is not distinct from q.proche for update;
  if not found then raise exception 'publication_introuvable' using errcode = 'P0002'; end if;
  select (metadata ->> 'size')::bigint, metadata ->> 'mimetype' into v_poids, v_type from storage.objects where bucket_id = 'messages' and name = p.chemin;
  if not found then raise exception 'fichier_absent' using errcode = 'P0002'; end if;
  -- Le fichier doit être celui qui a été annoncé. Sinon la fiche reste en attente et part au ménage avec son fichier.
  v_max := case when p.sorte = 'photo' then 3145728 else 8388608 end;
  if coalesce(v_poids, 0) < 1 or v_poids > v_max or v_type is distinct from p.type then
    raise exception 'fichier_different' using errcode = '22023';
  end if;
  update public.publications set pret = true, poids = v_poids, cree_le = now() where id = p_id;
  perform beya.fil_diffuser(q.famille);
  -- Une notification par auteur toutes les cinq minutes au plus.
  v_cle := q.role || coalesce(':' || q.proche::text, '');
  if coalesce(((select fil_notifie ->> v_cle from public.familles where id = q.famille))::timestamptz, '-infinity') > now() - interval '5 minutes' then
    return;
  end if;
  -- Les traces de plus d'un jour sont retirées au passage (un membre retiré n'y reste pas).
  update public.familles f set fil_notifie = coalesce((select jsonb_object_agg(k, val) from jsonb_each_text(f.fil_notifie) as e(k, val)
    where val::timestamptz > now() - interval '1 day'), '{}'::jsonb) || jsonb_build_object(v_cle, now()) where f.id = q.famille;
  v_nom := beya.nom_auteur(q.famille, q.role, q.proche);
  for v in select id from public.proches where famille_id = q.famille and id is distinct from q.proche loop
    perform beya.notifier(v.id, null, jsonb_build_object('type', 'fil', 'de', v_nom));
  end loop;
  if q.role <> 'peluche' then
    perform beya.notifier(null, q.famille, jsonb_build_object('type', 'fil', 'de', v_nom));
  end if;
end $$;

create or replace function public.fil_liste(p_avant timestamptz default null, p_jeton text default null, p_peluche uuid default null,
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
      -- Seul l'organisateur sait qu'un contenu est signalé.
      'signale', q.role = 'parent' and p.signale_le is not null,
      'signalable', p.signale_le is null and p.garde_le is null and not (p.auteur = q.role and p.proche_id is not distinct from q.proche),
      'aime', exists (select 1 from public.publication_coeurs c where c.publication_id = p.id and c.auteur = q.role and c.proche_id is not distinct from q.proche),
      'coeurs', coalesce((select jsonb_agg(beya.nom_auteur(p.famille_id, c.auteur, c.proche_id) order by c.le)
                          from public.publication_coeurs c where c.publication_id = p.id), '[]'::jsonb),
      'commentaires', coalesce((select jsonb_agg(jsonb_build_object(
          'id', k.id, 'auteur', beya.nom_auteur(p.famille_id, k.auteur, k.proche_id), 'texte', k.texte, 'cree_le', k.cree_le,
          'signale', q.role = 'parent' and k.signale_le is not null,
          'signalable', k.signale_le is null and k.garde_le is null and not (k.auteur = q.role and k.proche_id is not distinct from q.proche),
          'effacable', q.role = 'parent' or (k.auteur = q.role and k.proche_id is not distinct from q.proche)) order by k.cree_le, k.id)
        from public.publication_commentaires k
        where k.publication_id = p.id and (q.role <> 'peluche' or k.signale_le is null)), '[]'::jsonb)) as fiche
    from public.publications p
    where p.famille_id = q.famille and p.pret and (p_avant is null or p.cree_le < p_avant)
      and (q.role <> 'peluche' or p.signale_le is null)
    order by p.cree_le desc, p.id limit 20) x;
  return jsonb_build_object(
    'role', q.role, 'reglage', f.fil_publier, 'publications', v_pubs,
    -- Ce qui attend la décision de l'organisateur.
    'signalements', case when q.role = 'parent' then
      (select count(*) from public.publications p where p.famille_id = q.famille and p.pret and p.signale_le is not null)
      + (select count(*) from public.publication_commentaires k join public.publications p on p.id = k.publication_id
         where p.famille_id = q.famille and k.signale_le is not null) else 0 end,
    'publier', case when q.role <> 'parent' and f.fil_publier = 'organisateur' then 'organisateur'
                    when not beya.est_membre(q.famille) then 'club' else 'oui' end);
end $$;

create or replace function public.fil_coeur(p_id uuid, p_mets boolean, p_jeton text default null, p_peluche uuid default null, p_secret text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare q beya.acces := beya.qui(p_jeton, p_peluche, p_secret); n integer;
begin
  perform 1 from public.publications where id = p_id and famille_id = q.famille and pret;
  if not found then raise exception 'publication_introuvable' using errcode = 'P0002'; end if;
  if coalesce(p_mets, true) then
    insert into public.publication_coeurs (publication_id, auteur, proche_id) values (p_id, q.role, q.proche) on conflict do nothing;
  else
    delete from public.publication_coeurs where publication_id = p_id and auteur = q.role and proche_id is not distinct from q.proche;
  end if;
  get diagnostics n = row_count;
  -- Rien n'a changé : inutile de réveiller les autres appareils.
  if n > 0 then perform beya.fil_diffuser(q.famille); end if;
end $$;

create or replace function public.fil_signaler(p_publication uuid default null, p_commentaire uuid default null,
  p_jeton text default null, p_peluche uuid default null, p_secret text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare q beya.acces := beya.qui(p_jeton, p_peluche, p_secret); v_par text; n integer;
begin
  if (p_publication is null) = (p_commentaire is null) then raise exception 'signalement_invalide' using errcode = '22023'; end if;
  v_par := q.role || coalesce(':' || q.proche::text, '');
  if p_publication is not null then
    perform 1 from public.publications where id = p_publication and famille_id = q.famille and pret;
  else
    perform 1 from public.publication_commentaires k join public.publications p on p.id = k.publication_id where k.id = p_commentaire and p.famille_id = q.famille;
  end if;
  if not found then raise exception 'contenu_introuvable' using errcode = 'P0002'; end if;
  if (select count(*) from beya.signalements where famille_id = q.famille and par = v_par and le > now() - interval '24 hours') >= 20 then
    raise exception 'trop_de_signalements' using errcode = '57014';
  end if;
  -- Déjà signalé, ou déjà gardé par l'organisateur : rien ne change, et le contenu n'est pas masqué de nouveau.
  if p_publication is not null then
    update public.publications set signale_le = now() where id = p_publication and signale_le is null and garde_le is null;
  else
    update public.publication_commentaires set signale_le = now() where id = p_commentaire and signale_le is null and garde_le is null;
  end if;
  get diagnostics n = row_count;
  if n = 0 then return; end if;
  insert into beya.signalements (famille_id, publication_id, commentaire_id, par) values (q.famille, p_publication, p_commentaire, v_par);
  perform beya.fil_diffuser(q.famille);
end $$;

create or replace function public.fil_garder(p_publication uuid default null, p_commentaire uuid default null) returns void
language plpgsql security definer set search_path = '' as $$
declare q beya.acces := beya.qui(null, null, null);
begin
  if p_publication is not null then
    update public.publications set signale_le = null, garde_le = now() where id = p_publication and famille_id = q.famille;
  else
    update public.publication_commentaires k set signale_le = null, garde_le = now() from public.publications p
    where k.id = p_commentaire and p.id = k.publication_id and p.famille_id = q.famille;
  end if;
  if not found then raise exception 'contenu_introuvable' using errcode = 'P0002'; end if;
  perform beya.fil_diffuser(q.famille);
end $$;

-- ---------- Appels entre membres : l'organisateur peut les couper ----------

create function public.cercle_reglages(p_appels_membres boolean default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare q beya.acces := beya.qui(null, null, null); v record;
begin
  if p_appels_membres is not null then
    update public.familles set appels_membres = p_appels_membres where id = q.famille;
    -- Les pages des membres relisent leur fiche.
    for v in select jeton_empreinte from public.proches where famille_id = q.famille loop
      perform realtime.send('{}'::jsonb, 'change', beya.canal_proche(v.jeton_empreinte), false);
    end loop;
  end if;
  return (select jsonb_build_object('appels_membres', appels_membres) from public.familles where id = q.famille);
end $$;

create or replace function public.membre_sonner(p_jeton text, p_vers uuid, p_appel uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v public.proches := beya.proche(p_jeton); v_vers public.proches;
begin
  if p_vers = v.id then raise exception 'soi_meme' using errcode = '22023'; end if;
  if not (select appels_membres from public.familles where id = v.famille_id) then
    raise exception 'appels_entre_membres_coupes' using errcode = '42501';
  end if;
  select * into v_vers from public.proches where id = p_vers and famille_id = v.famille_id for update;
  if not found then raise exception 'proche_introuvable' using errcode = 'P0002'; end if;
  if beya.sonnerie_en_cours(v_vers.sonnerie) is not null and v_vers.sonnerie ->> 'proche' is distinct from v.id::text then
    raise exception 'occupe' using errcode = '55006';
  end if;
  perform beya.pas_trop_vite(v_vers.sonnerie);
  perform beya.noter_appel(p_appel, v.famille_id);
  update public.proches set sonnerie = jsonb_build_object('appel', p_appel, 'proche', v.id, 'nom', v.prenom, 'le', now()) where id = p_vers;
  perform realtime.send(jsonb_build_object('appel', p_appel, 'proche', v.id, 'nom', v.prenom), 'sonne', beya.canal_proche(v_vers.jeton_empreinte), false);
end $$;

create or replace function public.proche_etat(p_jeton text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v public.proches := beya.proche(p_jeton);
begin
  return (
    select jsonb_build_object('id', v.id, 'prenom', v.prenom, 'enfant', f.prenom_enfant, 'membre', beya.est_membre(f.id),
      'sonnerie', beya.sonnerie_en_cours(v.sonnerie),
      'membres', case when f.appels_membres then coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'prenom', p.prenom) order by p.prenom, p.id)
                           from public.proches p where p.famille_id = v.famille_id and p.id <> v.id), '[]'::jsonb) else '[]'::jsonb end)
    from public.familles f where f.id = v.famille_id);
end $$;

-- Un membre retiré emporte ses publications : les Fils ouverts se mettent à jour.
create function beya.proche_retire() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from public.familles where id = old.famille_id) then perform beya.fil_diffuser(old.famille_id); end if;
  return old;
end $$;
create trigger proches_retire after delete on public.proches for each row execute function beya.proche_retire();

revoke all on all functions in schema beya from public, anon, authenticated;
revoke all on function public.cercle_reglages(boolean) from public, anon, authenticated;
grant execute on function public.cercle_reglages(boolean) to authenticated;
