-- BeyaBear's : Messages, la messagerie du cercle. Des écrits à deux : l'organisateur, la peluche (l'enfant) ou un
-- membre (un « proche ») d'un côté, un autre de ces trois de l'autre. Rien n'est lisible hors des deux personnes,
-- sauf par l'organisateur pour les conversations de l'enfant. La table n'est atteinte que par les fonctions
-- ci-dessous, qui vérifient l'accès (lien d'un membre, secret d'une peluche, session de l'organisateur).

create table public.ecrits (
  id uuid primary key default gen_random_uuid(),
  famille_id uuid not null references public.familles (id) on delete cascade,
  de text not null check (de in ('parent', 'proche', 'peluche')),
  de_proche uuid references public.proches (id) on delete cascade,
  vers text not null check (vers in ('parent', 'proche', 'peluche')),
  vers_proche uuid references public.proches (id) on delete cascade,
  texte text not null check (char_length(texte) between 1 and 500),
  cree_le timestamptz not null default now(),
  lu_le timestamptz,
  -- Écrit à l'enfant (ou par lui) puis supprimé par son expéditeur : caché aux deux, gardé 30 jours pour l'organisateur.
  supprime_le timestamptz,
  check ((de = 'proche') = (de_proche is not null)),
  check ((vers = 'proche') = (vers_proche is not null)),
  check (de <> vers or (de = 'proche' and de_proche <> vers_proche))
);
create index ecrits_famille on public.ecrits (famille_id, cree_le desc);
create index ecrits_de_proche on public.ecrits (de_proche);
create index ecrits_vers_proche on public.ecrits (vers_proche);
alter table public.ecrits enable row level security;
revoke all on public.ecrits from public, anon, authenticated;

-- L'organisateur reçoit ses signaux sur un canal à lui, dont le nom n'est donné qu'à sa session.
alter table public.familles add column canal_parent text not null default 'beya-' || encode(extensions.gen_random_bytes(32), 'hex');

-- ---------- Aides ----------

-- Cet écrit est-il échangé entre ces deux bouts (dans un sens ou dans l'autre) ?
create function beya.ecrit_entre(e public.ecrits, p_a text, p_a_proche uuid, p_b text, p_b_proche uuid) returns boolean
language sql immutable set search_path = '' as $$
  select (e.de = p_a and e.de_proche is not distinct from p_a_proche and e.vers = p_b and e.vers_proche is not distinct from p_b_proche)
      or (e.de = p_b and e.de_proche is not distinct from p_b_proche and e.vers = p_a and e.vers_proche is not distinct from p_a_proche);
$$;

-- L'appelant peut-il converser avec ce bout ? Deux membres entre eux : seulement si l'organisateur l'autorise.
create function beya.ecrit_permis(q beya.acces, p_avec text, p_avec_proche uuid) returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  if p_avec is null or p_avec not in ('parent', 'proche', 'peluche') or (p_avec = 'proche') <> (p_avec_proche is not null) then
    raise exception 'destinataire_invalide' using errcode = '22023';
  end if;
  if p_avec = q.role and (q.role <> 'proche' or p_avec_proche = q.proche) then
    raise exception 'soi_meme' using errcode = '22023';
  end if;
  if p_avec = 'proche' then
    perform 1 from public.proches where id = p_avec_proche and famille_id = q.famille;
    if not found then raise exception 'proche_introuvable' using errcode = 'P0002'; end if;
    if q.role = 'proche' and not (select appels_membres from public.familles where id = q.famille) then
      raise exception 'entre_membres_coupe' using errcode = '42501';
    end if;
  end if;
end $$;

-- Prévient un bout que sa messagerie a changé. Ce n'est qu'un signal : l'application relit le serveur.
create function beya.ecrit_signaler(p_famille uuid, p_bout text, p_proche uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v_canal text;
begin
  v_canal := case p_bout
    when 'peluche' then (select canal from public.familles where id = p_famille)
    when 'parent' then (select canal_parent from public.familles where id = p_famille)
    else (select beya.canal_proche(jeton_empreinte) from public.proches where id = p_proche and famille_id = p_famille) end;
  if v_canal is not null then perform realtime.send('{}'::jsonb, 'ecrit', v_canal, false); end if;
exception when others then
  raise warning 'beya : écrit non signalé (%)', sqlerrm;
end $$;

-- ---------- Écrire ----------

create function public.ecrit_envoyer(p_vers text, p_texte text, p_vers_proche uuid default null, p_jeton text default null, p_peluche uuid default null, p_secret text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare q beya.acces := beya.qui(p_jeton, p_peluche, p_secret); v_texte text := btrim(coalesce(p_texte, '')); v public.ecrits; v_rafale boolean; v_nom text;
begin
  perform beya.ecrit_permis(q, p_vers, p_vers_proche);
  -- La peluche n'a pas de clavier : elle n'envoie que des mots tout prêts, donc courts.
  if char_length(v_texte) < 1 or char_length(v_texte) > (case when q.role = 'peluche' then 60 else 500 end) then
    raise exception 'texte_invalide' using errcode = '22023';
  end if;
  if (select count(*) from public.ecrits where famille_id = q.famille and de = q.role and de_proche is not distinct from q.proche
        and cree_le > now() - interval '24 hours') >= 200 then
    raise exception 'trop_d_ecrits' using errcode = '57014';
  end if;
  -- Une rafale au même destinataire ne donne qu'une notification.
  v_rafale := exists (select 1 from public.ecrits where famille_id = q.famille and de = q.role and de_proche is not distinct from q.proche
    and vers = p_vers and vers_proche is not distinct from p_vers_proche and cree_le > now() - interval '2 minutes');
  insert into public.ecrits (famille_id, de, de_proche, vers, vers_proche, texte)
    values (q.famille, q.role, q.proche, p_vers, p_vers_proche, v_texte) returning * into v;
  perform beya.ecrit_signaler(q.famille, p_vers, p_vers_proche);
  if not v_rafale and p_vers <> 'parent' then
    v_nom := case q.role
      when 'proche' then (select prenom from public.proches where id = q.proche)
      when 'peluche' then coalesce(nullif((select prenom_enfant from public.familles where id = q.famille), ''), 'BeyaBear’s')
      else coalesce(nullif((select prenom_parent from public.familles where id = q.famille), ''), 'BeyaBear’s') end;
    -- Même notification que pour un message vidéo ou vocal : « Nouveau message de (prénom) ».
    perform beya.notifier(p_vers_proche, case when p_vers = 'peluche' then q.famille end, jsonb_build_object('type', 'message', 'de', v_nom));
  end if;
  return jsonb_build_object('id', v.id, 'cree_le', v.cree_le);
end $$;

-- ---------- Lire ----------

-- Les personnes à qui l'appelant peut écrire, chacune avec son dernier écrit et ses non-lus.
-- Pour l'organisateur, en plus : les conversations de l'enfant avec chaque membre.
create function public.ecrits_conversations(p_jeton text default null, p_peluche uuid default null, p_secret text default null) returns jsonb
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
      'dernier', (select jsonb_build_object('texte', e.texte, 'cree_le', e.cree_le, 'a_moi', e.de = q.role and e.de_proche is not distinct from q.proche)
        from public.ecrits e
        where e.famille_id = q.famille and e.supprime_le is null and beya.ecrit_entre(e, q.role, q.proche, b.avec, b.proche)
        order by e.cree_le desc, e.id limit 1),
      'non_lus', (select count(*) from public.ecrits e
        where e.famille_id = q.famille and e.supprime_le is null and e.lu_le is null
          and e.vers = q.role and e.vers_proche is not distinct from q.proche and e.de = b.avec and e.de_proche is not distinct from b.proche))
    order by b.rang, b.le, b.proche), '[]'::jsonb)
  into v_conversations from bouts b;
  if q.role = 'parent' then
    select coalesce(jsonb_agg(jsonb_build_object('proche', p.id, 'prenom', p.prenom,
        'dernier', (select jsonb_build_object('texte', e.texte, 'cree_le', e.cree_le, 'de', e.de)
          from public.ecrits e
          where e.famille_id = q.famille and e.supprime_le is null and beya.ecrit_entre(e, 'peluche', null, 'proche', p.id)
          order by e.cree_le desc, e.id limit 1),
        'total', (select count(*) from public.ecrits e where e.famille_id = q.famille and beya.ecrit_entre(e, 'peluche', null, 'proche', p.id)))
      order by p.cree_le, p.id), '[]'::jsonb)
    into v_enfant from public.proches p where p.famille_id = q.famille;
  end if;
  return jsonb_build_object('moi', q.role, 'conversations', v_conversations, 'enfant', v_enfant);
end $$;

-- Une page de 50 écrits d'une conversation, du plus récent au plus ancien. Ceux adressés à l'appelant deviennent
-- lus ; la peluche, elle, les marque un par un quand l'enfant les écoute (ecrit_lu).
create function public.ecrits_lire(p_avec text, p_avec_proche uuid default null, p_avant timestamptz default null, p_jeton text default null, p_peluche uuid default null, p_secret text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare q beya.acces := beya.qui(p_jeton, p_peluche, p_secret); v jsonb;
begin
  perform beya.ecrit_permis(q, p_avec, p_avec_proche);
  with page as (
    select e.*, row_number() over (order by e.cree_le desc, e.id) as rang from public.ecrits e
    where e.famille_id = q.famille and e.supprime_le is null and beya.ecrit_entre(e, q.role, q.proche, p_avec, p_avec_proche)
      and (p_avant is null or e.cree_le < p_avant)
    order by e.cree_le desc, e.id limit 51
  )
  select jsonb_build_object(
    'messages', coalesce(jsonb_agg(jsonb_build_object('id', id, 'de', de, 'texte', texte, 'cree_le', cree_le,
      'a_moi', de = q.role and de_proche is not distinct from q.proche, 'lu', lu_le is not null) order by rang) filter (where rang <= 50), '[]'::jsonb),
    'suite', count(*) > 50)
  into v from page;
  if q.role <> 'peluche' then
    update public.ecrits e set lu_le = now()
    where e.famille_id = q.famille and e.lu_le is null and e.vers = q.role and e.vers_proche is not distinct from q.proche
      and e.de = p_avec and e.de_proche is not distinct from p_avec_proche;
  end if;
  return v;
end $$;

-- L'organisateur relit la conversation de l'enfant avec un membre, écrits supprimés compris. Rien n'est marqué lu.
create function public.ecrits_enfant(p_proche uuid, p_avant timestamptz default null) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare q beya.acces := beya.qui(null, null, null); v jsonb;
begin
  perform 1 from public.proches where id = p_proche and famille_id = q.famille;
  if not found then raise exception 'proche_introuvable' using errcode = 'P0002'; end if;
  with page as (
    select e.*, row_number() over (order by e.cree_le desc, e.id) as rang from public.ecrits e
    where e.famille_id = q.famille and beya.ecrit_entre(e, 'peluche', null, 'proche', p_proche) and (p_avant is null or e.cree_le < p_avant)
    order by e.cree_le desc, e.id limit 51
  )
  select jsonb_build_object(
    'messages', coalesce(jsonb_agg(jsonb_build_object('id', id, 'de', de, 'texte', texte, 'cree_le', cree_le, 'a_moi', false,
      'lu', lu_le is not null, 'supprime', supprime_le is not null) order by rang) filter (where rang <= 50), '[]'::jsonb),
    'suite', count(*) > 50)
  into v from page;
  return v;
end $$;

-- Le destinataire a lu (ou, sur la peluche, écouté) cet écrit.
create function public.ecrit_lu(p_id uuid, p_jeton text default null, p_peluche uuid default null, p_secret text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare q beya.acces := beya.qui(p_jeton, p_peluche, p_secret);
begin
  update public.ecrits set lu_le = coalesce(lu_le, now())
  where id = p_id and famille_id = q.famille and supprime_le is null and vers = q.role and vers_proche is not distinct from q.proche;
  if not found then raise exception 'ecrit_introuvable' using errcode = 'P0002'; end if;
end $$;

-- ---------- Supprimer ----------

-- L'expéditeur supprime son écrit ; l'organisateur supprime tout écrit d'une conversation de l'enfant.
-- Avec l'enfant, la suppression par l'expéditeur cache l'écrit aux deux mais le garde 30 jours pour l'organisateur.
create function public.ecrit_supprimer(p_id uuid, p_jeton text default null, p_peluche uuid default null, p_secret text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare q beya.acces := beya.qui(p_jeton, p_peluche, p_secret); v public.ecrits; v_a_moi boolean; v_enfant boolean;
begin
  select * into v from public.ecrits where id = p_id and famille_id = q.famille for update;
  if not found or (v.supprime_le is not null and q.role <> 'parent') then
    raise exception 'ecrit_introuvable' using errcode = 'P0002';
  end if;
  v_a_moi := v.de = q.role and v.de_proche is not distinct from q.proche;
  v_enfant := v.de = 'peluche' or v.vers = 'peluche';
  if q.role = 'parent' and (v_a_moi or v_enfant) then
    delete from public.ecrits where id = p_id;
  elsif v_a_moi and v_enfant then
    update public.ecrits set supprime_le = now() where id = p_id;
  elsif v_a_moi then
    delete from public.ecrits where id = p_id;
  else
    raise exception 'suppression_reservee' using errcode = '42501';
  end if;
  perform beya.ecrit_signaler(q.famille, v.de, v.de_proche);
  perform beya.ecrit_signaler(q.famille, v.vers, v.vers_proche);
  if v_enfant then perform beya.ecrit_signaler(q.famille, 'parent', null); end if;
end $$;

-- ---------- L'organisateur ----------

create function public.ecrits_canal() returns text
language plpgsql stable security definer set search_path = '' as $$
declare q beya.acces := beya.qui(null, null, null);
begin
  return (select canal_parent from public.familles where id = q.famille);
end $$;

-- ---------- Ménage ----------

-- Un écrit est gardé un an ; un écrit supprimé par son expéditeur, 30 jours.
create function beya.menage_ecrits() returns void
language sql security definer set search_path = '' as $$
  delete from public.ecrits where cree_le < now() - interval '1 year' or supprime_le < now() - interval '30 days';
$$;
select cron.schedule('beya-menage-ecrits', '37 3 * * *', 'select beya.menage_ecrits()');

revoke all on all functions in schema beya from public, anon, authenticated;
revoke all on function public.ecrit_envoyer(text, text, uuid, text, uuid, text), public.ecrits_conversations(text, uuid, text),
  public.ecrits_lire(text, uuid, timestamptz, text, uuid, text), public.ecrits_enfant(uuid, timestamptz),
  public.ecrit_lu(uuid, text, uuid, text), public.ecrit_supprimer(uuid, text, uuid, text), public.ecrits_canal() from public, anon, authenticated;
grant execute on function public.ecrit_envoyer(text, text, uuid, text, uuid, text), public.ecrits_conversations(text, uuid, text),
  public.ecrits_lire(text, uuid, timestamptz, text, uuid, text), public.ecrit_lu(uuid, text, uuid, text),
  public.ecrit_supprimer(uuid, text, uuid, text) to anon, authenticated;
grant execute on function public.ecrits_enfant(uuid, timestamptz), public.ecrits_canal() to authenticated;
