import { describe, it, expect } from 'vitest';
import '../../src/utils.ts';
import { loadClassic } from '../helpers/load-classic.js';

const F = loadClassic('js/features/fire.ts', { exports: ['FIRE_RATES', 'firePlan', 'fireRead', 'fireSave', 'fireInput'] });
const store = init => ({ getItem: k => (k in init ? init[k] : null), setItem() {} });
const make = (init, user = { name: '' }, monthly = 0) => loadClassic('js/screens/fire.ts', {
  globals: { ...F, S: { isDemo: false, user, privacy: false, dca: { programs: [] } }, localStorage: store(init), masked: v => `${Math.round(v)} €`, esc: s => globalThis.PU.esc(s), _dayKey: () => '2026-12-11',
    dcaMonthlyTotal: () => monthly },
  exports: ['synFireHTML'],
});

describe('section « Indépendance financière »', () => {
  it('sans dépenses : invitation à les saisir', () => {
    expect(make({}).synFireHTML({ wealth: { financial: 100000 } })).toContain('Renseigne tes dépenses du mois');
  });
  it('dépenses du profil investisseur reprises tant qu aucune n est saisie ici', () => {
    const h = make({}, { name: '', risk: { spending: 2000 } }).synFireHTML({ wealth: { financial: 300000 } });
    expect(h).toContain('Capital visé 600000 € · 50 % atteint');
  });
  it('épargne = investissement programmé, affiché sans champ de saisie ; progression, manque, trois rendements', () => {
    const h = make({ 'patrimoine-fire-real': '{"spending":3000,"rate":4}' }, undefined, 1500).synFireHTML({ wealth: { financial: 200000 } });
    expect(h).toContain('Capital visé 900000 €');
    expect(h).toContain('Il manque 700000 €');
    expect(h).toContain('1500 € par mois');
    expect(h).toContain('en investissant 1500 € par mois');
    expect(h).not.toContain('js-fire-saving');
    expect(h).toContain('js-fire-dca');
    expect(h).toContain('À 2 % par an');
    expect(h).toContain('À 6 % par an');
  });
  it('aucun investissement programmé : arrivée sans nouvel investissement, lien pour en créer un', () => {
    const h = make({ 'patrimoine-fire-real': '{"spending":3000,"rate":4}' }).synFireHTML({ wealth: { financial: 200000 } });
    expect(h).toContain('Aucun en cours');
    expect(h).toContain('En créer un');
    expect(h).toContain('sans nouvel investissement');
  });
  it('capital atteint', () => {
    expect(make({ 'patrimoine-fire-real': '{"spending":1000,"rate":4}' }).synFireHTML({ wealth: { financial: 400000 } })).toContain('Capital visé atteint');
  });
});
