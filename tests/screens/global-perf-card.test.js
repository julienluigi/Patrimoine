import { describe, it, expect } from 'vitest';
import '../../src/utils.ts';
import { loadClassic } from '../helpers/load-classic.js';

const G = loadClassic('js/features/global-perf.ts', { exports: ['globalPerfInput', 'globalPerfAccount', 'ghostPortfolio'] });
const P = loadClassic('js/features/account-perf.ts', { globals: { PU: globalThis.PU }, exports: ['accFlows', 'accPerfInfo', 'accPerfSummary', 'accValueOnDay'] });
const B = loadClassic('js/features/benchmark.ts', { globals: { S: { currency: 'EUR' } }, exports: ['BENCHMARKS', 'benchSeries', 'benchNeedsFx', 'benchCovers'] });
const make = (accounts, { isDemo = false, hist = {} } = {}) => loadClassic('js/screens/global-perf.ts', {
  globals: {
    ...G, ...P, ...B,
    S: { accounts, currency: 'EUR', isDemo, privacy: false },
    masked: v => `${Math.round(v)} €`, fmtPct: v => (v >= 0 ? '+' : '') + v.toFixed(1) + ' %',
    fmtDate: s => globalThis.PU.fmtDate(s), esc: s => globalThis.PU.esc(s), toRefCcy: v => v, _dayKey: () => '2026-12-11',
    accShare: () => 1, getHistorySeries: k => hist[k] || null, loadBenchmark: () => Promise.resolve(),
  },
  exports: ['synGlobalPerfHTML', 'globalPerfNow'],
});
const dep = (date, amount) => ({ date, type: 'DEP', amount, ccy: 'EUR' });
const pea = { id: 'pea', name: 'PEA', value: 13500, holdings: [], cashflows: [dep('2024-01-03', 10000)] };

describe('carte « Performance des placements »', () => {
  it('absente sans compte dont les apports sont saisis', () => {
    expect(make([{ id: 'x', value: 1000, holdings: [], cashflows: [] }]).synGlobalPerfHTML()).toBe('');
  });
  it('gain, performance, comparaison à apports identiques', () => {
    const hist = { 'IDX:CAC40': { series: [{ d: '2024-01-02', c: 100 }, { d: '2026-12-10', c: 120 }] } };
    const h = make([pea], { hist }).synGlobalPerfHTML();
    expect(h).toContain('Performance des placements');
    expect(h).toContain('+3500 €');
    expect(h).toContain('+35.0 %');
  });
  it('mode démo : pas de comparaison', () => {
    expect(make([pea], { isDemo: true }).synGlobalPerfHTML()).toContain('hors mode démo');
  });
  it('indice choisi couvert : valeur du portefeuille fantôme et écart', () => {
    // MSCI World (URTH, en USD) : converti avec l'EUR/USD ; ici taux constant de 1
    const hist = {
      'IDX:WORLD': { series: [{ d: '2024-01-02', c: 100 }, { d: '2026-12-10', c: 120 }] },
      'IDX:EURUSD': { series: [{ d: '2024-01-01', c: 1 }, { d: '2026-12-10', c: 1 }] },
    };
    const h = make([pea], { hist }).synGlobalPerfHTML();
    expect(h).toContain('Mêmes apports placés dans le MSCI World');
    expect(h).toContain('12000 €');
    expect(h).toContain("1500 € de plus que l'indice");
  });
});
