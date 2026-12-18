/* ────────────────────────────────────────────────────────────────────────
   Notifications (Web Push) : routes ?push=… du worker et tâche planifiée (Cron Trigger, toutes les 15 min).
   Spécification : docs/notifications.md.

   L'appli garde toutes ses données sur le téléphone. Pour prévenir l'utilisateur appli fermée, elle envoie ici une
   copie RÉDUITE de ses rappels (le « plan ») : textes déjà rédigés dans sa langue, dates, symboles et seuils.
   Le worker ne connaît ni les comptes, ni les quantités ; il envoie les messages à l'heure dite ou quand un cours
   franchit un seuil.

   Routes (POST, JSON ; même contrôle d'origine que le reste du worker) :
     ?push=key          (GET)  → { publicKey }   clé publique VAPID, pour l'abonnement du navigateur
     ?push=subscribe           { subscription: { endpoint, keys: { p256dh, auth } } } → { id, token }
     ?push=plan                { id, token, plan }   → { ok, reminders, watches } (remplace tout le plan de l'appareil)
     ?push=test                { id, token, title, body } → { ok }
     ?push=unsubscribe         { id, token } → { ok }
   Sans base D1 (binding DB) ou sans clés VAPID : 501 « service de notifications non installé ».

   Stockage (D1, schéma : worker/notifications-schema.sql) : devices, reminders, watches.
   Le jeton de l'appareil n'est gardé que haché (SHA-256).
   ──────────────────────────────────────────────────────────────────────── */

import { sendWebPush, b64urlEncode, type VapidKeys } from './web-push';

// ── Types minimaux de D1 (pas de dépendance @cloudflare/workers-types) ──
export interface D1Result<T = Record<string, unknown>> { results?: T[] }
export interface D1PreparedStatement {
  bind(...values: unknown[]): D1PreparedStatement;
  first<T = Record<string, unknown>>(): Promise<T | null>;
  all<T = Record<string, unknown>>(): Promise<D1Result<T>>;
  run(): Promise<unknown>;
}
export interface D1Database {
  prepare(sql: string): D1PreparedStatement;
  batch(statements: D1PreparedStatement[]): Promise<unknown[]>;
}
export interface NotifEnv {
  DB?: D1Database;
  VAPID_PUBLIC_KEY?: string;
  VAPID_PRIVATE_KEY?: string;
  VAPID_SUBJECT?: string;
}
// Cours Yahoo d'une liste de symboles → { symbole: cours } (fourni par proxy-worker.ts, qui gère le crumb)
export type YahooQuotes = (symbols: string[]) => Promise<Record<string, number>>;

// ── Limites ──
export const NOTIF_LIMITS = {
  devices: 1000,          // appareils au total (protège la base gratuite)
  reminders: 800,         // rappels datés par appareil
  watches: 200,           // seuils de cours par appareil
  planBytes: 256 * 1024,  // taille du plan reçu
  pushPerRun: 40,         // envois par passage (offre gratuite : 50 sous-requêtes par exécution)
  staleMs: 24 * 3600 * 1000,   // un rappel en retard de plus de 24 h n'est plus envoyé
};
// Services de push des navigateurs : seuls destinataires possibles (pas d'appel vers une adresse quelconque)
const PUSH_HOSTS = ['fcm.googleapis.com', 'android.googleapis.com', 'push.apple.com', 'push.services.mozilla.com', 'notify.windows.com'];

const JSON_HEADERS = { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' };
const reply = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status, headers: JSON_HEADERS });

// ── Plan envoyé par l'appli ──
export interface PlanReminder { id: string; at: string; every?: number; times?: number; title: string; body: string; go?: string; acc?: string }
export interface PlanWatch { id: string; src: 'yahoo' | 'cg'; sym: string; vs?: string; op: 'gte' | 'lte'; level: number; ccy: string; title: string; body: string; go?: string }
export interface NotifPlan { v: 1; tz: string; hour: number; locale: string; reminders: PlanReminder[]; watches: PlanWatch[] }

const isStr = (v: unknown, max: number, min = 1): v is string => typeof v === 'string' && v.length >= min && v.length <= max;
const isYmd = (v: unknown): v is string => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && !isNaN(Date.parse(v + 'T00:00:00Z'))
  && new Date(v + 'T00:00:00Z').toISOString().slice(0, 10) === v;
const isInt = (v: unknown, lo: number, hi: number): v is number => Number.isInteger(v) && (v as number) >= lo && (v as number) <= hi;
const GO_RX = /^[a-z0-9]{1,20}$/;
export function validTimeZone(tz: unknown): tz is string {
  if (!isStr(tz, 64)) return false;
  try { new Intl.DateTimeFormat('en-GB', { timeZone: tz }); return true; } catch (e) { return false; }
}

// Plan valide → null ; sinon le motif du refus (le plan n'est pas enregistré)
export function planError(p: unknown): string | null {
  if (!p || typeof p !== 'object') return 'plan attendu';
  const plan = p as Record<string, unknown>;
  if (plan.v !== 1) return 'version de plan inconnue';
  if (!validTimeZone(plan.tz)) return 'fuseau horaire invalide';
  if (!isInt(plan.hour, 0, 23)) return 'heure invalide';
  if (plan.locale !== 'fr-FR' && plan.locale !== 'en-GB') return 'langue invalide';
  if (!Array.isArray(plan.reminders) || plan.reminders.length > NOTIF_LIMITS.reminders) return 'rappels : liste invalide ou trop longue';
  if (!Array.isArray(plan.watches) || plan.watches.length > NOTIF_LIMITS.watches) return 'seuils : liste invalide ou trop longue';
  const ids = new Set<string>();
  for (const [i, r] of (plan.reminders as Record<string, unknown>[]).entries()) {
    const bad = !r || !isStr(r.id, 120) || !isYmd(r.at) || !isStr(r.title, 100) || !isStr(r.body, 240, 0)
      || (r.every !== undefined && !isInt(r.every, 1, 366)) || (r.times !== undefined && !isInt(r.times, 1, 400))
      || (r.go !== undefined && !(typeof r.go === 'string' && GO_RX.test(r.go))) || (r.acc !== undefined && !isStr(r.acc, 80));
    if (bad) return `rappel n° ${i + 1} invalide`;
    if (ids.has(r.id as string)) return `identifiant en double : ${r.id}`;
    ids.add(r.id as string);
  }
  for (const [i, w] of (plan.watches as Record<string, unknown>[]).entries()) {
    const bad = !w || !isStr(w.id, 120) || (w.src !== 'yahoo' && w.src !== 'cg') || !(typeof w.sym === 'string' && /^[A-Za-z0-9.\-=^_]{1,40}$/.test(w.sym))
      || (w.vs !== undefined && !(typeof w.vs === 'string' && /^[a-z]{3,5}$/.test(w.vs))) || (w.src === 'cg' && !w.vs)
      || (w.op !== 'gte' && w.op !== 'lte') || !(typeof w.level === 'number' && Number.isFinite(w.level) && w.level > 0)
      || !(typeof w.ccy === 'string' && /^[A-Za-z]{3,5}$/.test(w.ccy)) || !isStr(w.title, 100) || !isStr(w.body, 240, 0)
      || (w.go !== undefined && !(typeof w.go === 'string' && GO_RX.test(w.go)));
    if (bad) return `seuil n° ${i + 1} invalide`;
    if (ids.has(w.id as string)) return `identifiant en double : ${w.id}`;
    ids.add(w.id as string);
  }
  return null;
}

// ── Dates : heure locale de l'appareil → instant UTC ──
function tzOffsetMs(utcMs: number, tz: string) {
  const parts = new Intl.DateTimeFormat('en-GB', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' })
    .formatToParts(new Date(utcMs));
  const n = (t: string) => +(parts.find(p => p.type === t)?.value || 0);
  return Date.UTC(n('year'), n('month') - 1, n('day'), n('hour'), n('minute'), n('second')) - Math.floor(utcMs / 1000) * 1000;
}
// Instant UTC (ms) du jour `ymd` à `hour` h, heure locale du fuseau `tz` (heure d'été comprise)
export function zonedTime(ymd: string, hour: number, tz: string) {
  const [y, m, d] = ymd.split('-').map(Number);
  const guess = Date.UTC(y, m - 1, d, hour);
  let t = guess - tzOffsetMs(guess, tz);
  t = guess - tzOffsetMs(t, tz);   // second passage : changement d'heure entre les deux estimations
  return t;
}
export function addDays(ymd: string, n: number) {
  const [y, m, d] = ymd.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}

// ── Utilitaires ──
async function sha256(text: string) { return b64urlEncode(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))); }
function randomToken(bytes = 24) { return b64urlEncode(crypto.getRandomValues(new Uint8Array(bytes))); }
function vapidOf(env: NotifEnv): VapidKeys | null {
  return env.VAPID_PUBLIC_KEY && env.VAPID_PRIVATE_KEY ? { publicKey: env.VAPID_PUBLIC_KEY, privateKey: env.VAPID_PRIVATE_KEY, subject: env.VAPID_SUBJECT || 'mailto:contact@example.com' } : null;
}
export function pushHostAllowed(endpoint: unknown) {
  if (!isStr(endpoint, 1024)) return false;
  try {
    const u = new URL(endpoint);
    return u.protocol === 'https:' && PUSH_HOSTS.some(h => u.hostname === h || u.hostname.endsWith('.' + h));
  } catch (e) { return false; }
}
// Cours formaté pour le message (devise du titre ; « GBp » et autres codes hors norme : nombre + code)
export function formatPrice(value: number, ccy: string, locale: string) {
  const digits = value < 1 ? 6 : 2;   // petites cryptos : plus de décimales
  try {
    if (!/^[A-Z]{3}$/.test(ccy)) throw new Error('code hors norme');   // GBp (pence), ZAc… : pas une devise ISO
    return new Intl.NumberFormat(locale, { style: 'currency', currency: ccy, maximumFractionDigits: digits }).format(value);
  }
  catch (e) { return new Intl.NumberFormat(locale, { maximumFractionDigits: digits }).format(value) + ' ' + ccy; }
}
export function watchTriggered(op: 'gte' | 'lte', level: number, price: number | undefined) {
  return typeof price === 'number' && price > 0 && (op === 'gte' ? price >= level : price <= level);
}

interface DeviceRow { id: string; token_hash: string; endpoint: string; p256dh: string; auth: string; tz: string; hour: number; locale: string; plan_hash: string | null }

async function authDevice(db: D1Database, body: Record<string, unknown>): Promise<DeviceRow | null> {
  if (!isStr(body.id, 64) || !isStr(body.token, 64)) return null;
  const row = await db.prepare('SELECT * FROM devices WHERE id = ?').bind(body.id).first<DeviceRow>();
  return row && row.token_hash === await sha256(body.token as string) ? row : null;
}

// Remplace le plan d'un appareil, en gardant l'avancement des rappels déjà engagés (répétitions, envois faits)
export async function storePlan(db: D1Database, device: DeviceRow, plan: NotifPlan, now = Date.now()) {
  const hash = await sha256(JSON.stringify(plan));
  if (hash === device.plan_hash) return { unchanged: true };
  const prevR = new Map(((await db.prepare('SELECT item_id, base, next_on, left FROM reminders WHERE device_id = ?').bind(device.id).all<{ item_id: string; base: string; next_on: string; left: number }>()).results || [])
    .map(r => [r.item_id, r]));
  const prevW = new Map(((await db.prepare('SELECT item_id, sig, notified_at FROM watches WHERE device_id = ?').bind(device.id).all<{ item_id: string; sig: string; notified_at: number | null }>()).results || [])
    .map(w => [w.item_id, w]));
  const st: D1PreparedStatement[] = [
    db.prepare('DELETE FROM reminders WHERE device_id = ?').bind(device.id),
    db.prepare('DELETE FROM watches WHERE device_id = ?').bind(device.id),
    db.prepare('UPDATE devices SET tz = ?, hour = ?, locale = ?, plan_hash = ?, seen_at = ? WHERE id = ?').bind(plan.tz, plan.hour, plan.locale, hash, now, device.id),
  ];
  const ins = db.prepare('INSERT INTO reminders (device_id, item_id, base, next_on, every_days, left, fire_at, title, body, go, acc) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)');
  for (const r of plan.reminders) {
    const times = r.times || 1, every = r.every || 0, base = `${r.at}|${every}|${times}`;
    const old = prevR.get(r.id);
    const kept = old && old.base === base && old.left < times;   // déjà envoyé (ou répété) : on garde où il en est
    const nextOn = kept ? old!.next_on : r.at, left = kept ? old!.left : times;
    st.push(ins.bind(device.id, r.id, base, nextOn, every, left, zonedTime(nextOn, plan.hour, plan.tz), r.title, r.body, r.go || null, r.acc || null));
  }
  const insW = db.prepare('INSERT INTO watches (device_id, item_id, sig, src, sym, vs, op, level, ccy, title, body, go, notified_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)');
  for (const w of plan.watches) {
    const sig = `${w.src}|${w.sym}|${w.vs || ''}|${w.op}|${w.level}`;
    const old = prevW.get(w.id);
    st.push(insW.bind(device.id, w.id, sig, w.src, w.sym, w.vs || null, w.op, w.level, w.ccy, w.title, w.body, w.go || null, old && old.sig === sig ? old.notified_at : null));
  }
  await db.batch(st);
  return { unchanged: false };
}

async function deleteDevice(db: D1Database, id: string) {
  await db.batch([
    db.prepare('DELETE FROM reminders WHERE device_id = ?').bind(id),
    db.prepare('DELETE FROM watches WHERE device_id = ?').bind(id),
    db.prepare('DELETE FROM devices WHERE id = ?').bind(id),
  ]);
}

// ── Routes ──
export async function handlePushRoute(req: Request, url: URL, env: NotifEnv): Promise<Response> {
  const action = url.searchParams.get('push');
  const vapid = vapidOf(env), db = env.DB;
  if (!vapid || !db) return reply({ error: 'service de notifications non installé' }, 501);
  if (action === 'key') return reply({ publicKey: vapid.publicKey });
  if (req.method !== 'POST') return reply({ error: 'POST attendu' }, 405);
  const text = await req.text();
  if (text.length > NOTIF_LIMITS.planBytes) return reply({ error: 'requête trop grande' }, 413);
  let body: Record<string, unknown>;
  try { body = JSON.parse(text); } catch (e) { return reply({ error: 'JSON invalide' }, 400); }
  if (!body || typeof body !== 'object') return reply({ error: 'JSON invalide' }, 400);
  const now = Date.now();

  if (action === 'subscribe') {
    const sub = body.subscription as { endpoint?: unknown; keys?: { p256dh?: unknown; auth?: unknown } } | undefined;
    if (!sub || !pushHostAllowed(sub.endpoint) || !isStr(sub.keys?.p256dh, 120) || !isStr(sub.keys?.auth, 40)) return reply({ error: 'abonnement invalide' }, 400);
    const count = await db.prepare('SELECT COUNT(*) AS n FROM devices').first<{ n: number }>();
    const same = await db.prepare('SELECT id FROM devices WHERE endpoint = ?').bind(sub.endpoint).first<{ id: string }>();
    if (same) await deleteDevice(db, same.id);   // même navigateur réabonné : l'ancien appareil est remplacé
    else if ((count?.n || 0) >= NOTIF_LIMITS.devices) return reply({ error: 'trop d\'appareils inscrits' }, 503);
    const id = crypto.randomUUID(), token = randomToken();
    await db.prepare('INSERT INTO devices (id, token_hash, endpoint, p256dh, auth, tz, hour, locale, plan_hash, created_at, seen_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, ?)')
      .bind(id, await sha256(token), sub.endpoint, sub.keys!.p256dh, sub.keys!.auth, 'Europe/Paris', 8, 'fr-FR', now, now).run();
    return reply({ id, token });
  }

  const device = await authDevice(db, body);
  if (!device) return reply({ error: 'appareil inconnu' }, 404);

  if (action === 'plan') {
    const err = planError(body.plan);
    if (err) return reply({ error: err }, 400);
    const plan = body.plan as NotifPlan;
    const r = await storePlan(db, device, plan, now);
    return reply({ ok: true, unchanged: r.unchanged, reminders: plan.reminders.length, watches: plan.watches.length });
  }
  if (action === 'test') {
    if (!isStr(body.title, 100) || !isStr(body.body, 240, 0)) return reply({ error: 'texte invalide' }, 400);
    const status = await sendWebPush(device, JSON.stringify({ title: body.title, body: body.body, go: 'settings', tag: 'test' }), vapid, 600);
    if (status === 404 || status === 410) { await deleteDevice(db, device.id); return reply({ error: 'abonnement expiré' }, 410); }
    return status >= 200 && status < 300 ? reply({ ok: true }) : reply({ error: 'service de push : ' + status }, 502);
  }
  if (action === 'unsubscribe') {
    await deleteDevice(db, device.id);
    return reply({ ok: true });
  }
  return reply({ error: 'action inconnue' }, 400);
}

// ── Tâche planifiée ──
interface DueReminder { device_id: string; item_id: string; next_on: string; every_days: number; left: number; fire_at: number; title: string; body: string; go: string | null; acc: string | null; endpoint: string; p256dh: string; auth: string; tz: string; hour: number }
interface OpenWatch { device_id: string; item_id: string; src: 'yahoo' | 'cg'; sym: string; vs: string | null; op: 'gte' | 'lte'; level: number; ccy: string; title: string; body: string; go: string | null; endpoint: string; p256dh: string; auth: string; locale: string }

async function coingeckoPrices(ids: string[], vs: string[]): Promise<Record<string, Record<string, number>>> {
  if (!ids.length) return {};
  const r = await fetch(`https://api.coingecko.com/api/v3/simple/price?ids=${ids.map(encodeURIComponent).join(',')}&vs_currencies=${vs.join(',')}`, { headers: { Accept: 'application/json' } });
  return r.ok ? await r.json() as Record<string, Record<string, number>> : {};
}

export interface RunReport { sent: number; skipped: number; gone: number; errors: number }

export async function runScheduled(env: NotifEnv, deps: { yahooQuotes: YahooQuotes; cgPrices?: typeof coingeckoPrices }, now = Date.now()): Promise<RunReport> {
  const vapid = vapidOf(env), db = env.DB;
  const report: RunReport = { sent: 0, skipped: 0, gone: 0, errors: 0 };
  if (!vapid || !db) return report;
  const gone = new Set<string>();
  let budget = NOTIF_LIMITS.pushPerRun;
  const push = async (dev: { device_id: string; endpoint: string; p256dh: string; auth: string }, msg: Record<string, unknown>) => {
    if (gone.has(dev.device_id)) return false;
    budget--;
    try {
      const status = await sendWebPush(dev, JSON.stringify(msg), vapid);
      if (status === 404 || status === 410) { gone.add(dev.device_id); return false; }
      if (status >= 200 && status < 300) { report.sent++; return true; }
      report.errors++; return false;
    } catch (e) { report.errors++; return false; }
  };

  // 1. Rappels datés arrivés à échéance
  const due = (await db.prepare(`SELECT r.*, d.endpoint, d.p256dh, d.auth, d.tz, d.hour FROM reminders r JOIN devices d ON d.id = r.device_id
    WHERE r.left > 0 AND r.fire_at <= ? ORDER BY r.fire_at LIMIT 200`).bind(now).all<DueReminder>()).results || [];
  const updates: D1PreparedStatement[] = [];
  for (const r of due) {
    const stale = now - r.fire_at > NOTIF_LIMITS.staleMs;
    if (!stale) {
      if (budget <= 0) continue;   // le reste partira au prochain passage
      const ok = await push(r, { title: r.title, body: r.body, go: r.go, acc: r.acc, tag: r.item_id });
      if (!ok && !gone.has(r.device_id)) continue;   // erreur passagère : nouvel essai au prochain passage
    } else report.skipped++;
    // Avance au prochain envoi ; les occurrences manquées (panne de plus de 24 h) sont sautées
    let left = r.left - 1, nextOn = r.next_on, fireAt = r.fire_at;
    while (left > 0) {
      nextOn = addDays(nextOn, r.every_days || 1);
      fireAt = zonedTime(nextOn, r.hour, r.tz);
      if (now - fireAt <= NOTIF_LIMITS.staleMs) break;
      left--; report.skipped++;
    }
    updates.push(db.prepare('UPDATE reminders SET left = ?, next_on = ?, fire_at = ? WHERE device_id = ? AND item_id = ?').bind(left, nextOn, fireAt, r.device_id, r.item_id));
  }
  if (updates.length) await db.batch(updates);

  // 2. Seuils de cours (alertes, ordres limite) pas encore notifiés
  const open = (await db.prepare(`SELECT w.*, d.endpoint, d.p256dh, d.auth, d.locale FROM watches w JOIN devices d ON d.id = w.device_id
    WHERE w.notified_at IS NULL LIMIT 2000`).all<OpenWatch>()).results || [];
  if (open.length && budget > 0) {
    const ySyms = [...new Set(open.filter(w => w.src === 'yahoo').map(w => w.sym))];
    const cgIds = [...new Set(open.filter(w => w.src === 'cg').map(w => w.sym))];
    const cgVs = [...new Set(open.filter(w => w.src === 'cg').map(w => w.vs || 'usd'))];
    const [yq, cq] = await Promise.all([
      ySyms.length ? deps.yahooQuotes(ySyms).catch(() => ({} as Record<string, number>)) : Promise.resolve({} as Record<string, number>),
      (deps.cgPrices || coingeckoPrices)(cgIds, cgVs).catch(() => ({} as Record<string, Record<string, number>>)),
    ]);
    const marks: D1PreparedStatement[] = [];
    for (const w of open) {
      if (budget <= 0) break;
      const price = w.src === 'yahoo' ? yq[w.sym] : cq[w.sym]?.[w.vs || 'usd'];
      if (!watchTriggered(w.op, w.level, price)) continue;
      const body = w.body.replace('{price}', formatPrice(price!, w.ccy, w.locale));
      if (await push(w, { title: w.title, body, go: w.go, tag: w.item_id }))
        marks.push(db.prepare('UPDATE watches SET notified_at = ? WHERE device_id = ? AND item_id = ?').bind(now, w.device_id, w.item_id));
    }
    if (marks.length) await db.batch(marks);
  }

  // 3. Abonnements expirés (application désinstallée, autorisation retirée) : appareil effacé
  for (const id of gone) { await deleteDevice(db, id); report.gone++; }
  return report;
}
