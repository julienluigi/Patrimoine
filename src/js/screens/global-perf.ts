// Carte « Performance des placements » de la Synthèse : gain et performance de tous les comptes dont les apports sont saisis.
// Calculs : js/features/global-perf.ts et js/features/account-perf.ts (même méthode que l'écran d'un compte). Ici : rendu.
// La comparaison à un indice reste sur l'écran de chaque compte (pas au niveau global : choix de Julien, 12/12).
// Dépend, À L APPEL seulement, de S, masked, fmtPct, fmtDate, toRefCcy, _dayKey, accShare, accValueOnDay, _accValueEnv.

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
  return sum ? { inp, perf, sum } : null;
}

function synGlobalPerfHTML() {
  const g = globalPerfNow();
  if (!g) return '';
  const { sum, inp, perf } = g;
  const gain = perf.gain, up = gain >= 0;
  const row = (k: string, v: string, cls = '') => `<div class="row" style="justify-content:space-between;gap:10px;font-size:13px;padding:4px 0"><span>${k}</span><span class="t-num ${cls}" style="font-weight:700">${v}</span></div>`;
  const skipped = inp.skipped ? ` ${inp.skipped} compte${inp.skipped > 1 ? 's' : ''} sans apport saisi ${inp.skipped > 1 ? 'ne sont' : "n'est"} pas compté${inp.skipped > 1 ? 's' : ''}.` : '';
  return `<div class="syn-card" id="syn-gp">
    <div class="syn-label">Performance des placements</div>
    <div class="wl-amount t-num ${up ? 't-gain' : 't-loss'}" style="font-size:26px">${up ? '+' : '−'}${masked(Math.abs(gain))}</div>
    <div class="t-sm">${fmtPct(sum.all.pct)} depuis le ${fmtDate(sum.t0)}${sum.annual != null ? ` · ${fmtPct(sum.annual)} / an` : ''}${sum.ytd && sum.t0 <= sum.pye ? ` · ${fmtPct(sum.ytd.pct)} depuis le 1er janvier` : ''}</div>
    <div style="margin-top:10px">
      ${row('Valeur aujourd\'hui', masked(inp.value))}
      ${row('Apports nets', masked(perf.net))}
    </div>
    <div class="t-sm" style="margin-top:8px;color:var(--text3)">Gain = valeur − apports nets. Pourcentage pondéré par les dates d'apport, comme sur chaque compte, sur ${inp.used.length} compte${inp.used.length > 1 ? 's' : ''} (ma part).${skipped}</div>
  </div>`;
}
