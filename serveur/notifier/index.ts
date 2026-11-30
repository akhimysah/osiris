// BeyaBear's : envoie les notifications sur les téléphones (appel entrant, appel manqué, nouveau message, publication dans le Fil).
// Seule la base peut déclencher un envoi : elle présente un secret gardé dans son coffre. La paire de clés du
// serveur est créée ici au premier usage et gardée dans le coffre ; la clé privée ne quitte jamais le serveur.
// Le message est chiffré pour le téléphone destinataire : les services de Google ou d'Apple ne peuvent pas le lire.
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";
import { creerCles, envoyer } from "./webpush.js";

const ORIGINES = ["https://akhimysah.github.io", "http://localhost:8765", "http://127.0.0.1:8765"];
const SUJET = "https://akhimysah.github.io/osiris/beyabears/";
// Durée pendant laquelle le service de notification garde le message si le téléphone est éteint.
const DUREE_S: Record<string, number> = { appel: 45, manque: 6 * 3600, message: 24 * 3600, fil: 24 * 3600 };
const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });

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
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const uuid = (v: unknown) => (typeof v === "string" && UUID.test(v) ? v : null);

let clesGardees: { publique: string; privee: JsonWebKey } | null = null;
async function cles() {
  if (clesGardees) return clesGardees;
  let { data } = await admin.rpc("push_cles");
  if (!data?.publique) ({ data } = await admin.rpc("push_cles_garder", { p_cles: await creerCles() }));
  if (!data?.publique) throw new Error("clés de notification indisponibles");
  return (clesGardees = data);
}
// Comparaison à durée constante.
function egal(a: string, b: string) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

Deno.serve(async (req: Request) => {
  const origine = req.headers.get("origin");
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: entetes(origine) });
  try {
    // La clé publique, que chaque téléphone reçoit pour s'abonner.
    if (req.method === "GET") return rep({ cle: (await cles()).publique }, 200, origine);
    if (req.method !== "POST") return rep({ erreur: "methode" }, 405, origine);
    const c = await req.json().catch(() => null);
    const { data: secret } = await admin.rpc("notifier_secret");
    if (!c || typeof c.secret !== "string" || typeof secret !== "string" || !secret || !egal(c.secret, secret)) return rep({ erreur: "refuse" }, 403, origine);

    const type = typeof c.charge?.type === "string" && c.charge.type in DUREE_S ? c.charge.type : null;
    if (!type) return rep({ erreur: "requete" }, 400, origine);
    const { data: cibles } = await admin.rpc("push_cibles", { p_proche: uuid(c.proche), p_famille: uuid(c.famille) });
    if (!Array.isArray(cibles) || !cibles.length) return rep({ envoyes: 0 }, 200, origine);
    const message = JSON.stringify({ type, de: String(c.charge.de ?? "").slice(0, 40), appel: uuid(c.charge.appel) });
    const paire = await cles();
    const issues = await Promise.all(cibles.map((cible) => envoyer(cible, message, paire, { sujet: SUJET, dureeS: DUREE_S[type], urgence: type === "appel" || type === "manque" ? "high" : "normal" })));
    // Les téléphones qui ont retiré leur abonnement sont oubliés.
    const revoques = cibles.filter((_, i) => issues[i] === "revoque" || issues[i] === "refuse").map((cible) => cible.id);
    if (revoques.length) await admin.rpc("push_retirer", { p_ids: revoques });
    return rep({ envoyes: issues.filter((i) => i === "envoye").length }, 200, origine);
  } catch (e) {
    console.error("notifier", e);
    return rep({ erreur: "indisponible" }, 503, origine);
  }
});
