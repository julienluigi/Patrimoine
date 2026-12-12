// Performance de l'ensemble des placements — fonctions PURES.
//
// Même méthode que la performance d'un compte (js/features/account-perf.ts, Dietz modifié), appliquée à tous les comptes
// dont les apports sont saisis : leurs apports et retraits (à MA part, en devise appli) forment un seul compte « agrégé ».
// Un compte sans apport saisi est écarté : sa valeur, sans flux en face, passerait pour un gain.
// Pas de comparaison à un indice au niveau global (choix de Julien, 12/12) : elle reste sur l'écran de chaque compte.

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
