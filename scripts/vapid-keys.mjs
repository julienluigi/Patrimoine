// Génère une paire de clés VAPID pour les notifications (Web Push), au format attendu par le worker.
// Usage : node scripts/vapid-keys.mjs
// Copier les deux valeurs dans les secrets du worker (VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY), jamais dans le dépôt.
// Installation complète : docs/notifications.md.
import { webcrypto as crypto } from 'node:crypto';

const b64url = bytes => Buffer.from(bytes).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const pair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
const publicKey = b64url(new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey)));   // point non compressé, 65 octets
const privateKey = (await crypto.subtle.exportKey('jwk', pair.privateKey)).d;                     // scalaire d, 32 octets, déjà en base64url

console.log('VAPID_PUBLIC_KEY  = ' + publicKey);
console.log('VAPID_PRIVATE_KEY = ' + privateKey);
console.log('VAPID_SUBJECT     = mailto:votre.adresse@exemple.com');
