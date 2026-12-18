// Notifications : construction du « plan » envoyé au worker (rappels datés et seuils de cours) — règles PURES.
// Aucune lecture de S, du DOM ou du stockage : l'écran (js/screens/notifications.ts) rassemble les données et appelle notifBuildPlan.
// Utilise, À L'APPEL, dcaStatus / dcaPending / dcaDueDates (js/features/dca-calc.ts, chargé avant).
//
// Le plan ne contient que des textes déjà rédigés (dans la langue de l'appli), des dates, des symboles et des seuils.
// Jamais de montant investi, de quantité ni de nom de compte, sauf le reste à verser sur le 3a (demandé, 18/12/2026).
// Format attendu par le worker : worker/notifications.ts (NotifPlan). Spécification : docs/notifications.md.

interface NotifPrefs {
  dca: boolean; loan: boolean; alert: boolean; order: boolean; backup: boolean; tax: boolean; p3a: boolean;
  hour: number;   // heure des rappels datés, 6 à 21
  eve: boolean;   // DCA et échéances de crédit : prévenir la veille plutôt que le jour même
}
const NOTIF_TYPES = ['dca', 'loan', 'alert', 'order', 'backup', 'tax', 'p3a'] as const;
const NOTIF_DEFAULT_PREFS: NotifPrefs = { dca: true, loan: true, alert: true, order: true, backup: true, tax: true, p3a: true, hour: 8, eve: false };
const NOTIF_HOURS = { min: 6, max: 21 };
const NOTIF_HORIZON_DAYS = 395;        // 13 mois : les rappels continuent même si l'appli n'est pas ouverte pendant un an
const NOTIF_MAX_REMINDERS = 780;       // le worker en accepte 800
const NOTIF_DCA_LATE_DAYS = 60;        // rappel quotidien d'une échéance non confirmée : 60 jours au plus
const NOTIF_BACKUP_EVERY = 10;         // rappel de sauvegarde : tous les 10 jours (comme « À surveiller », BACKUP_REMIND_DAYS)

// Préférences lues (stockage illisible ou ancien : valeurs par défaut, champ par champ)
function notifPrefsFrom(raw: unknown): NotifPrefs {
  const p = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const out = { ...NOTIF_DEFAULT_PREFS };
  for (const k of NOTIF_TYPES) if (typeof p[k] === 'boolean') out[k] = p[k] as boolean;
  if (Number.isInteger(p.hour) && (p.hour as number) >= NOTIF_HOURS.min && (p.hour as number) <= NOTIF_HOURS.max) out.hour = p.hour as number;
  if (typeof p.eve === 'boolean') out.eve = p.eve;
  return out;
}

// ── Textes (français / anglais) : les notifications sont rédigées ici, la couche de traduction de l'écran ne les voit pas ──
type NotifLang = 'fr' | 'en';
const NOTIF_TEXTS = {
  fr: {
    dcaTitle: 'Investissement programmé',
    dcaDue: (n: string, d: string) => `« ${n} » : échéance le ${d}`,
    dcaLateTitle: 'Investissement programmé à confirmer',
    dcaLate: (n: string, d: string) => `« ${n} » : échéance du ${d} pas encore confirmée`,
    loanTitle: 'Échéance de prêt',
    loan: (what: string, d: string) => `${what} : le ${d}`,
    alertTitle: (t: string) => `Alerte de cours : ${t}`,
    alertBody: (above: boolean, lvl: string) => `Cours {price} (${above ? 'au-dessus de' : 'en dessous de'} ${lvl})`,
    orderTitle: (t: string) => `Ordre limite atteint : ${t}`,
    orderBody: (buy: boolean, lvl: string) => `${buy ? 'Achat' : 'Vente'} à ${lvl} · cours {price}`,
    backupTitle: 'Sauvegarde à faire',
    backupSince: (d: string) => `Dernière sauvegarde le ${d} : pensez à sauvegarder vos données`,
    backupNever: 'Aucune sauvegarde sur cet appareil : pensez à sauvegarder vos données',
    taxTitle: (short: string, y: number) => `${short} : ${y} ans`,
    taxBody: (acc: string, y: number) => `« ${acc} » a ${y} ans aujourd'hui : fiscalité allégée`,
    p3aTitle: 'Pilier 3a',
    p3aMonth: (amt: string, y: number, max: string) => `Il reste ${amt} à verser pour ${y} (plafond ${max})`,
    p3aLast: (amt: string, y: number) => `Derniers jours : il reste ${amt} à verser avant le 31/12/${y}`,
    testTitle: 'Notifications activées',
    testBody: 'Vos rappels et alertes s\'afficheront ici.',
  },
  en: {
    dcaTitle: 'Scheduled investing',
    dcaDue: (n: string, d: string) => `"${n}": due on ${d}`,
    dcaLateTitle: 'Scheduled investing to confirm',
    dcaLate: (n: string, d: string) => `"${n}": payment of ${d} not confirmed yet`,
    loanTitle: 'Loan payment',
    loan: (what: string, d: string) => `${what}: on ${d}`,
    alertTitle: (t: string) => `Price alert: ${t}`,
    alertBody: (above: boolean, lvl: string) => `Price {price} (${above ? 'above' : 'below'} ${lvl})`,
    orderTitle: (t: string) => `Limit order reached: ${t}`,
    orderBody: (buy: boolean, lvl: string) => `${buy ? 'Buy' : 'Sell'} at ${lvl} · price {price}`,
    backupTitle: 'Backup due',
    backupSince: (d: string) => `Last backup on ${d}: remember to back up your data`,
    backupNever: 'No backup on this device yet: remember to back up your data',
    taxTitle: (short: string, y: number) => `${short}: ${y} years`,
    taxBody: (acc: string, y: number) => `"${acc}" is ${y} years old today: lighter taxation`,
    p3aTitle: 'Pillar 3a',
    p3aMonth: (amt: string, y: number, max: string) => `${amt} left to pay in for ${y} (limit ${max})`,
    p3aLast: (amt: string, y: number) => `Last days: ${amt} left to pay in before 31/12/${y}`,
    testTitle: 'Notifications on',
    testBody: 'Your reminders and alerts will show up here.',
  },
};
const notifLocale = (lang: NotifLang) => (lang === 'en' ? 'en-GB' : 'fr-FR');
function notifAddDays(ymd: string, n: number) {
  const [y, m, d] = ymd.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}
function notifFmtDate(ymd: string, lang: NotifLang) {
  const [y, m, d] = ymd.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString(notifLocale(lang), { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'UTC' });
}
// Montant dans une devise (codes hors norme comme GBp : nombre + code)
function notifFmtMoney(v: number, ccy: string, lang: NotifLang) {
  const digits = v > 0 && v < 1 ? 6 : 2;
  try {
    if (!/^[A-Z]{3}$/.test(ccy)) throw new Error('code hors norme');
    return new Intl.NumberFormat(notifLocale(lang), { style: 'currency', currency: ccy, maximumFractionDigits: digits }).format(v);
  } catch (e) { return new Intl.NumberFormat(notifLocale(lang), { maximumFractionDigits: digits }).format(v) + ' ' + ccy; }
}

// ── Données rassemblées par l'écran ──
interface NotifLoanInput { id: string; property?: string; label: string; dates: readonly string[] }
interface NotifWatchInput {
  id: string; kind: 'alert' | 'order'; ticker: string;
  src: 'yahoo' | 'cg'; sym: string; vs?: string;   // source du cours : Yahoo (symbole) ou CoinGecko (identifiant + devise)
  op: 'gte' | 'lte'; level: number; ccy: string;
  side?: 'BUY' | 'SELL';
}
interface NotifMilestoneInput { accId: string; account: string; short: string; years: number; date: string }
interface NotifPillar3aInput { accId: string; year: number; remaining: number; max: number; nextMax: number }
interface NotifInput {
  today: string; lang: NotifLang; tz: string; prefs: NotifPrefs;
  dca?: readonly DcaProgram[];
  loans?: readonly NotifLoanInput[];
  watches?: readonly NotifWatchInput[];
  milestones?: readonly NotifMilestoneInput[];
  backup?: { last: string | null; since: string } | null;   // dernière sauvegarde, date d'activation ; null : pas de rappel (démo)
  pillar3a?: NotifPillar3aInput | null;
}
interface NotifReminder { id: string; at: string; every?: number; times?: number; title: string; body: string; go?: string; acc?: string }
interface NotifWatch { id: string; src: 'yahoo' | 'cg'; sym: string; vs?: string; op: 'gte' | 'lte'; level: number; ccy: string; title: string; body: string; go?: string }
interface NotifPlanOut { v: 1; tz: string; hour: number; locale: string; reminders: NotifReminder[]; watches: NotifWatch[] }

function notifBuildPlan(input: NotifInput): NotifPlanOut {
  const { today, lang, prefs } = input, T = NOTIF_TEXTS[lang] || NOTIF_TEXTS.fr;
  const until = notifAddDays(today, NOTIF_HORIZON_DAYS);
  const fd = (d: string) => notifFmtDate(d, lang);
  const reminders: NotifReminder[] = [];
  // Échéance « la veille » : seulement si la veille n'est pas déjà passée
  const dueAt = (d: string) => (prefs.eve && d > today ? notifAddDays(d, -1) : d);

  // Investissements programmés : échéance (jour J ou veille), puis rappel chaque jour tant qu'elle n'est pas confirmée
  if (prefs.dca) for (const p of input.dca || []) {
    if (dcaStatus(p, today) === 'ended') continue;
    const pending = dcaPending(p, today);   // échéances passées ou du jour, ni faites ni sautées
    const future = dcaStatus(p, today) === 'active' ? dcaDueDates(p, notifAddDays(today, 1), until).filter(d => !(p.done || {})[d]) : [];
    for (const d of [...pending.filter(x => x === today), ...future])
      reminders.push({ id: `dca:${p.id}:${d}`, at: dueAt(d), title: T.dcaTitle, body: T.dcaDue(p.name, fd(d)), go: 'dca' });
    for (const d of [...pending, ...future])
      reminders.push({ id: `dca-late:${p.id}:${d}`, at: notifAddDays(d, 1), every: 1, times: NOTIF_DCA_LATE_DAYS, title: T.dcaLateTitle, body: T.dcaLate(p.name, fd(d)), go: 'dca' });
  }
  // Échéances de crédit : nom du bien et libellé du prêt (ou nom du crédit seul)
  if (prefs.loan) for (const L of input.loans || []) for (const d of L.dates) {
    if (d < today || d > until) continue;
    const what = L.property && L.property !== L.label ? `${L.property} · ${L.label}` : L.label;
    reminders.push({ id: `loan:${L.id}:${d}`, at: dueAt(d), title: T.loanTitle, body: T.loan(what, fd(d)), go: 'immo' });
  }
  // Sauvegarde : 10 jours après la dernière, puis tous les 10 jours tant qu'elle n'est pas refaite.
  // Date de départ stable (dernière sauvegarde, sinon date d'activation des notifications) : le worker garde l'avancement
  // d'un envoi à l'autre et saute lui-même les occurrences passées.
  if (prefs.backup && input.backup) {
    const { last, since } = input.backup;
    reminders.push({ id: `backup:${last || 'never'}`, at: notifAddDays(last || since, NOTIF_BACKUP_EVERY), every: NOTIF_BACKUP_EVERY, times: 400,
      title: T.backupTitle, body: last ? T.backupSince(fd(last)) : T.backupNever, go: 'settings' });
  }
  // Enveloppes fiscales : le jour anniversaire (PEA 5 ans, assurance-vie 8 ans), une seule fois
  if (prefs.tax) for (const m of input.milestones || []) {
    if (m.date < today || m.date > until) continue;
    reminders.push({ id: `tax:${m.accId}:${m.date}`, at: m.date, title: T.taxTitle(m.short, m.years), body: T.taxBody(m.account, m.years), go: 'account', acc: m.accId });
  }
  // Pilier 3a : le 1er de chaque mois, le reste à verser de l'année s'il n'est pas nul ; rappel final le 20 décembre
  const p3 = input.pillar3a;
  if (prefs.p3a && p3) {
    const chf = (v: number) => notifFmtMoney(v, 'CHF', lang);
    const years = [{ y: p3.year, left: p3.remaining, max: p3.max }, { y: p3.year + 1, left: p3.nextMax, max: p3.nextMax }];
    for (const { y, left, max } of years) {
      if (!(left > 0.005)) continue;
      for (let m = 1; m <= 12; m++) {
        const d = `${y}-${String(m).padStart(2, '0')}-01`;
        if (d >= today && d <= until) reminders.push({ id: `p3a:${d}`, at: d, title: T.p3aTitle, body: T.p3aMonth(chf(left), y, chf(max)), go: 'account', acc: p3.accId });
      }
      const last = `${y}-12-20`;
      if (last >= today && last <= until) reminders.push({ id: `p3a-last:${y}`, at: last, title: T.p3aTitle, body: T.p3aLast(chf(left), y), go: 'account', acc: p3.accId });
    }
  }

  // Seuils de cours : alertes et ordres limite (achat : cours ≤ limite ; vente : cours ≥ limite)
  const watches: NotifWatch[] = [];
  for (const w of input.watches || []) {
    if (w.kind === 'alert' ? !prefs.alert : !prefs.order) continue;
    const lvl = notifFmtMoney(w.level, w.ccy, lang);
    watches.push({ id: `${w.kind}:${w.id}`, src: w.src, sym: w.sym, ...(w.vs ? { vs: w.vs } : {}), op: w.op, level: w.level, ccy: w.ccy,
      title: w.kind === 'alert' ? T.alertTitle(w.ticker) : T.orderTitle(w.ticker),
      body: w.kind === 'alert' ? T.alertBody(w.op === 'gte', lvl) : T.orderBody(w.side !== 'SELL', lvl), go: 'orders' });
  }

  // Au-delà de la limite du worker : les plus proches d'abord
  reminders.sort((a, b) => a.at.localeCompare(b.at) || a.id.localeCompare(b.id));
  return { v: 1, tz: input.tz, hour: prefs.hour, locale: notifLocale(lang), reminders: reminders.slice(0, NOTIF_MAX_REMINDERS), watches: watches.slice(0, 200) };
}

// Ordre limite → seuil de cours (achat : cours ≤ limite ; vente : cours ≥ limite)
function notifOrderOp(type: 'BUY' | 'SELL'): 'gte' | 'lte' { return type === 'BUY' ? 'lte' : 'gte'; }
// Alerte → seuil (au-dessus : cours ≥ seuil ; en dessous : cours ≤ seuil)
function notifAlertOp(dir: 'above' | 'below'): 'gte' | 'lte' { return dir === 'above' ? 'gte' : 'lte'; }
