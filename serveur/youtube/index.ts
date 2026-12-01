// BeyaBear's : recherche YouTube pour l'œil de la peluche. La clé de l'API reste sur le serveur (secret
// YOUTUBE_API_KEY ; à défaut, la clé Google déjà utilisée pour la traduction, si YouTube y est activé).
// Recherche filtrée (mode strict de YouTube), vidéos lisibles hors de YouTube seulement. Les résultats sont
// gardés sept jours et les recherches neuves plafonnées par jour : le quota gratuit est de cent par jour.
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";

const ORIGINES = ["https://akhimysah.github.io", "http://localhost:8765", "http://127.0.0.1:8765"];
const MAX_PAR_JOUR = 90;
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
const propre = (t: string) => t.replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").slice(0, 120);

async function cles() {
  const liste: string[] = [];
  const env = Deno.env.get("YOUTUBE_API_KEY");
  if (env) liste.push(env);
  const autre = Deno.env.get("GEMINI_API_KEY") ?? (await admin.rpc("lire_cle_gemini")).data;
  if (typeof autre === "string" && autre && !liste.includes(autre)) liste.push(autre);
  return liste;
}

Deno.serve(async (req: Request) => {
  const origine = req.headers.get("origin");
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: entetes(origine) });
  if (req.method !== "POST") return rep({ erreur: "methode" }, 405, origine);
  const c = await req.json().catch(() => null);
  const q = typeof c?.q === "string" ? c.q.toLowerCase().replace(/\s+/g, " ").trim().slice(0, 80) : "";
  if (q.length < 2) return rep({ erreur: "requete" }, 400, origine);
  try {
    const garde = (await admin.rpc("youtube_cache_lire", { p_q: q })).data;
    if (Array.isArray(garde)) return rep({ videos: garde }, 200, origine);
    const liste = await cles();
    if (!liste.length) return rep({ erreur: "cle" }, 503, origine);
    if ((await admin.rpc("youtube_compter", { p_max: MAX_PAR_JOUR })).data !== true) return rep({ erreur: "quota" }, 429, origine);
    let dernier = 0;
    for (const cle of liste) {
      const adresse = "https://www.googleapis.com/youtube/v3/search?part=snippet&type=video&videoEmbeddable=true&safeSearch=strict&maxResults=8"
        + `&relevanceLanguage=${c.langue === "en" || c.langue === "es" ? c.langue : "fr"}&q=${encodeURIComponent(q)}&key=${encodeURIComponent(cle)}`;
      const r = await fetch(adresse);
      dernier = r.status;
      if (!r.ok) continue;
      const items = (await r.json())?.items ?? [];
      const videos = items.map((i: { id?: { videoId?: string }; snippet?: { title?: string } }) => ({ id: i.id?.videoId ?? "", title: propre(i.snippet?.title ?? "") }))
        .filter((v: { id: string; title: string }) => /^[\w-]{11}$/.test(v.id) && v.title);
      await admin.rpc("youtube_cache_garder", { p_q: q, p_videos: videos });
      return rep({ videos }, 200, origine);
    }
    console.error("youtube : refus de l'API", dernier);
    return rep({ erreur: dernier === 403 ? "cle" : "indisponible" }, 503, origine);
  } catch (e) {
    // Le message d'une erreur réseau peut contenir l'adresse appelée, donc la clé : on ne l'écrit pas.
    console.error("youtube : erreur", e instanceof Error ? e.name : "inconnue");
    return rep({ erreur: "indisponible" }, 503, origine);
  }
});
