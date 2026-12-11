import { describe, it, expect } from 'vitest';
import { loadClassic } from '../helpers/load-classic.js';

const F = loadClassic('js/features/family-file.ts', {
  exports: ['STORE_FAMILY_PREFIX', 'FAMILY_ROLES', 'familyNeedsBeneficiary', 'familyFileRead', 'familyFileSave', 'familyFileClean', 'familyAccounts', 'familyFileText'],
});
const store = (init = {}) => { const m = { ...init }; return { getItem: k => (k in m ? m[k] : null), setItem: (k, v) => { m[k] = String(v); }, m }; };

describe('dossier pour mes proches : stockage', () => {
  it('clé patrimoine-proches-<mode>, date de mise à jour, données illisibles → dossier vide', () => {
    const st = store({ 'patrimoine-proches-real': '[1,2]', 'patrimoine-proches-demo': '{bad' });
    expect(F.familyFileRead(st, 'real')).toEqual({});
    expect(F.familyFileRead(st, 'demo')).toEqual({});
    F.familyFileSave(st, 'real', { documents: 'Classeur bleu', beneficiaries: { av: 'Mon conjoint', vide: '  ' } }, '2026-12-11');
    expect(JSON.parse(st.m['patrimoine-proches-real'])).toEqual({ documents: 'Classeur bleu', beneficiaries: { av: 'Mon conjoint' }, updatedAt: '2026-12-11' });
    expect(F.STORE_FAMILY_PREFIX.startsWith('patrimoine-')).toBe(true);
  });
  it('nettoyage : textes seulement, bornés', () => {
    const c = F.familyFileClean({ documents: 'x'.repeat(5000), message: 42, contacts: [{ role: 'Notaire', name: 'Me Dupont', reach: 123 }, null] });
    expect(c.documents).toHaveLength(2000);
    expect(c.message).toBeUndefined();
    expect(c.contacts).toEqual([{ role: 'Notaire', name: 'Me Dupont', reach: '' }]);
  });
});

describe('dossier pour mes proches : contenu', () => {
  it('bénéficiaires demandés pour assurance-vie, PER, piliers suisses ; pas pour un livret', () => {
    ['Assurance-Vie', "Plan d'Épargne Retraite (PER)", 'Pilier 3a', '2e pilier (LPP)', 'Libre passage'].forEach(t => expect(F.familyNeedsBeneficiary(t)).toBe(true));
    ['Livret A', 'Compte-Titres Ordinaire', "Plan d'Épargne en Actions (PEA)"].forEach(t => expect(F.familyNeedsBeneficiary(t)).toBe(false));
  });
  it('texte complet : comptes triés par établissement, part détenue, montants au choix, bénéficiaires, biens, crédits, contacts, papiers', () => {
    const accounts = [
      { id: 'av', name: 'AV Linxea', type: 'Assurance-Vie', bank: 'Spirica', currency: 'EUR', value: 20000 },
      { id: 'cto', name: 'CTO joint', type: 'Compte-Titres Ordinaire', bank: 'Boursorama', currency: 'EUR', value: 8000, share: 50 },
      { id: 'obs', name: 'PEA de ma sœur', type: "Plan d'Épargne en Actions (PEA)", observer: true },
    ];
    const t = F.familyFileText({
      accounts, properties: [{ name: 'Appartement', kind: 'main', share: 50 }], credits: [{ name: 'Prêt auto', kind: 'auto' }],
      data: { beneficiaries: { av: 'Mon conjoint, à défaut mes enfants' }, contacts: [{ role: 'Notaire', name: 'Me Dupont', reach: '04 50 00 00 00' }], documents: 'Classeur bleu' },
      today: '2026-12-11', withAmounts: true, fmtValue: (v, c) => `${v} ${c}`, owner: 'Julien',
      propertyKinds: { main: 'Résidence principale' }, creditKinds: { auto: 'Crédit auto' },
    });
    expect(t).toContain('DOSSIER POUR MES PROCHES — Julien');
    expect(t.indexOf('CTO joint')).toBeLessThan(t.indexOf('AV Linxea'));   // Boursorama avant Spirica
    expect(t).toContain('détenu à 50 % · 8000 EUR au 11/12/2026');
    expect(t).toContain('Bénéficiaires : Mon conjoint, à défaut mes enfants');
    expect(t).not.toContain('PEA de ma sœur');
    expect(t).toContain('- Appartement (Résidence principale) · détenu à 50 %');
    expect(t).toContain('- Prêt auto (Crédit auto)');
    expect(t).toContain('- Notaire : Me Dupont · 04 50 00 00 00');
    expect(t).toContain('OÙ TROUVER LES PAPIERS\nClasseur bleu');
    const noAmounts = F.familyFileText({ accounts, properties: [], credits: [], data: {}, today: '2026-12-11', withAmounts: false, fmtValue: () => 'X', propertyKinds: {}, creditKinds: {} });
    expect(noAmounts).not.toContain('X au');
    expect(noAmounts).toContain('Bénéficiaires : non précisés (voir le contrat)');
    expect(noAmounts).toContain('(non renseigné)');
  });
});
