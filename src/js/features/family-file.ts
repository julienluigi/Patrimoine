// « Dossier pour mes proches » : ce que la famille doit savoir si l'on ne peut plus gérer ses affaires — fonctions PURES.
// Les comptes, biens et crédits viennent de l'application ; l'utilisateur ajoute les bénéficiaires des contrats, les contacts
// utiles, l'endroit où sont les papiers et un message. Rien n'est envoyé : le dossier s'imprime (ou s'enregistre en PDF)
// et se range avec les papiers. Données enregistrées par mode sous patrimoine-proches-<mode>, donc sauvegardées.

interface FamilyContact { role: string; name?: string; reach?: string }
interface FamilyFileData {
  contacts?: FamilyContact[];
  beneficiaries?: Record<string, string>;   // id du compte → clause bénéficiaire, en clair
  documents?: string;                       // où trouver les papiers
  message?: string;
  updatedAt?: string;                       // AAAA-MM-JJ
}
interface FamilyAccount { id: string; name?: string; type?: string; bank?: string; currency?: string; value?: number; observer?: boolean; share?: number; startDate?: string }

const STORE_FAMILY_PREFIX = 'patrimoine-proches-';
const FAMILY_ROLES = ['Notaire', 'Fiduciaire ou comptable', 'Conseiller bancaire', 'Assureur', 'Employeur (caisse de pension)', 'Autre contact'];
const FAMILY_TEXT_MAX = 2000;
// Contrats dont le capital va aux bénéficiaires désignés (clause) : assurance-vie, PER, prévoyance suisse
const FAMILY_BENEF_RE = /assurance|\bper\b|retraite|pilier|lpp|libre passage/i;

function familyNeedsBeneficiary(type?: string) { return FAMILY_BENEF_RE.test(type || ''); }

// Lecture tolérante : des données illisibles donnent un dossier vide, jamais une erreur
function familyFileRead(storage: Pick<Storage, 'getItem'>, mode: 'demo' | 'real'): FamilyFileData {
  try {
    const o = JSON.parse(storage.getItem(STORE_FAMILY_PREFIX + mode) || '{}');
    return o && typeof o === 'object' && !Array.isArray(o) ? familyFileClean(o) : {};
  } catch (e) { return {}; }
}
function familyFileSave(storage: Pick<Storage, 'setItem'>, mode: 'demo' | 'real', data: FamilyFileData, today: string) {
  storage.setItem(STORE_FAMILY_PREFIX + mode, JSON.stringify({ ...familyFileClean(data), updatedAt: today }));
}
// Garde seulement des textes (bornés) aux bons endroits
function familyFileClean(o: Partial<FamilyFileData>): FamilyFileData {
  const txt = (v: unknown) => typeof v === 'string' ? v.slice(0, FAMILY_TEXT_MAX) : '';
  const out: FamilyFileData = {};
  if (Array.isArray(o.contacts)) out.contacts = o.contacts.filter(c => c && typeof c.role === 'string')
    .map(c => ({ role: txt(c.role).slice(0, 80), name: txt(c.name).slice(0, 200), reach: txt(c.reach).slice(0, 200) }));
  if (o.beneficiaries && typeof o.beneficiaries === 'object') out.beneficiaries = Object.fromEntries(Object.entries(o.beneficiaries).filter(([, v]) => typeof v === 'string' && v.trim()).map(([k, v]) => [k, txt(v)]));
  if (typeof o.documents === 'string') out.documents = txt(o.documents);
  if (typeof o.message === 'string') out.message = txt(o.message);
  if (typeof o.updatedAt === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(o.updatedAt)) out.updatedAt = o.updatedAt;
  return out;
}

// Comptes à lister (hors comptes observés : ce sont ceux de quelqu'un d'autre), triés par établissement puis par nom
function familyAccounts<A extends FamilyAccount>(accounts: readonly A[]) {
  return (accounts || []).filter(a => a && !a.observer)
    .slice().sort((x, y) => (x.bank || '~').localeCompare(y.bank || '~', 'fr') || (x.name || '').localeCompare(y.name || '', 'fr'));
}

// Texte complet du dossier (copie, partage). fmtValue(montant, devise) → texte ; kinds : libellés des biens et crédits.
function familyFileText(input: {
  accounts: readonly FamilyAccount[]; properties: readonly { name: string; kind: string; share?: number }[]; credits: readonly { name: string; kind: string }[];
  data: FamilyFileData; today: string; withAmounts: boolean; fmtValue: (v: number, ccy: string) => string;
  propertyKinds: Record<string, string>; creditKinds: Record<string, string>; owner?: string;
}) {
  const { data } = input;
  const d = (s: string) => s.split('-').reverse().join('/');
  const L: string[] = [`DOSSIER POUR MES PROCHES${input.owner ? ' — ' + input.owner : ''}`, `Établi le ${d(input.today)} avec l'application Mon patrimoine.`, ''];
  L.push('COMPTES ET CONTRATS');
  const accs = familyAccounts(input.accounts);
  if (!accs.length) L.push('- aucun');
  accs.forEach(a => {
    const share = a.share && a.share > 0 && a.share < 100 ? ` · détenu à ${a.share} %` : '';
    const amount = input.withAmounts && a.value != null ? ` · ${input.fmtValue(a.value, a.currency || 'EUR')} au ${d(input.today)}` : '';
    L.push(`- ${a.name || a.type || 'Compte'} (${a.type || 'type non précisé'}) · ${a.bank || 'établissement non précisé'}${share}${amount}`);
    const b = (data.beneficiaries || {})[a.id];
    if (familyNeedsBeneficiary(a.type)) L.push(`  Bénéficiaires : ${b && b.trim() ? b.trim() : 'non précisés (voir le contrat)'}`);
  });
  if (input.properties.length) {
    L.push('', 'BIENS IMMOBILIERS');
    input.properties.forEach(p => L.push(`- ${p.name} (${input.propertyKinds[p.kind] || p.kind})${p.share && p.share < 100 ? ` · détenu à ${p.share} %` : ''}`));
  }
  if (input.credits.length) {
    L.push('', 'CRÉDITS EN COURS');
    input.credits.forEach(c => L.push(`- ${c.name} (${input.creditKinds[c.kind] || c.kind})`));
  }
  const contacts = (data.contacts || []).filter(c => (c.name || '').trim() || (c.reach || '').trim());
  L.push('', 'CONTACTS UTILES');
  if (!contacts.length) L.push('- aucun renseigné');
  contacts.forEach(c => L.push(`- ${c.role} : ${[c.name, c.reach].filter(x => x && x.trim()).join(' · ')}`));
  L.push('', 'OÙ TROUVER LES PAPIERS', data.documents && data.documents.trim() ? data.documents.trim() : '(non renseigné)');
  if (data.message && data.message.trim()) L.push('', 'MESSAGE', data.message.trim());
  return L.join('\n');
}
