// Comptes à l'étranger (formulaire 3916-3916 bis) : quels comptes déclarer — règles pures (aucun accès à S ni au DOM).
//
// Un résident fiscal français déclare chaque année, avec sa déclaration de revenus, chaque compte ouvert hors de France
// (bancaire, compte d'actifs numériques) et chaque contrat d'assurance souscrit hors de France (impots.gouv.fr). Pour un
// frontalier : comptes suisses, pilier 3a (compte bancaire ou contrat d'assurance), 3e pilier b.
//
// acc.abroad : absent = déduit du type ; false = ouvert en France (choix de l'utilisateur) ;
//              { country, nature } = ouvert à l'étranger (choix de l'utilisateur ou suggestion acceptée).
// Rangé dans le compte : enregistré, sauvegardé et restauré avec les comptes.

type AbroadNature = 'bank' | 'insurance' | 'crypto';
interface AbroadInfo { country: string; nature: AbroadNature }
interface AppAccount { abroad?: AbroadInfo | false }
interface AbroadAccount { id: string; type?: string; currency?: string; bank?: string; observer?: boolean; abroad?: AbroadInfo | false }

const ABROAD_NATURES: Record<AbroadNature, string> = {
  bank: 'Compte bancaire',
  insurance: "Contrat d'assurance",
  crypto: "Compte d'actifs numériques",
};
// Amende pour un compte non déclaré (État coopératif), article 1736 du CGI
const ABROAD_FINE_EUR = 1500;
// Types ouverts par nature en Suisse : déclarés d'office (l'utilisateur peut corriger)
const ABROAD_SWISS_TYPES = ['Pilier 3a', 'Compte épargne Suisse'];
// Types à vérifier : la plateforme ou la caisse peut être à l'étranger, sans certitude
const ABROAD_CHECK_RE = /crypto|exchange|2e pilier|lpp|libre passage/i;

// Situation d'un compte : 'declare' (à déclarer), 'check' (à vérifier) ou 'none', avec le pays et la nature retenus.
function abroadStatus(acc: AbroadAccount): { status: 'declare' | 'check' | 'none'; info: AbroadInfo | null; auto: boolean } {
  if (acc.abroad === false) return { status: 'none', info: null, auto: false };
  if (acc.abroad && typeof acc.abroad === 'object') return { status: 'declare', info: acc.abroad, auto: false };
  const t = acc.type || '';
  const crypto = /crypto|exchange/i.test(t);
  if (ABROAD_SWISS_TYPES.includes(t) || (acc.currency === 'CHF' && !ABROAD_CHECK_RE.test(t))) {
    return { status: 'declare', info: { country: 'Suisse', nature: /assur/i.test(acc.bank || '') ? 'insurance' : 'bank' }, auto: true };
  }
  if (ABROAD_CHECK_RE.test(t)) return { status: 'check', info: { country: crypto ? '' : 'Suisse', nature: crypto ? 'crypto' : 'bank' }, auto: true };
  return { status: 'none', info: null, auto: true };
}

// Comptes de l'utilisateur (hors comptes observés, qui appartiennent à quelqu'un d'autre) répartis en trois listes
function abroadLists<A extends AbroadAccount>(accounts: readonly A[]) {
  const out = { declare: [] as { acc: A; info: AbroadInfo; auto: boolean }[], check: [] as { acc: A; info: AbroadInfo }[], other: [] as A[] };
  (accounts || []).filter(a => a && !a.observer).forEach(a => {
    const s = abroadStatus(a);
    if (s.status === 'declare' && s.info) out.declare.push({ acc: a, info: s.info, auto: s.auto });
    else if (s.status === 'check' && s.info) out.check.push({ acc: a, info: s.info });
    else out.other.push(a);
  });
  return out;
}

// Texte récapitulatif à copier (aide-mémoire pour remplir le formulaire)
function abroadSummaryText(rows: readonly { acc: AbroadAccount & { name?: string; startDate?: string }; info: AbroadInfo }[], year: number) {
  if (!rows.length) return `Comptes à l'étranger à déclarer en ${year} (formulaire 3916-3916 bis) : aucun.`;
  return [`Comptes à l'étranger à déclarer en ${year} (formulaire 3916-3916 bis) :`,
    ...rows.map(r => `- ${r.acc.name || r.acc.type || 'Compte'} · ${ABROAD_NATURES[r.info.nature]} · ${r.acc.bank || 'établissement à préciser'} · ${r.info.country || 'pays à préciser'}${r.acc.startDate ? ` · ouvert le ${r.acc.startDate.split('-').reverse().join('/')}` : ''}`),
  ].join('\n');
}
