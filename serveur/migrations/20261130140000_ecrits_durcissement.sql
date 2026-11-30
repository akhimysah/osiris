-- BeyaBear's : Messages, après relecture.
-- 1. La limite de 200 écrits par jour et la retenue des notifications se comptaient sur les écrits eux-mêmes :
--    supprimer ses écrits remettait le compteur à zéro. Les envois sont désormais notés à part.
-- 2. Une rafale ne retient la notification que tant que le destinataire n'a pas lu ce qui précède.
-- 3. La suppression « douce » ne vaut qu'entre l'enfant et un membre, là où l'organisateur peut la relire.

-- Un envoi = une ligne, gardée deux jours. Elle ne contient pas le texte.
create table beya.ecrit_envois (
  id bigint generated always as identity primary key,
  famille_id uuid not null references public.familles (id) on delete cascade,
  de text not null,
  de_proche uuid references public.proches (id) on delete cascade,
  vers text not null,
  vers_proche uuid references public.proches (id) on delete cascade,
  le timestamptz not null default now(),
  notifie boolean not null default false
);
create index ecrit_envois_famille on beya.ecrit_envois (famille_id, le desc);
create index ecrit_envois_de_proche on beya.ecrit_envois (de_proche);
create index ecrit_envois_vers_proche on beya.ecrit_envois (vers_proche);
alter table beya.ecrit_envois enable row level security;
revoke all on beya.ecrit_envois from public, anon, authenticated;

create or replace function public.ecrit_envoyer(p_vers text, p_texte text, p_vers_proche uuid default null, p_jeton text default null, p_peluche uuid default null, p_secret text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare q beya.acces := beya.qui(p_jeton, p_peluche, p_secret); v_texte text := btrim(coalesce(p_texte, '')); v public.ecrits; v_notifier boolean; v_nom text;
begin
  perform beya.ecrit_permis(q, p_vers, p_vers_proche);
  -- La peluche n'a pas de clavier : elle n'envoie que des mots tout prêts, donc courts.
  if char_length(v_texte) < 1 or char_length(v_texte) > (case when q.role = 'peluche' then 60 else 500 end) then
    raise exception 'texte_invalide' using errcode = '22023';
  end if;
  -- Un seul envoi à la fois par expéditeur : deux envois simultanés ne passent pas tous deux sous la limite.
  perform pg_advisory_xact_lock(hashtextextended('ecrit:' || q.famille::text || ':' || q.role || ':' || coalesce(q.proche::text, ''), 0));
  if (select count(*) from beya.ecrit_envois where famille_id = q.famille and de = q.role and de_proche is not distinct from q.proche
        and le > now() - interval '24 hours') >= 200 then
    raise exception 'trop_d_ecrits' using errcode = '57014';
  end if;
  -- Une rafale au même destinataire ne donne qu'une notification, tant qu'il n'a pas lu ce qui précède.
  v_notifier := p_vers <> 'parent' and not (
    exists (select 1 from beya.ecrit_envois where famille_id = q.famille and de = q.role and de_proche is not distinct from q.proche
      and vers = p_vers and vers_proche is not distinct from p_vers_proche and notifie and le > now() - interval '2 minutes')
    and exists (select 1 from public.ecrits where famille_id = q.famille and de = q.role and de_proche is not distinct from q.proche
      and vers = p_vers and vers_proche is not distinct from p_vers_proche and lu_le is null and supprime_le is null));
  insert into public.ecrits (famille_id, de, de_proche, vers, vers_proche, texte)
    values (q.famille, q.role, q.proche, p_vers, p_vers_proche, v_texte) returning * into v;
  insert into beya.ecrit_envois (famille_id, de, de_proche, vers, vers_proche, notifie)
    values (q.famille, q.role, q.proche, p_vers, p_vers_proche, v_notifier);
  perform beya.ecrit_signaler(q.famille, p_vers, p_vers_proche);
  if v_notifier then
    v_nom := case q.role
      when 'proche' then (select prenom from public.proches where id = q.proche)
      when 'peluche' then coalesce(nullif((select prenom_enfant from public.familles where id = q.famille), ''), 'BeyaBear’s')
      else coalesce(nullif((select prenom_parent from public.familles where id = q.famille), ''), 'BeyaBear’s') end;
    -- Même notification que pour un message vidéo ou vocal : « Nouveau message de (prénom) ».
    perform beya.notifier(p_vers_proche, case when p_vers = 'peluche' then q.famille end, jsonb_build_object('type', 'message', 'de', v_nom));
  end if;
  return jsonb_build_object('id', v.id, 'cree_le', v.cree_le);
end $$;

-- L'expéditeur supprime son écrit ; l'organisateur supprime tout écrit d'une conversation de l'enfant.
-- Entre l'enfant et un membre, la suppression par l'expéditeur cache l'écrit aux deux mais le garde 30 jours pour
-- l'organisateur, qui relit ces conversations. Partout ailleurs, supprimer efface vraiment.
create or replace function public.ecrit_supprimer(p_id uuid, p_jeton text default null, p_peluche uuid default null, p_secret text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare q beya.acces := beya.qui(p_jeton, p_peluche, p_secret); v public.ecrits; v_a_moi boolean; v_enfant boolean; v_relue boolean;
begin
  select * into v from public.ecrits where id = p_id and famille_id = q.famille for update;
  if not found or (v.supprime_le is not null and q.role <> 'parent') then
    raise exception 'ecrit_introuvable' using errcode = 'P0002';
  end if;
  v_a_moi := v.de = q.role and v.de_proche is not distinct from q.proche;
  v_enfant := v.de = 'peluche' or v.vers = 'peluche';
  v_relue := (v.de = 'peluche' and v.vers = 'proche') or (v.de = 'proche' and v.vers = 'peluche');
  if q.role = 'parent' and (v_a_moi or v_enfant) then
    delete from public.ecrits where id = p_id;
  elsif v_a_moi and v_relue then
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

create or replace function beya.menage_ecrits() returns void
language sql security definer set search_path = '' as $$
  delete from public.ecrits where cree_le < now() - interval '1 year' or supprime_le < now() - interval '30 days';
  delete from beya.ecrit_envois where le < now() - interval '2 days';
$$;

revoke all on all functions in schema beya from public, anon, authenticated;
