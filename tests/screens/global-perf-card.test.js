import { describe, it, expect } from 'vitest';
import '../../src/utils.ts';
import { loadClassic } from '../helpers/load-classic.js';

const G = loadClassic('js/features/global-perf.ts', { exports: ['globalPerfInput', 'globalPerfAccount'] });
const P = loadClassic('js/features/account-perf.ts', { globals: { PU: globalThis.PU }, exports: ['accFlows', 'accPerfInfo', 'accPerfSummary', 'accValueOnDay'] });
const make = accounts => loadClassic('js/screens/global-perf.ts', {
  globals: {
    ...G, ...P,
    S: { accounts, currency: 'EUR', isDemo: false, privacy: false },
    masked: v => `${Math.round(v)} €`, fmtPct: v => (v >= 0 ? '+' : '') + v.toFixed(1) + ' %',
    fmtDate: s => globalThis.PU.fmtDate(s), toRefCcy: v => v, _dayKey: () => '2026-12-11', accShare: () => 1,
  },
  exports: ['synGlobalPerfHTML'],
});
const dep = (date, amount) => ({ date, type: 'DEP', amount, ccy: 'EUR' });
const pea = { id: 'pea', name: 'PEA', value: 13500, holdings: [], cashflows: [dep('2024-01-03', 10000)] };

describe('carte « Performance des placements »', () => {
  it('absente sans compte dont les apports sont saisis', () => {
    expect(make([{ id: 'x', value: 1000, holdings: [], cashflows: [] }]).synGlobalPerfHTML()).toBe('');
  });
  it('gain, performance, valeur et apports nets ; aucun indice', () => {
    const h = make([pea]).synGlobalPerfHTML();
    expect(h).toContain('Performance des placements');
    expect(h).toContain('+3500 €');
    expect(h).toContain('+35.0 %');
    expect(h).toContain('Apports nets');
    expect(h).toContain('10000 €');
    expect(h).not.toMatch(/MSCI|S&P|CAC|indice/);
  });
  it('compte sans apport saisi : écarté et signalé', () => {
    expect(make([pea, { id: 'x', value: 1000, holdings: [], cashflows: [] }]).synGlobalPerfHTML()).toContain("1 compte sans apport saisi n'est pas compté");
  });
});
