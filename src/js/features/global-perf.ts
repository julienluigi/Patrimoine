// Performance de l'ensemble des placements et comparaison « portefeuille fantôme » — fonctions PURES.
//
// Même méthode que la performance d'un compte (js/features/account-perf.ts, Dietz modifié), appliquée à tous les comptes
// dont les apports sont saisis : leurs apports et retraits (à MA part, en devise appli) forment un seul compte « agrégé ».
// Un compte sans apport saisi est écarté : sa valeur, sans flux en face, passerait pour un gain.
//
// Portefeuille fantôme : chaque apport est placé le même jour dans l'indice (chaque retrait en est retiré), au dernier cours
// connu à cette date. Sa valeur aujourd'hui se compare à la valeur réelle des mêmes comptes : à versements identiques,
// la différence mesure le choix des placements, sans l'effet du calendrier des apports.

interface GlobalPerfFlow { date: string; amt: number }

// Comptes retenus et flux agrégés. hasFlows(compte) → apports saisis ; flows(compte) → [{ date, amt }] en devise appli.
function globalPerfInput<A extends { id: string; observer?: boolean; value?: number }>(
  accounts: readonly A[], hasFlows: (acc: A) => boolean, flows: (acc: A) => readonly GlobalPerfFlow[], shareOf: (acc: A) => number = () => 1,
) {
  const all = (accounts || []).filter(a => a && !a.observer);
  const used = all.filter(hasFlows);
  const list: GlobalPerfFlow[] = [];
  let value = 0;
  used.forEach(a => {
    const k = shareOf(a);
    value += (Number(a.value) || 0) * k;
    flows(a).forEach(f => { if (f.date && f.amt) list.push({ date: f.date, amt: f.amt * k }); });
  });
  list.sort((x, y) => x.date.localeCompare(y.date));
  return { used, skipped: all.length - used.length, flows: list, value };
}

// Compte agrégé au format attendu par accPerfInfo / accPerfSummary (montants déjà dans la devise appli)
function globalPerfAccount(flows: readonly GlobalPerfFlow[], appCcy: string, startDate?: string) {
  return {
    currency: appCcy, startDate, holdings: [],
    cashflows: flows.map((f, i) => ({ id: 'g' + i, date: f.date, type: f.amt < 0 ? 'WIT' : 'DEP', amount: Math.abs(f.amt), ccy: appCcy })),
  };
}

// Portefeuille fantôme. series : [{ d, c }] trié (indice en devise appli). → null si la série ne couvre pas le premier flux
// (à une semaine près, comme la comparaison d'un compte) ; sinon { value, net, gain }.
function ghostPortfolio(flows: readonly GlobalPerfFlow[], series: readonly { d: string; c: number }[] | null, coverDays = 7) {
  if (!flows.length || !series || series.length < 2) return null;
  const utc = (s: string) => { const [y, m, d] = s.split('-').map(Number); return Date.UTC(y, m - 1, d) / 86400000; };
  if (utc(series[0].d) > utc(flows[0].date) + coverDays) return null;
  let units = 0, net = 0, j = 0, last = series[0].c;
  for (const f of flows) {
    while (j < series.length && series[j].d <= f.date) { last = series[j].c; j++; }
    if (!(last > 0)) return null;
    units += f.amt / last; net += f.amt;
  }
  const value = units * series[series.length - 1].c;
  return { value, net, gain: value - net };
}
