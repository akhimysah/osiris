-- BeyaBear's : ce dont la fonction « club-paiement » a besoin, et rien de plus. Réservé au serveur.

-- Le dossier d'un parent pour ouvrir un paiement ou le portail Stripe.
create function public.club_dossier(p_parent uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('famille', f.id, 'client', f.stripe_client, 'email', u.email, 'membre', beya.est_membre(f.id),
    'essai_disponible', not exists (select 1 from beya.essais_utilises where empreinte = beya.empreinte_email(u.email)))
  from public.familles f join auth.users u on u.id = f.parent where f.parent = p_parent;
$$;

-- Efface le compte d'un parent, une fois son abonnement résilié chez Stripe par la fonction.
-- L'empreinte « essai déjà utilisé » de son adresse, elle, reste : un seul essai par adresse.
create function public.supprimer_compte(p_parent uuid) returns void
language sql security definer set search_path = '' as $$
  delete from auth.users where id = p_parent;
$$;

revoke all on function public.club_dossier(uuid), public.supprimer_compte(uuid) from public, anon, authenticated;
grant execute on function public.club_dossier(uuid), public.supprimer_compte(uuid) to service_role;
