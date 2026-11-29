-- BeyaBear's : notifications sur le téléphone, page fermée (standard Web Push).
-- Un appareil s'abonne au nom d'un proche ou d'une peluche vérifiés. Quand une sonnerie démarre, qu'un appel
-- est manqué ou qu'un message arrive, la base appelle la fonction « notifier », qui chiffre et envoie.

create table public.abonnements_push (
  id uuid primary key default gen_random_uuid(),
  famille_id uuid not null references public.familles (id) on delete cascade,
  proche_id uuid references public.proches (id) on delete cascade,
  peluche_id uuid references public.peluches (id) on delete cascade,
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  cree_le timestamptz not null default now(),
  check ((proche_id is null) <> (peluche_id is null))
);
create index abonnements_push_proche on public.abonnements_push (proche_id);
create index abonnements_push_peluche on public.abonnements_push (peluche_id);
create index abonnements_push_famille on public.abonnements_push (famille_id);
alter table public.abonnements_push enable row level security;
revoke all on public.abonnements_push from public, anon, authenticated;

-- ---------- S'abonner (un proche ou une peluche) ----------

create function public.push_abonner(p_endpoint text, p_p256dh text, p_auth text, p_jeton text default null, p_peluche uuid default null, p_secret text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare q beya.acces := beya.qui(p_jeton, p_peluche, p_secret);
begin
  if q.role = 'parent' then raise exception 'reserve' using errcode = '42501'; end if;
  -- Seuls les services de notification des navigateurs sont acceptés comme destination.
  if p_endpoint is null or char_length(p_endpoint) > 1000
     or p_endpoint !~ '^https://([a-z0-9-]+\.)*(fcm\.googleapis\.com|android\.googleapis\.com|web\.push\.apple\.com|push\.apple\.com|updates\.push\.services\.mozilla\.com|notify\.windows\.com)/'
     or p_p256dh is null or p_p256dh !~ '^[A-Za-z0-9_-]{80,100}$'
     or p_auth is null or p_auth !~ '^[A-Za-z0-9_-]{16,40}$' then
    raise exception 'abonnement_invalide' using errcode = '22023';
  end if;
  -- Un appareil n'a qu'un propriétaire : s'il change de lien, il suit le nouveau.
  delete from public.abonnements_push where endpoint = p_endpoint;
  insert into public.abonnements_push (famille_id, proche_id, peluche_id, endpoint, p256dh, auth)
  values (q.famille, q.proche, case when q.role = 'peluche' then p_peluche end, p_endpoint, p_p256dh, p_auth);
  -- Cinq appareils au plus : les plus anciens cèdent la place.
  delete from public.abonnements_push a where a.id in (
    select id from public.abonnements_push
    where (q.role = 'proche' and proche_id = q.proche) or (q.role = 'peluche' and peluche_id = p_peluche)
    order by cree_le desc, id offset 5);
end $$;

create function public.push_desabonner(p_endpoint text, p_jeton text default null, p_peluche uuid default null, p_secret text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare q beya.acces := beya.qui(p_jeton, p_peluche, p_secret);
begin
  delete from public.abonnements_push where endpoint = p_endpoint
    and ((q.role = 'proche' and proche_id = q.proche) or (q.role = 'peluche' and peluche_id = p_peluche));
end $$;

create function public.push_etat(p_endpoint text, p_jeton text default null, p_peluche uuid default null, p_secret text default null) returns boolean
language plpgsql stable security definer set search_path = '' as $$
declare q beya.acces := beya.qui(p_jeton, p_peluche, p_secret);
begin
  return exists (select 1 from public.abonnements_push where endpoint = p_endpoint
    and ((q.role = 'proche' and proche_id = q.proche) or (q.role = 'peluche' and peluche_id = p_peluche)));
end $$;

-- ---------- Réservé à la fonction « notifier » ----------

-- Les appareils à prévenir : ceux d'un proche, ou ceux des peluches d'une famille.
create function public.push_cibles(p_proche uuid, p_famille uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', id, 'endpoint', endpoint, 'p256dh', p256dh, 'auth', auth)), '[]'::jsonb)
  from public.abonnements_push
  where (p_proche is not null and proche_id = p_proche) or (p_proche is null and p_famille is not null and famille_id = p_famille and peluche_id is not null);
$$;
create function public.push_retirer(p_ids uuid[]) returns void
language sql security definer set search_path = '' as $$
  delete from public.abonnements_push where id = any (p_ids);
$$;
-- La paire de clés du serveur de notifications, gardée dans le coffre. La clé privée n'en sort que pour la fonction.
create function public.push_cles() returns jsonb
language sql stable security definer set search_path = '' as $$
  select decrypted_secret::jsonb from vault.decrypted_secrets where name = 'push_cles' limit 1;
$$;
-- Garde la paire si aucune n'existe encore, et rend celle qui fait foi (deux démarrages simultanés s'accordent).
create function public.push_cles_garder(p_cles jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  perform pg_advisory_xact_lock(hashtext('push_cles'));
  if not exists (select 1 from vault.secrets where name = 'push_cles') then
    perform vault.create_secret(p_cles::text, 'push_cles', 'Clés du serveur de notifications (Web Push)');
  end if;
  return public.push_cles();
end $$;
-- Le secret que la base présente à la fonction « notifier » : personne d'autre ne peut déclencher un envoi.
select vault.create_secret(encode(extensions.gen_random_bytes(32), 'hex'), 'notifier_secret', 'Secret partagé entre la base et la fonction notifier')
where not exists (select 1 from vault.secrets where name = 'notifier_secret');
create function public.notifier_secret() returns text
language sql stable security definer set search_path = '' as $$
  select decrypted_secret from vault.decrypted_secrets where name = 'notifier_secret' limit 1;
$$;

-- ---------- Déclencher une notification ----------

-- Prévient les appareils d'un proche, ou ceux des peluches d'une famille. N'échoue jamais : une notification
-- qui ne part pas ne doit pas empêcher une sonnerie ni un message.
create function beya.notifier(p_proche uuid, p_famille uuid, p_charge jsonb) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if public.push_cibles(p_proche, p_famille) = '[]'::jsonb then return; end if;
  perform net.http_post(
    url := 'https://bhvnhgyutxtbfydersda.supabase.co/functions/v1/notifier',
    headers := jsonb_build_object('Content-Type', 'application/json', 'apikey', 'sb_publishable_fQan965S462Bf8FpnAzE1A_AMsAXEfH'),
    body := jsonb_build_object('secret', public.notifier_secret(), 'proche', p_proche, 'famille', p_famille, 'charge', p_charge));
exception when others then
  raise warning 'beya : notification non envoyée (%)', sqlerrm;
end $$;

-- Une sonnerie démarre vers un proche.
create function beya.sonnerie_proche() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.sonnerie is not null and (old.sonnerie is null or old.sonnerie ->> 'appel' is distinct from new.sonnerie ->> 'appel') then
    perform beya.notifier(new.id, null, jsonb_build_object('type', 'appel', 'appel', new.sonnerie ->> 'appel',
      'de', coalesce(nullif((select prenom_enfant from public.familles where id = new.famille_id), ''), 'BeyaBear’s')));
  end if;
  return new;
end $$;
create trigger proches_sonnerie after update of sonnerie on public.proches for each row execute function beya.sonnerie_proche();

-- Une sonnerie démarre vers les peluches de la famille.
create function beya.sonnerie_famille() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.sonnerie is not null and (old.sonnerie is null or old.sonnerie ->> 'appel' is distinct from new.sonnerie ->> 'appel') then
    perform beya.notifier(null, new.id, jsonb_build_object('type', 'appel', 'appel', new.sonnerie ->> 'appel', 'de', new.sonnerie ->> 'nom'));
  end if;
  return new;
end $$;
create trigger familles_sonnerie after update of sonnerie on public.familles for each row execute function beya.sonnerie_famille();

-- Un message vient d'être déposé.
create function beya.message_pret() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.pret and not old.pret then
    if new.sens = 'vers_proche' then
      perform beya.notifier(new.proche_id, null, jsonb_build_object('type', 'message',
        'de', coalesce(nullif((select prenom_enfant from public.familles where id = new.famille_id), ''), 'BeyaBear’s')));
    else
      perform beya.notifier(null, new.famille_id, jsonb_build_object('type', 'message', 'de', (select prenom from public.proches where id = new.proche_id)));
    end if;
  end if;
  return new;
end $$;
create trigger messages_pret after update of pret on public.messages for each row execute function beya.message_pret();

-- L'appelant renonce (ou la sonnerie est restée sans réponse) : la notification devient « appel manqué ».
create or replace function public.peluche_annuler(p_id uuid, p_secret text, p_proche uuid, p_appel uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v public.peluches := beya.peluche(p_id, p_secret); v_empreinte text;
begin
  update public.proches set sonnerie = null where id = p_proche and famille_id = v.famille_id and sonnerie ->> 'appel' = p_appel::text returning jeton_empreinte into v_empreinte;
  if not found then return; end if;
  perform realtime.send(jsonb_build_object('appel', p_appel), 'annule', beya.canal_proche(v_empreinte), false);
  delete from public.appels where id = p_appel;
  perform beya.notifier(p_proche, null, jsonb_build_object('type', 'manque', 'appel', p_appel,
    'de', coalesce(nullif((select prenom_enfant from public.familles where id = v.famille_id), ''), 'BeyaBear’s')));
end $$;

create or replace function public.proche_annuler(p_jeton text, p_appel uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v public.proches := beya.proche(p_jeton); v_canal text;
begin
  update public.familles set sonnerie = null where id = v.famille_id and sonnerie ->> 'appel' = p_appel::text returning canal into v_canal;
  if not found then return; end if;
  perform realtime.send(jsonb_build_object('appel', p_appel), 'annule', v_canal, false);
  delete from public.appels where id = p_appel;
  perform beya.notifier(null, v.famille_id, jsonb_build_object('type', 'manque', 'appel', p_appel, 'de', v.prenom));
end $$;

revoke all on all functions in schema beya from public, anon, authenticated;
revoke all on function public.push_abonner(text, text, text, text, uuid, text), public.push_desabonner(text, text, uuid, text), public.push_etat(text, text, uuid, text),
  public.push_cibles(uuid, uuid), public.push_retirer(uuid[]), public.push_cles(), public.push_cles_garder(jsonb), public.notifier_secret() from public, anon, authenticated;
grant execute on function public.push_abonner(text, text, text, text, uuid, text), public.push_desabonner(text, text, uuid, text), public.push_etat(text, text, uuid, text) to anon, authenticated;
grant execute on function public.push_cibles(uuid, uuid), public.push_retirer(uuid[]), public.push_cles(), public.push_cles_garder(jsonb), public.notifier_secret() to service_role;
