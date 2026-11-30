-- BeyaBear's : Messages, version 2, étapes 2 et 3.
-- Photos, réponse à un écrit précis, « en train d'écrire », écrits programmés (le bonsoir), heures calmes, traduction.

-- ---------- Photos et réponses ----------

alter table public.ecrits drop constraint ecrits_sorte_check;
alter table public.ecrits
  add constraint ecrits_sorte_check check (sorte in ('texte', 'autocollant', 'photo')),
  -- Le fichier d'une photo, dans le stockage privé des messages. Il ne sort jamais tel quel du serveur.
  add column chemin text unique,
  add constraint ecrits_photo check ((sorte = 'photo') = (chemin is not null)),
  add column reponse_a uuid references public.ecrits (id) on delete set null;
create index ecrits_reponse on public.ecrits (reponse_a) where reponse_a is not null;
create trigger ecrits_fichier after delete on public.ecrits
  for each row when (old.chemin is not null) execute function beya.noter_fichier_a_effacer();

-- Une photo en cours de dépôt : l'écrit n'existe qu'une fois le fichier arrivé.
create table beya.ecrit_depots (
  id uuid primary key,
  famille_id uuid not null references public.familles (id) on delete cascade,
  de text not null,
  de_proche uuid references public.proches (id) on delete cascade,
  vers text not null,
  vers_proche uuid references public.proches (id) on delete cascade,
  chemin text not null unique,
  cree_le timestamptz not null default now()
);
alter table beya.ecrit_depots enable row level security;
revoke all on beya.ecrit_depots from public, anon, authenticated;

create or replace function beya.ecrit_json(e public.ecrits, p_role text, p_proche uuid) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object('id', e.id, 'de', e.de, 'sorte', e.sorte, 'texte', e.texte, 'cree_le', e.cree_le,
    'a_moi', e.de = p_role and e.de_proche is not distinct from p_proche, 'lu', e.lu_le is not null, 'reaction', e.reaction,
    'reponse', (select jsonb_build_object('id', r.id, 'de', r.de, 'sorte', r.sorte, 'texte', left(r.texte, 80),
        'a_moi', r.de = p_role and r.de_proche is not distinct from p_proche)
      from public.ecrits r where r.id = e.reponse_a and r.supprime_le is null));
$$;

-- ---------- Heures calmes ----------

-- L'organisateur choisit une plage (dans son fuseau) pendant laquelle la peluche n'annonce rien.
alter table public.familles
  add column calme_debut time, add column calme_fin time, add column calme_fuseau text,
  add constraint familles_calme check ((calme_debut is null) = (calme_fin is null));

create function beya.calme(p_famille uuid) returns boolean
language plpgsql stable security definer set search_path = '' as $$
declare f public.familles; v time;
begin
  select * into f from public.familles where id = p_famille;
  if f.calme_debut is null then return false; end if;
  begin
    v := (now() at time zone coalesce(f.calme_fuseau, 'Europe/Paris'))::time;
  exception when others then
    v := (now() at time zone 'Europe/Paris')::time;
  end;
  return case when f.calme_debut <= f.calme_fin then v >= f.calme_debut and v < f.calme_fin else v >= f.calme_debut or v < f.calme_fin end;
end $$;

create function public.cercle_calme(p_debut time default null, p_fin time default null, p_fuseau text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare q beya.acces := beya.qui(null, null, null);
begin
  if (p_debut is null) <> (p_fin is null) or p_debut = p_fin or char_length(coalesce(p_fuseau, '')) > 64 then
    raise exception 'reglage_invalide' using errcode = '22023';
  end if;
  if p_fuseau is not null and not exists (select 1 from pg_catalog.pg_timezone_names where name = p_fuseau) then
    raise exception 'reglage_invalide' using errcode = '22023';
  end if;
  update public.familles set calme_debut = p_debut, calme_fin = p_fin, calme_fuseau = case when p_debut is null then null else p_fuseau end where id = q.famille;
  perform beya.ecrit_signaler(q.famille, 'peluche', null);
end $$;

-- ---------- Envoyer : les règles communes ----------

-- 200 écrits par personne et par jour ; un seul envoi à la fois par expéditeur.
create function beya.ecrit_limite(q beya.acces) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform pg_advisory_xact_lock(hashtextextended('ecrit:' || q.famille::text || ':' || q.role || ':' || coalesce(q.proche::text, ''), 0));
  if (select count(*) from beya.ecrit_envois where famille_id = q.famille and de = q.role and de_proche is not distinct from q.proche
        and le > now() - interval '24 hours') >= 200 then
    raise exception 'trop_d_ecrits' using errcode = '57014';
  end if;
end $$;

-- Un écrit vient d'être posé : il est noté, signalé en direct, et son destinataire est prévenu sur son téléphone.
-- Une rafale au même destinataire ne donne qu'une notification, tant qu'il n'a pas lu ce qui précède.
-- Pendant les heures calmes, la peluche ne reçoit pas de notification.
create function beya.ecrit_annoncer(v public.ecrits) returns void
language plpgsql security definer set search_path = '' as $$
declare v_notifier boolean; v_nom text;
begin
  v_notifier := not (
    exists (select 1 from beya.ecrit_envois where famille_id = v.famille_id and de = v.de and de_proche is not distinct from v.de_proche
      and vers = v.vers and vers_proche is not distinct from v.vers_proche and notifie and le > now() - interval '2 minutes')
    and exists (select 1 from public.ecrits where famille_id = v.famille_id and de = v.de and de_proche is not distinct from v.de_proche
      and vers = v.vers and vers_proche is not distinct from v.vers_proche and lu_le is null and supprime_le is null and id <> v.id));
  insert into beya.ecrit_envois (famille_id, de, de_proche, vers, vers_proche, notifie)
    values (v.famille_id, v.de, v.de_proche, v.vers, v.vers_proche, v_notifier);
  perform beya.ecrit_signaler(v.famille_id, v.vers, v.vers_proche);
  if v_notifier and not (v.vers = 'peluche' and beya.calme(v.famille_id)) then
    v_nom := case v.de
      when 'proche' then (select prenom from public.proches where id = v.de_proche)
      when 'peluche' then coalesce(nullif((select prenom_enfant from public.familles where id = v.famille_id), ''), 'BeyaBear’s')
      else coalesce(nullif((select prenom_parent from public.familles where id = v.famille_id), ''), 'BeyaBear’s') end;
    -- Les appareils de l'organisateur sont visés par l'identifiant de sa famille (voir push_cibles).
    perform beya.notifier(case when v.vers = 'parent' then v.famille_id else v.vers_proche end, case when v.vers = 'peluche' then v.famille_id end,
      jsonb_build_object('type', 'message', 'de', v_nom));
  end if;
end $$;

-- Le texte d'un écrit est-il valable pour cet expéditeur ? Rend le texte nettoyé.
create function beya.ecrit_texte(q beya.acces, p_texte text, p_sorte text) returns text
language plpgsql immutable set search_path = '' as $$
declare v_texte text := btrim(coalesce(p_texte, ''));
begin
  if p_sorte is null or p_sorte not in ('texte', 'autocollant') or (p_sorte = 'autocollant' and not (v_texte = any (beya.autocollants())))
     or char_length(v_texte) < 1 or char_length(v_texte) > (case when q.role = 'peluche' then 300 else 500 end) then
    raise exception 'texte_invalide' using errcode = '22023';
  end if;
  return v_texte;
end $$;

drop function public.ecrit_envoyer(text, text, uuid, text, uuid, text, text);
create function public.ecrit_envoyer(p_vers text, p_texte text, p_vers_proche uuid default null, p_jeton text default null, p_peluche uuid default null, p_secret text default null, p_sorte text default 'texte', p_reponse uuid default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare q beya.acces := beya.qui(p_jeton, p_peluche, p_secret); v_texte text; v public.ecrits;
begin
  perform beya.ecrit_permis(q, p_vers, p_vers_proche);
  v_texte := beya.ecrit_texte(q, p_texte, p_sorte);
  -- On ne répond qu'à un écrit de cette même conversation.
  if p_reponse is not null and not exists (select 1 from public.ecrits r where r.id = p_reponse and r.famille_id = q.famille and r.supprime_le is null
      and beya.ecrit_entre(r, q.role, q.proche, p_vers, p_vers_proche)) then
    raise exception 'reponse_invalide' using errcode = '22023';
  end if;
  perform beya.ecrit_limite(q);
  insert into public.ecrits (famille_id, de, de_proche, vers, vers_proche, texte, sorte, reponse_a)
    values (q.famille, q.role, q.proche, p_vers, p_vers_proche, v_texte, p_sorte, p_reponse) returning * into v;
  perform beya.ecrit_annoncer(v);
  return jsonb_build_object('id', v.id, 'cree_le', v.cree_le);
end $$;

-- « En train d'écrire… » : un simple signal, rien n'est gardé.
create function public.ecrit_saisie(p_vers text, p_vers_proche uuid default null, p_jeton text default null, p_peluche uuid default null, p_secret text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare q beya.acces := beya.qui(p_jeton, p_peluche, p_secret); v_canal text;
begin
  perform beya.ecrit_permis(q, p_vers, p_vers_proche);
  v_canal := case p_vers
    when 'peluche' then (select canal from public.familles where id = q.famille)
    when 'parent' then (select canal_parent from public.familles where id = q.famille)
    else (select beya.canal_proche(jeton_empreinte) from public.proches where id = p_vers_proche and famille_id = q.famille) end;
  if v_canal is not null then perform realtime.send(jsonb_build_object('de', q.role, 'proche', q.proche), 'saisie', v_canal, false); end if;
exception when sqlstate '22023' or sqlstate 'P0002' or sqlstate '42501' then
  raise;
when others then
  raise warning 'beya : saisie non signalée (%)', sqlerrm;
end $$;

-- ---------- Photos ----------

-- Réservé à la fonction « ecrits » du serveur, qui délivre ensuite l'adresse de dépôt.
create function public.ecrit_photo_preparer(p_vers text, p_vers_proche uuid, p_poids integer, p_type text, p_jeton text default null, p_peluche uuid default null, p_secret text default null, p_parent uuid default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare q beya.acces := beya.qui(p_jeton, p_peluche, p_secret, p_parent); v_id uuid := gen_random_uuid(); v_chemin text;
begin
  perform beya.ecrit_permis(q, p_vers, p_vers_proche);
  if p_poids is null or p_poids < 1 or p_poids > 2097152 or p_type is null or p_type not in ('image/jpeg', 'image/webp', 'image/png') then
    raise exception 'photo_invalide' using errcode = '22023';
  end if;
  perform beya.ecrit_limite(q);
  delete from beya.ecrit_depots where cree_le < now() - interval '1 hour';
  if (select count(*) from beya.ecrit_depots where famille_id = q.famille and de = q.role and de_proche is not distinct from q.proche) >= 3 then
    raise exception 'trop_d_envois' using errcode = '57014';
  end if;
  if (select coalesce(sum((metadata ->> 'size')::bigint), 0) from storage.objects where bucket_id = 'messages') >= 800 * 1024 * 1024 then
    raise warning 'beya : stockage presque plein, photos refusées';
    raise exception 'stockage_plein' using errcode = '54000';
  end if;
  v_chemin := q.famille::text || '/ecrit-' || v_id::text || case p_type when 'image/jpeg' then '.jpg' when 'image/webp' then '.webp' else '.png' end;
  insert into beya.ecrit_depots (id, famille_id, de, de_proche, vers, vers_proche, chemin)
    values (v_id, q.famille, q.role, q.proche, p_vers, p_vers_proche, v_chemin);
  return jsonb_build_object('id', v_id, 'chemin', v_chemin);
end $$;

-- Le fichier est déposé : la photo devient un écrit, et son destinataire est prévenu.
create function public.ecrit_photo_confirmer(p_id uuid, p_jeton text default null, p_peluche uuid default null, p_secret text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare q beya.acces := beya.qui(p_jeton, p_peluche, p_secret); d beya.ecrit_depots; v public.ecrits; v_poids bigint; v_type text;
begin
  select * into d from beya.ecrit_depots where id = p_id and famille_id = q.famille and de = q.role and de_proche is not distinct from q.proche;
  if not found then raise exception 'depot_introuvable' using errcode = 'P0002'; end if;
  perform beya.ecrit_permis(q, d.vers, d.vers_proche);
  select (metadata ->> 'size')::bigint, metadata ->> 'mimetype' into v_poids, v_type from storage.objects where bucket_id = 'messages' and name = d.chemin;
  if not found then raise exception 'fichier_absent' using errcode = 'P0002'; end if;
  -- Le fichier déposé doit être une image, pas plus lourde qu'annoncé.
  if coalesce(v_type, '') not in ('image/jpeg', 'image/webp', 'image/png') or coalesce(v_poids, 0) > 2097152 then
    raise exception 'photo_invalide' using errcode = '22023';
  end if;
  perform beya.ecrit_limite(q);
  insert into public.ecrits (id, famille_id, de, de_proche, vers, vers_proche, texte, sorte, chemin)
    values (d.id, q.famille, q.role, q.proche, d.vers, d.vers_proche, 'photo', 'photo', d.chemin) returning * into v;
  delete from beya.ecrit_depots where id = p_id;
  perform beya.ecrit_annoncer(v);
  return jsonb_build_object('id', v.id, 'cree_le', v.cree_le);
end $$;

-- Les fichiers des photos que l'appelant a le droit de voir, parmi celles demandées. Réservé à la fonction « ecrits ».
create function public.ecrit_photos_lire(p_ids uuid[], p_jeton text default null, p_peluche uuid default null, p_secret text default null, p_parent uuid default null) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare q beya.acces := beya.qui(p_jeton, p_peluche, p_secret, p_parent);
begin
  return (select coalesce(jsonb_agg(jsonb_build_object('id', e.id, 'chemin', e.chemin)), '[]'::jsonb) from public.ecrits e
    where e.id = any (p_ids[1:60]) and e.famille_id = q.famille and e.chemin is not null
      and ((e.supprime_le is null and ((e.de = q.role and e.de_proche is not distinct from q.proche) or (e.vers = q.role and e.vers_proche is not distinct from q.proche)))
        or (q.role = 'parent' and (e.de = 'peluche' or e.vers = 'peluche'))));
end $$;

create or replace function public.fichiers_orphelins() returns text[]
language sql stable security definer set search_path = '' as $$
  select coalesce(array(
    select o.name from storage.objects o
    where o.bucket_id = 'messages' and o.created_at < now() - interval '3 hours'
      and not exists (select 1 from public.messages m where m.chemin = o.name)
      and not exists (select 1 from public.publications p where p.chemin = o.name)
      and not exists (select 1 from public.ecrits e where e.chemin = o.name)
    limit 100), '{}');
$$;

-- ---------- Écrits programmés (le bonsoir) ----------

create table beya.ecrits_prevus (
  id uuid primary key default gen_random_uuid(),
  famille_id uuid not null references public.familles (id) on delete cascade,
  de text not null,
  de_proche uuid references public.proches (id) on delete cascade,
  vers text not null,
  vers_proche uuid references public.proches (id) on delete cascade,
  texte text not null,
  sorte text not null default 'texte',
  prevu_le timestamptz not null,
  cree_le timestamptz not null default now()
);
create index ecrits_prevus_le on beya.ecrits_prevus (prevu_le);
alter table beya.ecrits_prevus enable row level security;
revoke all on beya.ecrits_prevus from public, anon, authenticated;

-- Un adulte écrit maintenant ; l'écrit sera remis à l'heure dite (au plus tard dans trente jours).
create function public.ecrit_programmer(p_vers text, p_texte text, p_quand timestamptz, p_vers_proche uuid default null, p_jeton text default null, p_peluche uuid default null, p_secret text default null, p_sorte text default 'texte') returns jsonb
language plpgsql security definer set search_path = '' as $$
declare q beya.acces := beya.qui(p_jeton, p_peluche, p_secret); v_texte text; v beya.ecrits_prevus;
begin
  perform beya.ecrit_permis(q, p_vers, p_vers_proche);
  if q.role = 'peluche' then raise exception 'reserve' using errcode = '42501'; end if;
  v_texte := beya.ecrit_texte(q, p_texte, p_sorte);
  if p_quand is null or p_quand < now() + interval '1 minute' or p_quand > now() + interval '30 days' then
    raise exception 'date_invalide' using errcode = '22023';
  end if;
  perform beya.ecrit_limite(q);
  if (select count(*) from beya.ecrits_prevus where famille_id = q.famille and de = q.role and de_proche is not distinct from q.proche) >= 20 then
    raise exception 'trop_d_ecrits' using errcode = '57014';
  end if;
  insert into beya.ecrits_prevus (famille_id, de, de_proche, vers, vers_proche, texte, sorte, prevu_le)
    values (q.famille, q.role, q.proche, p_vers, p_vers_proche, v_texte, p_sorte, p_quand) returning * into v;
  return jsonb_build_object('id', v.id, 'prevu_le', v.prevu_le);
end $$;

-- Les écrits que l'appelant a programmés pour cette personne, dans l'ordre où ils partiront.
create function public.ecrits_prevus(p_avec text, p_avec_proche uuid default null, p_jeton text default null, p_peluche uuid default null, p_secret text default null) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare q beya.acces := beya.qui(p_jeton, p_peluche, p_secret);
begin
  return (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'texte', texte, 'sorte', sorte, 'prevu_le', prevu_le) order by prevu_le, id), '[]'::jsonb)
    from beya.ecrits_prevus where famille_id = q.famille and de = q.role and de_proche is not distinct from q.proche
      and vers = p_avec and vers_proche is not distinct from p_avec_proche);
end $$;

create function public.ecrit_prevu_annuler(p_id uuid, p_jeton text default null, p_peluche uuid default null, p_secret text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare q beya.acces := beya.qui(p_jeton, p_peluche, p_secret);
begin
  delete from beya.ecrits_prevus where id = p_id and famille_id = q.famille and de = q.role and de_proche is not distinct from q.proche;
  if not found then raise exception 'ecrit_introuvable' using errcode = 'P0002'; end if;
end $$;

-- Chaque minute : les écrits dont l'heure est venue deviennent de vrais écrits.
create function beya.remettre_ecrits_prevus() returns void
language plpgsql security definer set search_path = '' as $$
declare p beya.ecrits_prevus; v public.ecrits;
begin
  for p in delete from beya.ecrits_prevus where id in (select id from beya.ecrits_prevus where prevu_le <= now() order by prevu_le limit 200 for update skip locked) returning * loop
    -- Entre deux membres, seulement si l'organisateur le permet encore.
    continue when p.de = 'proche' and p.vers = 'proche' and not (select appels_membres from public.familles where id = p.famille_id);
    begin
      insert into public.ecrits (famille_id, de, de_proche, vers, vers_proche, texte, sorte)
        values (p.famille_id, p.de, p.de_proche, p.vers, p.vers_proche, p.texte, p.sorte) returning * into v;
      perform beya.ecrit_annoncer(v);
    exception when others then
      raise warning 'beya : écrit programmé non remis (%)', sqlerrm;
    end;
  end loop;
end $$;
select cron.schedule('beya-ecrits-prevus', '* * * * *', 'select beya.remettre_ecrits_prevus()');

-- ---------- Traduction (Club) ----------

create table beya.ecrit_traductions (
  ecrit_id uuid not null references public.ecrits (id) on delete cascade,
  langue text not null,
  texte text not null,
  le timestamptz not null default now(),
  primary key (ecrit_id, langue)
);
alter table beya.ecrit_traductions enable row level security;
revoke all on beya.ecrit_traductions from public, anon, authenticated;

-- L'appelant peut-il faire traduire cet écrit ? Rend son texte, et la traduction si elle existe déjà.
-- Réservé à la fonction « ecrits » du serveur. La traduction fait partie du Club : chaque traduction coûte.
create function public.ecrit_a_traduire(p_id uuid, p_langue text, p_jeton text default null, p_peluche uuid default null, p_secret text default null, p_parent uuid default null) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare q beya.acces := beya.qui(p_jeton, p_peluche, p_secret, p_parent); e public.ecrits; v_deja text;
begin
  if p_langue is null or p_langue not in ('fr', 'en', 'es', 'ar', 'zh', 'de', 'it', 'pt', 'tr', 'ru', 'ja', 'ko', 'hi', 'nl') then
    raise exception 'langue_invalide' using errcode = '22023';
  end if;
  select * into e from public.ecrits where id = p_id and famille_id = q.famille and supprime_le is null and sorte = 'texte'
    and ((de = q.role and de_proche is not distinct from q.proche) or (vers = q.role and vers_proche is not distinct from q.proche)
      or (q.role = 'parent' and (de = 'peluche' or vers = 'peluche')));
  if not found then raise exception 'ecrit_introuvable' using errcode = 'P0002'; end if;
  if not beya.est_membre(q.famille) then raise exception 'club' using errcode = 'BB001'; end if;
  select texte into v_deja from beya.ecrit_traductions where ecrit_id = p_id and langue = p_langue;
  if v_deja is null and (select count(*) from beya.ecrit_traductions t join public.ecrits x on x.id = t.ecrit_id
      where x.famille_id = q.famille and t.le > now() - interval '24 hours') >= 300 then
    raise exception 'trop_de_traductions' using errcode = '57014';
  end if;
  return jsonb_build_object('texte', e.texte, 'deja', v_deja);
end $$;

create function public.ecrit_traduction_garder(p_id uuid, p_langue text, p_texte text) returns void
language sql security definer set search_path = '' as $$
  insert into beya.ecrit_traductions (ecrit_id, langue, texte) values (p_id, p_langue, left(p_texte, 2000))
  on conflict (ecrit_id, langue) do update set texte = excluded.texte, le = now();
$$;

-- ---------- Lire : la liste dit aussi si c'est l'heure calme, et ce que l'organisateur a réglé ----------

create or replace function public.ecrits_conversations(p_jeton text default null, p_peluche uuid default null, p_secret text default null) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare q beya.acces := beya.qui(p_jeton, p_peluche, p_secret); f public.familles; v_conversations jsonb; v_enfant jsonb := '[]'::jsonb;
begin
  select * into f from public.familles where id = q.famille;
  with bouts as (
    select 'parent'::text as avec, null::uuid as proche, f.prenom_parent as prenom, 0 as rang, null::timestamptz as le where q.role <> 'parent'
    union all
    select 'peluche', null, f.prenom_enfant, 1, null where q.role <> 'peluche'
    union all
    select 'proche', p.id, p.prenom, 2, p.cree_le from public.proches p
      where p.famille_id = q.famille and p.id is distinct from q.proche and (q.role <> 'proche' or f.appels_membres)
  )
  select coalesce(jsonb_agg(jsonb_build_object('avec', b.avec, 'proche', b.proche, 'prenom', b.prenom,
      'dernier', (select jsonb_build_object('texte', e.texte, 'sorte', e.sorte, 'cree_le', e.cree_le, 'a_moi', e.de = q.role and e.de_proche is not distinct from q.proche)
        from public.ecrits e
        where e.famille_id = q.famille and e.supprime_le is null and beya.ecrit_entre(e, q.role, q.proche, b.avec, b.proche)
        order by e.cree_le desc, e.id limit 1),
      'non_lus', (select count(*) from public.ecrits e
        where e.famille_id = q.famille and e.supprime_le is null and e.lu_le is null
          and e.vers = q.role and e.vers_proche is not distinct from q.proche and e.de = b.avec and e.de_proche is not distinct from b.proche),
      'reaction', (select jsonb_build_object('signe', e.reaction, 'le', e.reaction_le, 'ecrit', e.id) from public.ecrits e
        where e.famille_id = q.famille and e.supprime_le is null and e.reaction is not null
          and e.de = q.role and e.de_proche is not distinct from q.proche and e.vers = b.avec and e.vers_proche is not distinct from b.proche
        order by e.reaction_le desc limit 1))
    order by b.rang, b.le, b.proche), '[]'::jsonb)
  into v_conversations from bouts b;
  if q.role = 'parent' then
    select coalesce(jsonb_agg(jsonb_build_object('proche', p.id, 'prenom', p.prenom,
        'dernier', (select jsonb_build_object('texte', e.texte, 'sorte', e.sorte, 'cree_le', e.cree_le, 'de', e.de)
          from public.ecrits e
          where e.famille_id = q.famille and e.supprime_le is null and beya.ecrit_entre(e, 'peluche', null, 'proche', p.id)
          order by e.cree_le desc, e.id limit 1),
        'total', (select count(*) from public.ecrits e where e.famille_id = q.famille and beya.ecrit_entre(e, 'peluche', null, 'proche', p.id)))
      order by p.cree_le, p.id), '[]'::jsonb)
    into v_enfant from public.proches p where p.famille_id = q.famille;
  end if;
  return jsonb_build_object('moi', q.role, 'conversations', v_conversations, 'enfant', v_enfant,
    'calme', beya.calme(q.famille), 'club', beya.est_membre(q.famille),
    'calme_reglage', case when q.role = 'parent' and f.calme_debut is not null
      then jsonb_build_object('debut', to_char(f.calme_debut, 'HH24:MI'), 'fin', to_char(f.calme_fin, 'HH24:MI')) end);
end $$;

create or replace function beya.menage_ecrits() returns void
language sql security definer set search_path = '' as $$
  delete from public.ecrits where cree_le < now() - interval '1 year' or supprime_le < now() - interval '30 days';
  delete from beya.ecrit_envois where le < now() - interval '2 days';
  delete from beya.ecrit_depots where cree_le < now() - interval '2 hours';
$$;

revoke all on all functions in schema beya from public, anon, authenticated;
revoke all on function public.ecrit_envoyer(text, text, uuid, text, uuid, text, text, uuid), public.ecrit_saisie(text, uuid, text, uuid, text),
  public.ecrit_photo_preparer(text, uuid, integer, text, text, uuid, text, uuid), public.ecrit_photo_confirmer(uuid, text, uuid, text),
  public.ecrit_photos_lire(uuid[], text, uuid, text, uuid), public.ecrit_programmer(text, text, timestamptz, uuid, text, uuid, text, text),
  public.ecrits_prevus(text, uuid, text, uuid, text), public.ecrit_prevu_annuler(uuid, text, uuid, text),
  public.ecrit_a_traduire(uuid, text, text, uuid, text, uuid), public.ecrit_traduction_garder(uuid, text, text), public.cercle_calme(time, time, text)
  from public, anon, authenticated;
grant execute on function public.ecrit_envoyer(text, text, uuid, text, uuid, text, text, uuid), public.ecrit_saisie(text, uuid, text, uuid, text),
  public.ecrit_photo_confirmer(uuid, text, uuid, text), public.ecrit_programmer(text, text, timestamptz, uuid, text, uuid, text, text),
  public.ecrits_prevus(text, uuid, text, uuid, text), public.ecrit_prevu_annuler(uuid, text, uuid, text) to anon, authenticated;
grant execute on function public.cercle_calme(time, time, text) to authenticated;
grant execute on function public.ecrit_photo_preparer(text, uuid, integer, text, text, uuid, text, uuid), public.ecrit_photos_lire(uuid[], text, uuid, text, uuid),
  public.ecrit_a_traduire(uuid, text, text, uuid, text, uuid), public.ecrit_traduction_garder(uuid, text, text) to service_role;
