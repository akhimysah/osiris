// BeyaBear's : distribue des identifiants de courte durée pour le relais vidéo (TURN).
// Quand deux réseaux ne peuvent pas se joindre directement (4G, certaines box), la vidéo passe par ce relais.
// Deux relais possibles : celui de Cloudflare (sa clé est dans les secrets du serveur), sinon le relais à soi
// (serveur/vps/relais.sh), dont la clé a été déposée dans la base par le serveur du relais lui-même.
// Seuls y ont droit : un appel en cours, un proche (jeton de son lien), une peluche (son secret) ou un parent connecté.
import "jsr:@supabase/functions-js/edge-runtime.d.ts";

const ORIGINES = ["https://akhimysah.github.io", "http://localhost:8765", "http://127.0.0.1:8765"];
const SECOURS = [{ urls: "stun:stun.l.google.com:19302" }];
const DUREE_S = 3600;

function entetes(origine: string | null) {
  const ok = origine && ORIGINES.includes(origine);
  return {
    "Access-Control-Allow-Origin": ok ? origine! : ORIGINES[0],
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": "content-type, authorization, apikey, x-client-info",
    "Vary": "Origin",
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
  };
}
const rep = (corps: unknown, statut: number, origine: string | null) => new Response(JSON.stringify(corps), { status: statut, headers: entetes(origine) });
const texte = (v: unknown, max: number) => (typeof v === "string" && v.length > 0 && v.length <= max ? v : null);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const uuid = (v: unknown) => (typeof v === "string" && UUID.test(v) ? v : null);

// Un parent connecté : son jeton de session est vérifié auprès du service de comptes.
async function parentConnecte(autorisation: string | null) {
  const url = Deno.env.get("SUPABASE_URL"), cle = Deno.env.get("SUPABASE_ANON_KEY");
  const jeton = autorisation?.replace(/^Bearer\s+/i, "") ?? "";
  if (!url || !cle || jeton.split(".").length !== 3) return false;
  const r = await fetch(`${url}/auth/v1/user`, { headers: { apikey: cle, Authorization: `Bearer ${jeton}` } });
  if (!r.ok) return false;
  const moi = await r.json().catch(() => null);
  return Boolean(moi?.id) && moi.is_anonymous !== true;
}

async function accesValide(corps: Record<string, unknown>) {
  const url = Deno.env.get("SUPABASE_URL"), role = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !role) return false;
  const r = await fetch(`${url}/rest/v1/rpc/acces_relais`, {
    method: "POST",
    headers: { apikey: role, Authorization: `Bearer ${role}`, "Content-Type": "application/json" },
    body: JSON.stringify({ p_appel: uuid(corps.appel), p_jeton: texte(corps.jeton, 128), p_peluche: uuid(corps.peluche), p_secret: texte(corps.secret, 128) }),
  });
  return r.ok && (await r.json()) === true;
}

// Identifiants Cloudflare Realtime TURN, valables une heure. Sans clé configurée : serveurs de secours seulement.
async function serveursRelais() {
  const id = Deno.env.get("TURN_KEY_ID"), jeton = Deno.env.get("TURN_KEY_API_TOKEN");
  if (!id || !jeton) return null;
  try {
    const r = await fetch(`https://rtc.live.cloudflare.com/v1/turn/keys/${id}/credentials/generate-ice-servers`, {
      method: "POST",
      headers: { Authorization: `Bearer ${jeton}`, "Content-Type": "application/json" },
      body: JSON.stringify({ ttl: DUREE_S }),
    });
    if (!r.ok) return null;
    const liste = (await r.json())?.iceServers;
    return Array.isArray(liste) && liste.length ? liste : null;
  } catch {
    return null;
  }
}

// Le relais à soi (coturn, clé partagée) : l'identifiant porte sa date de fin, le mot de passe est sa signature.
let garde: { hote: string; secret: string; lu: number } | null = null;
async function relaisASoi() {
  const url = Deno.env.get("SUPABASE_URL"), role = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !role) return null;
  try {
    if (!garde || Date.now() - garde.lu > 5 * 60_000) {
      const r = await fetch(`${url}/rest/v1/rpc/relais_lire`, { method: "POST", headers: { apikey: role, Authorization: `Bearer ${role}`, "Content-Type": "application/json" }, body: "{}" });
      const fiche = r.ok ? await r.json().catch(() => null) : null;
      garde = fiche?.hote && fiche?.secret ? { hote: fiche.hote, secret: fiche.secret, lu: Date.now() } : null;
    }
    if (!garde) return null;
    const identifiant = `${Math.floor(Date.now() / 1000) + DUREE_S}:beyabears`;
    const cle = await crypto.subtle.importKey("raw", new TextEncoder().encode(garde.secret), { name: "HMAC", hash: "SHA-1" }, false, ["sign"]);
    const signature = new Uint8Array(await crypto.subtle.sign("HMAC", cle, new TextEncoder().encode(identifiant)));
    const motDePasse = btoa(String.fromCharCode(...signature));
    return [...SECOURS, { urls: [`turn:${garde.hote}:3478?transport=udp`, `turn:${garde.hote}:3478?transport=tcp`], username: identifiant, credential: motDePasse }];
  } catch {
    return null;
  }
}

Deno.serve(async (req: Request) => {
  const origine = req.headers.get("origin");
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: entetes(origine) });
  if (req.method !== "POST") return rep({ erreur: "methode" }, 405, origine);
  const corps = await req.json().catch(() => ({}));
  const permis = (corps && typeof corps === "object" && (await accesValide(corps))) || (await parentConnecte(req.headers.get("authorization")));
  if (!permis) return rep({ erreur: "refuse" }, 403, origine);
  const relais = (await serveursRelais()) ?? (await relaisASoi());
  return rep({ iceServers: relais ?? SECOURS, relais: Boolean(relais) }, 200, origine);
});
