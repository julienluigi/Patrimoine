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

const norm = h => h.replace(/[\u202f\u00a0]/g, ' ');

describe('section « Indépendance financière »', () => {
  it('sans dépenses : invitation à les saisir', () => {
    expect(make({}).synFireHTML({ wealth: { financial: 100000 } })).toContain('Renseignez vos dépenses du mois');
  });
  it('dépenses du profil investisseur reprises tant qu aucune n est saisie ici', () => {
    const h = norm(make({}, { name: '', risk: { spending: 2000 } }).synFireHTML({ wealth: { financial: 300000 } }));
    expect(h).toContain('300 000 € sur 600 000 € visés, soit 50 %');   // ce que l'on a, sur ce qu'il faut, puis la part
    expect(h).toContain('50 % du capital visé');
    expect(h).toContain('vos placements paieraient déjà 1 000 € par mois, soit 50 % de vos 2 000 € de dépenses mensuelles');
  });
  it('épargne = investissement programmé, affiché sans champ de saisie ; progression, manque, trois rendements', () => {
    const h = norm(make({ 'patrimoine-fire-real': '{"spending":3000,"rate":4}' }, undefined, 1500).synFireHTML({ wealth: { financial: 200000 } }));
    expect(h).toContain('200 000 € sur 900 000 € visés, soit 22 %');
    expect(h).toContain('Il manque 700 000 €');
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
    expect(norm(make({ 'patrimoine-fire-real': '{"spending":1000,"rate":4}' }).synFireHTML({ wealth: { financial: 400000 } }))).toContain('Capital visé atteint : 400 000 € pour 300 000 € visés');
  });
  it('mode discret : aucun montant en clair', () => {
    const t = loadClassic('js/screens/fire.ts', {
      globals: { ...F, S: { isDemo: false, user: { name: '' }, privacy: true, dca: { programs: [] } }, localStorage: store({ 'patrimoine-fire-real': '{"spending":3000}' }),
        masked: () => '●●●', esc: s => globalThis.PU.esc(s), _dayKey: () => '2026-12-11', dcaMonthlyTotal: () => 0 },
      exports: ['synFireHTML'],
    });
    const h = norm(t.synFireHTML({ wealth: { financial: 200000 } }));
    expect(h).not.toMatch(/\d{3} \d{3} €/);
    expect(h).toContain('●●● sur ●●● visés, soit 22 %');
  });
});
