// Écran « Comptes à l'étranger » (formulaire 3916-3916 bis) : comptes à déclarer, à vérifier, autres ; choix par compte.
// Règles pures : js/features/abroad.ts. L'écran n'est pas dans la table de renderScreen (js/core/navigation.ts) :
// openAbroad() le dessine lui-même puis l'affiche (même principe que le guide). Entrée : Réglages.
// Dépend, À L APPEL seulement, de S, esc, fmtDate, backBarHTML, bindEvents, go, back, saveAccounts, toast, _copyText.

function _abroadEl() {
  let el = document.getElementById('s-abroad');
  if (!el) {   // conteneur créé à la première ouverture : aucun ajout dans le HTML
    el = document.createElement('div'); el.id = 's-abroad'; el.className = 'screen no-nav';
    document.getElementById('app')?.appendChild(el);
  }
  return el;
}
function renderAbroadScreen() {
  const el = _abroadEl(); if (!el) return;
  const y = el.scrollTop; el.innerHTML = abroadScreenHTML(); bindEvents('abroad', el); el.scrollTop = y;
}
function openAbroad() { renderAbroadScreen(); go('abroad'); }

const _abChip = 'display:inline-block;padding:6px 12px;border-radius:20px;border:1px solid var(--border);font-size:11px;font-weight:700;color:var(--text2);cursor:pointer';

function _abDetails(acc: AppAccount, info: AbroadInfo) {
  return [ABROAD_NATURES[info.nature], acc.bank || 'établissement à préciser', info.country || 'pays à préciser', acc.startDate ? 'ouvert le ' + fmtDate(acc.startDate) : '']
    .filter(Boolean).map(esc).join(' · ');
}

function abroadScreenHTML() {
  const L = abroadLists(S.accounts);
  const year = new Date().getFullYear();
  const natureSel = (acc: AppAccount, info: AbroadInfo) => `<select class="form-input" data-ab-nature="${esc(acc.id)}" style="flex:1;min-width:150px;padding:8px 10px;font-size:13px">
      ${(Object.keys(ABROAD_NATURES) as AbroadNature[]).map(k => `<option value="${k}"${k === info.nature ? ' selected' : ''}>${esc(ABROAD_NATURES[k])}</option>`).join('')}</select>`;
  const declare = L.declare.map(({ acc, info, auto }) => `<div class="s-item" style="flex-direction:column;align-items:stretch;gap:6px">
      <div class="row" style="justify-content:space-between;gap:8px"><div class="s-name">${esc(acc.name)}</div>${auto ? '<span class="t-sm">déduit du type</span>' : ''}</div>
      <div class="t-sm">${_abDetails(acc, info)}</div>
      <div class="row" style="gap:8px;flex-wrap:wrap;align-items:center">
        ${natureSel(acc, info)}
        <input class="form-input" data-ab-country="${esc(acc.id)}" value="${esc(info.country)}" placeholder="Pays" style="width:120px;padding:8px 10px;font-size:13px">
        <span class="tap" data-ab-none="${esc(acc.id)}" style="${_abChip}">Ouvert en France</span>
      </div></div>`).join('');
  const check = L.check.map(({ acc, info }) => `<div class="s-item" style="flex-direction:column;align-items:stretch;gap:6px">
      <div class="s-name">${esc(acc.name)}</div>
      <div class="t-sm">${esc(acc.type || '')}${acc.bank ? ' · ' + esc(acc.bank) : ''} : ${info.nature === 'crypto' ? "une plateforme établie hors de France se déclare comme compte d'actifs numériques (pas une adresse en self-custody)" : 'selon la caisse ou la fondation, à déclarer comme compte bancaire'}</div>
      <div class="row" style="gap:8px;flex-wrap:wrap"><span class="tap" data-ab-yes="${esc(acc.id)}" style="${_abChip}">À déclarer</span><span class="tap" data-ab-none="${esc(acc.id)}" style="${_abChip}">Pas à l'étranger</span></div>
    </div>`).join('');
  const other = L.other.map(acc => `<div class="s-item" style="justify-content:space-between;gap:8px">
      <div class="col" style="gap:2px;min-width:0"><div class="s-name">${esc(acc.name)}</div><div class="t-sm">${esc(acc.type || '')}${acc.bank ? ' · ' + esc(acc.bank) : ''}</div></div>
      <span class="tap" data-ab-add="${esc(acc.id)}" style="${_abChip};flex-shrink:0">Ouvert à l'étranger</span></div>`).join('');
  return `${backBarHTML()}
  <div style="padding:6px 20px 0">
    <div style="font-size:22px;font-weight:800;letter-spacing:-.5px">Comptes à l'étranger</div>
    <div class="t-sm" style="margin-top:6px;line-height:1.5">Chaque compte ouvert hors de France, compte d'actifs numériques compris, et chaque contrat d'assurance souscrit hors de France se déclarent chaque année avec la déclaration de revenus, sur le formulaire 3916-3916 bis. Un oubli coûte ${ABROAD_FINE_EUR.toLocaleString('fr-FR')} € d'amende par compte.</div>
  </div>
  <div class="s-section">À déclarer en ${year} (${L.declare.length})</div>
  <div class="s-group">${declare || '<div class="s-item"><div class="s-sub">Aucun compte à l\'étranger repéré.</div></div>'}</div>
  ${L.declare.length ? `<div style="padding:8px 20px 0"><span class="tap" id="js-ab-copy" style="${_abChip}">Copier la liste</span></div>` : ''}
  ${check ? `<div class="s-section">À vérifier (${L.check.length})</div><div class="s-group">${check}</div>` : ''}
  ${other ? `<details style="margin-top:6px"><summary class="s-section" style="cursor:pointer">Autres comptes (${L.other.length})</summary><div class="s-group">${other}</div></details>` : ''}
  <div class="t-sm" style="padding:14px 20px 30px;line-height:1.6;color:var(--text3)">En ligne, les comptes se déclarent à l'étape 3 de la déclaration de revenus (annexes 3916 / 3916 bis). Pensez aussi aux comptes clôturés dans l'année et à ceux sur lesquels vous avez une procuration. Un pilier 3a se déclare comme compte bancaire, ou comme contrat d'assurance s'il est souscrit auprès d'un assureur.</div>`;
}

SCREEN_BIND.abroad = function (el) {
  el.querySelector<HTMLElement>('#js-back')?.addEventListener('click', back);
  const find = (id?: string) => S.accounts.find(a => a.id === id);
  const save = (msg?: string) => { if (saveAccounts()) { renderAbroadScreen(); if (msg) toast(msg); } };
  const current = (acc: AppAccount) => abroadStatus(acc).info || { country: '', nature: 'bank' as AbroadNature };
  el.querySelectorAll<HTMLSelectElement>('[data-ab-nature]').forEach(s => s.addEventListener('change', () => {
    const acc = find(s.dataset.abNature); if (!acc) return;
    acc.abroad = { ...current(acc), nature: s.value as AbroadNature }; save();
  }));
  el.querySelectorAll<HTMLInputElement>('[data-ab-country]').forEach(i => i.addEventListener('change', () => {
    const acc = find(i.dataset.abCountry); if (!acc) return;
    acc.abroad = { ...current(acc), country: i.value.trim() }; save();
  }));
  el.querySelectorAll<HTMLElement>('[data-ab-none]').forEach(b => b.addEventListener('click', () => {
    const acc = find(b.dataset.abNone); if (!acc) return;
    const drop = () => { acc.abroad = false; save('Compte retiré de la liste'); };
    // Compte déjà dans la liste : son pays et sa nature saisis seraient perdus, confirmation d'abord (16/12/2026)
    if (!acc.abroad || typeof openConfirm !== 'function') return drop();
    openConfirm(`Retirer « ${acc.name} » des comptes à déclarer ? Le pays et la nature saisis seront effacés.`, drop, 'Retirer');
  }));
  el.querySelectorAll<HTMLElement>('[data-ab-yes]').forEach(b => b.addEventListener('click', () => {
    const acc = find(b.dataset.abYes); if (!acc) return;
    acc.abroad = current(acc); save('Ajouté aux comptes à déclarer ✓');
  }));
  el.querySelectorAll<HTMLElement>('[data-ab-add]').forEach(b => b.addEventListener('click', () => {
    const acc = find(b.dataset.abAdd); if (!acc) return;
    acc.abroad = { country: '', nature: /crypto|exchange/i.test(acc.type || '') ? 'crypto' : 'bank' }; save('Ajouté aux comptes à déclarer ✓');
  }));
  el.querySelector<HTMLElement>('#js-ab-copy')?.addEventListener('click', () => {
    const L = abroadLists(S.accounts);
    _copyText(abroadSummaryText(L.declare, new Date().getFullYear()));
  });
};

// Ligne des Réglages : nombre de comptes à déclarer
function abroadSettingsRowHTML() {
  const n = abroadLists(S.accounts).declare.length;
  return `<div class="s-section">Déclarations</div>
  <div class="s-group">
    <div class="s-item tap" id="js-abroad-row">
      <div class="s-ico" style="background:rgba(244,114,182,.12)"><svg viewBox="0 0 24 24" fill="#F472B6"><path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm-1 17.93c-3.95-.49-7-3.85-7-7.93 0-.62.08-1.21.21-1.79L9 15v1c0 1.1.9 2 2 2v1.93zm6.9-2.54c-.26-.81-1-1.39-1.9-1.39h-1v-3c0-.55-.45-1-1-1H8v-2h2c.55 0 1-.45 1-1V7h2c1.1 0 2-.9 2-2v-.41c2.93 1.19 5 4.06 5 7.41 0 2.08-.8 3.97-2.1 5.39z"/></svg></div>
      <div class="flex1 col gap4"><div class="s-name">Comptes à l'étranger (3916)</div><div class="s-sub">${n ? `${n} compte${n > 1 ? 's' : ''} à déclarer avec vos revenus` : 'Aucun compte à l\'étranger repéré'}</div></div>
      <svg class="chev" width="16" height="16" viewBox="0 0 24 24" fill="currentColor"><path d="M8.59 16.59L13.17 12 8.59 7.41 10 6l6 6-6 6z"/></svg>
    </div>
  </div>`;
}
