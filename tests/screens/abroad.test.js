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

describe('écran « Comptes à l étranger » : retirer un compte de la liste (16/12/2026)', () => {
  const setup = accounts => {
    const calls = { confirm: null, saved: 0, toasts: [] }, SCREEN_BIND = {}, chips = {};
    const chip = id => ({ dataset: { abNone: id }, l: null, addEventListener(t, fn) { this.l = fn; } });
    const el = { querySelectorAll: sel => (sel === '[data-ab-none]' ? (chips.none ??= accounts.map(a => chip(a.id))) : []), querySelector: () => null };
    loadClassic('js/screens/abroad.ts', {
      globals: { ...A, S: { accounts }, esc: s => String(s), fmtDate: s => s, SCREEN_BIND, bindEvents() {}, document: { getElementById: () => ({ innerHTML: '', scrollTop: 0 }) }, saveAccounts: () => { calls.saved++; return true; }, saveData: () => { calls.saved++; },
        toast: m => calls.toasts.push(m), renderScreen() {}, openConfirm: (msg, fn, ok) => { calls.confirm = { msg, fn, ok }; } },
      exports: [],
    });
    SCREEN_BIND.abroad(el);
    return { calls, chips };
  };
  it('compte déjà dans la liste : confirmation, puis retiré', () => {
    const acc = { id: '1', name: '3a VIAC', type: 'Pilier 3a', holdings: [], abroad: { country: 'Suisse', nature: 'bank' } };
    const t = setup([acc]);
    t.chips.none[0].l();
    expect(acc.abroad).toEqual({ country: 'Suisse', nature: 'bank' });
    expect(t.calls.confirm.msg).toBe('Retirer « 3a VIAC » des comptes à déclarer ? Le pays et la nature saisis seront effacés.');
    t.calls.confirm.fn();
    expect(acc.abroad).toBe(false);
  });
  it('compte pas encore classé : « Pas à l étranger » sans question', () => {
    const acc = { id: '2', name: 'Kraken', type: 'Crypto / Exchange', holdings: [] };
    const t = setup([acc]);
    t.chips.none[0].l();
    expect(t.calls.confirm).toBe(null);
    expect(acc.abroad).toBe(false);
  });
});
