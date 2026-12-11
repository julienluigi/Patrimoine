// Carte « Performance des placements » de la Synthèse : gain et performance de tous les comptes dont les apports sont saisis,
// et comparaison avec un indice à versements identiques (portefeuille fantôme). Calculs : js/features/global-perf.ts et
// js/features/account-perf.ts (même méthode que l'écran d'un compte). Ici : rendu et chargement de l'indice.
// Dépend, À L APPEL seulement, de S, masked, fmtPct, fmtDate, esc, toRefCcy, _dayKey, accShare, accValueOnDay, _accValueEnv,
// BENCHMARKS, benchSeries, benchNeedsFx, benchCovers, loadBenchmark, getHistorySeries, renderKeepScroll.

// hors sauvegarde : indice choisi dans la carte (session), indices déjà demandés au réseau
const _gp: { idx: string } = { idx: 'WORLD' };
const _gpTried: Record<string, 'loading' | 'done'> = {};
const GP_INDICES = ['WORLD', 'SPX', 'CAC40'];

function globalPerfNow() {
  const today = _dayKey(Date.now()), conv = (v: number, c: string) => toRefCcy(v, c);
  const share = (a: AppAccount) => typeof accShare === 'function' ? accShare(a) : 1;
  const inp = globalPerfInput(S.accounts, a => !!accPerfInfo(a, { today, conv, value: a.value }), a => accFlows(a, conv), share);
  if (!inp.used.length) return null;
  const start = inp.used.map(a => a.startDate || '').filter(Boolean).sort()[0];
  const synth = globalPerfAccount(inp.flows, S.currency, start);
  const ctx = { today, conv: (v: number) => v, value: inp.value };
  const perf = accPerfInfo(synth, ctx);
  if (!perf) return null;
  const valueOnDay = (day: string) => {
    let v = 0, approx = false, unknown = false;
    inp.used.forEach(a => {
      const r = typeof _accValueEnv !== 'undefined' ? accValueOnDay(a, day, _accValueEnv) : { v: a.value, approx: true, unknown: false };
      v += r.v * share(a); approx = approx || r.approx; unknown = unknown || !!r.unknown;
    });
    return { v, approx, unknown };
  };
  const sum = accPerfSummary(synth, perf, ctx, valueOnDay);
  if (!sum) return null;
  const key = _gp.idx;
  const ser = benchSeries(getHistorySeries('IDX:' + key), getHistorySeries('IDX:EURUSD'), benchNeedsFx(key, S.currency));
  const covered = !!ser && benchCovers(ser.series, sum.t0);
  const ghost = covered && ser ? ghostPortfolio(inp.flows, ser.series) : null;
  return { inp, perf, sum, key, ser, covered, ghost };
}

function synGlobalPerfHTML() {
  const g = globalPerfNow();
  if (!g) return '';
  const { sum, inp, perf } = g;
  const gain = perf.gain, up = gain >= 0;
  const label = BENCHMARKS[g.key]?.label || g.key;
  const chips = `<div class="syn-chips" role="tablist" style="margin-top:12px">${GP_INDICES.filter(k => BENCHMARKS[k]).map(k => `<button role="tab" class="syn-chip${k === g.key ? ' on' : ''}" aria-selected="${k === g.key}" data-gp-idx="${esc(k)}">${esc(BENCHMARKS[k]!.label)}</button>`).join('')}</div>`;
  const row = (k: string, v: string, cls = '') => `<div class="row" style="justify-content:space-between;gap:10px;font-size:13px;padding:4px 0"><span>${k}</span><span class="t-num ${cls}" style="font-weight:700">${v}</span></div>`;
  let cmp: string;
  if (S.isDemo) cmp = `<div class="t-sm">Comparaison avec un indice : disponible hors mode démo.</div>`;
  else if (!g.ser || !g.covered) cmp = `<div class="t-sm">${_gpTried[g.key + '|' + sum.t0] === 'done'
    ? `Historique du ${esc(label)} indisponible jusqu'au ${fmtDate(sum.t0)} : réessaie plus tard (connexion ?).`
    : `Téléchargement de l'historique du ${esc(label)}…`}</div>`;
  else if (!g.ghost) cmp = `<div class="t-sm">Comparaison impossible : historique de l'indice incomplet.</div>`;
  else {
    const diff = inp.value - g.ghost.value, better = diff >= 0;
    cmp = `${row('Tes placements aujourd\'hui', masked(inp.value))}
      ${row(`Mêmes apports placés dans le ${esc(label)}`, masked(g.ghost.value))}
      <div class="t-sm" style="margin-top:4px;font-weight:700;color:${better ? 'var(--gain)' : 'var(--loss)'}">${better ? `${masked(diff)} de plus que l'indice` : `${masked(-diff)} de moins que l'indice`}, à apports identiques</div>`;
  }
  const skipped = inp.skipped ? ` ${inp.skipped} compte${inp.skipped > 1 ? 's' : ''} sans apport saisi ${inp.skipped > 1 ? 'ne sont' : "n'est"} pas compté${inp.skipped > 1 ? 's' : ''}.` : '';
  return `<div class="syn-card" id="syn-gp">
    <div class="syn-label">Performance des placements</div>
    <div class="wl-amount t-num ${up ? 't-gain' : 't-loss'}" style="font-size:26px">${up ? '+' : '−'}${masked(Math.abs(gain))}</div>
    <div class="t-sm">${fmtPct(sum.all.pct)} depuis le ${fmtDate(sum.t0)}${sum.annual != null ? ` · ${fmtPct(sum.annual)} / an` : ''}${sum.ytd && sum.t0 <= sum.pye ? ` · ${fmtPct(sum.ytd.pct)} depuis le 1er janvier` : ''}</div>
    ${chips}
    <div style="margin-top:8px">${cmp}</div>
    <div class="t-sm" style="margin-top:8px;color:var(--text3)">Gain = valeur − apports nets. Pourcentage pondéré par les dates d'apport, comme sur chaque compte, sur ${inp.used.length} compte${inp.used.length > 1 ? 's' : ''} (ma part).${skipped} Indices de prix, hors dividendes, convertis en euros : la comparaison avantage un peu tes placements.</div>
  </div>`;
}

function bindGlobalPerf(el: HTMLElement, rer: () => void) {
  el.querySelectorAll<HTMLElement>('[data-gp-idx]').forEach(b => b.addEventListener('click', () => { _gp.idx = b.dataset.gpIdx!; rer(); }));
  if (S.isDemo || !el.querySelector('#syn-gp')) return;
  const g = globalPerfNow();
  if (!g || g.covered) return;
  const tag = g.key + '|' + g.sum.t0;
  if (_gpTried[tag]) return;   // une seule demande par indice et date de début : pas de boucle si le réseau échoue
  _gpTried[tag] = 'loading';
  loadBenchmark(g.key, g.sum.t0).finally(() => { _gpTried[tag] = 'done'; if (S.screen === 'analysis') rer(); });
}
