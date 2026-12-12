// Section repliable « Indépendance financière » de la Synthèse : capital visé, progression, date d'arrivée selon trois rendements.
// Calculs : js/features/fire.ts (purs). Le capital de départ est le patrimoine financier (ma part, hors immobilier) ; l'épargne
// du mois est le total mensuel de l'investissement programmé (programmes actifs), affiché ici sans être modifiable.
// Dépend, À L APPEL seulement, de S, masked, esc, toast, go, _dayKey, localStorage, dcaMonthlyTotal.

// hors sauvegarde : section ouverte ou non (session)
const _fire = { open: false };
const _fireMode = () => (S.isDemo ? 'demo' : 'real') as 'demo' | 'real';
// Dépenses du mois déjà données dans le profil investisseur (s'il existe) : reprises tant qu'aucune n'est saisie ici
const _fireProfileSpending = () => { const r = (S.user as { risk?: { spending?: number } } | undefined)?.risk; return r && r.spending! > 0 ? r.spending! : null; };
const _fireNum = (v: number | null | undefined) => v == null ? '' : String(Math.round(v));
// Montant arrondi à l'euro (gros montants plus lisibles) ; masqué en mode discret
const _fireCur = (v: number) => S.privacy ? masked(v) : new Intl.NumberFormat('fr-FR', { style: 'currency', currency: S.currency || 'EUR', maximumFractionDigits: 0 }).format(v);
// Investissement programmé par mois (programmes actifs) ; 0 si aucun
const _fireMonthly = () => { try { return typeof dcaMonthlyTotal === 'function' && S.dca ? dcaMonthlyTotal(S.dca.programs || [], _dayKey(Date.now())) : 0; } catch (e) { return 0; } };

function synFireHTML(d: { wealth: { financial: number } }) {
  const set = fireRead(localStorage, _fireMode());
  const spending = set.spending ?? _fireProfileSpending();
  const monthly = _fireMonthly();
  const plan = firePlan(d.wealth.financial, { ...set, spending }, _dayKey(Date.now()), monthly);
  // Résumé (retour de Julien, 12/12 : « 7 % atteint » seul n'était pas clair) : ce que l'on a, sur ce qu'il faut, puis la part
  const pct = plan ? Math.floor(plan.progress * 100) : 0;
  const sub = !plan ? 'Renseignez vos dépenses du mois'
    : plan.reached ? `Capital visé atteint : ${_fireCur(plan.current)} pour ${_fireCur(plan.target)} visés`
    : `${_fireCur(plan.current)} sur ${_fireCur(plan.target)} visés, soit ${pct} %`;
  const rateChips = FIRE_RATES.map(r => `<button class="syn-chip${(plan ? plan.rate : (set.rate ?? 4)) === r ? ' on' : ''}" data-fire-rate="${r}">${String(r).replace('.', ',')} %</button>`).join('');
  const input = (id: string, label: string, value: string, ph: string) => `<label class="form-label" for="${id}" style="display:block;margin-top:10px">${label}</label>
    <input class="form-input" id="${id}" inputmode="decimal" value="${esc(value)}" placeholder="${esc(ph)}">`;
  const scen = plan ? plan.scenarios.map(s => `<div class="row" style="justify-content:space-between;gap:10px;font-size:13px;padding:4px 0">
      <span>À ${String(s.ret).replace('.', ',')} % par an</span>
      <span class="t-num" style="font-weight:700">${s.years === 0 ? 'atteint' : s.years == null ? 'plus de 60 ans' : `${s.year} <span class="t-sm">(${s.years < 1 ? 'moins d\'un an' : Math.round(s.years) + ' ans'})</span>`}</span></div>`).join('') : '';
  const body = plan ? `<div style="margin-top:14px">
      <div class="row" style="justify-content:space-between;font-size:13px"><span>Patrimoine financier aujourd'hui</span><span class="t-num" style="font-weight:700">${_fireCur(plan.current)}</span></div>
      <div class="row" style="justify-content:space-between;font-size:13px;margin-top:4px"><span>Capital visé</span><span class="t-num" style="font-weight:700">${_fireCur(plan.target)}</span></div>
      <div class="bar-track" style="margin:8px 0 4px" role="img" aria-label="${pct} % du capital visé"><div style="width:${(plan.progress * 100).toFixed(1)}%;background:var(--gain)"></div></div>
      <div class="t-sm" style="text-align:right">${pct} % du capital visé</div>
      ${plan.reached ? '' : `<div class="t-sm" style="margin-top:8px;line-height:1.5">Concrètement : en retirant ${String(plan.rate).replace('.', ',')} % par an, vos placements paieraient déjà ${_fireCur(plan.current * plan.rate / 100 / 12)} par mois, soit ${pct} % de vos ${_fireCur(plan.target * plan.rate / 100 / 12)} de dépenses mensuelles.</div>`}
      <div class="t-sm">${plan.reached ? 'Capital visé atteint : vos placements couvriraient vos dépenses au taux de retrait choisi.' : `Il manque ${_fireCur(plan.target - plan.current)}.`}</div>
      ${plan.reached ? '' : `<div class="t-label" style="margin-top:12px">Arrivée${plan.saving ? ` en investissant ${masked(plan.saving)} par mois` : ' sans nouvel investissement'}</div>${scen}`}
    </div>` : '';
  return `<details class="syn-fold" id="syn-fire"${_fire.open ? ' open' : ''}><summary><span><b>Indépendance financière</b><br><span class="t-sm">${sub}</span></span></summary>
    <div class="syn-fold-body">
      <div class="t-sm" style="line-height:1.5">Le jour où vos placements peuvent payer vos dépenses : capital visé = dépenses de l'année ÷ taux de retrait. À 4 %, il faut 25 fois ses dépenses annuelles.</div>
      ${input('js-fire-spending', 'Dépenses du mois', _fireNum(spending), 'ex. 3 000')}
      <div class="form-label" style="margin-top:10px">Investissement programmé</div>
      <div class="row" style="justify-content:space-between;gap:10px;align-items:center;margin-top:6px">
        <span class="t-num" style="font-size:15px;font-weight:700">${monthly > 0 ? `${masked(monthly)} par mois` : 'Aucun en cours'}</span>
        <span class="tap" id="js-fire-dca" style="font-size:12px;font-weight:600;color:var(--accent);cursor:pointer">${monthly > 0 ? 'Voir' : 'En créer un'} ›</span>
      </div>
      <div class="form-label" style="margin-top:10px">Taux de retrait</div>
      <div class="syn-chips" style="margin-top:6px">${rateChips}</div>
      ${body}
      <div class="t-sm" style="margin-top:10px;color:var(--text3)">Rendements après inflation (montants en euros d'aujourd'hui), avant impôts. Le repère des 4 % vient d'études sur les marchés américains : un ordre de grandeur, pas une garantie. Immobilier non compté.</div>
    </div></details>`;
}

function bindFire(el: HTMLElement, rer: () => void) {
  const box = el.querySelector<HTMLDetailsElement>('#syn-fire'); if (!box) return;
  box.addEventListener('toggle', () => { _fire.open = box.open; });
  const save = (rate?: number) => {
    const cur = fireRead(localStorage, _fireMode());
    const r = fireInput({ spending: box.querySelector<HTMLInputElement>('#js-fire-spending')?.value, rate: rate ?? cur.rate ?? 4 });
    if (r.error) { toast(r.error); return; }
    try { fireSave(localStorage, _fireMode(), r.settings!); } catch (e) { toast('Enregistrement impossible : stockage plein ?'); return; }
    rer();
  };
  box.querySelector<HTMLInputElement>('#js-fire-spending')?.addEventListener('change', () => save());
  box.querySelector<HTMLElement>('#js-fire-dca')?.addEventListener('click', () => go('dca'));   // le montant se règle dans l'investissement programmé
  box.querySelectorAll<HTMLElement>('[data-fire-rate]').forEach(b => b.addEventListener('click', () => save(Number(b.dataset.fireRate))));
}
