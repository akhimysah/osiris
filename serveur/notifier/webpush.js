// Envoi de notifications selon le standard Web Push, avec les seuls outils de chiffrement du langage.
// Le message est chiffré pour le téléphone destinataire (RFC 8291) : ni le service de notification de Google
// ou d'Apple, ni personne sur le chemin ne peut le lire. Le serveur s'identifie par un jeton signé (RFC 8292).
// Ce module ne dépend de rien : il tourne dans la fonction « notifier » comme dans les essais.

const enc = new TextEncoder();
export const b64u = (octets) => btoa(String.fromCharCode(...new Uint8Array(octets))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
export const deB64u = (texte) => Uint8Array.from(atob(String(texte).replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
const joindre = (...parts) => { const tout = new Uint8Array(parts.reduce((n, p) => n + p.length, 0)); let i = 0; for (const p of parts) { tout.set(p, i); i += p.length; } return tout; };
const hkdf = async (ikm, sel, info, bits) => new Uint8Array(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt: sel, info }, await crypto.subtle.importKey('raw', ikm, 'HKDF', false, ['deriveBits']), bits));

// Les services de notification des navigateurs. Rien n'est jamais envoyé ailleurs.
const SERVICES = ['fcm.googleapis.com', 'android.googleapis.com', 'web.push.apple.com', 'push.apple.com', 'updates.push.services.mozilla.com', 'notify.windows.com'];
export function destinationPermise(adresse) {
  try {
    const u = new URL(adresse);
    return u.protocol === 'https:' && SERVICES.some((s) => u.hostname === s || u.hostname.endsWith('.' + s));
  } catch {
    return false;
  }
}

// La paire de clés du serveur : { publique (65 octets en base64url, donnée aux téléphones), privee (JWK, gardée au coffre) }.
export async function creerCles() {
  const paire = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
  return { publique: b64u(await crypto.subtle.exportKey('raw', paire.publicKey)), privee: await crypto.subtle.exportKey('jwk', paire.privateKey) };
}
// Le jeton par lequel le serveur s'identifie auprès du service de notification, valable douze heures.
export async function jetonVapid(cles, audience, sujet) {
  const cle = await crypto.subtle.importKey('jwk', cles.privee, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  const entete = b64u(enc.encode(JSON.stringify({ typ: 'JWT', alg: 'ES256' })));
  const charge = b64u(enc.encode(JSON.stringify({ aud: audience, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: sujet })));
  const signature = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, cle, enc.encode(`${entete}.${charge}`));
  return `${entete}.${charge}.${b64u(signature)}`;
}

// Chiffre un message pour un téléphone : p256dh est sa clé publique, auth son secret, tous deux en base64url.
export async function chiffrer(message, p256dh, auth) {
  const telephone = deB64u(p256dh), secret = deB64u(auth);
  const ephemere = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']);
  const publique = new Uint8Array(await crypto.subtle.exportKey('raw', ephemere.publicKey));
  const cleTelephone = await crypto.subtle.importKey('raw', telephone, { name: 'ECDH', namedCurve: 'P-256' }, false, []);
  const partage = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: cleTelephone }, ephemere.privateKey, 256));
  const ikm = await hkdf(partage, secret, joindre(enc.encode('WebPush: info\0'), telephone, publique), 256);
  const sel = crypto.getRandomValues(new Uint8Array(16));
  const cek = await hkdf(ikm, sel, enc.encode('Content-Encoding: aes128gcm\0'), 128);
  const nonce = await hkdf(ikm, sel, enc.encode('Content-Encoding: nonce\0'), 96);
  // Un seul enregistrement : le message suivi de l'octet 2 qui marque le dernier.
  const clair = joindre(enc.encode(message), Uint8Array.of(2));
  const chiffre = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce }, await crypto.subtle.importKey('raw', cek, 'AES-GCM', false, ['encrypt']), clair));
  const taille = new Uint8Array(4);
  new DataView(taille.buffer).setUint32(0, 4096);
  return joindre(sel, taille, Uint8Array.of(publique.length), publique, chiffre);
}

// Envoie un message à un abonnement { endpoint, p256dh, auth }. Rend 'envoye', 'revoque' (le téléphone n'en veut
// plus : l'abonnement est à effacer), 'refuse' (destination inconnue) ou 'echec'.
export async function envoyer(abonnement, message, cles, { sujet, dureeS = 60, urgence = 'high', reseau = fetch } = {}) {
  if (!destinationPermise(abonnement.endpoint)) return 'refuse';
  try {
    const corps = await chiffrer(message, abonnement.p256dh, abonnement.auth);
    const jeton = await jetonVapid(cles, new URL(abonnement.endpoint).origin, sujet);
    const reponse = await reseau(abonnement.endpoint, {
      method: 'POST',
      headers: { 'Content-Encoding': 'aes128gcm', 'Content-Type': 'application/octet-stream', TTL: String(dureeS), Urgency: urgence, Authorization: `vapid t=${jeton}, k=${cles.publique}` },
      body: corps,
      redirect: 'manual', // une redirection n'est jamais suivie : elle pourrait mener hors des services permis
    });
    // 404 ou 410 : le téléphone n'en veut plus. 403 : l'abonnement a été créé avec d'autres clés de serveur.
    // Dans les trois cas il ne servira plus jamais.
    if ([403, 404, 410].includes(reponse.status)) return 'revoque';
    return reponse.status >= 200 && reponse.status < 300 ? 'envoye' : 'echec';
  } catch {
    return 'echec';
  }
}
