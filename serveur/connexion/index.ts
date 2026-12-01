// BeyaBear's : passe une connexion d'un écran à l'autre. Le lien de l'e-mail s'ouvre souvent dans le navigateur de
// la messagerie : la personne y est connectée, mais pas dans l'application où elle a demandé l'e-mail. Ici, le
// navigateur connecté donne le nombre à deux chiffres lu sur l'autre écran ; s'il est bon, un jeton de connexion à
// usage unique est déposé pour cet écran, qui vient le prendre avec son passe secret (base : connexion_prendre).
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";

const ORIGINES = ["https://akhimysah.github.io", "http://localhost:8765", "http://127.0.0.1:8765"];
const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });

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

Deno.serve(async (req: Request) => {
  const origine = req.headers.get("origin");
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: entetes(origine) });
  if (req.method !== "POST") return rep({ erreur: "methode" }, 405, origine);
  const c = await req.json().catch(() => null);
  const relai = typeof c?.relai === "string" && /^[0-9a-f]{64}$/.test(c.relai) ? c.relai : null;
  const nombre = typeof c?.nombre === "string" && /^[0-9]{2}$/.test(c.nombre) ? c.nombre : null;
  if (!relai || !nombre) return rep({ erreur: "requete" }, 400, origine);
  try {
    // Seul un organisateur connecté (le navigateur où le lien s'est ouvert) peut passer sa connexion.
    const jeton = req.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ?? "";
    if (jeton.split(".").length !== 3) return rep({ erreur: "refuse" }, 401, origine);
    const { data: moi } = await admin.auth.getUser(jeton);
    const email = moi?.user && !moi.user.is_anonymous ? moi.user.email : null;
    if (!email) return rep({ erreur: "refuse" }, 401, origine);
    // La base vérifie aussi que ce passage a été demandé pour cette adresse, et avant cette connexion : un lien
    // fabriqué, envoyé à une personne déjà connectée, ne passe rien.
    const { data: avis, error } = await admin.rpc("connexion_verifier", { p_relai: relai, p_nombre: nombre, p_email: email, p_connecte_le: moi!.user!.last_sign_in_at ?? null });
    if (error) throw error;
    if (avis === "fait") return rep({ fait: true }, 200, origine);
    if (avis === "ancien") return rep({ erreur: "ancien" }, 410, origine);
    if (avis === "trop") return rep({ erreur: "trop" }, 429, origine);
    if (avis !== "bon") return rep({ erreur: "faux" }, 403, origine);
    // Un jeton de connexion pour ce compte, sans e-mail envoyé : il ne sert qu'une fois.
    const lien = await admin.auth.admin.generateLink({ type: "magiclink", email });
    const empreinte = lien.data?.properties?.hashed_token;
    if (lien.error || !empreinte) throw lien.error ?? new Error("jeton");
    const depot = await admin.rpc("connexion_deposer", { p_relai: relai, p_jeton: empreinte });
    if (depot.error) throw depot.error;
    return rep({ fait: true }, 200, origine);
  } catch (e) {
    console.error("connexion", e);
    return rep({ erreur: "indisponible" }, 503, origine);
  }
});
