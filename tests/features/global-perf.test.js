import { describe, it, expect } from 'vitest';
import '../../src/utils.ts';
import { loadClassic } from '../helpers/load-classic.js';

const G = loadClassic('js/features/global-perf.ts', { exports: ['globalPerfInput', 'globalPerfAccount', 'ghostPortfolio'] });
const P = loadClassic('js/features/account-perf.ts', { globals: { PU: globalThis.PU }, exports: ['accFlows', 'accPerfInfo', 'accPerfSummary'] });
const dep = (date, amount) => ({ date, type: 'DEP', amount, ccy: 'EUR' });
const id = v => v;

describe('performance globale : comptes retenus et flux agrégés', () => {
  const accounts = [
    { id: 'pea', value: 12000, cashflows: [dep('2024-01-01', 10000)] },
    { id: 'cto', value: 6000, cashflows: [dep('2025-01-01', 4000)], share: 50 },
    { id: 'sans', value: 50000, cashflows: [] },
    { id: 'obs', value: 9999, observer: true, cashflows: [dep('2024-01-01', 1)] },
  ];
  const has = a => P.accPerfInfo(a, { today: '2026-12-11', conv: id, value: a.value }) != null;
  it('écarte les comptes sans apport saisi et les comptes observés ; applique ma part', () => {
    const inp = G.globalPerfInput(accounts, has, a => P.accFlows(a, id), a => (a.share ? a.share / 100 : 1));
    expect(inp.used.map(a => a.id)).toEqual(['pea', 'cto']);
    expect(inp.skipped).toBe(1);
    expect(inp.value).toBe(15000);
    expect(inp.flows).toEqual([{ date: '2024-01-01', amt: 10000 }, { date: '2025-01-01', amt: 2000 }]);
  });
  it('le compte agrégé se calcule avec la même méthode que l écran d un compte', () => {
    const inp = G.globalPerfInput(accounts, has, a => P.accFlows(a, id), a => (a.share ? a.share / 100 : 1));
    const synth = G.globalPerfAccount(inp.flows, 'EUR');
    const ctx = { today: '2026-12-11', conv: id, value: inp.value };
    const perf = P.accPerfInfo(synth, ctx);
    expect(perf).toMatchObject({ net: 12000, gain: 3000 });
    const sum = P.accPerfSummary(synth, perf, ctx, () => ({ v: 14000, approx: false }));
    expect(sum.t0).toBe('2024-01-01');
    expect(sum.all.gain).toBe(3000);
    expect(sum.annual).toBeGreaterThan(0);
  });
});

describe('portefeuille fantôme', () => {
  const series = [{ d: '2024-01-02', c: 100 }, { d: '2025-01-02', c: 200 }, { d: '2026-12-10', c: 150 }];
  it('chaque apport achète l indice au dernier cours connu ; un retrait en revend', () => {
    // 1000 à 100 (10 parts) + 1000 à 200 (5 parts) − 300 à 200 (1,5 part) = 13,5 parts × 150
    const g = G.ghostPortfolio([{ date: '2024-01-03', amt: 1000 }, { date: '2025-01-05', amt: 1000 }, { date: '2025-06-01', amt: -300 }], series);
    expect(g.value).toBeCloseTo(13.5 * 150, 6);
    expect(g.net).toBe(1700);
    expect(g.gain).toBeCloseTo(13.5 * 150 - 1700, 6);
  });
  it('premier apport à moins d une semaine avant la série : premier cours utilisé ; au-delà : pas de comparaison', () => {
    expect(G.ghostPortfolio([{ date: '2023-12-28', amt: 100 }], series).value).toBeCloseTo(150, 6);
    expect(G.ghostPortfolio([{ date: '2023-12-01', amt: 100 }], series)).toBeNull();
    expect(G.ghostPortfolio([], series)).toBeNull();
    expect(G.ghostPortfolio([{ date: '2024-02-01', amt: 1 }], null)).toBeNull();
  });
});
