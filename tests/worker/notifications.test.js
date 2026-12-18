// Notifications du worker (worker/notifications.ts) : routes ?push=…, plan, tâche planifiée — sur une vraie base SQLite.
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { fakeD1, sqliteAvailable } from '../helpers/fake-d1.js';
import { addDays, formatPrice, handlePushRoute, planError, pushHostAllowed, runScheduled, watchTriggered, zonedTime, NOTIF_LIMITS } from '../../worker/notifications.ts';
import worker from '../../worker/proxy-worker.ts';

const VAPID = { VAPID_PUBLIC_KEY: 'BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8', VAPID_PRIVATE_KEY: 'yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw', VAPID_SUBJECT: 'mailto:test@example.com' };
// Clés d'un navigateur fictif (RFC 8291)
const SUB = { endpoint: 'https://fcm.googleapis.com/fcm/send/fictif-1', keys: { p256dh: 'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4', auth: 'BTBZMqHH6r4Tts7J_aSIgg' } };

const call = (env, action, body, method = 'POST') => {
  const url = new URL('https://prix.dev/?push=' + action);
  return handlePushRoute(new Request(url, method === 'POST' ? { method, body: JSON.stringify(body) } : { method }), url, env);
};
const plan = (over = {}) => ({ v: 1, tz: 'Europe/Paris', hour: 8, locale: 'fr-FR', reminders: [], watches: [], ...over });
const rem = (id, at, extra = {}) => ({ id, at, title: 'Investissement programmé', body: `« PEA » : échéance le ${at}`, go: 'dca', ...extra });

// Service de push fictif : enregistre les envois, statut choisi par le test
let pushed, pushStatus;
beforeEach(() => {
  pushed = []; pushStatus = 201;
  vi.stubGlobal('fetch', async (url, init) => { pushed.push({ url: String(url), headers: init?.headers }); return new Response('', { status: pushStatus }); });
});
afterEach(() => vi.unstubAllGlobals());

describe('notifications : règles pures', () => {
  it('heure locale → instant UTC, heure d\'été comprise', () => {
    expect(new Date(zonedTime('2027-01-05', 8, 'Europe/Paris')).toISOString()).toBe('2027-01-05T07:00:00.000Z');   // hiver UTC+1
    expect(new Date(zonedTime('2027-07-05', 8, 'Europe/Paris')).toISOString()).toBe('2027-07-05T06:00:00.000Z');   // été UTC+2
    expect(new Date(zonedTime('2027-03-28', 8, 'Europe/Paris')).toISOString()).toBe('2027-03-28T06:00:00.000Z');   // jour du changement
    expect(new Date(zonedTime('2027-01-05', 8, 'America/New_York')).toISOString()).toBe('2027-01-05T13:00:00.000Z');
    expect(addDays('2027-02-28', 1)).toBe('2027-03-01');
    expect(addDays('2026-12-31', 10)).toBe('2027-01-10');
  });
  it('plan : refuse ce qui ne respecte pas le format (le plan n\'est pas enregistré)', () => {
    expect(planError(plan())).toBeNull();
    expect(planError(plan({ reminders: [rem('a', '2027-01-05', { every: 1, times: 60 })] }))).toBeNull();
    expect(planError(null)).toMatch(/plan/);
    expect(planError(plan({ v: 2 }))).toMatch(/version/);
    expect(planError(plan({ tz: 'Mars/Olympus' }))).toMatch(/fuseau/);
    expect(planError(plan({ hour: 24 }))).toMatch(/heure/);
    expect(planError(plan({ locale: 'de-DE' }))).toMatch(/langue/);
    expect(planError(plan({ reminders: [rem('a', '2027-02-30')] }))).toMatch(/rappel n° 1/);
    expect(planError(plan({ reminders: [rem('a', '2027-01-05', { go: 'javascript:x' })] }))).toMatch(/rappel n° 1/);
    expect(planError(plan({ reminders: [rem('a', '2027-01-05'), rem('a', '2027-01-06')] }))).toMatch(/double/);
    expect(planError(plan({ reminders: Array.from({ length: NOTIF_LIMITS.reminders + 1 }, (_, i) => rem('r' + i, '2027-01-05')) }))).toMatch(/trop longue/);
    const w = { id: 'alert:1', src: 'yahoo', sym: 'AI.PA', op: 'gte', level: 150, ccy: 'EUR', title: 'Alerte de cours : AI.PA', body: 'Cours {price}' };
    expect(planError(plan({ watches: [w] }))).toBeNull();
    expect(planError(plan({ watches: [{ ...w, src: 'cg' }] }))).toMatch(/seuil n° 1/);   // CoinGecko : devise obligatoire
    expect(planError(plan({ watches: [{ ...w, sym: 'AI.PA/../x' }] }))).toMatch(/seuil n° 1/);
    expect(planError(plan({ watches: [{ ...w, level: 0 }] }))).toMatch(/seuil n° 1/);
  });
  it('services de push reconnus seulement (pas d\'envoi vers une adresse quelconque)', () => {
    expect(pushHostAllowed('https://fcm.googleapis.com/fcm/send/x')).toBe(true);
    expect(pushHostAllowed('https://web.push.apple.com/abc')).toBe(true);
    expect(pushHostAllowed('https://updates.push.services.mozilla.com/wpush/v2/x')).toBe(true);
    expect(pushHostAllowed('http://fcm.googleapis.com/x')).toBe(false);
    expect(pushHostAllowed('https://evil.com/fcm.googleapis.com')).toBe(false);
    expect(pushHostAllowed('https://fcm.googleapis.com.evil.com/x')).toBe(false);
  });
  it('seuils et cours affichés', () => {
    expect(watchTriggered('gte', 150, 150)).toBe(true);
    expect(watchTriggered('gte', 150, 149.99)).toBe(false);
    expect(watchTriggered('lte', 150, 149)).toBe(true);
    expect(watchTriggered('lte', 150, undefined)).toBe(false);
    expect(formatPrice(152.3, 'EUR', 'fr-FR').replace(/\s/g, ' ')).toBe('152,30 €');
    expect(formatPrice(152.3, 'USD', 'en-GB')).toBe('US$152.30');
    expect(formatPrice(0.123456, 'EUR', 'en-GB')).toBe('€0.123456');
    expect(formatPrice(1234, 'GBp', 'en-GB')).toBe('1,234 GBp');   // pence de Londres : pas de symbole £
  });
});

describe.skipIf(!sqliteAvailable)('notifications : routes', () => {
  it('sans base ni clés : 501 « non installé », rien ne casse', async () => {
    const r = await call({}, 'key', null, 'GET');
    expect(r.status).toBe(501);
    expect((await r.json()).error).toMatch(/non installé/);
  });
  it('clé publique, abonnement, plan, test puis désabonnement', async () => {
    const env = { DB: fakeD1(), ...VAPID };
    expect(await (await call(env, 'key', null, 'GET')).json()).toEqual({ publicKey: VAPID.VAPID_PUBLIC_KEY });
    expect((await call(env, 'subscribe', { subscription: { ...SUB, endpoint: 'https://exemple.com/x' } })).status).toBe(400);
    const { id, token } = await (await call(env, 'subscribe', { subscription: SUB })).json();
    expect(id).toBeTruthy(); expect(token.length).toBeGreaterThan(20);
    const row = env.DB.raw.prepare('SELECT * FROM devices').get();
    expect(row.token_hash).not.toBe(token);   // jeton haché

    expect((await call(env, 'plan', { id, token: 'mauvais', plan: plan() })).status).toBe(404);
    expect((await call(env, 'plan', { id, token, plan: plan({ hour: 25 }) })).status).toBe(400);
    const p = plan({ hour: 9, reminders: [rem('dca:p1:2027-01-05', '2027-01-05')] });
    const ok = await (await call(env, 'plan', { id, token, plan: p })).json();
    expect(ok).toMatchObject({ ok: true, unchanged: false, reminders: 1 });
    expect(env.DB.raw.prepare('SELECT fire_at FROM reminders').get().fire_at).toBe(Date.UTC(2027, 0, 5, 8));   // 9 h à Paris
    expect((await (await call(env, 'plan', { id, token, plan: p })).json()).unchanged).toBe(true);

    expect((await call(env, 'test', { id, token, title: 'Test', body: 'Les notifications fonctionnent' })).status).toBe(200);
    expect(pushed).toHaveLength(1);
    expect(pushed[0].url).toBe(SUB.endpoint);
    expect(pushed[0].headers['Content-Encoding']).toBe('aes128gcm');
    expect(pushed[0].headers.Authorization).toMatch(/^vapid t=.+, k=/);

    expect((await call(env, 'unsubscribe', { id, token })).status).toBe(200);
    expect(env.DB.raw.prepare('SELECT COUNT(*) AS n FROM reminders').get().n).toBe(0);
    expect(env.DB.raw.prepare('SELECT COUNT(*) AS n FROM devices').get().n).toBe(0);
  });
  it('même navigateur réabonné : l\'ancien appareil est remplacé', async () => {
    const env = { DB: fakeD1(), ...VAPID };
    const a = await (await call(env, 'subscribe', { subscription: SUB })).json();
    const b = await (await call(env, 'subscribe', { subscription: SUB })).json();
    expect(a.id).not.toBe(b.id);
    expect(env.DB.raw.prepare('SELECT id FROM devices').all().map(r => r.id)).toEqual([b.id]);
  });
  it('par le worker complet : ?push=key passe par le contrôle d\'origine', async () => {
    const env = { DB: fakeD1(), ...VAPID };
    const r = await worker.fetch(new Request('https://prix.dev/?push=key', { headers: { Origin: 'https://julienluigi.github.io' } }), env);
    expect(r.status).toBe(200);
    expect(r.headers.get('Access-Control-Allow-Origin')).toBe('https://julienluigi.github.io');
    expect((await worker.fetch(new Request('https://prix.dev/?push=key', { headers: { Origin: 'https://exemple.com' } }), env)).status).toBe(403);
    expect(typeof worker.scheduled).toBe('function');
  });
});

describe.skipIf(!sqliteAvailable)('notifications : tâche planifiée', () => {
  async function device(over = {}) {
    const env = { DB: fakeD1(), ...VAPID };
    const { id, token } = await (await call(env, 'subscribe', { subscription: SUB })).json();
    const send = p => call(env, 'plan', { id, token, plan: plan({ ...over, ...p }) });
    return { env, id, token, send };
  }
  const at = (ymd, h, m = 0) => Date.UTC(+ymd.slice(0, 4), +ymd.slice(5, 7) - 1, +ymd.slice(8), h, m);   // UTC
  const noYahoo = { yahooQuotes: async () => ({}) };

  it('rappel daté : envoyé à l\'heure, une seule fois, même si l\'appli renvoie le même rappel', async () => {
    const d = await device();
    await d.send({ reminders: [rem('dca:p1:2027-01-05', '2027-01-05')] });
    expect((await runScheduled(d.env, noYahoo, at('2027-01-05', 6, 45))).sent).toBe(0);   // 7 h 45 à Paris
    expect((await runScheduled(d.env, noYahoo, at('2027-01-05', 7))).sent).toBe(1);
    expect(pushed).toHaveLength(1);
    expect((await runScheduled(d.env, noYahoo, at('2027-01-05', 7, 15))).sent).toBe(0);
    // Plan modifié (autre rappel ajouté) : l'envoi déjà fait est gardé
    await d.send({ reminders: [rem('dca:p1:2027-01-05', '2027-01-05'), rem('loan:b1:2027-02-05', '2027-02-05')] });
    expect((await runScheduled(d.env, noYahoo, at('2027-01-05', 9))).sent).toBe(0);
  });
  it('rappel répété chaque jour (DCA à confirmer) : avance d\'un jour, s\'arrête quand l\'appli le retire', async () => {
    const d = await device();
    const late = rem('dca-late:p1:2027-01-05', '2027-01-06', { every: 1, times: 60, body: '« PEA » : échéance du 05/01 à confirmer' });
    await d.send({ reminders: [late] });
    expect((await runScheduled(d.env, noYahoo, at('2027-01-06', 7))).sent).toBe(1);
    expect((await runScheduled(d.env, noYahoo, at('2027-01-06', 12))).sent).toBe(0);
    const row = d.env.DB.raw.prepare('SELECT next_on, left FROM reminders').get();
    expect(row).toEqual({ next_on: '2027-01-07', left: 59 });
    // L'appli renvoie le même rappel (ouverture) : l'avancement est gardé
    await d.send({ reminders: [late, rem('x', '2027-03-01')] });
    expect(d.env.DB.raw.prepare("SELECT next_on, left FROM reminders WHERE item_id LIKE 'dca-late%'").get()).toEqual({ next_on: '2027-01-07', left: 59 });
    expect((await runScheduled(d.env, noYahoo, at('2027-01-07', 7))).sent).toBe(1);
    // DCA confirmé : l'appli ne l'envoie plus, plus rien ne part
    await d.send({ reminders: [rem('x', '2027-03-01')] });
    expect((await runScheduled(d.env, noYahoo, at('2027-01-08', 7))).sent).toBe(0);
  });
  it('panne de plus de 24 h : les rappels manqués ne partent pas en retard, la répétition reprend', async () => {
    const d = await device();
    await d.send({ reminders: [rem('once', '2027-01-05'), rem('rep', '2027-01-05', { every: 10, times: 5 })] });
    const r = await runScheduled(d.env, noYahoo, at('2027-01-07', 7, 30));
    expect(r.sent).toBe(0);
    expect(d.env.DB.raw.prepare("SELECT next_on, left FROM reminders WHERE item_id = 'rep'").get()).toEqual({ next_on: '2027-01-15', left: 4 });
    expect(d.env.DB.raw.prepare("SELECT left FROM reminders WHERE item_id = 'once'").get().left).toBe(0);
  });
  it('seuils de cours : notifiés une fois avec le cours atteint, réarmés si le seuil change', async () => {
    const d = await device();
    const w = { id: 'alert:a1', src: 'yahoo', sym: 'AI.PA', op: 'gte', level: 150, ccy: 'EUR', title: 'Alerte de cours : AI.PA', body: 'Cours {price} (au-dessus de 150,00 €)', go: 'orders' };
    const o = { id: 'order:o1', src: 'cg', sym: 'bitcoin', vs: 'eur', op: 'lte', level: 80000, ccy: 'EUR', title: 'Ordre limite atteint : BTC', body: 'Achat à 80 000 € · cours {price}', go: 'orders' };
    await d.send({ watches: [w, o] });
    let quotes = { 'AI.PA': 149 };
    const deps = { yahooQuotes: async s => { expect(s).toEqual(['AI.PA']); return quotes; }, cgPrices: async (ids, vs) => { expect(ids).toEqual(['bitcoin']); expect(vs).toEqual(['eur']); return { bitcoin: { eur: 79500 } }; } };
    expect((await runScheduled(d.env, deps, at('2027-01-05', 10))).sent).toBe(1);   // l'ordre BTC seulement
    quotes = { 'AI.PA': 152.3 };
    expect((await runScheduled(d.env, deps, at('2027-01-05', 10, 15))).sent).toBe(1);
    expect((await runScheduled(d.env, deps, at('2027-01-05', 10, 30))).sent).toBe(0);   // déjà notifiés
    await d.send({ watches: [{ ...w, level: 155 }, o] });
    expect(d.env.DB.raw.prepare("SELECT notified_at FROM watches WHERE item_id = 'alert:a1'").get().notified_at).toBeNull();
    expect(d.env.DB.raw.prepare("SELECT notified_at FROM watches WHERE item_id = 'order:o1'").get().notified_at).not.toBeNull();
  });
  it('abonnement expiré (410) : l\'appareil et son plan sont effacés', async () => {
    const d = await device();
    await d.send({ reminders: [rem('a', '2027-01-05'), rem('b', '2027-01-05')] });
    pushStatus = 410;
    const r = await runScheduled(d.env, noYahoo, at('2027-01-05', 7));
    expect(r.gone).toBe(1);
    expect(pushed).toHaveLength(1);   // pas de second essai vers un appareil disparu
    expect(d.env.DB.raw.prepare('SELECT COUNT(*) AS n FROM devices').get().n).toBe(0);
    expect(d.env.DB.raw.prepare('SELECT COUNT(*) AS n FROM reminders').get().n).toBe(0);
  });
  it('erreur passagère du service de push : nouvel essai au passage suivant', async () => {
    const d = await device();
    await d.send({ reminders: [rem('a', '2027-01-05')] });
    pushStatus = 503;
    expect((await runScheduled(d.env, noYahoo, at('2027-01-05', 7))).errors).toBe(1);
    pushStatus = 201;
    expect((await runScheduled(d.env, noYahoo, at('2027-01-05', 7, 15))).sent).toBe(1);
  });
  it('au plus 40 envois par passage (limite des sous-requêtes) : le reste part au suivant', async () => {
    const d = await device();
    await d.send({ reminders: Array.from({ length: 45 }, (_, i) => rem('r' + i, '2027-01-05')) });
    expect((await runScheduled(d.env, noYahoo, at('2027-01-05', 7))).sent).toBe(40);
    expect((await runScheduled(d.env, noYahoo, at('2027-01-05', 7, 15))).sent).toBe(5);
  });
});
