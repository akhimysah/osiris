-- Appel libre par lien, sans compte : réservé à l'écran « WhatsApp » de l'application (mode adulte).
-- L'appel n'appartient à aucune famille ; il n'ouvre ni carnet, ni sonnerie, ni Fil : seulement
-- la mise en relation des deux appareils qui connaissent son identifiant secret.
alter table public.appels alter column famille_id drop not null;

create function public.ouvrir_appel_libre(p_appel uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if p_appel is null then raise exception 'appel_invalide' using errcode = '22023'; end if;
  delete from public.appels where cree_le < now() - interval '6 hours';
  -- Garde-fou : le relais vidéo a un coût, on plafonne les appels sans compte.
  if (select count(*) from public.appels where famille_id is null and cree_le > now() - interval '1 hour') >= 60 then
    raise exception 'trop_d_appels' using errcode = '53400';
  end if;
  insert into public.appels (id, famille_id) values (p_appel, null) on conflict (id) do nothing;
end $$;

revoke all on function public.ouvrir_appel_libre(uuid) from public, anon, authenticated;
grant execute on function public.ouvrir_appel_libre(uuid) to anon, authenticated;
