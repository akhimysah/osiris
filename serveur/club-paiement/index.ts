// BeyaBear's : ouvre la page de paiement du Club (Stripe Checkout), le portail où le parent gère son
// abonnement, et supprime un compte en résiliant d'abord son abonnement. Aucune donnée de carte ne passe ici.
// Seul un parent connecté y a droit. L'état de membre, lui, ne change que par « club-webhook ».
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";

const ORIGINES = ["https://akhimysah.github.io", "http://localhost:8765", "http://127.0.0.1:8765"];
const ESSAI_JOURS = 30;
const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
const CLE = Deno.env.get("STRIPE_SECRET_KEY") ?? "";
const PRIX: Record<string, string> = { mois: Deno.env.get("STRIPE_PRIX_MOIS") ?? "", an: Deno.env.get("STRIPE_PRIX_AN") ?? "" };
const OUVERT = Boolean(CLE && PRIX.mois && PRIX.an);

function entetes(origine: string | null) {
  const ok = origine && ORIGINES.includes(origine);
  return {
    "Access-Control-Allow-Origin": ok ? origine! : ORIGINES[0],
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers": "content-type, authorization, apikey, x-client-info",
    "Vary": "Origin",
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
  };
}
const rep = (corps: unknown, statut: number, origine: string | null) => new Response(JSON.stringify(corps), { status: statut, headers: entetes(origine) });

async function parent(autorisation: string | null) {
  const jeton = autorisation?.replace(/^Bearer\s+/i, "") ?? "";
  if (jeton.split(".").length !== 3) return null;
  const { data } = await admin.auth.getUser(jeton);
  return data?.user && !data.user.is_anonymous ? data.user.id : null;
}
// Un appel à l'API Stripe. Rend le corps de la réponse, ou null si Stripe refuse.
async function stripe(methode: string, chemin: string, champs?: Record<string, string>) {
  const r = await fetch("https://api.stripe.com/v1/" + chemin, {
    method: methode,
    headers: { Authorization: `Bearer ${CLE}`, ...(champs ? { "Content-Type": "application/x-www-form-urlencoded" } : {}) },
    body: champs ? new URLSearchParams(champs) : undefined,
  });
  const corps = await r.json().catch(() => null);
  if (!r.ok) { console.error("club : stripe", chemin.split("?")[0], r.status, corps?.error?.code ?? ""); return null; }
  return corps;
}
// L'adresse de retour doit être une page du site : jamais une adresse choisie librement.
function retour(adresse: unknown) {
  if (typeof adresse !== "string" || adresse.length > 300) return null;
  try {
    const u = new URL(adresse);
    return ORIGINES.includes(u.origin) ? u.origin + u.pathname : null;
  } catch {
    return null;
  }
}

Deno.serve(async (req: Request) => {
  const origine = req.headers.get("origin");
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: entetes(origine) });
  if (req.method === "GET") return rep({ ouvert: OUVERT }, 200, origine);
  if (req.method !== "POST") return rep({ erreur: "methode" }, 405, origine);
  const moi = await parent(req.headers.get("authorization"));
  if (!moi) return rep({ erreur: "connexion" }, 401, origine);
  const c = await req.json().catch(() => null);
  if (!c || typeof c !== "object") return rep({ erreur: "requete" }, 400, origine);
  const { data: dossier, error } = await admin.rpc("club_dossier", { p_parent: moi });
  if (error) return rep({ erreur: "indisponible" }, 503, origine);

  if (c.action === "supprimer") {
    // On ne supprime jamais un compte dont l'abonnement continuerait d'être débité.
    if (dossier?.client) {
      if (!CLE) return rep({ erreur: "stripe" }, 502, origine);
      const liste = await stripe("GET", `subscriptions?customer=${encodeURIComponent(dossier.client)}&status=all&limit=20`);
      if (!liste) return rep({ erreur: "stripe" }, 502, origine);
      for (const abonnement of liste.data ?? []) {
        if (["canceled", "incomplete_expired"].includes(abonnement.status)) continue;
        if (!(await stripe("DELETE", `subscriptions/${encodeURIComponent(abonnement.id)}`))) return rep({ erreur: "stripe" }, 502, origine);
      }
    }
    const suppression = await admin.rpc("supprimer_compte", { p_parent: moi });
    if (suppression.error) return rep({ erreur: "indisponible" }, 503, origine);
    return rep({ fait: true }, 200, origine);
  }

  if (!OUVERT) return rep({ erreur: "bientot" }, 503, origine);
  if (!dossier?.famille) return rep({ erreur: "requete" }, 400, origine);
  const page = retour(c.retour);
  if (!page) return rep({ erreur: "requete" }, 400, origine);

  if (c.action === "payer") {
    if (!PRIX[c.offre]) return rep({ erreur: "requete" }, 400, origine);
    if (dossier.membre) return rep({ erreur: "deja" }, 409, origine);
    // Le client Stripe est créé et rattaché à la famille AVANT le paiement : deux onglets ouverts en même temps
    // partagent ainsi le même client, et l'abonnement est toujours reconnu, quel que soit l'ordre des événements.
    let client = dossier.client as string | null;
    if (!client) {
      const cree = await stripe("POST", "customers", { email: dossier.email, "metadata[famille]": dossier.famille });
      if (!cree?.id) return rep({ erreur: "stripe" }, 502, origine);
      await admin.rpc("club_lier", { p_famille: dossier.famille, p_client: cree.id });
      const relu = await admin.rpc("club_dossier", { p_parent: moi });
      client = relu.data?.client ?? null;
      if (!client) return rep({ erreur: "indisponible" }, 503, origine);
    }
    const champs: Record<string, string> = {
      mode: "subscription",
      "line_items[0][price]": PRIX[c.offre],
      "line_items[0][quantity]": "1",
      client_reference_id: dossier.famille,
      customer: client,
      "metadata[famille]": dossier.famille,
      "subscription_data[metadata][famille]": dossier.famille,
      success_url: `${page}?app=1&go=esim&club=merci`,
      cancel_url: `${page}?app=1&go=esim&club=annule`,
    };
    if (dossier.essai_disponible) champs["subscription_data[trial_period_days]"] = String(ESSAI_JOURS);
    const session = await stripe("POST", "checkout/sessions", champs);
    return session?.url ? rep({ url: session.url }, 200, origine) : rep({ erreur: "stripe" }, 502, origine);
  }
  if (c.action === "gerer") {
    if (!dossier.client) return rep({ erreur: "requete" }, 400, origine);
    const session = await stripe("POST", "billing_portal/sessions", { customer: dossier.client, return_url: `${page}?app=1&go=esim` });
    return session?.url ? rep({ url: session.url }, 200, origine) : rep({ erreur: "stripe" }, 502, origine);
  }
  return rep({ erreur: "requete" }, 400, origine);
});
