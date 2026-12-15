import { describe, expect, it } from 'vitest';
import '../../src/utils.ts';
import { loadClassic } from '../helpers/load-classic.js';

// CSV « Mon Patrimoine » : compte ouvert à l'étranger (formulaire 3916, acc.abroad), colonnes Pays et Catégorie de la ligne Compte
const PU = globalThis.PU;
const rules = loadClassic('js/features/account-rules.ts', { exports: ['ACCOUNT_TYPES', 'accTypeLimitError', 'assetTypeError'] });
const ab = loadClassic('js/features/abroad.ts', { exports: ['ABROAD_NATURES'] });
const txc = loadClassic('js/features/transaction-check.ts', { globals: { PU, fmtDate: d => d }, exports: ['txCheckAdd'] });
const G = { ...rules, ...txc, ABROAD_NATURES: ab.ABROAD_NATURES, SECURITIES_DB: {}, ISIN_MAP: {}, FX_RATES: { EUR: 1, CHF: 1.05 } };
const F = loadClassic('js/features/csv-full.ts', { globals: G, exports: ['csvfTable', 'csvfParse', 'csvfPlan', 'csvfExport', 'CSVF_COLS'] });

let n = 0;
const ids = p => `${p}${++n}`;
const st = over => ({ accounts: [], properties: [], credits: [], today: '2026-12-15', appCcy: 'EUR', ids, ...over });
const HDR = F.CSVF_COLS.map(([, l]) => l).join(';');
const row = o => F.CSVF_COLS.map(([k]) => o[k] ?? '').join(';');
const plan = (lines, s = st()) => F.csvfPlan(F.csvfParse(F.csvfTable([HDR, ...lines].join('\n'))), s);
const strip = o => JSON.parse(JSON.stringify(o, (k, v) => (k === 'id' ? undefined : v)));
const LINES = [
  row({ nature: 'Compte', compte: 'Compte UBS', typecompte: 'Compte courant', devise: 'CHF', pays: 'Suisse' }),
  row({ nature: 'Compte', compte: '3a assurance', typecompte: 'Pilier 3a', pays: 'Suisse', categorie: "Contrat d'assurance" }),
  row({ nature: 'Compte', compte: 'Binance', typecompte: 'Crypto / Exchange', pays: 'Étranger', categorie: 'crypto' }),
  row({ nature: 'Compte', compte: 'CHF en France', typecompte: 'Compte épargne Suisse', pays: 'France' }),
  row({ nature: 'Compte', compte: 'PEA', typecompte: "Plan d'Épargne en Actions (PEA)" }),
];

describe('compte à l\'étranger (3916)', () => {
  it('import : pays et nature ; « France » = ouvert en France ; vide = déduit du type', () => {
    const p = plan(LINES);
    expect(p.errors).toEqual([]);
    expect(p.accounts.map(a => a.abroad)).toEqual([
      { country: 'Suisse', nature: 'bank' }, { country: 'Suisse', nature: 'insurance' }, { country: '', nature: 'crypto' }, false, undefined]);
  });
  it('nature inconnue : ligne refusée', () => {
    const p = plan([row({ nature: 'Compte', compte: 'X', typecompte: 'Compte courant', pays: 'Suisse', categorie: 'Coffre' })]);
    expect(p.errors).toHaveLength(1);
    expect(p.errors[0]).toMatchObject({ line: 2 });
    expect(p.accounts).toEqual([]);
  });
  it('compte déjà présent : jamais modifié', () => {
    const base = plan([row({ nature: 'Compte', compte: 'Compte UBS', typecompte: 'Compte courant' })]);
    const p = plan([LINES[0]], st({ accounts: base.accounts }));
    expect(p.accounts[0].abroad).toBeUndefined();
    expect(p.dups).toHaveLength(1);
  });
  it('export puis réimport sur un appareil vide : mêmes choix', () => {
    const p = plan(LINES);
    const again = F.csvfPlan(F.csvfParse(F.csvfTable(F.csvfExport(p).text)), st());
    expect(again.errors).toEqual([]);
    expect(strip(again.accounts)).toEqual(strip(p.accounts));
  });
});
