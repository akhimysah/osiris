-- BeyaBear's : la traduction en direct selon le Club.
-- Une séance = un appel traduit par un appareil. Les renouvellements de jeton pendant le même appel
-- (toutes les 15 minutes, après une coupure, à un changement de langue) ne sont pas recomptés.
-- Sans abonnement : 1 appel par jour et par appareil, 15 minutes. Membre : 30 appels par jour pour la famille, 60 minutes.
-- L'ancien chemin (prendre_jeton), utilisé par la version en ligne du site, n'est pas modifié.

create table public.traduction_seances (
  jour date not null default ((now() at time zone 'utc'))::date,
  appareil text not null,
  appel uuid not null,
  famille_id uuid,
  debut timestamptz not null default now(),
  jetons integer not null default 1,
  primary key (jour, appareil, appel)
);
create index traduction_seances_famille on public.traduction_seances (jour, famille_id);
alter table public.traduction_seances enable row level security;
revoke all on public.traduction_seances from public, anon, authenticated;

-- Rend { resultat: 'ok' | 'quota' | 'duree' | 'tout', membre }.
create function public.prendre_jeton_v2(p_appareil text, p_appel uuid, p_jeton text default null, p_peluche uuid default null,
  p_secret text default null, p_parent uuid default null, lim_tout integer default 80) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare d date := (now() at time zone 'utc')::date; v_famille uuid; v_membre boolean := false; s public.traduction_seances; n_tout integer;
  v_appel uuid := coalesce(p_appel, '00000000-0000-0000-0000-000000000000'); v_duree interval := interval '15 minutes';
begin
  -- Qui appelle ? Un accès inconnu est traité comme une famille non membre.
  begin
    v_famille := (beya.qui(p_jeton, p_peluche, p_secret, p_parent)).famille;
    v_membre := beya.est_membre(v_famille);
  exception when sqlstate 'P0002' then
    v_famille := null;
  end;
  if v_membre then v_duree := interval '60 minutes'; end if;
  perform pg_advisory_xact_lock(hashtext('traduction_quota'));
  select coalesce(max(n), 0) into n_tout from public.traduction_quota where jour = d and cle = 'tout';
  if n_tout >= lim_tout then return jsonb_build_object('resultat', 'tout', 'membre', v_membre); end if;

  select * into s from public.traduction_seances where jour = d and appareil = p_appareil and appel = v_appel;
  if found then
    if now() - s.debut > v_duree then
      return jsonb_build_object('resultat', 'duree', 'membre', v_membre);
    end if;
    update public.traduction_seances set jetons = jetons + 1 where jour = d and appareil = p_appareil and appel = v_appel;
  else
    if v_membre then
      if (select count(*) from public.traduction_seances where jour = d and famille_id = v_famille) >= 30 then
        return jsonb_build_object('resultat', 'quota', 'membre', true);
      end if;
    elsif exists (select 1 from public.traduction_seances where jour = d and appareil = p_appareil) then
      return jsonb_build_object('resultat', 'quota', 'membre', false);
    end if;
    insert into public.traduction_seances (jour, appareil, appel, famille_id) values (d, p_appareil, v_appel, v_famille);
  end if;
  insert into public.traduction_quota (jour, cle, n) values (d, 'tout', 1)
  on conflict (jour, cle) do update set n = public.traduction_quota.n + 1;
  delete from public.traduction_seances where jour < d - 30;
  return jsonb_build_object('resultat', 'ok', 'membre', v_membre);
end $$;

revoke all on function public.prendre_jeton_v2(text, uuid, text, uuid, text, uuid, integer) from public, anon, authenticated;
grant execute on function public.prendre_jeton_v2(text, uuid, text, uuid, text, uuid, integer) to service_role;
