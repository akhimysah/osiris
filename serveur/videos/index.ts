// BeyaBear's : Beya Vidéos. Donne la liste des vidéos avec des adresses signées de courte durée, délivre les adresses
// de dépôt, et retire une vidéo avec ses fichiers. Le stockage est privé : la base vérifie d'abord l'accès (lien
// d'un membre, secret d'une peluche, session de l'organisateur) et applique toutes les règles.
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";

const ORIGINES = ["https://akhimysah.github.io", "http://localhost:8765", "http://127.0.0.1:8765"];
const BUCKET = "videos";
const VIGNETTES = "vignettes"; // un stockage à part, limité à 300 Ko par image
const LECTURE_S = 3 * 3600;
const STATIQUE = "statique:";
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

// L'organisateur connecté, s'il y en a un : son jeton de session est vérifié auprès du service de comptes.
async function parent(autorisation: string | null) {
  const jeton = autorisation?.replace(/^Bearer\s+/i, "") ?? "";
  if (jeton.split(".").length !== 3) return null;
  const { data } = await admin.auth.getUser(jeton);
  return data?.user && !data.user.is_anonymous ? data.user.id : null;
}
function refus(code: string | undefined, origine: string | null) {
  if (code === "BB001") return rep({ erreur: "club" }, 402, origine);
  if (code === "22023") return rep({ erreur: "requete" }, 400, origine);
  if (code === "54000") return rep({ erreur: "pleine" }, 409, origine);
  if (code === "57014") return rep({ erreur: "trop" }, 429, origine);
  if (code === "P0002" || code === "42501") return rep({ erreur: "refuse" }, 403, origine);
  console.error("videos : erreur inattendue", code);
  return rep({ erreur: "indisponible" }, 503, origine);
}
// Les fichiers restés sans fiche (envoi abandonné, cercle supprimé) sont effacés au fil des dépôts.
async function menage() {
  try {
    const { data } = await admin.rpc("videos_orphelins");
    if (Array.isArray(data?.videos) && data.videos.length) await admin.storage.from(BUCKET).remove(data.videos);
    if (Array.isArray(data?.vignettes) && data.vignettes.length) await admin.storage.from(VIGNETTES).remove(data.vignettes);
  } catch (e) {
    console.error("videos : ménage", e);
  }
}

Deno.serve(async (req: Request) => {
  const origine = req.headers.get("origin");
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: entetes(origine) });
  if (req.method !== "POST") return rep({ erreur: "methode" }, 405, origine);
  const c = await req.json().catch(() => null);
  if (!c || typeof c !== "object") return rep({ erreur: "requete" }, 400, origine);
  const organisateur = await parent(req.headers.get("authorization"));
  const acces = { p_jeton: texte(c.jeton, 128), p_peluche: uuid(c.peluche), p_secret: texte(c.secret, 128), p_parent: organisateur };
  try {
    if (c.action === "liste") {
      // Sans aucun accès : le catalogue seul. Avec un accès refusé (lien retiré) : on le dit.
      const anonyme = !acces.p_jeton && !acces.p_peluche && !organisateur;
      const { data, error } = anonyme ? await admin.rpc("videos_catalogue") : await admin.rpc("videos_liste", acces);
      if (error) return refus(error.code, origine);
      const videos: Record<string, unknown>[] = Array.isArray(data?.videos) ? data.videos : [];
      const adresses = new Map<string, string>();
      for (const [stockage, champ] of [[BUCKET, "chemin"], [VIGNETTES, "vignette"]]) {
        const chemins = videos.map((v) => v[champ]).filter((x): x is string => typeof x === "string" && !x.startsWith(STATIQUE));
        if (!chemins.length) continue;
        const signees = await admin.storage.from(stockage).createSignedUrls(chemins, LECTURE_S);
        if (signees.error) return refus(undefined, origine);
        for (const s of signees.data ?? []) if (s.path && s.signedUrl) adresses.set(s.path, s.signedUrl);
      }
      // Le chemin d'un fichier ne sort pas du serveur. Un clip livré avec l'application garde son adresse dans le site.
      const adresse = (x: unknown) => (typeof x !== "string" ? null : x.startsWith(STATIQUE) ? x.slice(STATIQUE.length) : adresses.get(x) ?? null);
      return rep({ ...data, videos: videos.map(({ chemin, vignette, ...reste }) => ({ ...reste, url: adresse(chemin), image: adresse(vignette) })) }, 200, origine);
    }
    if (c.action === "deposer") {
      if (!organisateur) return rep({ erreur: "refuse" }, 403, origine);
      await menage();
      const { data, error } = await admin.rpc("video_preparer", {
        p_titre: typeof c.titre === "string" ? c.titre.slice(0, 80) : "", p_duree: entier(c.duree), p_poids: entier(c.poids), p_type: texte(c.type, 40),
        p_catalogue: c.catalogue === true, p_rayon: texte(c.rayon, 20), p_parent: organisateur,
      });
      if (error) return refus(error.code, origine);
      const [video, image] = await Promise.all([admin.storage.from(BUCKET).createSignedUploadUrl(data.chemin), admin.storage.from(VIGNETTES).createSignedUploadUrl(data.vignette)]);
      if (video.error || image.error) return refus(undefined, origine);
      return rep({ id: data.id, envoi: video.data.signedUrl, vignette: image.data.signedUrl }, 200, origine);
    }
    if (c.action === "retirer") {
      if (!organisateur || !uuid(c.id)) return rep({ erreur: "refuse" }, 403, origine);
      const { data, error } = await admin.rpc("video_retirer", { p_id: c.id, p_parent: organisateur });
      if (error) return refus(error.code, origine);
      const chemins: string[] = Array.isArray(data) ? data : [];
      const images = chemins.filter((x) => x.endsWith(".jpg")), films = chemins.filter((x) => !x.endsWith(".jpg"));
      if (films.length) await admin.storage.from(BUCKET).remove(films);
      if (images.length) await admin.storage.from(VIGNETTES).remove(images);
      return rep({ fait: true }, 200, origine);
    }
  } catch (e) {
    console.error("videos", e);
    return rep({ erreur: "indisponible" }, 503, origine);
  }
  return rep({ erreur: "requete" }, 400, origine);
});
