// BeyaBear's : messages vidéo et vocaux. Délivre des adresses signées, de courte durée, pour déposer ou lire un fichier.
// Le stockage est privé : cette fonction vérifie d'abord l'accès (jeton d'un proche, secret d'une peluche,
// session d'un parent) auprès de la base, qui applique toutes les règles. Elle efface aussi les fichiers des
// messages supprimés. Elle sert aussi le Fil du cercle (publier, lister avec les adresses des photos et vidéos).
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";

const ORIGINES = ["https://akhimysah.github.io", "http://localhost:8765", "http://127.0.0.1:8765"];
const BUCKET = "messages";
const LECTURE_S = 300;
const FIL_S = 900;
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
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const uuid = (v: unknown) => (typeof v === "string" && UUID.test(v) ? v : null);
const texte = (v: unknown, max: number) => (typeof v === "string" && v.length > 0 && v.length <= max ? v : null);
const entier = (v: unknown) => (typeof v === "number" && Number.isInteger(v) ? v : null);

// Le parent connecté, s'il y en a un : son jeton de session est vérifié auprès du service de comptes.
async function parent(autorisation: string | null) {
  const jeton = autorisation?.replace(/^Bearer\s+/i, "") ?? "";
  if (jeton.split(".").length !== 3) return null;
  const { data } = await admin.auth.getUser(jeton);
  return data?.user && !data.user.is_anonymous ? data.user.id : null;
}
// Traduit le refus de la base en réponse : accès, valeur hors limites, boîte pleine, trop d'envois, réservé au Club.
function refus(code: string | undefined, origine: string | null) {
  if (code === "BB001") return rep({ erreur: "club" }, 402, origine);
  if (code === "22023") return rep({ erreur: "requete" }, 400, origine);
  if (code === "54000") return rep({ erreur: "pleine" }, 409, origine);
  if (code === "57014") return rep({ erreur: "trop" }, 429, origine);
  if (code === "P0002" || code === "42501") return rep({ erreur: "refuse" }, 403, origine);
  console.error("messages : erreur inattendue", code);
  return rep({ erreur: "indisponible" }, 503, origine);
}
// Efface du stockage les fichiers des messages supprimés. Au mieux : un échec sera repris au passage suivant.
// Rend le nombre de fichiers effacés.
async function menage() {
  try {
    const { data: chemins } = await admin.rpc("fichiers_a_effacer");
    if (!Array.isArray(chemins) || !chemins.length) return 0;
    const { error } = await admin.storage.from(BUCKET).remove(chemins);
    if (error) return 0;
    await admin.rpc("fichiers_effaces", { p_chemins: chemins });
    return chemins.length;
  } catch (e) {
    console.error("messages : ménage", e);
    return 0;
  }
}
// Le grand ménage, appelé chaque nuit par la base après l'effacement des messages de plus de trente jours :
// il vide toute la file, puis efface les fichiers restés sans fiche (envoi arrivé après le ménage).
async function grandMenage() {
  let faits = 0;
  for (let i = 0; i < 20; i++) {
    const n = await menage();
    faits += n;
    if (n < 50) break;
  }
  try {
    const { data: orphelins } = await admin.rpc("fichiers_orphelins");
    if (Array.isArray(orphelins) && orphelins.length) {
      const { error } = await admin.storage.from(BUCKET).remove(orphelins);
      if (!error) faits += orphelins.length;
    }
  } catch (e) {
    console.error("messages : orphelins", e);
  }
  return faits;
}

Deno.serve(async (req: Request) => {
  const origine = req.headers.get("origin");
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: entetes(origine) });
  if (req.method !== "POST") return rep({ erreur: "methode" }, 405, origine);
  const c = await req.json().catch(() => null);
  if (!c || typeof c !== "object") return rep({ erreur: "requete" }, 400, origine);
  // Le ménage ne révèle rien et n'efface que ce qui doit l'être : il ne demande aucun accès.
  if (c.action === "menage") return rep({ fait: await grandMenage() }, 200, origine);
  const acces = { p_jeton: texte(c.jeton, 128), p_peluche: uuid(c.peluche), p_secret: texte(c.secret, 128), p_parent: await parent(req.headers.get("authorization")) };
  await menage();

  if (c.action === "envoyer") {
    const { data, error } = await admin.rpc("message_preparer", {
      p_sorte: texte(c.sorte, 10), p_duree: entier(c.duree), p_poids: entier(c.poids), p_type: texte(c.type, 40), p_proche: uuid(c.proche), ...acces,
    });
    if (error) return refus(error.code, origine);
    const depot = await admin.storage.from(BUCKET).createSignedUploadUrl(data.chemin);
    if (depot.error) return refus(undefined, origine);
    return rep({ id: data.id, envoi: { url: depot.data.signedUrl, token: depot.data.token, chemin: data.chemin } }, 200, origine);
  }
  if (c.action === "lire") {
    if (!uuid(c.id)) return rep({ erreur: "requete" }, 400, origine);
    const { data: chemin, error } = await admin.rpc("message_lire", { p_id: c.id, ...acces });
    if (error) return refus(error.code, origine);
    const lecture = await admin.storage.from(BUCKET).createSignedUrl(chemin, LECTURE_S);
    if (lecture.error) return refus(undefined, origine);
    return rep({ url: lecture.data.signedUrl }, 200, origine);
  }
  // ---------- Le Fil du cercle ----------
  if (c.action === "fil-publier") {
    const { data, error } = await admin.rpc("fil_preparer", {
      p_sorte: texte(c.sorte, 10), p_duree: entier(c.duree), p_poids: entier(c.poids), p_type: texte(c.type, 40),
      p_legende: typeof c.legende === "string" ? c.legende.slice(0, 400) : "", ...acces,
    });
    if (error) return refus(error.code, origine);
    const depot = await admin.storage.from(BUCKET).createSignedUploadUrl(data.chemin);
    if (depot.error) return refus(undefined, origine);
    return rep({ id: data.id, envoi: { url: depot.data.signedUrl, token: depot.data.token, chemin: data.chemin } }, 200, origine);
  }
  if (c.action === "fil") {
    const avant = typeof c.avant === "string" && c.avant.length <= 40 && !Number.isNaN(Date.parse(c.avant)) ? c.avant : null;
    const { data, error } = await admin.rpc("fil_liste", { p_avant: avant, ...acces });
    if (error) return refus(error.code, origine);
    const pubs: Record<string, unknown>[] = Array.isArray(data?.publications) ? data.publications : [];
    const adresses = new Map<string, string>();
    if (pubs.length) {
      const signees = await admin.storage.from(BUCKET).createSignedUrls(pubs.map((p) => String(p.chemin)), FIL_S);
      if (signees.error) return refus(undefined, origine);
      for (const s of signees.data ?? []) if (s.path && s.signedUrl) adresses.set(s.path, s.signedUrl);
    }
    // Le chemin du fichier ne sort pas du serveur : seule l'adresse signée, de courte durée, est donnée.
    const publications = pubs.map(({ chemin, ...reste }) => ({ ...reste, url: adresses.get(String(chemin)) ?? null }));
    return rep({ ...data, publications }, 200, origine);
  }
  return rep({ erreur: "requete" }, 400, origine);
});
