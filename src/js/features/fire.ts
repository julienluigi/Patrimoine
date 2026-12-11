// Indépendance financière : capital visé et date d'arrivée selon trois rythmes de rendement — fonctions PURES.
//
// Capital visé = dépenses annuelles ÷ taux de retrait (repère des 4 % : on retire chaque année 4 % du capital de départ,
// ce qui revient à viser 25 fois ses dépenses annuelles). Le repère vient d'études sur les marchés américains : un ordre de
// grandeur, pas une garantie. Les rendements sont « réels » (après inflation) : les montants restent en euros d'aujourd'hui.
// Réglages enregistrés par mode (démo / réel) sous patrimoine-fire-<mode>, donc sauvegardés.

interface FireSettings { spending?: number | null; saving?: number | null; rate?: number }

const STORE_FIRE_PREFIX = 'patrimoine-fire-';
const FIRE_RATES = [3, 3.5, 4];               // taux de retrait proposés (%)
const FIRE_RETURNS = [2, 4, 6];               // rendements réels annuels comparés (%) : prudent, central, favorable
const FIRE_MAX_YEARS = 60;

function fireTarget(monthlySpending: number, ratePct = 4) {
  return monthlySpending > 0 && ratePct > 0 ? monthlySpending * 12 / (ratePct / 100) : null;
}

// Années (au mois près) pour passer de `current` à `target` en épargnant `monthly` chaque mois, rendement réel `annualPct`.
// 0 si déjà atteint ; null si jamais atteint en 60 ans.
function fireYears(current: number, monthly: number, annualPct: number, target: number) {
  if (!(target > 0)) return null;
  if (current >= target) return 0;
  const r = Math.pow(1 + annualPct / 100, 1 / 12) - 1;
  let v = Math.max(0, current);
  for (let m = 1; m <= FIRE_MAX_YEARS * 12; m++) {
    v = v * (1 + r) + Math.max(0, monthly);
    if (v >= target) return m / 12;
  }
  return null;
}

// Tout le calcul de la carte. → null si les dépenses ne sont pas renseignées.
function firePlan(current: number, set: FireSettings, today: string) {
  const rate = FIRE_RATES.includes(Number(set.rate)) ? Number(set.rate) : 4;
  const target = fireTarget(Number(set.spending) || 0, rate);
  if (!target) return null;
  const saving = Math.max(0, Number(set.saving) || 0);
  const year = +today.slice(0, 4), month = +today.slice(5, 7);
  const scenarios = FIRE_RETURNS.map(ret => {
    const y = fireYears(current, saving, ret, target);
    return { ret, years: y, year: y == null ? null : year + Math.floor((month - 1 + Math.round(y * 12)) / 12) };
  });
  return { rate, target, saving, current, progress: Math.max(0, Math.min(1, current / target)), scenarios, reached: current >= target };
}

// Saisie : montants ≥ 0 (vide = non renseigné) → { settings } ou { error }
function fireInput(raw: { spending?: unknown; saving?: unknown; rate?: unknown }): { settings?: FireSettings; error?: string } {
  const num = (v: unknown) => { const s = String(v ?? '').replace(/[\s  ]/g, '').replace(',', '.'); if (s === '') return null; const n = Number(s); return Number.isFinite(n) && n >= 0 ? n : NaN; };
  const spending = num(raw.spending), saving = num(raw.saving);
  if (Number.isNaN(spending)) return { error: 'Dépenses du mois : montant illisible' };
  if (Number.isNaN(saving)) return { error: 'Épargne du mois : montant illisible' };
  const rate = Number(raw.rate);
  return { settings: { spending, saving, rate: FIRE_RATES.includes(rate) ? rate : 4 } };
}

// Stockage injecté (localStorage ou faux stockage des tests). Données illisibles : réglages vides, jamais d'exception.
function fireRead(storage: Pick<Storage, 'getItem'>, mode: 'demo' | 'real'): FireSettings {
  try { const o = JSON.parse(storage.getItem(STORE_FIRE_PREFIX + mode) || '{}'); return o && typeof o === 'object' && !Array.isArray(o) ? o : {}; }
  catch (e) { return {}; }
}
function fireSave(storage: Pick<Storage, 'setItem'>, mode: 'demo' | 'real', set: FireSettings) {
  storage.setItem(STORE_FIRE_PREFIX + mode, JSON.stringify(set));
}
