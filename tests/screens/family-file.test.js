import { describe, it, expect } from 'vitest';
import '../../src/utils.ts';
import { loadClassic } from '../helpers/load-classic.js';

const F = loadClassic('js/features/family-file.ts', { exports: ['FAMILY_ROLES', 'familyNeedsBeneficiary', 'familyFileRead', 'familyFileSave', 'familyAccounts', 'familyFileText'] });
const make = (accounts, init = {}) => loadClassic('js/screens/family-file.ts', {
  globals: { ...F, S: { accounts, isDemo: false, privacy: false, user: { name: 'J' } }, localStorage: { getItem: k => init[k] ?? null, setItem() {} },
    esc: s => globalThis.PU.esc(s), fmtDate: s => globalThis.PU.fmtDate(s), fmtNative: (v, c) => `${v} ${c}`, _dayKey: () => '2026-12-11',
    imRead: () => [{ id: 'p', name: 'Maison', kind: 'main' }], crRead: () => [], IMMO_KINDS: { main: 'Résidence principale' }, CREDIT_KINDS: {}, SCREEN_BIND: {} },
  exports: ['familyFileScreenHTML', 'familyFileSettingsRowHTML', 'familyFileTextNow'],
});

describe('écran « Dossier pour mes proches »', () => {
  const accounts = [{ id: 'av', name: 'AV <test>', type: 'Assurance-Vie', bank: 'Spirica', value: 1000, currency: 'EUR' }, { id: 'la', name: 'Livret A', type: 'Livret A', value: 10, currency: 'EUR' }];
  it('comptes avec champ bénéficiaires pour les contrats seulement, biens, contacts, partagez ; noms échappés', () => {
    const h = make(accounts, { 'patrimoine-proches-real': '{"beneficiaries":{"av":"Mon conjoint"},"updatedAt":"2026-12-01"}' }).familyFileScreenHTML();
    expect(h).toContain('Comptes et contrats (2)');
    expect((h.match(/data-ff-benef=/g) || []).length).toBe(1);
    expect(h).toContain('Mon conjoint');
    expect(h).toContain('Maison');
    expect(h).toContain('Notaire');
    expect(h).toContain('Imprimer ou enregistrer en PDF');
    expect(h).toContain('Mis à jour le ' + globalThis.PU.fmtDate('2026-12-01'));
    expect(h).toContain('AV &lt;test&gt;');
  });
  it('ligne des Réglages et texte du dossier', () => {
    const t = make(accounts);
    expect(t.familyFileSettingsRowHTML()).toContain('Dossier pour mes proches');
    expect(t.familyFileTextNow()).toContain('- Maison (Résidence principale)');
  });
});
