import { describe, it, expect } from 'vitest';
import { loadClassic } from '../helpers/load-classic.js';

const A = loadClassic('js/features/abroad.ts', { exports: ['abroadStatus', 'abroadLists', 'abroadSummaryText', 'ABROAD_NATURES', 'ABROAD_FINE_EUR'] });
const acc = (o = {}) => ({ id: 'a', name: 'Compte', type: 'Compte-Titres Ordinaire', currency: 'EUR', bank: '', ...o });

describe('comptes à l étranger : déduction par type', () => {
  it('pilier 3a et compte épargne suisse : à déclarer, Suisse, compte bancaire', () => {
    expect(A.abroadStatus(acc({ type: 'Pilier 3a', currency: 'CHF' }))).toEqual({ status: 'declare', info: { country: 'Suisse', nature: 'bank' }, auto: true });
    expect(A.abroadStatus(acc({ type: 'Compte épargne Suisse' })).status).toBe('declare');
  });
  it('3a souscrit chez un assureur : contrat d assurance', () => {
    expect(A.abroadStatus(acc({ type: 'Pilier 3a', bank: 'AXA Assurances' })).info.nature).toBe('insurance');
  });
  it('compte en CHF : à déclarer ; compte en euros : rien', () => {
    expect(A.abroadStatus(acc({ type: 'Compte courant', currency: 'CHF' })).status).toBe('declare');
    expect(A.abroadStatus(acc({ type: 'Compte courant' })).status).toBe('none');
  });
  it('plateforme crypto, 2e pilier et libre passage : à vérifier', () => {
    expect(A.abroadStatus(acc({ type: 'Crypto / Exchange' }))).toEqual({ status: 'check', info: { country: '', nature: 'crypto' }, auto: true });
    expect(A.abroadStatus(acc({ type: '2e pilier (LPP)', currency: 'CHF' })).status).toBe('check');
    expect(A.abroadStatus(acc({ type: 'Libre passage', currency: 'CHF' })).status).toBe('check');
  });
  it('le choix de l utilisateur l emporte sur la déduction', () => {
    expect(A.abroadStatus(acc({ type: 'Pilier 3a', abroad: false })).status).toBe('none');
    expect(A.abroadStatus(acc({ abroad: { country: 'Luxembourg', nature: 'insurance' } }))).toEqual({ status: 'declare', info: { country: 'Luxembourg', nature: 'insurance' }, auto: false });
  });
});

describe('listes et aide-mémoire', () => {
  const accounts = [
    acc({ id: '1', name: '3a VIAC', type: 'Pilier 3a', currency: 'CHF', bank: 'VIAC', startDate: '2021-03-15' }),
    acc({ id: '2', name: 'Kraken', type: 'Crypto / Exchange' }),
    acc({ id: '3', name: 'PEA' }),
    acc({ id: '4', name: '3a de mon conjoint', type: 'Pilier 3a', observer: true }),
  ];
  it('trois listes, comptes observés exclus', () => {
    const L = A.abroadLists(accounts);
    expect(L.declare.map(x => x.acc.id)).toEqual(['1']);
    expect(L.check.map(x => x.acc.id)).toEqual(['2']);
    expect(L.other.map(x => x.id)).toEqual(['3']);
  });
  it('texte à copier : nature, établissement, pays, date d ouverture', () => {
    const t = A.abroadSummaryText(A.abroadLists(accounts).declare, 2027);
    expect(t).toContain('formulaire 3916-3916 bis');
    expect(t).toContain('- 3a VIAC · Compte bancaire · VIAC · Suisse · ouvert le 15/03/2021');
    expect(A.abroadSummaryText([], 2027)).toContain('aucun');
  });
  it('amende de 1 500 € par compte non déclaré', () => expect(A.ABROAD_FINE_EUR).toBe(1500));
});
