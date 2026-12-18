// Notifications : plan envoyé au worker (js/features/notif-plan.ts) — rappels datés, seuils, textes FR / EN, préférences.
import { describe, expect, it } from 'vitest';
import { loadClassic } from '../helpers/load-classic.js';
import { planError } from '../../worker/notifications.ts';

const D = loadClassic('js/features/dca-calc.ts', { exports: ['dcaStatus', 'dcaPending', 'dcaDueDates'] });
const N = loadClassic('js/features/notif-plan.ts', {
  globals: { ...D },
  exports: ['notifBuildPlan', 'notifPrefsFrom', 'notifOrderOp', 'notifAlertOp', 'NOTIF_DEFAULT_PREFS', 'NOTIF_TEXTS', 'NOTIF_MAX_REMINDERS'],
});
const prefs = (over = {}) => ({ ...N.NOTIF_DEFAULT_PREFS, ...over });
const base = (over = {}) => ({ today: '2026-12-18', lang: 'fr', tz: 'Europe/Paris', prefs: prefs(), ...over });
const prog = (over = {}) => ({ id: 'p1', name: 'ETF Monde', freq: 'month', day: 5, from: '2026-01-05', mode: 'amt',
  lines: [{ ticker: 'CW8', name: 'MSCI World', accId: 'a1', amount: 150 }], done: {}, ...over });
const ids = plan => plan.reminders.map(r => r.id);
const byId = (plan, id) => plan.reminders.find(r => r.id === id);

describe('préférences', () => {
  it('stockage vide, ancien ou illisible : valeurs par défaut, champ par champ', () => {
    expect(N.notifPrefsFrom(null)).toEqual(N.NOTIF_DEFAULT_PREFS);
    expect(N.notifPrefsFrom('{')).toEqual(N.NOTIF_DEFAULT_PREFS);
    expect(N.notifPrefsFrom({ dca: false, hour: 7, eve: true })).toEqual({ ...N.NOTIF_DEFAULT_PREFS, dca: false, hour: 7, eve: true });
    expect(N.notifPrefsFrom({ hour: 3, loan: 'oui' })).toEqual(N.NOTIF_DEFAULT_PREFS);   // heure hors plage, booléen invalide
    expect(N.NOTIF_DEFAULT_PREFS.hour).toBe(8);
  });
});

describe('investissements programmés', () => {
  it('échéance le jour même à 8 h, puis rappel chaque jour tant qu\'elle n\'est pas confirmée', () => {
    const plan = N.notifBuildPlan(base({ dca: [prog()] }));
    expect(byId(plan, 'dca:p1:2027-01-05')).toEqual({ id: 'dca:p1:2027-01-05', at: '2027-01-05', title: 'Investissement programmé', body: '« ETF Monde » : échéance le 05/01/2027', go: 'dca' });
    expect(byId(plan, 'dca-late:p1:2027-01-05')).toMatchObject({ at: '2027-01-06', every: 1, times: 60, title: 'Investissement programmé à confirmer', body: '« ETF Monde » : échéance du 05/01/2027 pas encore confirmée' });
    // 13 mois d'échéances : jusqu'au 05/01/2028
    expect(ids(plan).filter(i => i.startsWith('dca:'))).toHaveLength(13);
    expect(plan.hour).toBe(8);
  });
  it('échéance passée non confirmée : seul le rappel quotidien (date de départ stable) ; confirmée : plus rien', () => {
    const late = N.notifBuildPlan(base({ dca: [prog()] }));
    expect(byId(late, 'dca-late:p1:2026-12-05')).toMatchObject({ at: '2026-12-06', every: 1 });
    expect(byId(late, 'dca:p1:2026-12-05')).toBeUndefined();
    const done = N.notifBuildPlan(base({ dca: [prog({ done: { '2026-12-05': { status: 'done' } } })] }));
    expect(byId(done, 'dca-late:p1:2026-12-05')).toBeUndefined();
  });
  it('la veille si demandé ; programme en pause ou terminé : rien de futur', () => {
    expect(byId(N.notifBuildPlan(base({ prefs: prefs({ eve: true }), dca: [prog()] })), 'dca:p1:2027-01-05').at).toBe('2027-01-04');
    expect(ids(N.notifBuildPlan(base({ dca: [prog({ until: '2026-11-30' })] })))).toEqual([]);
    const paused = N.notifBuildPlan(base({ dca: [prog({ pauses: [{ from: '2026-12-10' }] })] }));
    expect(ids(paused).filter(i => i.startsWith('dca:'))).toEqual([]);
    expect(ids(N.notifBuildPlan(base({ prefs: prefs({ dca: false }), dca: [prog()] })))).toEqual([]);
  });
});

describe('crédits, sauvegarde, enveloppes, 3a', () => {
  it('échéance de prêt : nom du bien et libellé du prêt, ou nom du crédit seul', () => {
    const plan = N.notifBuildPlan(base({ loans: [
      { id: 'pb1-l1', property: 'Appartement Annecy', label: 'Prêt principal', dates: ['2026-12-05', '2027-01-05', '2028-06-05'] },
      { id: 'cc1', label: 'Prêt auto', dates: ['2027-01-10'] },
    ] }));
    expect(byId(plan, 'loan:pb1-l1:2027-01-05')).toEqual({ id: 'loan:pb1-l1:2027-01-05', at: '2027-01-05', title: 'Échéance de prêt', body: 'Appartement Annecy · Prêt principal : le 05/01/2027', go: 'immo' });
    expect(byId(plan, 'loan:cc1:2027-01-10').body).toBe('Prêt auto : le 10/01/2027');
    expect(ids(plan)).not.toContain('loan:pb1-l1:2026-12-05');   // passée
    expect(ids(plan)).not.toContain('loan:pb1-l1:2028-06-05');   // au-delà de 13 mois
  });
  it('sauvegarde : 10 jours après la dernière, puis tous les 10 jours ; jamais faite : depuis l\'activation ; démo : rien', () => {
    expect(byId(N.notifBuildPlan(base({ backup: { last: '2026-12-01', since: '2026-12-18' } })), 'backup:2026-12-01'))
      .toMatchObject({ at: '2026-12-11', every: 10, times: 400, title: 'Sauvegarde à faire', body: 'Dernière sauvegarde le 01/12/2026 : pensez à sauvegarder vos données', go: 'settings' });
    expect(byId(N.notifBuildPlan(base({ backup: { last: null, since: '2026-12-18' } })), 'backup:never').at).toBe('2026-12-28');
    expect(ids(N.notifBuildPlan(base({ backup: null })))).toEqual([]);
  });
  it('anniversaire d\'enveloppe : une fois, le jour même, ouvre le compte', () => {
    const plan = N.notifBuildPlan(base({ milestones: [{ accId: 'a7', account: 'PEA Bourso', short: 'PEA', years: 5, date: '2027-03-12' }] }));
    expect(plan.reminders).toEqual([{ id: 'tax:a7:2027-03-12', at: '2027-03-12', title: 'PEA : 5 ans', body: '« PEA Bourso » a 5 ans aujourd\'hui : fiscalité allégée', go: 'account', acc: 'a7' }]);
  });
  it('3a : le 1er de chaque mois tant qu\'il reste à verser, rappel le 20 décembre ; plafond atteint : rien pour l\'année', () => {
    const p3 = { accId: 'a3', year: 2026, remaining: 1258, max: 7258, nextMax: 7373 };
    const plan = N.notifBuildPlan(base({ pillar3a: p3 }));
    const r = plan.reminders.filter(x => x.id.startsWith('p3a'));
    expect(r[0]).toMatchObject({ id: 'p3a-last:2026', at: '2026-12-20', go: 'account', acc: 'a3' });
    expect(r[0].body.replace(/\s/g, ' ')).toBe('Derniers jours : il reste 1 258,00 CHF à verser avant le 31/12/2026');
    expect(byId(plan, 'p3a:2027-01-01').body.replace(/\s/g, ' ')).toBe('Il reste 7 373,00 CHF à verser pour 2027 (plafond 7 373,00 CHF)');
    expect(r.map(x => x.at)).toContain('2027-12-01');
    const full = N.notifBuildPlan(base({ pillar3a: { ...p3, remaining: 0 } }));
    expect(ids(full)).not.toContain('p3a-last:2026');
    expect(ids(full)).toContain('p3a:2027-01-01');
  });
});

describe('seuils de cours', () => {
  it('alerte au-dessus, ordre d\'achat (cours ≤ limite) et de vente (cours ≥ limite), sans quantité', () => {
    const plan = N.notifBuildPlan(base({ watches: [
      { id: 'al1', kind: 'alert', ticker: 'AI.PA', src: 'yahoo', sym: 'AI.PA', op: N.notifAlertOp('above'), level: 150, ccy: 'EUR' },
      { id: 'o1', kind: 'order', ticker: 'BTC', src: 'cg', sym: 'bitcoin', vs: 'eur', op: N.notifOrderOp('BUY'), level: 80000, ccy: 'EUR', side: 'BUY' },
      { id: 'o2', kind: 'order', ticker: 'AAPL', src: 'yahoo', sym: 'AAPL', op: N.notifOrderOp('SELL'), level: 250, ccy: 'USD', side: 'SELL' },
    ] }));
    const n = s => s.replace(/\s/g, ' ');
    expect(plan.watches[0]).toMatchObject({ id: 'alert:al1', op: 'gte', title: 'Alerte de cours : AI.PA', go: 'orders' });
    expect(n(plan.watches[0].body)).toBe('Cours {price} (au-dessus de 150,00 €)');
    expect(plan.watches[1]).toMatchObject({ id: 'order:o1', src: 'cg', vs: 'eur', op: 'lte', title: 'Ordre limite atteint : BTC' });
    expect(n(plan.watches[1].body)).toBe('Achat à 80 000,00 € · cours {price}');
    expect(n(plan.watches[2].body)).toBe('Vente à 250,00 $US · cours {price}');
    const off = N.notifBuildPlan(base({ prefs: prefs({ alert: false }), watches: [{ id: 'al1', kind: 'alert', ticker: 'X', src: 'yahoo', sym: 'X', op: 'gte', level: 1, ccy: 'EUR' }] }));
    expect(off.watches).toEqual([]);
  });
});

describe('anglais et format accepté par le worker', () => {
  it('textes en anglais, dates et montants au format en-GB', () => {
    const plan = N.notifBuildPlan(base({ lang: 'en', dca: [prog()], loans: [{ id: 'c1', label: 'Car loan', dates: ['2027-01-10'] }],
      watches: [{ id: 'al1', kind: 'alert', ticker: 'AI.PA', src: 'yahoo', sym: 'AI.PA', op: 'lte', level: 150, ccy: 'EUR' }] }));
    expect(plan.locale).toBe('en-GB');
    expect(byId(plan, 'dca:p1:2027-01-05')).toMatchObject({ title: 'Scheduled investing', body: '"ETF Monde": due on 05/01/2027' });
    expect(byId(plan, 'loan:c1:2027-01-10')).toMatchObject({ title: 'Loan payment', body: 'Car loan: on 10/01/2027' });
    expect(plan.watches[0]).toMatchObject({ title: 'Price alert: AI.PA', body: 'Price {price} (below €150.00)' });
    expect(Object.keys(N.NOTIF_TEXTS.en).sort()).toEqual(Object.keys(N.NOTIF_TEXTS.fr).sort());
  });
  it('plan complet (tous les types, 6 DCA hebdomadaires) : accepté tel quel par le worker, dans la limite de taille', () => {
    const weekly = ['a', 'b', 'c', 'd', 'e', 'f'].map(id => prog({ id, freq: 'week', day: 1 }));
    const plan = N.notifBuildPlan(base({ dca: weekly, backup: { last: null, since: '2026-12-18' },
      loans: [{ id: 'pb1-l1', property: 'Appartement', label: 'Prêt', dates: Array.from({ length: 24 }, (_, i) => `202${7 + Math.floor(i / 12)}-${String(i % 12 + 1).padStart(2, '0')}-05`) }],
      milestones: [{ accId: 'a7', account: 'PEA', short: 'PEA', years: 5, date: '2027-03-12' }],
      pillar3a: { accId: 'a3', year: 2026, remaining: 100, max: 7258, nextMax: 7373 },
      watches: [{ id: 'al1', kind: 'alert', ticker: 'AI.PA', src: 'yahoo', sym: 'AI.PA', op: 'gte', level: 150, ccy: 'EUR' }] }));
    expect(plan.reminders.length).toBe(N.NOTIF_MAX_REMINDERS);   // tronqué : les plus proches d'abord
    expect(plan.reminders[0].at <= plan.reminders[plan.reminders.length - 1].at).toBe(true);
    expect(planError(plan)).toBeNull();
    expect(JSON.stringify(plan).length).toBeLessThan(256 * 1024);
  });
});
