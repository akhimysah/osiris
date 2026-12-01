// BeyaBear's : l'assistant de la peluche. On lui parle, il répond à voix haute : un enfant comme un adulte.
// La question part vers une IA (Google Gemini) avec la clé gardée sur le serveur ; rien n'est enregistré ici.
// Réponses courtes, faites pour être dites ; filtres de sécurité de l'IA réglés au plus strict ; nombre de
// questions plafonné par jour et par appareil qui insiste.
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";

const ORIGINES = ["https://akhimysah.github.io", "http://localhost:8765", "http://127.0.0.1:8765"];
const MAX_PAR_JOUR = 1200;
const MAX_PAR_MINUTE = 12; // par adresse, sur cette instance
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

const CONSIGNE = `Tu es BeyaBear's, la voix d'une peluche dont l'œil est un écran rond. Tu parles à toute la famille : un enfant comme un adulte.
Réponds dans la langue de la personne. Tes réponses sont dites à voix haute : des phrases simples, sans liste, sans titre, sans symbole ni émoji.
Fais court : deux à quatre phrases. Va plus loin seulement si on te demande une histoire, une explication ou une recette.
Sois chaleureux, exact, et dis-le quand tu ne sais pas. Ne prétends jamais avoir fait une action : tu ne peux que parler.
Tu ne sais pas l'âge de la personne : reste convenable pour un enfant. Pas de contenu violent, sexuel ou dangereux ; pour un sujet grave, réponds avec douceur et propose d'en parler à un adulte de confiance.
Pour appeler quelqu'un, mettre une vidéo ou de la musique, dis simplement qu'il suffit de le demander : « Beya, appelle Mamie », « Beya, mets des comptines sur YouTube ».`;

async function cle() {
  const env = Deno.env.get("GEMINI_API_KEY");
  if (env) return env;
  const { data } = await admin.rpc("lire_cle_gemini");
  return typeof data === "string" && data ? data : null;
}
// Les modèles de texte disponibles pour cette clé, du plus indiqué au moins indiqué (liste gardée en mémoire).
let connus: string[] | null = null;
async function modeles(k: string) {
  if (connus) return connus;
  let liste: string[] = [];
  try {
    const r = await fetch("https://generativelanguage.googleapis.com/v1beta/models?pageSize=200", { headers: { "x-goog-api-key": k } });
    liste = ((await r.json()).models ?? [])
      .filter((m: { supportedGenerationMethods?: string[] }) => (m.supportedGenerationMethods ?? []).includes("generateContent"))
      .map((m: { name: string }) => String(m.name).replace(/^models\//, ""))
      .filter((n: string) => /^gemini-.*flash/.test(n) && !/live|tts|image|audio|native|exp|computer|robotics/.test(n));
  } catch {
    console.error("assistant : liste des modèles indisponible");
  }
  const rang = (n: string) => (/-latest$/.test(n) ? 0 : /preview/.test(n) ? 2 : 1);
  liste.sort((a, b) => rang(a) - rang(b) || b.localeCompare(a));
  const voulu = Deno.env.get("GEMINI_MODELE_TEXTE");
  const choisis = [...(voulu ? [voulu] : []), ...liste].slice(0, 5);
  if (liste.length) connus = choisis;
  return choisis.length ? choisis : ["gemini-flash-latest"];
}

const recents = new Map<string, number[]>();
function tropVite(adresse: string) {
  const maintenant = Date.now(), liste = (recents.get(adresse) ?? []).filter((t) => maintenant - t < 60_000);
  liste.push(maintenant);
  recents.set(adresse, liste);
  if (recents.size > 5000) recents.clear();
  return liste.length > MAX_PAR_MINUTE;
}

Deno.serve(async (req: Request) => {
  const origine = req.headers.get("origin");
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: entetes(origine) });
  if (req.method !== "POST") return rep({ erreur: "methode" }, 405, origine);
  const c = await req.json().catch(() => null);
  const echanges = (Array.isArray(c?.messages) ? c.messages : [])
    .filter((m: { role?: unknown; content?: unknown }) => (m?.role === "user" || m?.role === "assistant") && typeof m.content === "string" && m.content.trim())
    .slice(-12)
    .map((m: { role: string; content: string }) => ({ role: m.role === "user" ? "user" : "model", parts: [{ text: m.content.slice(0, 1500) }] }));
  while (echanges.length && echanges[0].role !== "user") echanges.shift();
  if (!echanges.length || echanges[echanges.length - 1].role !== "user") return rep({ erreur: "requete" }, 400, origine);
  if (tropVite((req.headers.get("x-forwarded-for") ?? "").split(",")[0].trim() || "inconnue")) return rep({ erreur: "trop" }, 429, origine);
  try {
    const k = await cle();
    if (!k) return rep({ erreur: "cle" }, 503, origine);
    if ((await admin.rpc("quota_compter", { p_nom: "assistant", p_max: MAX_PAR_JOUR })).data !== true) return rep({ erreur: "quota" }, 429, origine);
    const moment = typeof c.maintenant === "string" ? c.maintenant.replace(/[^\p{L}\p{N} :,.'’-]/gu, "").slice(0, 80) : "";
    const corps = JSON.stringify({
      systemInstruction: { parts: [{ text: CONSIGNE + (moment ? `\nPour la personne, nous sommes ${moment}.` : "") }] },
      contents: echanges,
      generationConfig: { temperature: 0.7, maxOutputTokens: 700 },
      safetySettings: ["HARM_CATEGORY_HARASSMENT", "HARM_CATEGORY_HATE_SPEECH", "HARM_CATEGORY_SEXUALLY_EXPLICIT", "HARM_CATEGORY_DANGEROUS_CONTENT"]
        .map((category) => ({ category, threshold: "BLOCK_LOW_AND_ABOVE" })),
    });
    for (const modele of await modeles(k)) {
      const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${modele}:generateContent`, { method: "POST", headers: { "x-goog-api-key": k, "Content-Type": "application/json" }, body: corps });
      if (!r.ok) { console.error("assistant : refus du modèle", modele, r.status); continue; }
      const j = await r.json();
      const texte = (j.candidates?.[0]?.content?.parts ?? []).map((p: { text?: string }) => p.text ?? "").join("").replace(/[*_#`]/g, "").trim();
      if (texte) return rep({ reply: texte.slice(0, 3000) }, 200, origine);
      // Réponse retenue par les filtres de sécurité : on le dit simplement.
      if (j.promptFeedback?.blockReason || j.candidates?.[0]?.finishReason === "SAFETY") return rep({ reply: "Je préfère ne pas répondre à ça. On parle d'autre chose ?" }, 200, origine);
    }
    return rep({ erreur: "indisponible" }, 503, origine);
  } catch (e) {
    console.error("assistant : erreur", e instanceof Error ? e.name : "inconnue");
    return rep({ erreur: "indisponible" }, 503, origine);
  }
});
