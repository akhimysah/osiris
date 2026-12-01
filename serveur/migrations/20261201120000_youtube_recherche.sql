-- BeyaBear's : YouTube revient dans l'œil (demande du fondateur, 1er décembre 2026), avec une recherche.
-- La recherche passe par la fonction « youtube » du serveur, qui détient la clé. Chaque recherche neuve coûte cher
-- en quota : les résultats sont gardés sept jours, et le nombre de recherches neuves par jour est plafonné.

create table beya.youtube_cache (
  q text primary key,
  videos jsonb not null,
  le timestamptz not null default now()
);
alter table beya.youtube_cache enable row level security;
create table beya.youtube_jour (
  jour date primary key,
  n int not null default 0
);
alter table beya.youtube_jour enable row level security;

create function public.youtube_cache_lire(p_q text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select videos from beya.youtube_cache where q = p_q and le > now() - interval '7 days';
$$;

create function public.youtube_cache_garder(p_q text, p_videos jsonb) returns void
language plpgsql security definer set search_path = '' as $$
begin
  delete from beya.youtube_cache where le < now() - interval '30 days';
  insert into beya.youtube_cache (q, videos) values (p_q, p_videos)
    on conflict (q) do update set videos = excluded.videos, le = now();
end $$;

-- Compte une recherche neuve aujourd'hui ; faux quand le plafond du jour est atteint.
create function public.youtube_compter(p_max int) returns boolean
language plpgsql security definer set search_path = '' as $$
declare v_n int;
begin
  delete from beya.youtube_jour where jour < current_date - 30;
  insert into beya.youtube_jour (jour, n) values (current_date, 1)
    on conflict (jour) do update set n = beya.youtube_jour.n + 1 where beya.youtube_jour.n < p_max
    returning n into v_n;
  return v_n is not null;
end $$;

revoke all on all tables in schema beya from public, anon, authenticated;
revoke all on function public.youtube_cache_lire(text), public.youtube_cache_garder(text, jsonb), public.youtube_compter(int) from public, anon, authenticated;
grant execute on function public.youtube_cache_lire(text), public.youtube_cache_garder(text, jsonb), public.youtube_compter(int) to service_role;
