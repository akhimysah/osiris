-- Notifications, après relecture.
-- 1. Un lien renouvelé (ou une peluche redésignée) coupe l'ancien appareil : ses abonnements sont effacés,
--    sinon le téléphone qui a perdu le lien continuerait de recevoir « Lina vous appelle ».
-- 2. L'appel à la fonction « notifier » a un délai court et explicite.

create function beya.oublier_abonnements() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_table_name = 'proches' then
    delete from public.abonnements_push where proche_id = new.id;
  else
    delete from public.abonnements_push where peluche_id = new.id;
  end if;
  return null;
end $$;
create trigger proches_lien_change after update of jeton_empreinte on public.proches
  for each row when (old.jeton_empreinte is distinct from new.jeton_empreinte) execute function beya.oublier_abonnements();
create trigger peluches_secret_change after update of secret_empreinte on public.peluches
  for each row when (old.secret_empreinte is distinct from new.secret_empreinte) execute function beya.oublier_abonnements();
revoke all on function beya.oublier_abonnements() from public, anon, authenticated;

create or replace function beya.notifier(p_proche uuid, p_famille uuid, p_charge jsonb) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if public.push_cibles(p_proche, p_famille) = '[]'::jsonb then return; end if;
  perform net.http_post(
    url := 'https://bhvnhgyutxtbfydersda.supabase.co/functions/v1/notifier',
    headers := jsonb_build_object('Content-Type', 'application/json', 'apikey', 'sb_publishable_fQan965S462Bf8FpnAzE1A_AMsAXEfH'),
    body := jsonb_build_object('secret', public.notifier_secret(), 'proche', p_proche, 'famille', p_famille, 'charge', p_charge),
    timeout_milliseconds := 8000);
exception when others then
  raise warning 'beya : notification non envoyée (%)', sqlerrm;
end $$;
