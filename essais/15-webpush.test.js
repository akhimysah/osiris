// Le chiffrement des notifications (standard Web Push, RFC 8291 et 8292) : l'essai joue le rôle du téléphone
// et déchiffre ce que le serveur produit.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { webcrypto: c } = require('node:crypto');

const charger = () => import(path.join(__dirname, '..', 'serveur', 'notifier', 'webpush.js'));
const b64u = (octets) => Buffer.from(octets).toString('base64url');
const hkdf = async (ikm, sel, info, bits) => new Uint8Array(await c.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt: sel, info }, await c.subtle.importKey('raw', ikm, 'HKDF', false, ['deriveBits']), bits));
const texte = (s) => new TextEncoder().encode(s);
const joindre = (...parts) => Uint8Array.from(parts.flatMap((p) => [...p]));

// Un téléphone : sa paire de clés et son secret d'authentification.
async function telephone() {
  const cles = await c.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']);
  const publique = new Uint8Array(await c.subtle.exportKey('raw', cles.publicKey));
  const auth = c.getRandomValues(new Uint8Array(16));
  return { cles, publique, auth, p256dh: b64u(publique), authB64: b64u(auth) };
}
async function dechiffrer(tel, corps) {
  const sel = corps.slice(0, 16), taille = new DataView(corps.buffer, corps.byteOffset + 16, 4).getUint32(0), n = corps[20];
  const serveur = corps.slice(21, 21 + n), chiffre = corps.slice(21 + n);
  const cleServeur = await c.subtle.importKey('raw', serveur, { name: 'ECDH', namedCurve: 'P-256' }, false, []);
  const partage = new Uint8Array(await c.subtle.deriveBits({ name: 'ECDH', public: cleServeur }, tel.cles.privateKey, 256));
  const ikm = await hkdf(partage, tel.auth, joindre(texte('WebPush: info\0'), tel.publique, serveur), 256);
  const cek = await hkdf(ikm, sel, texte('Content-Encoding: aes128gcm\0'), 128);
  const nonce = await hkdf(ikm, sel, texte('Content-Encoding: nonce\0'), 96);
  const clair = new Uint8Array(await c.subtle.decrypt({ name: 'AES-GCM', iv: nonce }, await c.subtle.importKey('raw', cek, 'AES-GCM', false, ['decrypt']), chiffre));
  return { taille, n, message: new TextDecoder().decode(clair.slice(0, clair.lastIndexOf(2))), fin: clair[clair.length - 1] };
}

test('ce que le serveur chiffre, le téléphone le déchiffre ; un autre téléphone ne le peut pas', async () => {
  const { chiffrer } = await charger();
  const tel = await telephone(), intrus = await telephone();
  const message = JSON.stringify({ type: 'appel', titre: 'BeyaBear’s vous appelle', corps: 'Touchez pour répondre à Lina 🧸' });
  const corps = await chiffrer(message, tel.p256dh, tel.authB64);
  const lu = await dechiffrer(tel, corps);
  assert.deepEqual({ taille: lu.taille, n: lu.n, message: lu.message, fin: lu.fin }, { taille: 4096, n: 65, message, fin: 2 });
  assert.ok(!Buffer.from(corps).toString('latin1').includes('BeyaBear'), 'le texte n’apparaît pas en clair');
  await assert.rejects(dechiffrer({ ...intrus, auth: tel.auth }, corps));
  await assert.rejects(dechiffrer({ ...tel, auth: intrus.auth }, corps));
  // Deux chiffrements du même message diffèrent (sel et clé éphémère neufs).
  assert.notDeepEqual([...corps], [...(await chiffrer(message, tel.p256dh, tel.authB64))]);
});

test('les clés du serveur : la publique fait 65 octets, le jeton d’identification est signé par la privée', async () => {
  const { creerCles, jetonVapid } = await charger();
  const cles = await creerCles();
  const publique = Buffer.from(cles.publique, 'base64url');
  assert.deepEqual([publique.length, publique[0]], [65, 4]);
  const jeton = await jetonVapid(cles, 'https://fcm.googleapis.com', 'https://exemple.test/');
  const [entete, charge, signature] = jeton.split('.');
  assert.deepEqual(JSON.parse(Buffer.from(entete, 'base64url')), { typ: 'JWT', alg: 'ES256' });
  const contenu = JSON.parse(Buffer.from(charge, 'base64url'));
  assert.equal(contenu.aud, 'https://fcm.googleapis.com');
  assert.equal(contenu.sub, 'https://exemple.test/');
  assert.ok(contenu.exp > Date.now() / 1000 + 3600 && contenu.exp <= Date.now() / 1000 + 24 * 3600);
  const cle = await c.subtle.importKey('raw', publique, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
  assert.equal(await c.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, cle, Buffer.from(signature, 'base64url'), texte(`${entete}.${charge}`)), true);
  // Les clés se relisent telles quelles depuis le coffre.
  const relues = JSON.parse(JSON.stringify(cles));
  assert.equal((await jetonVapid(relues, 'https://web.push.apple.com', 'https://exemple.test/')).split('.').length, 3);
});

test('seuls les services de notification connus sont acceptés comme destination', async () => {
  const { destinationPermise } = await charger();
  for (const url of ['https://fcm.googleapis.com/fcm/send/abc', 'https://web.push.apple.com/QGx', 'https://updates.push.services.mozilla.com/wpush/v2/x', 'https://wns2-par02p.notify.windows.com/w/?token=x']) assert.equal(destinationPermise(url), true, url);
  for (const url of ['http://fcm.googleapis.com/x', 'https://exemple.test/x', 'https://fcm.googleapis.com.exemple.test/x', 'https://bhvnhgyutxtbfydersda.supabase.co/rest/v1/', 'https://127.0.0.1/x', 'pas une adresse', '']) assert.equal(destinationPermise(url), false, url);
});

test('envoyer : requête conforme (en-têtes, corps chiffré) et abonnement révoqué signalé', async () => {
  const { creerCles, envoyer } = await charger();
  const cles = await creerCles(), tel = await telephone();
  const abonnement = { endpoint: 'https://fcm.googleapis.com/fcm/send/essai', p256dh: tel.p256dh, auth: tel.authB64 };
  let recu = null;
  const reseau = (statut) => async (url, options) => { recu = { url, options }; return new Response('', { status: statut }); };
  assert.equal(await envoyer(abonnement, '{"type":"appel"}', cles, { sujet: 'https://exemple.test/', reseau: reseau(201) }), 'envoye');
  assert.equal(recu.url, abonnement.endpoint);
  assert.equal(recu.options.method, 'POST');
  const h = recu.options.headers;
  assert.deepEqual([h['Content-Encoding'], h.TTL, h.Urgency], ['aes128gcm', '60', 'high']);
  assert.match(h.Authorization, /^vapid t=[\w-]+\.[\w-]+\.[\w-]+, k=[\w-]+$/);
  assert.equal((await dechiffrer(tel, new Uint8Array(recu.options.body))).message, '{"type":"appel"}');
  assert.equal(await envoyer(abonnement, '{}', cles, { sujet: 'https://exemple.test/', reseau: reseau(410) }), 'revoque');
  assert.equal(await envoyer(abonnement, '{}', cles, { sujet: 'https://exemple.test/', reseau: reseau(404) }), 'revoque');
  assert.equal(await envoyer(abonnement, '{}', cles, { sujet: 'https://exemple.test/', reseau: reseau(500) }), 'echec');
  // Un jeton refusé (clés du serveur changées) : l'abonnement ne servira plus jamais, il est à effacer.
  assert.equal(await envoyer(abonnement, '{}', cles, { sujet: 'https://exemple.test/', reseau: reseau(403) }), 'revoque');
  assert.equal(await envoyer(abonnement, '{}', cles, { sujet: 'https://exemple.test/', reseau: reseau(400) }), 'echec');
  // Une redirection n'est jamais suivie : elle pourrait mener hors des services de notification.
  assert.equal(recu.options.redirect, 'manual');
  assert.equal(await envoyer({ ...abonnement, endpoint: 'https://exemple.test/vol' }, '{}', cles, { sujet: 'https://exemple.test/', reseau: reseau(201) }), 'refuse');
  assert.equal(await envoyer(abonnement, '{}', cles, { sujet: 'https://exemple.test/', reseau: async () => { throw new Error('coupé'); } }), 'echec');
});
