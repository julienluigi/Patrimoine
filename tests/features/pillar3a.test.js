import { describe, it, expect } from 'vitest';
import { loadClassic } from '../helpers/load-classic.js';

const P = loadClassic('js/features/pillar3a.ts', {
  exports: ['PILLAR3A_MAX', 'pillar3aMax', 'pillar3aPaidByYear', 'pillar3aStatus', 'isPillar3aAccount'],
});
const dep = (date, amount, o = {}) => ({ id: date + amount, type: 'DEP', amount, date, ccy: 'CHF', ...o });
const acc3a = (cashflows, o = {}) => ({ id: 'p3', type: 'Pilier 3a', currency: 'CHF', cashflows, ...o });

describe('pilier 3a : plafond', () => {
  it('7 258 CHF en 2025 et 2026 (salarié affilié au 2e pilier)', () => {
    expect(P.pillar3aMax(2025)).toEqual({ amount: 7258, known: true });
    expect(P.pillar3aMax(2026)).toEqual({ amount: 7258, known: true });
  });
  it('année non encore enregistrée : dernier montant connu, signalé', () => {
    expect(P.pillar3aMax(2027)).toEqual({ amount: 7258, known: false });
  });
});

describe('pilier 3a : versements par année', () => {
  it('additionne les versements de tous les comptes 3a, hors comptes observés et hors retraits', () => {
    const accounts = [
      acc3a([dep('2026-01-10', 3000), dep('2026-06-10', 1000), { type: 'WIT', amount: 500, date: '2026-07-01' }]),
      acc3a([dep('2026-03-01', 2000)], { id: 'b' }),
      acc3a([dep('2026-03-01', 9999)], { id: 'obs', observer: true }),
      { id: 'pea', type: 'Plan d\'Épargne en Actions (PEA)', cashflows: [dep('2026-01-01', 5000, { ccy: 'EUR' })] },
    ];
    expect(P.pillar3aPaidByYear(accounts)).toEqual({ 2026: 6000 });
  });
});

describe('pilier 3a : lacunes et rachats (exemple de la Zurich : 5 000 versés en 2025, 5 500 en 2026)', () => {
  const flows = [dep('2025-12-01', 5000), dep('2026-12-01', 5500)];
  it('fin 2026 : deux lacunes, reste à verser 1 758 pour 2026', () => {
    const st = P.pillar3aStatus([acc3a(flows)], '2026-12-11');
    expect(st.remaining).toBe(1758);
    expect(st.gaps).toEqual([{ year: 2025, amount: 2258, until: 2035 }]);
    expect(st.buyInNow).toBe(false);                       // plafond 2026 pas encore versé
    expect(st.buyInRoom).toBe(2258);
  });
  it('2027 : plafond versé plus 2 258 → rachat imputé à 2025, il reste la lacune 2026', () => {
    const st = P.pillar3aStatus([acc3a([...flows, dep('2027-02-01', 7258 + 2258)])], '2027-03-01');
    expect(st.current).toMatchObject({ ordinary: 7258, buyIn: 2258, over: 0 });
    expect(st.gaps).toEqual([{ year: 2026, amount: 1758, until: 2036 }]);
    expect(st.buyInNow).toBe(true);
    expect(st.buyInRoom).toBe(1758);
  });
  it('rachat plafonné à la petite cotisation de l année ; au-delà : dépassement signalé', () => {
    const many = [2025, 2026].map(y => dep(`${y}-06-01`, 0));
    const st = P.pillar3aStatus([acc3a([...many, dep('2027-01-15', 7258 * 3)])], '2027-02-01');
    expect(st.current.buyIn).toBe(7258);
    expect(st.current.over).toBe(7258);
    expect(st.gaps).toEqual([{ year: 2026, amount: 7258, until: 2036 }]);
    expect(st.buyInRoom).toBe(0);                          // petite cotisation de 2027 déjà utilisée en rachats
  });
  it('pas de rachat si le plafond de l année n est pas atteint : le versement reste ordinaire', () => {
    const st = P.pillar3aStatus([acc3a([dep('2026-05-01', 3000)])], '2026-12-31');
    expect(st.current).toMatchObject({ ordinary: 3000, buyIn: 0, over: 0 });
    expect(st.gaps).toEqual([{ year: 2025, amount: 7258, until: 2035 }]);
  });
  it('les années avant 2025 ne créent pas de lacune rattrapable', () => {
    const st = P.pillar3aStatus([acc3a([dep('2023-05-01', 1000)])], '2026-06-01');
    expect(st.rows.map(r => r.year)).toEqual([2023, 2024, 2025, 2026]);
    expect(st.gaps.map(g => g.year)).toEqual([2025]);
  });
  it('une lacune de plus de 10 ans n est plus rattrapable', () => {
    const st = P.pillar3aStatus([acc3a([])], '2036-06-01');
    expect(st.gaps.map(g => g.year)).toEqual([2026, 2027, 2028, 2029, 2030, 2031, 2032, 2033, 2034, 2035]);
  });
});
