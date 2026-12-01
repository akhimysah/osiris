-- BeyaBear's : réparations après l'audit du 30 novembre 2026.
-- 1. club_etat ne répond plus par une erreur quand le cercle n'existe pas encore (toute première connexion).
-- 2. Connexion passée d'un écran à l'autre : le lien de l'e-mail s'ouvre souvent dans le navigateur de la messagerie.
--    L'écran qui a demandé l'e-mail affiche un nombre à deux chiffres ; recopié là où le lien s'est ouvert, il
--    connecte aussi le premier écran. Sans ce nombre, un lien reçu sans l'avoir demandé ne connecte personne d'autre.
-- 3. Journal des pannes rencontrées sur les vrais appareils : le message technique et le type d'appareil, sans identité.

create or replace function public.club_etat() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_moi uuid := (select auth.uid()); v_email text; v_etat jsonb;
begin
  if v_moi is null then raise exception 'non_connecte' using errcode = '28000'; end if;
  select email into v_email from auth.users where id = v_moi;
  select jsonb_build_object('membre', beya.est_membre(f.id), 'etat', f.club_etat, 'fin', f.club_fin, 'resiliation', f.club_resiliation,
      'essai_disponible', f.stripe_abonnement is null and f.club_etat is null
        and not exists (select 1 from beya.essais_utilises where empreinte = beya.empreinte_email(v_email)))
    into v_etat from public.familles f where f.parent = v_moi;
  -- Le cercle n'est pas encore créé : l'état d'un compte neuf, sans erreur.
  return coalesce(v_etat, jsonb_build_object('membre', false, 'etat', null, 'fin', null, 'resiliation', false,
    'essai_disponible', not exists (select 1 from beya.essais_utilises where empreinte = beya.empreinte_email(v_email))));
end $$;

create table beya.connexions (
  relai text primary key check (relai ~ '^[0-9a-f]{64}$'),
  nombre text not null,
  essais int not null default 0,
  jeton text,
  cree_le timestamptz not null default now()
);
alter table beya.connexions enable row level security;

-- L'écran qui demande l'e-mail garde un passe secret ; son empreinte (le relai) voyage dans le lien de l'e-mail.
create or replace function public.connexion_ouvrir(p_passe text) returns text
language plpgsql security definer set search_path = '' as $$
declare v_relai text; v_nombre text;
begin
  if p_passe is null or p_passe !~ '^[0-9a-f]{32,64}$' then raise exception 'passe' using errcode = '22023'; end if;
  delete from beya.connexions where cree_le < now() - interval '15 minutes';
  if (select count(*) from beya.connexions) >= 500 then raise exception 'trop' using errcode = '57014'; end if;
  v_relai := encode(sha256(convert_to(p_passe, 'utf8')), 'hex');
  v_nombre := (('x' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 6))::bit(24)::int % 90 + 10)::text;
  insert into beya.connexions (relai, nombre) values (v_relai, v_nombre)
    on conflict (relai) do update set cree_le = beya.connexions.cree_le returning nombre into v_nombre;
  return v_nombre;
end $$;

-- Le nombre recopié là où le lien s'est ouvert : cinq essais au plus. Réservée à la fonction du serveur.
create or replace function public.connexion_verifier(p_relai text, p_nombre text) returns text
language plpgsql security definer set search_path = '' as $$
declare v beya.connexions;
begin
  select * into v from beya.connexions where relai = p_relai and cree_le > now() - interval '15 minutes' for update;
  if not found then return 'ancien'; end if;
  if v.jeton is not null then return 'fait'; end if;
  if v.essais >= 5 then return 'trop'; end if;
  if v.nombre is distinct from btrim(coalesce(p_nombre, '')) then
    update beya.connexions set essais = essais + 1 where relai = p_relai;
    return 'faux';
  end if;
  return 'bon';
end $$;

create or replace function public.connexion_deposer(p_relai text, p_jeton text) returns void
language sql security definer set search_path = '' as $$
  update beya.connexions set jeton = p_jeton where relai = p_relai and jeton is null and cree_le > now() - interval '15 minutes';
$$;

-- L'écran qui attend présente son passe : le jeton de connexion ne sort qu'une fois.
create or replace function public.connexion_prendre(p_passe text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_relai text; v_jeton text;
begin
  if p_passe is null or p_passe !~ '^[0-9a-f]{32,64}$' then return jsonb_build_object('etat', 'fini'); end if;
  v_relai := encode(sha256(convert_to(p_passe, 'utf8')), 'hex');
  delete from beya.connexions where relai = v_relai and jeton is not null returning jeton into v_jeton;
  if v_jeton is not null then return jsonb_build_object('etat', 'pret', 'jeton', v_jeton); end if;
  if exists (select 1 from beya.connexions where relai = v_relai and cree_le > now() - interval '15 minutes') then
    return jsonb_build_object('etat', 'attente');
  end if;
  return jsonb_build_object('etat', 'fini');
end $$;

create table beya.incidents (
  id bigint generated always as identity primary key,
  cree_le timestamptz not null default now(),
  ou text not null,
  quoi text not null,
  appareil text not null default '',
  site text not null default ''
);
alter table beya.incidents enable row level security;

-- Trois cents notes par heure au plus, gardées quatorze jours.
create or replace function public.incident(p_ou text, p_quoi text) returns void
language plpgsql security definer set search_path = '' as $$
declare v_entetes json := nullif(current_setting('request.headers', true), '')::json;
begin
  if coalesce(btrim(p_ou), '') = '' or coalesce(btrim(p_quoi), '') = '' then return; end if;
  delete from beya.incidents where cree_le < now() - interval '14 days';
  if (select count(*) from beya.incidents where cree_le > now() - interval '1 hour') >= 300 then return; end if;
  insert into beya.incidents (ou, quoi, appareil, site) values (left(btrim(p_ou), 40), left(btrim(p_quoi), 300),
    left(coalesce(v_entetes->>'user-agent', ''), 200), left(split_part(coalesce(v_entetes->>'origin', v_entetes->>'referer', ''), '?', 1), 120));
end $$;

revoke all on all tables in schema beya from public, anon, authenticated;
revoke all on all functions in schema beya from public, anon, authenticated;
revoke all on function public.connexion_ouvrir(text), public.connexion_prendre(text), public.connexion_verifier(text, text), public.connexion_deposer(text, text), public.incident(text, text) from public, anon, authenticated;
grant execute on function public.connexion_ouvrir(text), public.connexion_prendre(text), public.incident(text, text) to anon, authenticated;
grant execute on function public.connexion_verifier(text, text), public.connexion_deposer(text, text) to service_role;
