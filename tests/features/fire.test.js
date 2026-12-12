import { describe, it, expect } from 'vitest';
import { loadClassic } from '../helpers/load-classic.js';

const F = loadClassic('js/features/fire.ts', { exports: ['fireTarget', 'fireYears', 'firePlan', 'fireInput', 'fireRead', 'fireSave', 'STORE_FIRE_PREFIX'] });
const store = (init = {}) => { const m = { ...init }; return { getItem: k => (k in m ? m[k] : null), setItem: (k, v) => { m[k] = String(v); }, m }; };

describe('indépendance financière : capital visé', () => {
  it('3 000 €/mois à 4 % → 900 000 € (25 fois les dépenses annuelles) ; à 3 % → 1 200 000 €', () => {
    expect(F.fireTarget(3000, 4)).toBe(900000);
    expect(F.fireTarget(3000, 3)).toBeCloseTo(1200000, 6);
    expect(F.fireTarget(0)).toBeNull();
  });
});

describe('indépendance financière : date d arrivée', () => {
  it('déjà atteint : 0 ; sans épargne ni rendement : jamais', () => {
    expect(F.fireYears(1000, 0, 4, 900)).toBe(0);
    expect(F.fireYears(100, 0, 0, 900)).toBeNull();
  });
  it('épargne seule, rendement nul : 900 000 € à 1 500 €/mois = 50 ans', () => {
    expect(F.fireYears(0, 1500, 0, 900000)).toBe(50);
  });
  it('capital qui double à 4 % réel en environ 17,7 ans', () => {
    const y = F.fireYears(100000, 0, 4, 200000);   // ln 2 / ln 1,04 = 17,67 ans ; premier mois où le double est atteint
    expect(y).toBeGreaterThan(17.6); expect(y).toBeLessThan(17.8);
  });
  it('plan : trois rendements, années d arrivée croissantes quand le rendement baisse', () => {
    const p = F.firePlan(200000, { spending: 3000, rate: 4 }, '2026-12-11', 1500);
    expect(p.saving).toBe(1500);
    expect(p.target).toBe(900000);
    expect(p.progress).toBeCloseTo(200000 / 900000, 6);
    const [low, mid, high] = p.scenarios;
    expect([low.ret, mid.ret, high.ret]).toEqual([2, 4, 6]);
    expect(low.years).toBeGreaterThan(mid.years);
    expect(mid.years).toBeGreaterThan(high.years);
    expect(mid.year).toBeGreaterThan(2026);
    expect(F.firePlan(1, { spending: null }, '2026-12-11')).toBeNull();
  });
  it('taux de retrait hors liste : 4 % retenu', () => {
    expect(F.firePlan(0, { spending: 1000, rate: 7 }, '2026-01-01').rate).toBe(4);
  });
});

describe('indépendance financière : saisie et stockage par mode', () => {
  it('saisie : dépenses et taux seulement ; vide = non renseigné ; texte refusé', () => {
    expect(F.fireInput({ spending: '3 000', rate: '3.5' })).toEqual({ settings: { spending: 3000, rate: 3.5 } });
    expect(F.fireInput({ spending: '' })).toEqual({ settings: { spending: null, rate: 4 } });
    expect(F.fireInput({ spending: 'abc' }).error).toMatch(/Dépenses/);
  });
  it('l épargne vient de l investissement programmé : une ancienne épargne saisie ici est ignorée', () => {
    const st = store({ 'patrimoine-fire-real': '{"spending":3000,"saving":800,"rate":4}' });
    expect(F.fireRead(st, 'real')).toEqual({ spending: 3000, rate: 4 });
    expect(F.firePlan(0, F.fireRead(st, 'real'), '2026-12-11').saving).toBe(0);
  });
  it('clé patrimoine-fire-<mode> (sauvegardée) ; données illisibles → réglages vides', () => {
    const st = store({ 'patrimoine-fire-demo': '{oops' });
    expect(F.fireRead(st, 'demo')).toEqual({});
    F.fireSave(st, 'real', { spending: 2500, rate: 4 });
    expect(st.m['patrimoine-fire-real']).toBe('{"spending":2500,"rate":4}');
    expect(F.fireRead(st, 'real')).toEqual({ spending: 2500, rate: 4 });
    expect(F.STORE_FIRE_PREFIX.startsWith('patrimoine-')).toBe(true);
  });
});
