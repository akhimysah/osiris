// BeyaBear's : reçoit les événements de Stripe sur les abonnements au Club et met à jour la famille.
// Chaque événement est signé par Stripe (en-tête Stripe-Signature) : sans signature valide, rien n'est fait.
// C'est le seul chemin par lequel une famille devient membre ou cesse de l'être.
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";

const TOLERANCE_S = 300;
const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const CLE = Deno.env.get("STRIPE_SECRET_KEY") ?? "";

// Stripe n'appelle pas depuis un navigateur ; ces en-têtes ne servent qu'aux essais automatiques.
const ENTETES = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "content-type, apikey, authorization, stripe-signature",
  "Content-Type": "application/json; charset=utf-8",
  "Cache-Control": "no-store",
};
const rep = (corps: unknown, statut: number) => new Response(JSON.stringify(corps), { status: statut, headers: ENTETES });

async function hmac(secret: string, texte: string) {
  const cle = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const signature = await crypto.subtle.sign("HMAC", cle, new TextEncoder().encode(texte));
  return [...new Uint8Array(signature)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
// Comparaison à durée constante.
function egal(a: string, b: string) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}
// Les secrets admis : celui de Stripe (secrets du serveur) et le secret d'essai du coffre, qui sert aux essais
// automatiques. Le secret d'essai n'est jamais accepté quand la vente réelle est ouverte (clé Stripe « live »).
async function secrets() {
  const liste: [string, "reel" | "essai"][] = [];
  const reel = Deno.env.get("STRIPE_WEBHOOK_SECRET");
  if (reel) liste.push([reel, "reel"]);
  if (!CLE.startsWith("sk_live_")) {
    const { data: essai } = await admin.rpc("club_secret_essai");
    if (typeof essai === "string" && essai) liste.push([essai, "essai"]);
  }
  return liste;
}
// Rend l'origine de la signature (« reel » pour Stripe, « essai » pour les essais), ou null si elle est fausse.
async function signatureValide(entete: string | null, corps: string): Promise<"reel" | "essai" | null> {
  if (!entete) return null;
  const parts = Object.fromEntries(entete.split(",").map((p) => p.trim().split("=") as [string, string]).filter((p) => p.length === 2 && p[0] !== "v1"));
  const signatures = entete.split(",").map((p) => p.trim()).filter((p) => p.startsWith("v1=")).map((p) => p.slice(3));
  const t = Number(parts.t);
  if (!Number.isFinite(t) || !signatures.length || Math.abs(Date.now() / 1000 - t) > TOLERANCE_S) return null;
  for (const [secret, origine] of await secrets()) {
    const attendu = await hmac(secret, `${parts.t}.${corps}`);
    if (signatures.some((s) => egal(s, attendu))) return origine;
  }
  return null;
}
// L'abonnement tel que Stripe le connaît à l'instant : les événements peuvent arriver en double, en retard ou
// dans le désordre, l'état relu chez Stripe est toujours le bon.
async function abonnementActuel(id: string) {
  const r = await fetch("https://api.stripe.com/v1/subscriptions/" + encodeURIComponent(id), { headers: { Authorization: `Bearer ${CLE}` } });
  if (!r.ok) { console.error("club : relecture de l'abonnement", r.status); return null; }
  return (await r.json()) as Record<string, unknown>;
}
// Écrit l'état d'un abonnement sur la famille. `le` date l'information : l'instant présent quand elle vient
// d'être relue chez Stripe, la date de l'événement sinon.
async function appliquer(objet: Record<string, unknown>, supprime: boolean, le: string) {
  const articles = (objet.items as { data?: { current_period_end?: number }[] } | undefined)?.data;
  const famille = (objet.metadata as Record<string, unknown> | undefined)?.famille;
  return admin.rpc("club_appliquer", {
    p_client: objet.customer,
    p_etat: supprime ? "canceled" : String(objet.status ?? ""),
    // La fin de période est sur l'abonnement ou, selon la version de l'API Stripe, sur son premier article.
    p_fin: date(objet.current_period_end) ?? date(articles?.[0]?.current_period_end),
    p_resiliation: objet.cancel_at_period_end === true,
    p_le: le,
    p_essai: typeof objet.trial_end === "number",
    p_abonnement: typeof objet.id === "string" ? objet.id : null,
    // La famille inscrite par notre serveur au moment du paiement : elle permet de rattacher le client
    // même quand Stripe annonce l'abonnement avant la fin du paiement.
    p_famille: typeof famille === "string" && UUID.test(famille) ? famille : null,
  });
}
const date = (secondes: unknown) => (typeof secondes === "number" && Number.isFinite(secondes) ? new Date(secondes * 1000).toISOString() : null);

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: ENTETES });
  if (req.method !== "POST") return rep({ erreur: "methode" }, 405);
  const corps = await req.text();
  const origine = await signatureValide(req.headers.get("stripe-signature"), corps);
  if (!origine) return rep({ erreur: "signature" }, 400);
  const relire = origine === "reel" && Boolean(CLE);
  let evenement: { type?: string; created?: number; data?: { object?: Record<string, unknown> } };
  try { evenement = JSON.parse(corps); } catch { return rep({ erreur: "requete" }, 400); }
  const objet = evenement.data?.object ?? {};
  const client = typeof objet.customer === "string" ? objet.customer : null;

  if (evenement.type === "checkout.session.completed") {
    const famille = objet.client_reference_id;
    if (objet.mode === "subscription" && client && typeof famille === "string" && UUID.test(famille)) {
      const { error } = await admin.rpc("club_lier", { p_famille: famille, p_client: client });
      if (error) { console.error("club : lier", error.code); return rep({ erreur: "indisponible" }, 500); }
      // Le paiement est terminé : l'abonnement est relu et appliqué tout de suite, sans attendre son propre événement.
      if (relire && typeof objet.subscription === "string") {
        const actuel = await abonnementActuel(objet.subscription);
        if (!actuel) return rep({ erreur: "stripe" }, 500);
        const { error: e2 } = await appliquer(actuel, actuel.status === "canceled", new Date().toISOString());
        if (e2) { console.error("club : appliquer", e2.code); return rep({ erreur: "indisponible" }, 500); }
      }
    }
  } else if (client && ["customer.subscription.created", "customer.subscription.updated", "customer.subscription.deleted"].includes(evenement.type ?? "")) {
    let source = objet, supprime = evenement.type === "customer.subscription.deleted", le = date(evenement.created) ?? new Date().toISOString();
    if (relire && typeof objet.id === "string") {
      const actuel = await abonnementActuel(objet.id);
      // Une erreur ici fait réessayer Stripe plus tard : c'est voulu.
      if (!actuel) return rep({ erreur: "stripe" }, 500);
      source = actuel;
      supprime = actuel.status === "canceled";
      le = new Date().toISOString();
    }
    const { error } = await appliquer(source, supprime, le);
    if (error) { console.error("club : appliquer", error.code); return rep({ erreur: "indisponible" }, 500); }
  }
  return rep({ recu: true }, 200);
});
