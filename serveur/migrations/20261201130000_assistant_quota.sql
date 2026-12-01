-- BeyaBear's : l'assistant de la peluche répond par une vraie IA (fonction « assistant »). Le nombre de questions
-- par jour est plafonné, pour rester dans le quota de la clé et ne pas laisser un inconnu l'épuiser.

create table beya.quotas (
  nom text not null,
  jour date not null,
  n int not null default 0,
  primary key (nom, jour)
);
alter table beya.quotas enable row level security;

-- Compte un usage aujourd'hui ; faux quand le plafond du jour est atteint. Réservée aux fonctions du serveur.
create function public.quota_compter(p_nom text, p_max int) returns boolean
language plpgsql security definer set search_path = '' as $$
declare v_n int;
begin
  delete from beya.quotas where jour < current_date - 30;
  insert into beya.quotas (nom, jour, n) values (p_nom, current_date, 1)
    on conflict (nom, jour) do update set n = beya.quotas.n + 1 where beya.quotas.n < p_max
    returning n into v_n;
  return v_n is not null;
end $$;

revoke all on all tables in schema beya from public, anon, authenticated;
revoke all on function public.quota_compter(text, int) from public, anon, authenticated;
grant execute on function public.quota_compter(text, int) to service_role;
