import { describe, it, expect } from 'vitest';
import '../../src/utils.ts';
import { loadClassic } from '../helpers/load-classic.js';

const A = loadClassic('js/features/abroad.ts', { exports: ['abroadStatus', 'abroadLists', 'abroadSummaryText', 'ABROAD_NATURES', 'ABROAD_FINE_EUR'] });
const make = accounts => loadClassic('js/screens/abroad.ts', {
  globals: { ...A, S: { accounts }, esc: s => globalThis.PU.esc(s), fmtDate: s => globalThis.PU.fmtDate(s), SCREEN_BIND: {} },
  exports: ['abroadScreenHTML', 'abroadSettingsRowHTML'],
});

describe('écran « Comptes à l étranger »', () => {
  const accounts = [
    { id: '1', name: '3a <VIAC>', type: 'Pilier 3a', currency: 'CHF', bank: 'VIAC', holdings: [] },
    { id: '2', name: 'Kraken', type: 'Crypto / Exchange', currency: 'EUR', holdings: [] },
    { id: '3', name: 'PEA', type: "Plan d'Épargne en Actions (PEA)", currency: 'EUR', holdings: [] },
  ];
  it('trois sections, amende, bouton de copie, noms échappés', () => {
    const h = make(accounts).abroadScreenHTML();
    expect(h).toContain('À déclarer en');
    expect(h).toContain('(1)');
    expect(h).toContain('À vérifier (1)');
    expect(h).toContain('Autres comptes (1)');
    expect(h).toMatch(/1[\s\u202f]500 €/);
    expect(h).toContain('js-ab-copy');
    expect(h).toContain('3a &lt;VIAC&gt;');
    expect(h).not.toContain('<VIAC>');
  });
  it('ligne des Réglages : nombre de comptes à déclarer', () => {
    expect(make(accounts).abroadSettingsRowHTML()).toContain('1 compte à déclarer');
    expect(make([accounts[2]]).abroadSettingsRowHTML()).toContain('Aucun compte');
  });
});
