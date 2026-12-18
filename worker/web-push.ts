/* ────────────────────────────────────────────────────────────────────────
   Web Push : chiffrement du message (RFC 8291, aes128gcm) et signature VAPID (RFC 8292).
   WebCrypto uniquement (disponible dans les Workers Cloudflare, Node et les navigateurs) : aucune dépendance.

   Clés VAPID (secrets du worker, voir docs/notifications.md) :
     VAPID_PUBLIC_KEY  : point P-256 non compressé (65 octets), base64url
     VAPID_PRIVATE_KEY : scalaire d (32 octets), base64url
   ──────────────────────────────────────────────────────────────────────── */

export interface PushSubscriptionKeys { endpoint: string; p256dh: string; auth: string }
export interface VapidKeys { publicKey: string; privateKey: string; subject: string }

type Bytes = Uint8Array<ArrayBuffer>;
const enc = new TextEncoder();

export function b64urlEncode(bytes: Bytes | ArrayBuffer): string {
  const u = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  let s = '';
  for (let i = 0; i < u.length; i++) s += String.fromCharCode(u[i]);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
export function b64urlDecode(text: string): Bytes {
  const s = text.replace(/-/g, '+').replace(/_/g, '/');
  const bin = atob(s + '='.repeat((4 - s.length % 4) % 4));
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}
function concat(...parts: Bytes[]) {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) { out.set(p, at); at += p.length; }
  return out;
}

// Clé EC P-256 au format JWK à partir du point public (65 octets) et, si fourni, du scalaire privé (32 octets)
function ecJwk(publicKey: Bytes, privateKey?: Bytes): JsonWebKey {
  if (publicKey.length !== 65 || publicKey[0] !== 4) throw new Error('clé publique P-256 invalide');
  const jwk: JsonWebKey = { kty: 'EC', crv: 'P-256', x: b64urlEncode(publicKey.slice(1, 33)), y: b64urlEncode(publicKey.slice(33, 65)), ext: true };
  if (privateKey) {
    if (privateKey.length !== 32) throw new Error('clé privée P-256 invalide');
    jwk.d = b64urlEncode(privateKey);
  }
  return jwk;
}

async function hkdf(salt: Bytes, ikm: Bytes, info: Bytes, bytes: number) {
  const key = await crypto.subtle.importKey('raw', ikm, 'HKDF', false, ['deriveBits']);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt, info }, key, bytes * 8));
}

// Clés éphémères du serveur et sel : tirés au hasard, ou imposés (tests sur les valeurs de la RFC 8291)
export interface EncryptOptions { serverPublicKey?: Bytes; serverPrivateKey?: Bytes; salt?: Bytes; recordSize?: number }

// Valeurs intermédiaires de la RFC 8291 (§ 3.4) : exposées pour les tests
export async function deriveContentKeys(sharedSecret: Bytes, authSecret: Bytes, uaPublic: Bytes, asPublic: Bytes, salt: Bytes) {
  const keyInfo = concat(enc.encode('WebPush: info\0'), uaPublic, asPublic);
  const ikm = await hkdf(authSecret, sharedSecret, keyInfo, 32);
  const cek = await hkdf(salt, ikm, enc.encode('Content-Encoding: aes128gcm\0'), 16);
  const nonce = await hkdf(salt, ikm, enc.encode('Content-Encoding: nonce\0'), 12);
  return { ikm, cek, nonce };
}

// Chiffre `payload` pour l'abonnement : corps aes128gcm complet (en-tête + un seul enregistrement)
export async function encryptPayload(payload: string | Bytes, p256dh: string, auth: string, opts: EncryptOptions = {}) {
  const uaPublic = b64urlDecode(p256dh), authSecret = b64urlDecode(auth);
  if (authSecret.length !== 16) throw new Error('secret d\'authentification invalide');
  let asPublic: Bytes, asPrivateKey: CryptoKey;
  if (opts.serverPublicKey && opts.serverPrivateKey) {
    asPublic = opts.serverPublicKey;
    asPrivateKey = await crypto.subtle.importKey('jwk', ecJwk(asPublic, opts.serverPrivateKey), { name: 'ECDH', namedCurve: 'P-256' }, false, ['deriveBits']);
  } else {
    const pair = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']) as CryptoKeyPair;
    asPublic = new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey) as ArrayBuffer);
    asPrivateKey = pair.privateKey;
  }
  const uaKey = await crypto.subtle.importKey('jwk', ecJwk(uaPublic), { name: 'ECDH', namedCurve: 'P-256' }, false, []);
  const shared = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: uaKey }, asPrivateKey, 256));
  const salt = opts.salt || crypto.getRandomValues(new Uint8Array(16));
  const { cek, nonce } = await deriveContentKeys(shared, authSecret, uaPublic, asPublic, salt);
  const plain = concat(typeof payload === 'string' ? enc.encode(payload) : payload, new Uint8Array([2]));   // 0x02 : dernier enregistrement
  const rs = opts.recordSize ?? 4096;
  if (plain.length + 16 > rs) throw new Error('message trop long');
  const key = await crypto.subtle.importKey('raw', cek, 'AES-GCM', false, ['encrypt']);
  const cipher = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce }, key, plain));
  const header = new Uint8Array(21);
  header.set(salt, 0);
  new DataView(header.buffer).setUint32(16, rs);
  header[20] = asPublic.length;
  return concat(header, asPublic, cipher);
}

// Jeton VAPID (JWT ES256) pour l'origine du service de push, valable 12 h
export async function vapidAuthorization(endpoint: string, vapid: VapidKeys, now = Date.now()) {
  const header = b64urlEncode(enc.encode(JSON.stringify({ typ: 'JWT', alg: 'ES256' })));
  const claims = b64urlEncode(enc.encode(JSON.stringify({ aud: new URL(endpoint).origin, exp: Math.floor(now / 1000) + 12 * 3600, sub: vapid.subject })));
  const unsigned = header + '.' + claims;
  const key = await crypto.subtle.importKey('jwk', ecJwk(b64urlDecode(vapid.publicKey), b64urlDecode(vapid.privateKey)), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, enc.encode(unsigned));   // r||s (64 octets), forme attendue par JWS
  return `vapid t=${unsigned}.${b64urlEncode(sig)}, k=${vapid.publicKey}`;
}

// Envoie un message chiffré. Renvoie le statut HTTP du service de push (201 : accepté ; 404 / 410 : abonnement expiré).
export async function sendWebPush(sub: PushSubscriptionKeys, payload: string, vapid: VapidKeys, ttlSeconds = 24 * 3600) {
  const body = await encryptPayload(payload, sub.p256dh, sub.auth);
  const r = await fetch(sub.endpoint, {
    method: 'POST',
    headers: {
      Authorization: await vapidAuthorization(sub.endpoint, vapid),
      'Content-Encoding': 'aes128gcm',
      'Content-Type': 'application/octet-stream',
      TTL: String(ttlSeconds),
      Urgency: 'normal',
    },
    body,
  });
  return r.status;
}
