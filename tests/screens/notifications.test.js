// Réglages › Notifications (js/screens/notifications.ts) : rassemblement des données, envoi du plan, stockage, section des Réglages.
import { describe, expect, it, vi } from 'vitest';
import { loadClassic } from '../helpers/load-classic.js';

const D = loadClassic('js/features/dca-calc.ts', { exports: ['dcaStatus', 'dcaPending', 'dcaDueDates'] });
const P = loadClassic('js/features/notif-plan.ts', { globals: { ...D }, exports: ['notifBuildPlan', 'notifPrefsFrom', 'notifOrderOp', 'notifAlertOp', 'NOTIF_TYPES', 'NOTIF_HOURS', 'NOTIF_HORIZON_DAYS', 'NOTIF_TEXTS'] });

function setup({ demo = false, device = null, status = 200 } = {}) {
  const store = new Map();
  if (device) store.set('patrimoine-notif-device', JSON.stringify(device));
  const localStorage = { getItem: k => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: k => store.delete(k) };
  const calls = [];
  const fetch = vi.fn(async (url, init) => { calls.push({ url, body: init?.body ? JSON.parse(init.body) : null, keepalive: init?.keepalive }); return new Response(JSON.stringify({ ok: true }), { status }); });
  const S = {
    isDemo: demo,
    dca: { programs: [{ id: 'p1', name: 'ETF Monde', freq: 'month', day: 5, from: '2026-01-05', lines: [], done: {} }] },
    accounts: [{ id: 'a1', name: 'PEA Bourso', holdings: [{ id: 'h1', ticker: 'AI.PA', currency: 'EUR', type: 'Action' }] }],
    watchlist: [],
  };
  const SCREEN_BIND = {};
  const N = loadClassic('js/screens/notifications.ts', {
    globals: {
      ...D, ...P, S, localStorage, fetch, SCREEN_BIND, PROXY_URL: 'https://prix.dev', APP_LANG: 'fr',
      _dayKey: t => (t === Date.UTC(2026, 11, 1) ? '2026-12-01' : '2026-12-18'), toast: vi.fn(), esc: s => String(s), homeOpen: vi.fn(),
      crRead: () => [{ id: 'c1', name: 'Prêt auto', kind: 'auto' }], CREDIT_KINDS: { auto: 'Auto' },
      creditSchedule: () => ({ rows: [{ date: '2026-12-10' }, { date: '2027-01-10' }] }),
      imRead: () => [{ id: 'b1', name: 'Appartement Annecy' }],
      immoLoanSchedules: () => [{ L: { id: 'l1', label: 'Prêt principal' }, s: { rows: [{ date: '2027-01-05' }] } }],
      oaRead: () => ({ alerts: [{ id: 'al1', ticker: 'AI.PA', dir: 'above', price: 150, ccy: 'EUR' }], orders: [{ id: 'o1', accId: 'a1', holdId: 'h1', type: 'SELL', qty: 3, limit: 170 }] }),
      oaQuote: () => null, oaFindTarget: (acc, o) => (o.holdId === 'h1' ? { acc: acc[0], h: acc[0].holdings[0] } : null),
      cgIdFor: () => undefined, yahooSymbolFor: t => t,
      taxMilestonesSoon: () => [], toRefCcy: v => v, lastBackupAt: () => Date.UTC(2026, 11, 1),
      isPillar3aAccount: () => false, pillar3aStatus: () => null, pillar3aMax: () => ({ amount: 0 }),
      navigator: { serviceWorker: {}, userAgent: 'Android' }, window: {}, PushManager: function () {}, Notification: { permission: 'default' }, matchMedia: () => ({ matches: false }),
    },
    exports: ['notifPrefs', 'notifDevice', 'notifCollect', 'notifSync', 'notifSectionHTML', 'notifStatusText', 'NOTIF_PREFS_KEY', 'NOTIF_DEVICE_KEY'],
  });
  return { N, S, store, calls, fetch, SCREEN_BIND };
}
const DEV = { id: 'd1', token: 't1', endpoint: 'https://fcm.googleapis.com/x', since: '2026-12-18' };

describe('notifications : données envoyées', () => {
  it('rassemble DCA, crédits (bien + prêt, crédit seul), alertes et ordres, sauvegarde ; jamais la quantité', () => {
    const { N } = setup();
    const input = N.notifCollect(DEV);
    expect(input.loans).toEqual([
      { id: 'cc1', label: 'Prêt auto', dates: ['2027-01-10'] },
      { id: 'pb1-l1', property: 'Appartement Annecy', label: 'Prêt principal', dates: ['2027-01-05'] },
    ]);
    expect(input.watches).toEqual([
      { id: 'al1', kind: 'alert', ticker: 'AI.PA', src: 'yahoo', sym: 'AI.PA', op: 'gte', level: 150, ccy: 'EUR' },
      { id: 'o1', kind: 'order', ticker: 'AI.PA', src: 'yahoo', sym: 'AI.PA', op: 'gte', level: 170, ccy: 'EUR', side: 'SELL' },
    ]);
    expect(input.backup).toEqual({ last: '2026-12-01', since: '2026-12-18' });
    expect(JSON.stringify(P.notifBuildPlan(input))).not.toMatch(/"qty"|PEA Bourso/);
  });
});

describe('notifications : envoi du plan', () => {
  it('sans abonnement ou en mode démo : rien n\'est envoyé', async () => {
    const a = setup(); await a.N.notifSync(); expect(a.fetch).not.toHaveBeenCalled();
    const b = setup({ demo: true, device: DEV }); await b.N.notifSync(true); expect(b.fetch).not.toHaveBeenCalled();
  });
  it('envoie le plan une fois par jour s\'il n\'a pas changé ; un changement de réglage le renvoie', async () => {
    const { N, calls, store } = setup({ device: DEV });
    await N.notifSync();
    expect(calls).toHaveLength(1);
    expect(calls[0].url).toBe('https://prix.dev?push=plan');
    expect(calls[0].body).toMatchObject({ id: 'd1', token: 't1', plan: { v: 1, hour: 8, locale: 'fr-FR' } });
    await N.notifSync();
    expect(calls).toHaveLength(1);   // identique, même jour
    store.set(N.NOTIF_PREFS_KEY, JSON.stringify({ hour: 7 }));
    await N.notifSync();
    expect(calls).toHaveLength(2);
    expect(calls[1].body.plan.hour).toBe(7);
  });
  it('appareil inconnu du worker (abonnement expiré) : marqué « à réactiver »', async () => {
    const { N } = setup({ device: DEV, status: 404 });
    await N.notifSync(true);
    expect(N.notifDevice().error).toBe('unknown');
    expect(N.notifStatusText(N.notifDevice())).toMatch(/réactivez/);
  });
  it('arrière-plan : envoi « keepalive » pour qu\'il parte même si l\'appli se ferme', async () => {
    const { N, calls } = setup({ device: DEV });
    await N.notifSync(true, true);
    expect(calls[0].keepalive).toBe(true);
  });
});

describe('notifications : section des Réglages', () => {
  it('s\'ajoute à l\'écran Réglages ; types, heure et veille seulement une fois activées', () => {
    const off = setup();
    expect(typeof off.SCREEN_BIND.settings).toBe('function');
    const h = off.N.notifSectionHTML();
    expect(h).toContain('Notifications sur cet appareil');
    expect(h).not.toContain('js-notif-hour');
    expect(h).toContain('Aucun autre montant');
    const on = setup({ device: DEV }).N.notifSectionHTML();
    for (const t of ['Investissements programmés', 'Échéances de crédit', 'Alertes de cours', 'Ordres limite', 'Rappel de sauvegarde', 'Anniversaires des enveloppes', 'Pilier 3a', 'Heure des rappels', 'Prévenir la veille', 'notification de test'])
      expect(on).toContain(t);
    expect(on).toContain('<option value="8" selected>8 h</option>');
  });
  it('mode démo : indisponible', () => {
    expect(setup({ demo: true }).N.notifStatusText(null)).toMatch(/démo/);
  });
});
