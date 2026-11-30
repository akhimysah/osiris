-- BeyaBear's : un membre du cercle peut appeler un autre membre, sans passer par la peluche.
-- La sonnerie d'un membre porte désormais, quand un autre membre l'appelle, l'identifiant et le prénom de l'appelant.

create function public.membre_sonner(p_jeton text, p_vers uuid, p_appel uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v public.proches := beya.proche(p_jeton); v_vers public.proches;
begin
  if p_vers = v.id then raise exception 'soi_meme' using errcode = '22023'; end if;
  select * into v_vers from public.proches where id = p_vers and famille_id = v.famille_id for update;
  if not found then raise exception 'proche_introuvable' using errcode = 'P0002'; end if;
  -- Quelqu'un d'autre est déjà en train de le faire sonner.
  if beya.sonnerie_en_cours(v_vers.sonnerie) is not null and v_vers.sonnerie ->> 'proche' is distinct from v.id::text then
    raise exception 'occupe' using errcode = '55006';
  end if;
  perform beya.pas_trop_vite(v_vers.sonnerie);
  perform beya.noter_appel(p_appel, v.famille_id);
  update public.proches set sonnerie = jsonb_build_object('appel', p_appel, 'proche', v.id, 'nom', v.prenom, 'le', now()) where id = p_vers;
  perform realtime.send(jsonb_build_object('appel', p_appel, 'proche', v.id, 'nom', v.prenom), 'sonne', beya.canal_proche(v_vers.jeton_empreinte), false);
end $$;

-- L'appelant renonce, ou la sonnerie est restée sans réponse : « appel manqué » chez le membre appelé.
create function public.membre_annuler(p_jeton text, p_vers uuid, p_appel uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v public.proches := beya.proche(p_jeton); v_empreinte text;
begin
  update public.proches set sonnerie = null
  where id = p_vers and famille_id = v.famille_id and sonnerie ->> 'appel' = p_appel::text and sonnerie ->> 'proche' = v.id::text
  returning jeton_empreinte into v_empreinte;
  if not found then return; end if;
  perform realtime.send(jsonb_build_object('appel', p_appel), 'annule', beya.canal_proche(v_empreinte), false);
  delete from public.appels where id = p_appel;
  perform beya.notifier(p_vers, null, jsonb_build_object('type', 'manque', 'appel', p_appel, 'de', v.prenom));
end $$;

-- La fiche d'un membre donne aussi les autres membres du cercle, qu'il peut appeler.
create or replace function public.proche_etat(p_jeton text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v public.proches := beya.proche(p_jeton);
begin
  return (
    select jsonb_build_object('id', v.id, 'prenom', v.prenom, 'enfant', f.prenom_enfant, 'membre', beya.est_membre(f.id),
      'sonnerie', beya.sonnerie_en_cours(v.sonnerie),
      'membres', coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'prenom', p.prenom) order by p.prenom, p.id)
                           from public.proches p where p.famille_id = v.famille_id and p.id <> v.id), '[]'::jsonb))
    from public.familles f where f.id = v.famille_id);
end $$;

-- La notification d'appel porte le prénom de celui qui appelle : un autre membre, ou la peluche.
create or replace function beya.sonnerie_proche() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.sonnerie is not null and (old.sonnerie is null or old.sonnerie ->> 'appel' is distinct from new.sonnerie ->> 'appel') then
    perform beya.notifier(new.id, null, jsonb_build_object('type', 'appel', 'appel', new.sonnerie ->> 'appel',
      'de', coalesce(new.sonnerie ->> 'nom', nullif((select prenom_enfant from public.familles where id = new.famille_id), ''), 'BeyaBear’s')));
  end if;
  return new;
end $$;

-- Retirer un membre arrête aussi les sonneries qu'il avait lancées, vers la peluche comme vers un autre membre.
create or replace function public.retirer_proche(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v_famille uuid := beya.ma_famille_id(); v_canal text; v_appel text; v record;
begin
  delete from public.proches where id = p_id and famille_id = v_famille;
  if not found then raise exception 'proche_introuvable' using errcode = 'P0002'; end if;
  select canal, sonnerie ->> 'appel' into v_canal, v_appel from public.familles where id = v_famille and sonnerie ->> 'proche' = p_id::text for update;
  if found then
    update public.familles set sonnerie = null where id = v_famille;
    perform realtime.send(jsonb_build_object('appel', v_appel), 'annule', v_canal, false);
  end if;
  for v in select id, jeton_empreinte, sonnerie ->> 'appel' as appel from public.proches
           where famille_id = v_famille and sonnerie ->> 'proche' = p_id::text for update loop
    update public.proches set sonnerie = null where id = v.id;
    perform realtime.send(jsonb_build_object('appel', v.appel), 'annule', beya.canal_proche(v.jeton_empreinte), false);
  end loop;
end $$;

revoke all on all functions in schema beya from public, anon, authenticated;
revoke all on function public.membre_sonner(text, uuid, uuid), public.membre_annuler(text, uuid, uuid) from public, anon, authenticated;
grant execute on function public.membre_sonner(text, uuid, uuid), public.membre_annuler(text, uuid, uuid) to anon, authenticated;
