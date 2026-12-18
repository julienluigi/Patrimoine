// Web Push (worker/web-push.ts) : chiffrement RFC 8291 sur les valeurs publiées de la RFC, relecture côté navigateur, jeton VAPID.
import { describe, it, expect } from 'vitest';
import { webcrypto as crypto } from 'node:crypto';
import { b64urlDecode, b64urlEncode, deriveContentKeys, encryptPayload, vapidAuthorization } from '../../worker/web-push.ts';

// RFC 8291, § 5 et annexe A
const RFC = {
  plaintext: 'V2hlbiBJIGdyb3cgdXAsIEkgd2FudCB0byBiZSBhIHdhdGVybWVsb24',
  asPrivate: 'yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw',
  asPublic: 'BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8',
  uaPrivate: 'q1dXpw3UpT5VOmu_cf_v6ih07Aems3njxI-JWgLcM94',
  uaPublic: 'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4',
  auth: 'BTBZMqHH6r4Tts7J_aSIgg',
  salt: 'DGv6ra1nlYgDCS1FRnbzlw',
  shared: 'kyrL1jIIOHEzg3sM2ZWRHDRB62YACZhhSlknJ672kSs',
  ikm: 'S4lYMb_L0FxCeq0WhDx813KgSYqU26kOyzWUdsXYyrg',
  cek: 'oIhVW04MRdy2XN9CiKLxTg',
  nonce: '4h_95klXJ5E_qnoN',
};
const jwk = (pub, priv) => {
  const p = b64urlDecode(pub);
  return { kty: 'EC', crv: 'P-256', x: b64urlEncode(p.slice(1, 33)), y: b64urlEncode(p.slice(33)), ...(priv ? { d: priv } : {}), ext: true };
};

// Déchiffrement côté navigateur (agent utilisateur), écrit indépendamment pour relire le message produit
async function decrypt(body, uaPublic, uaPrivate, auth) {
  const salt = body.slice(0, 16), rs = new DataView(body.buffer, body.byteOffset).getUint32(16), idlen = body[20];
  const asPublic = body.slice(21, 21 + idlen), cipher = body.slice(21 + idlen);
  const priv = await crypto.subtle.importKey('jwk', jwk(uaPublic, uaPrivate), { name: 'ECDH', namedCurve: 'P-256' }, false, ['deriveBits']);
  const pub = await crypto.subtle.importKey('raw', asPublic, { name: 'ECDH', namedCurve: 'P-256' }, false, []);
  const shared = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: pub }, priv, 256));
  const { cek, nonce } = await deriveContentKeys(shared, b64urlDecode(auth), b64urlDecode(uaPublic), asPublic, salt);
  const key = await crypto.subtle.importKey('raw', cek, 'AES-GCM', false, ['decrypt']);
  const plain = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: nonce }, key, cipher));
  expect(plain[plain.length - 1]).toBe(2);   // délimiteur du dernier enregistrement
  return { rs, asPublic, text: new TextDecoder().decode(plain.slice(0, -1)) };
}

describe('Web Push : chiffrement aes128gcm (RFC 8291)', () => {
  it('valeurs intermédiaires de la RFC : IKM, CEK, NONCE', async () => {
    const k = await deriveContentKeys(b64urlDecode(RFC.shared), b64urlDecode(RFC.auth), b64urlDecode(RFC.uaPublic), b64urlDecode(RFC.asPublic), b64urlDecode(RFC.salt));
    expect(b64urlEncode(k.ikm)).toBe(RFC.ikm);
    expect(b64urlEncode(k.cek)).toBe(RFC.cek);
    expect(b64urlEncode(k.nonce)).toBe(RFC.nonce);
  });
  it('message de la RFC : en-tête (sel, taille 4096, clé du serveur) et texte relu par le navigateur', async () => {
    const plain = b64urlDecode(RFC.plaintext);
    const body = await encryptPayload(plain, RFC.uaPublic, RFC.auth, { serverPublicKey: b64urlDecode(RFC.asPublic), serverPrivateKey: b64urlDecode(RFC.asPrivate), salt: b64urlDecode(RFC.salt) });
    expect(b64urlEncode(body.slice(0, 16))).toBe(RFC.salt);
    expect(b64urlEncode(body.slice(21, 86))).toBe(RFC.asPublic);
    const out = await decrypt(body, RFC.uaPublic, RFC.uaPrivate, RFC.auth);
    expect(out.rs).toBe(4096);
    expect(out.text).toBe('When I grow up, I want to be a watermelon');
    expect(body.length).toBe(86 + plain.length + 1 + 16);   // en-tête + texte + délimiteur + étiquette GCM
  });
  it('clés éphémères tirées au hasard : deux envois différents, tous deux lisibles', async () => {
    const msg = JSON.stringify({ title: 'Échéance de prêt', body: 'Appartement · Prêt principal : le 05/01/2027' });
    const a = await encryptPayload(msg, RFC.uaPublic, RFC.auth), b = await encryptPayload(msg, RFC.uaPublic, RFC.auth);
    expect(b64urlEncode(a)).not.toBe(b64urlEncode(b));
    expect((await decrypt(a, RFC.uaPublic, RFC.uaPrivate, RFC.auth)).text).toBe(msg);
    expect((await decrypt(b, RFC.uaPublic, RFC.uaPrivate, RFC.auth)).text).toBe(msg);
  });
  it('refuse un secret d\'authentification ou une clé mal formés, et un message trop long', async () => {
    await expect(encryptPayload('x', RFC.uaPublic, 'AAAA')).rejects.toThrow(/authentification/);
    await expect(encryptPayload('x', 'BAAA', RFC.auth)).rejects.toThrow(/P-256/);
    await expect(encryptPayload('x'.repeat(5000), RFC.uaPublic, RFC.auth)).rejects.toThrow(/trop long/);
  });
});

describe('Web Push : jeton VAPID (RFC 8292)', () => {
  it('JWT ES256 signé par la clé du serveur, audience = origine du service de push, 12 h', async () => {
    const vapid = { publicKey: RFC.asPublic, privateKey: RFC.asPrivate, subject: 'mailto:test@example.com' };
    const now = Date.UTC(2026, 11, 18, 12);
    const h = await vapidAuthorization('https://fcm.googleapis.com/fcm/send/abc', vapid, now);
    const m = /^vapid t=([^.]+)\.([^.]+)\.([^,]+), k=(.+)$/.exec(h);
    expect(m).not.toBeNull();
    expect(m[4]).toBe(RFC.asPublic);
    const claims = JSON.parse(new TextDecoder().decode(b64urlDecode(m[2])));
    expect(claims).toEqual({ aud: 'https://fcm.googleapis.com', exp: now / 1000 + 12 * 3600, sub: 'mailto:test@example.com' });
    const key = await crypto.subtle.importKey('jwk', jwk(RFC.asPublic), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
    const ok = await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, key, b64urlDecode(m[3]), new TextEncoder().encode(m[1] + '.' + m[2]));
    expect(ok).toBe(true);
  });
});
