import { describe, it, expect } from 'vitest';
import '../../src/utils.ts';
import { loadClassic } from '../helpers/load-classic.js';

const L = loadClassic('js/features/lpp.ts', { exports: ['LPP_TYPE', 'LPP_BUYIN_LOCK_YEARS', 'isLppAccount', 'lppCertificateInput', 'lppSummary', 'lppCertificateStale'] });
const g = {
  ...L,
  S: { privacy: false },
  esc: s => globalThis.PU.esc(s),
  fmtDate: s => globalThis.PU.fmtDate(s),
  maskedNative: (v, c) => `${Math.round(v)} ${c}`,
  _dayKey: () => '2026-12-11',
  savingsBalanceAt: () => 70000,
};
const C = loadClassic('js/screens/lpp.ts', { globals: g, exports: ['lppCardHTML'] });
const acc = (o = {}) => ({ id: 'l1', type: L.LPP_TYPE, currency: 'CHF', value: 70000, holdings: [], ...o });

describe('carte « Certificat de prévoyance »', () => {
  it('absente sur un autre type de compte', () => {
    expect(C.lppCardHTML({ id: 'x', type: 'Livret A' })).toBe('');
  });
  it('sans certificat : invitation à le saisir', () => {
    const h = C.lppCardHTML(acc());
    expect(h).toContain('Certificat de prévoyance');
    expect(h).toContain('Saisir le certificat');
  });
  it('avec certificat : chiffres, rente mensuelle, écart avec le solde, délai de 3 ans après un rachat', () => {
    const h = C.lppCardHTML(acc({ lpp: { date: '2026-01-01', avoir: 82000, capital: 410000, pension: 24000, buyIn: 85000 } }));
    expect(h).toContain('410000 CHF');
    expect(h).toContain('soit 2000 CHF par mois');
    expect(h).toContain('inférieur de 12000 CHF');
    expect(h).toContain(`pendant ${L.LPP_BUYIN_LOCK_YEARS} ans`);
    expect(h).not.toContain('15 mois');
  });
  it('certificat de plus de 15 mois : signalé', () => {
    expect(C.lppCardHTML(acc({ lpp: { date: '2025-06-30', capital: 1 } }))).toContain('plus de 15 mois');
  });
});
