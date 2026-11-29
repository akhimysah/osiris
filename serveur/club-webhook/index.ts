// BeyaBear's : reçoit les événements de Stripe sur les abonnements au Club et met à jour la famille.
// Chaque événement est signé par Stripe (en-tête Stripe-Signature) : sans signature valide, rien n'est fait.
// C'est le seul chemin par lequel une famille devient membre ou cesse de l'être.
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";

const TOLERANCE_S = 300;
const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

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
// Les secrets admis : celui de Stripe (secrets du serveur) et, s'il existe encore, le secret d'essai du coffre.
async function secrets() {
  const liste: string[] = [];
  const reel = Deno.env.get("STRIPE_WEBHOOK_SECRET");
  if (reel) liste.push(reel);
  const { data: essai } = await admin.rpc("club_secret_essai");
  if (typeof essai === "string" && essai) liste.push(essai);
  return liste;
}
async function signatureValide(entete: string | null, corps: string) {
  if (!entete) return false;
  const parts = Object.fromEntries(entete.split(",").map((p) => p.trim().split("=") as [string, string]).filter((p) => p.length === 2 && p[0] !== "v1"));
  const signatures = entete.split(",").map((p) => p.trim()).filter((p) => p.startsWith("v1=")).map((p) => p.slice(3));
  const t = Number(parts.t);
  if (!Number.isFinite(t) || !signatures.length || Math.abs(Date.now() / 1000 - t) > TOLERANCE_S) return false;
  for (const secret of await secrets()) {
    const attendu = await hmac(secret, `${parts.t}.${corps}`);
    if (signatures.some((s) => egal(s, attendu))) return true;
  }
  return false;
}
const date = (secondes: unknown) => (typeof secondes === "number" && Number.isFinite(secondes) ? new Date(secondes * 1000).toISOString() : null);

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: ENTETES });
  if (req.method !== "POST") return rep({ erreur: "methode" }, 405);
  const corps = await req.text();
  if (!(await signatureValide(req.headers.get("stripe-signature"), corps))) return rep({ erreur: "signature" }, 400);
  let evenement: { type?: string; created?: number; data?: { object?: Record<string, unknown> } };
  try { evenement = JSON.parse(corps); } catch { return rep({ erreur: "requete" }, 400); }
  const objet = evenement.data?.object ?? {};
  const client = typeof objet.customer === "string" ? objet.customer : null;

  if (evenement.type === "checkout.session.completed") {
    const famille = objet.client_reference_id;
    if (objet.mode === "subscription" && client && typeof famille === "string" && UUID.test(famille)) {
      const { error } = await admin.rpc("club_lier", { p_famille: famille, p_client: client });
      if (error) { console.error("club : lier", error.code); return rep({ erreur: "indisponible" }, 500); }
    }
  } else if (client && ["customer.subscription.created", "customer.subscription.updated", "customer.subscription.deleted"].includes(evenement.type ?? "")) {
    // La fin de période est sur l'abonnement ou, selon la version de l'API Stripe, sur son premier article.
    const articles = (objet.items as { data?: { current_period_end?: number }[] } | undefined)?.data;
    const fin = date(objet.current_period_end) ?? date(articles?.[0]?.current_period_end);
    const { error } = await admin.rpc("club_appliquer", {
      p_client: client,
      p_etat: evenement.type === "customer.subscription.deleted" ? "canceled" : String(objet.status ?? ""),
      p_fin: fin,
      p_resiliation: objet.cancel_at_period_end === true,
      p_le: date(evenement.created) ?? new Date().toISOString(),
      p_essai: typeof objet.trial_end === "number",
    });
    // Une erreur ici fait réessayer Stripe plus tard : c'est voulu.
    if (error) { console.error("club : appliquer", error.code); return rep({ erreur: "indisponible" }, 500); }
  }
  return rep({ recu: true }, 200);
});
