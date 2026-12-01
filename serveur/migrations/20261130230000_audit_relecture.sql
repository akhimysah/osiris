-- BeyaBear's : connexion passée d'un écran à l'autre et journal des pannes, après relecture.
-- 1. Le passage est lié à l'adresse e-mail demandée, et ne vaut que pour une connexion faite APRÈS sa demande :
--    un lien fabriqué et un nombre envoyés à une personne déjà connectée ne passent aucune connexion.
-- 2. Trois essais pour le nombre, pas cinq. Un jeton déposé ne se prend que pendant un quart d'heure.
-- 3. Trop de passages en attente : les plus anciens cèdent la place, personne n'est bloqué.
-- 4. Le journal des pannes efface ce qui ressemble à une adresse e-mail, à un jeton ou à une longue clé.

alter table beya.connexions add column email text not null default '';
create index on beya.incidents (cree_le);

drop function public.connexion_ouvrir(text);
create function public.connexion_ouvrir(p_passe text, p_email text) returns text
language plpgsql security definer set search_path = '' as $$
declare v_relai text; v_nombre text; v_email text := encode(sha256(convert_to(lower(btrim(coalesce(p_email, ''))), 'utf8')), 'hex');
begin
  if p_passe is null or p_passe !~ '^[0-9a-f]{32,64}$' or coalesce(btrim(p_email), '') = '' then raise exception 'passe' using errcode = '22023'; end if;
  delete from beya.connexions where cree_le < now() - interval '15 minutes';
  if (select count(*) from beya.connexions) >= 500 then
    delete from beya.connexions where relai in (select relai from beya.connexions order by cree_le limit 50);
  end if;
  v_relai := encode(sha256(convert_to(p_passe, 'utf8')), 'hex');
  v_nombre := (('x' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 6))::bit(24)::int % 90 + 10)::text;
  insert into beya.connexions (relai, nombre, email) values (v_relai, v_nombre, v_email)
    on conflict (relai) do update set cree_le = beya.connexions.cree_le returning nombre into v_nombre;
  return v_nombre;
end $$;

-- p_email et p_connecte_le : l'adresse et l'heure de connexion du navigateur où le lien s'est ouvert, lues par la
-- fonction du serveur sur sa session. Réservée à la fonction du serveur.
drop function public.connexion_verifier(text, text);
create function public.connexion_verifier(p_relai text, p_nombre text, p_email text, p_connecte_le timestamptz) returns text
language plpgsql security definer set search_path = '' as $$
declare v beya.connexions;
begin
  select * into v from beya.connexions where relai = p_relai and cree_le > now() - interval '15 minutes' for update;
  if not found then return 'ancien'; end if;
  if v.email <> encode(sha256(convert_to(lower(btrim(coalesce(p_email, ''))), 'utf8')), 'hex')
     or p_connecte_le is null or p_connecte_le < v.cree_le - interval '30 seconds' then
    return 'ancien';
  end if;
  if v.jeton is not null then return 'fait'; end if;
  if v.essais >= 3 then return 'trop'; end if;
  if v.nombre is distinct from btrim(coalesce(p_nombre, '')) then
    update beya.connexions set essais = essais + 1 where relai = p_relai;
    return 'faux';
  end if;
  return 'bon';
end $$;

create or replace function public.connexion_prendre(p_passe text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_relai text; v_jeton text;
begin
  if p_passe is null or p_passe !~ '^[0-9a-f]{32,64}$' then return jsonb_build_object('etat', 'fini'); end if;
  v_relai := encode(sha256(convert_to(p_passe, 'utf8')), 'hex');
  delete from beya.connexions where relai = v_relai and cree_le <= now() - interval '15 minutes';
  delete from beya.connexions where relai = v_relai and jeton is not null returning jeton into v_jeton;
  if v_jeton is not null then return jsonb_build_object('etat', 'pret', 'jeton', v_jeton); end if;
  if exists (select 1 from beya.connexions where relai = v_relai) then return jsonb_build_object('etat', 'attente'); end if;
  return jsonb_build_object('etat', 'fini');
end $$;

create or replace function public.incident(p_ou text, p_quoi text) returns void
language plpgsql security definer set search_path = '' as $$
declare v_entetes json := nullif(current_setting('request.headers', true), '')::json; v_quoi text := left(btrim(coalesce(p_quoi, '')), 300);
begin
  if coalesce(btrim(p_ou), '') = '' or v_quoi = '' then return; end if;
  -- Rien de personnel : une adresse e-mail, un jeton de session ou une longue clé sont remplacés par « … ».
  v_quoi := regexp_replace(v_quoi, '[^[:space:]@"''<>(),:]+@[^[:space:]@"''<>(),:]+', '…', 'g');
  v_quoi := regexp_replace(v_quoi, 'eyJ[A-Za-z0-9_.-]+', '…', 'g');
  v_quoi := regexp_replace(v_quoi, '[0-9A-Fa-f-]{24,}', '…', 'g');
  delete from beya.incidents where cree_le < now() - interval '14 days';
  if (select count(*) from beya.incidents where cree_le > now() - interval '1 hour') >= 300 then return; end if;
  insert into beya.incidents (ou, quoi, appareil, site) values (left(btrim(p_ou), 40), v_quoi,
    left(coalesce(v_entetes->>'user-agent', ''), 200), left(split_part(coalesce(v_entetes->>'origin', v_entetes->>'referer', ''), '?', 1), 120));
end $$;

revoke all on all tables in schema beya from public, anon, authenticated;
revoke all on function public.connexion_ouvrir(text, text), public.connexion_verifier(text, text, text, timestamptz) from public, anon, authenticated;
grant execute on function public.connexion_ouvrir(text, text) to anon, authenticated;
grant execute on function public.connexion_verifier(text, text, text, timestamptz) to service_role;
