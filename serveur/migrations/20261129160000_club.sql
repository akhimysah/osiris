-- BeyaBear's : le Club. L'état d'abonnement d'une famille est tenu par Stripe ; il n'est écrit ici que par la
-- fonction « club-webhook », qui reçoit les événements signés de Stripe. beya.est_membre est la seule source de
-- vérité pour tout ce qui est réservé aux membres.

alter table public.familles
  add column stripe_client text unique,
  add column club_etat text,
  add column club_fin timestamptz,
  add column club_resiliation boolean not null default false,
  add column club_evenement_le timestamptz;

-- Un seul essai gratuit par adresse e-mail, même après suppression du compte : on ne garde qu'une empreinte.
create table beya.essais_utilises (empreinte text primary key, le timestamptz not null default now());
create function beya.empreinte_email(p_email text) returns text
language sql immutable set search_path = '' as $$
  select beya.empreinte('essai:' || lower(btrim(coalesce(p_email, ''))));
$$;

-- Membre : à l'essai, actif, ou en retard de paiement tant que Stripe relance la carte.
create function beya.est_membre(p_famille uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select club_etat in ('trialing', 'active', 'past_due') from public.familles where id = p_famille), false);
$$;

-- L'état vu par le parent connecté.
create function public.club_etat() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_famille uuid := beya.ma_famille_id(); v_email text;
begin
  select email into v_email from auth.users where id = (select auth.uid());
  return (
    select jsonb_build_object('membre', beya.est_membre(f.id), 'etat', f.club_etat, 'fin', f.club_fin, 'resiliation', f.club_resiliation,
      'essai_disponible', not exists (select 1 from beya.essais_utilises where empreinte = beya.empreinte_email(v_email)))
    from public.familles f where f.id = v_famille);
end $$;

-- ---------- Réservé au serveur (webhook Stripe) ----------

-- Le paiement vient d'aboutir : le client Stripe est rattaché à la famille qui l'a lancé.
-- Un client déjà rattaché à une autre famille n'est jamais déplacé.
create function public.club_lier(p_famille uuid, p_client text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if p_client is null or p_client = '' or exists (select 1 from public.familles where stripe_client = p_client) then return; end if;
  update public.familles set stripe_client = p_client where id = p_famille and stripe_client is null;
end $$;

-- Applique l'état d'un abonnement. Les événements peuvent arriver en double ou dans le désordre :
-- seul un événement au moins aussi récent que le dernier appliqué est retenu.
create function public.club_appliquer(p_client text, p_etat text, p_fin timestamptz, p_resiliation boolean, p_le timestamptz, p_essai boolean) returns boolean
language plpgsql security definer set search_path = '' as $$
declare f public.familles; v_email text;
begin
  select * into f from public.familles where stripe_client = p_client for update;
  if not found then return false; end if;
  if f.club_evenement_le is not null and p_le < f.club_evenement_le then return false; end if;
  update public.familles set club_etat = p_etat, club_fin = p_fin, club_resiliation = coalesce(p_resiliation, false), club_evenement_le = p_le where id = f.id;
  if p_essai then
    select email into v_email from auth.users where id = f.parent;
    insert into beya.essais_utilises (empreinte) values (beya.empreinte_email(v_email)) on conflict do nothing;
  end if;
  -- Les peluches de la famille relisent leur état.
  perform realtime.send('{}'::jsonb, 'club', f.canal, false);
  return true;
end $$;

-- Secret d'essai du webhook, gardé dans le coffre : il sert aux essais automatiques et doit être retiré
-- avant l'ouverture de la vente (delete from vault.secrets where name = 'club_webhook_essai').
create function public.club_secret_essai() returns text
language sql stable security definer set search_path = '' as $$
  select decrypted_secret from vault.decrypted_secrets where name = 'club_webhook_essai' limit 1;
$$;

-- ---------- Les peluches et les proches savent si la famille est membre ----------

create or replace function public.peluche_etat(p_id uuid, p_secret text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v public.peluches := beya.peluche(p_id, p_secret);
begin
  return (
    select jsonb_build_object(
      'id', v.id, 'nom', v.nom, 'enfant', f.prenom_enfant, 'canal', f.canal, 'membre', beya.est_membre(f.id),
      'proches', coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'prenom', p.prenom) order by p.cree_le, p.id) from public.proches p where p.famille_id = f.id), '[]'::jsonb),
      'sonnerie', beya.sonnerie_en_cours(f.sonnerie))
    from public.familles f where f.id = v.famille_id);
end $$;

create or replace function public.proche_etat(p_jeton text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v public.proches := beya.proche(p_jeton);
begin
  return (
    select jsonb_build_object('id', v.id, 'prenom', v.prenom, 'enfant', f.prenom_enfant, 'membre', beya.est_membre(f.id), 'sonnerie', beya.sonnerie_en_cours(v.sonnerie))
    from public.familles f where f.id = v.famille_id);
end $$;

revoke all on all functions in schema beya from public, anon, authenticated;
revoke all on function public.club_etat(), public.club_lier(uuid, text), public.club_appliquer(text, text, timestamptz, boolean, timestamptz, boolean), public.club_secret_essai() from public, anon, authenticated;
grant execute on function public.club_etat() to authenticated;
grant execute on function public.club_lier(uuid, text), public.club_appliquer(text, text, timestamptz, boolean, timestamptz, boolean), public.club_secret_essai() to service_role;
