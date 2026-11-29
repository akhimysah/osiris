-- BeyaBear's : durcissement du chantier 2 après relecture.

-- ---------- Club ----------

alter table public.familles add column stripe_abonnement text;

-- Membre : à l'essai, actif, ou en retard de paiement tant que Stripe relance la carte. Garde-fou : si plus
-- aucune nouvelle de Stripe n'arrive, l'état cesse de valoir trente jours après la fin de la période payée.
create or replace function beya.est_membre(p_famille uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select club_etat in ('trialing', 'active', 'past_due') and (club_fin is null or club_fin > now() - interval '30 days')
                   from public.familles where id = p_famille), false);
$$;

-- Un seul essai : ni pour une adresse qui l'a déjà eu, ni pour une famille qui a déjà eu un abonnement.
create or replace function public.club_etat() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_famille uuid := beya.ma_famille_id(); v_email text;
begin
  select email into v_email from auth.users where id = (select auth.uid());
  return (
    select jsonb_build_object('membre', beya.est_membre(f.id), 'etat', f.club_etat, 'fin', f.club_fin, 'resiliation', f.club_resiliation,
      'essai_disponible', f.stripe_abonnement is null and f.club_etat is null
        and not exists (select 1 from beya.essais_utilises where empreinte = beya.empreinte_email(v_email)))
    from public.familles f where f.id = v_famille);
end $$;

create or replace function public.club_dossier(p_parent uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('famille', f.id, 'client', f.stripe_client, 'email', u.email, 'membre', beya.est_membre(f.id),
    'essai_disponible', f.stripe_abonnement is null and f.club_etat is null
      and not exists (select 1 from beya.essais_utilises where empreinte = beya.empreinte_email(u.email)))
  from public.familles f join auth.users u on u.id = f.parent where f.parent = p_parent;
$$;

-- Applique l'état d'un abonnement. La famille est retrouvée par son client Stripe ou, si le client n'est pas
-- encore rattaché (Stripe annonce souvent l'abonnement avant la fin du paiement), par l'identifiant de famille
-- que notre serveur a inscrit dans l'abonnement au moment du paiement.
drop function public.club_appliquer(text, text, timestamptz, boolean, timestamptz, boolean);
create function public.club_appliquer(p_client text, p_etat text, p_fin timestamptz, p_resiliation boolean, p_le timestamptz, p_essai boolean,
  p_abonnement text default null, p_famille uuid default null) returns boolean
language plpgsql security definer set search_path = '' as $$
declare f public.familles; v_email text;
begin
  select * into f from public.familles where stripe_client = p_client for update;
  if not found and p_famille is not null then
    perform public.club_lier(p_famille, p_client);
    select * into f from public.familles where stripe_client = p_client for update;
  end if;
  if f.id is null then return false; end if;
  if f.club_evenement_le is not null and p_le < f.club_evenement_le then return false; end if;
  -- La fin d'un ancien abonnement ne coupe pas celui qui est en cours.
  if f.stripe_abonnement is not null and p_abonnement is not null and p_abonnement <> f.stripe_abonnement
     and p_etat not in ('trialing', 'active', 'past_due') and beya.est_membre(f.id) then
    return false;
  end if;
  update public.familles set club_etat = p_etat, club_fin = p_fin, club_resiliation = coalesce(p_resiliation, false), club_evenement_le = p_le,
    stripe_abonnement = coalesce(p_abonnement, stripe_abonnement) where id = f.id;
  if p_essai then
    select email into v_email from auth.users where id = f.parent;
    insert into beya.essais_utilises (empreinte) values (beya.empreinte_email(v_email)) on conflict do nothing;
  end if;
  perform realtime.send('{}'::jsonb, 'club', f.canal, false);
  return true;
end $$;
revoke all on function public.club_appliquer(text, text, timestamptz, boolean, timestamptz, boolean, text, uuid) from public, anon, authenticated;
grant execute on function public.club_appliquer(text, text, timestamptz, boolean, timestamptz, boolean, text, uuid) to service_role;

-- Supprimer son compte passe désormais par la fonction « club-paiement », qui résilie d'abord l'abonnement.
-- L'ancienne porte directe est fermée : elle aurait laissé un abonnement débité sans compte.
revoke all on function public.supprimer_mon_compte() from public, anon, authenticated;

-- ---------- Messages ----------

create or replace function public.message_preparer(p_sorte text, p_duree integer, p_poids integer, p_type text, p_proche uuid default null,
  p_jeton text default null, p_peluche uuid default null, p_secret text default null, p_parent uuid default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare q beya.acces := beya.qui(p_jeton, p_peluche, p_secret, p_parent);
  v_proche uuid; v_sens text; v_id uuid := gen_random_uuid(); v_chemin text; v_ancien uuid;
begin
  if q.role = 'parent' then
    raise exception 'envoi_reserve' using errcode = '42501';
  end if;
  -- Laisser un message fait partie du Club.
  if not beya.est_membre(q.famille) then
    raise exception 'club' using errcode = 'BB001';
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
  -- Les envois jamais terminés (page fermée, réseau coupé) ne comptent pas dans les limites : ils sont effacés
  -- au bout de deux heures, durée de vie de leur adresse d'envoi, et on n'en garde jamais plus de cinq en attente.
  delete from public.messages where famille_id = q.famille and not pret and cree_le < now() - interval '2 hours';
  if (select count(*) from public.messages where famille_id = q.famille and not pret) >= 5 then
    raise exception 'trop_d_envois_en_attente' using errcode = '57014';
  end if;
  if (select count(*) from public.messages where famille_id = q.famille and pret and sens = v_sens
        and (v_sens = 'vers_proche' or proche_id = v_proche) and cree_le > now() - interval '24 hours') >= 20 then
    raise exception 'trop_d_envois' using errcode = '57014';
  end if;
  if (select coalesce(sum((metadata ->> 'size')::bigint), 0) from storage.objects where bucket_id = 'messages') >= 800 * 1024 * 1024 then
    raise warning 'beya : stockage des messages presque plein, envois refusés';
    raise exception 'stockage_plein' using errcode = '54000';
  end if;
  -- 30 messages gardés par famille : le plus ancien déjà regardé cède sa place, sinon la boîte est pleine.
  if (select count(*) from public.messages where famille_id = q.famille and pret) >= 30 then
    select id into v_ancien from public.messages where famille_id = q.famille and lu_le is not null order by cree_le limit 1;
    if not found then raise exception 'boite_pleine' using errcode = '54000'; end if;
    delete from public.messages where id = v_ancien;
  end if;
  v_chemin := q.famille::text || '/' || v_id::text || case when p_type like '%/mp4' then '.mp4' else '.webm' end;
  insert into public.messages (id, famille_id, proche_id, sens, sorte, duree_s, poids, type, chemin)
  values (v_id, q.famille, v_proche, v_sens, p_sorte, p_duree, p_poids, p_type, v_chemin);
  return jsonb_build_object('id', v_id, 'chemin', v_chemin);
end $$;

-- Fichiers restés dans le stockage sans fiche (envoi arrivé après le ménage) : à effacer.
create function public.fichiers_orphelins() returns text[]
language sql stable security definer set search_path = '' as $$
  select coalesce(array(
    select o.name from storage.objects o
    where o.bucket_id = 'messages' and o.created_at < now() - interval '3 hours'
      and not exists (select 1 from public.messages m where m.chemin = o.name)
    limit 100), '{}');
$$;
revoke all on function public.fichiers_orphelins() from public, anon, authenticated;
grant execute on function public.fichiers_orphelins() to service_role;

-- Chaque nuit, après l'effacement des fiches, la fonction « messages » est appelée pour effacer les fichiers.
create extension if not exists pg_net;
select cron.schedule('beya-menage-fichiers', '27 3 * * *', $cron$
  select net.http_post(
    url := 'https://bhvnhgyutxtbfydersda.supabase.co/functions/v1/messages',
    headers := '{"Content-Type": "application/json", "apikey": "sb_publishable_fQan965S462Bf8FpnAzE1A_AMsAXEfH"}'::jsonb,
    body := '{"action": "menage"}'::jsonb);
$cron$);

-- ---------- Traduction ----------

-- Le compteur ne repose plus sur un identifiant choisi par l'appareil mais sur l'accès vérifié : le proche,
-- la peluche ou le parent. Sans accès reconnu, pas de traduction. Les membres ont leur propre budget du jour,
-- distinct du plafond global qui protège l'essai gratuit.
create or replace function public.prendre_jeton_v2(p_appareil text, p_appel uuid, p_jeton text default null, p_peluche uuid default null,
  p_secret text default null, p_parent uuid default null, lim_tout integer default 80) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare d date := (now() at time zone 'utc')::date; q beya.acces; v_membre boolean := false; s public.traduction_seances; n_tout integer;
  v_appel uuid := coalesce(p_appel, '00000000-0000-0000-0000-000000000000'); v_duree interval := interval '15 minutes'; v_qui text;
begin
  begin
    q := beya.qui(p_jeton, p_peluche, p_secret, p_parent);
  exception when sqlstate 'P0002' then
    return jsonb_build_object('resultat', 'quota', 'membre', false);
  end;
  v_membre := beya.est_membre(q.famille);
  v_qui := case q.role when 'proche' then 'p:' || q.proche::text when 'peluche' then 'l:' || p_peluche::text else 'u:' || q.famille::text end;
  if v_membre then v_duree := interval '60 minutes'; end if;
  perform pg_advisory_xact_lock(hashtext('traduction_quota'));
  if not v_membre then
    select coalesce(max(n), 0) into n_tout from public.traduction_quota where jour = d and cle = 'tout';
    if n_tout >= lim_tout then return jsonb_build_object('resultat', 'tout', 'membre', false); end if;
  end if;

  select * into s from public.traduction_seances where jour = d and appareil = v_qui and appel = v_appel;
  if found then
    if now() - s.debut > v_duree or s.jetons >= 12 then
      return jsonb_build_object('resultat', 'duree', 'membre', v_membre);
    end if;
    update public.traduction_seances set jetons = jetons + 1 where jour = d and appareil = v_qui and appel = v_appel;
  else
    if v_membre then
      if (select count(*) from public.traduction_seances where jour = d and famille_id = q.famille) >= 30 then
        return jsonb_build_object('resultat', 'quota', 'membre', true);
      end if;
    elsif exists (select 1 from public.traduction_seances where jour = d and appareil = v_qui) then
      return jsonb_build_object('resultat', 'quota', 'membre', false);
    end if;
    insert into public.traduction_seances (jour, appareil, appel, famille_id) values (d, v_qui, v_appel, q.famille);
  end if;
  if not v_membre then
    insert into public.traduction_quota (jour, cle, n) values (d, 'tout', 1)
    on conflict (jour, cle) do update set n = public.traduction_quota.n + 1;
  end if;
  delete from public.traduction_seances where jour < d - 30;
  return jsonb_build_object('resultat', 'ok', 'membre', v_membre);
end $$;
