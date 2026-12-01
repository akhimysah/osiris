-- BeyaBear's : un relais vidéo à soi (TURN), installé sur le serveur qui héberge le site (serveur/vps/relais.sh).
-- Quand deux réseaux ne peuvent pas se joindre directement (4G, 5G, certaines box), l'appel passe par ce relais.
-- Sa clé est fabriquée sur le serveur du relais et déposée ici par lui : elle ne passe par aucune discussion ni
-- aucun fichier du dépôt. La fonction relais-jeton la lit pour délivrer des identifiants valables une heure.

create table beya.relais (
  id int primary key default 1 check (id = 1),
  hote text,
  secret text,
  maj_le timestamptz,
  depot_empreinte text,
  depot_le timestamptz
);
alter table beya.relais enable row level security;
insert into beya.relais (id) values (1);

-- Dépôt de la clé par le serveur du relais. Il présente un passe à usage unique, dont l'empreinte a été posée ici
-- à la main dans les dix minutes qui précèdent ; sans cela, rien n'est accepté.
create function public.relais_enregistrer(p_passe text, p_hote text, p_secret text) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  if p_passe is null or p_passe !~ '^[0-9a-f]{48,64}$' or p_hote is null or p_hote !~ '^[a-z0-9.-]{4,80}$'
     or p_secret is null or p_secret !~ '^[A-Za-z0-9]{32,128}$' then
    return false;
  end if;
  update beya.relais set hote = p_hote, secret = p_secret, maj_le = now(), depot_empreinte = null, depot_le = null
    where id = 1 and depot_empreinte = encode(sha256(convert_to(p_passe, 'utf8')), 'hex') and depot_le > now() - interval '10 minutes';
  return found;
end $$;

-- Réservée à la fonction relais-jeton.
create function public.relais_lire() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('hote', hote, 'secret', secret) from beya.relais where id = 1 and secret is not null and hote is not null;
$$;

revoke all on all tables in schema beya from public, anon, authenticated;
revoke all on function public.relais_enregistrer(text, text, text), public.relais_lire() from public, anon, authenticated;
grant execute on function public.relais_enregistrer(text, text, text) to anon;
grant execute on function public.relais_lire() to service_role;
