// Écran « Dossier pour mes proches » : comptes, biens et crédits de l'application, bénéficiaires des contrats, contacts utiles,
// emplacement des papiers et message ; impression (ou PDF), copie et partage du texte. Règles pures : js/features/family-file.ts.
// L'écran n'est pas dans la table de renderScreen (js/core/navigation.ts) : openFamilyFile() le dessine puis l'affiche,
// comme le guide. Entrée : Réglages.
// Dépend, À L APPEL seulement, de S, esc, fmtDate, fmtNative, backBarHTML, bindEvents, go, back, toast, _dayKey, _copyText,
// localStorage, imRead, crRead, IMMO_KINDS, CREDIT_KINDS.

// hors sauvegarde : afficher les montants dans le dossier imprimé (session ; désactivé d'office en mode discret)
const _ff = { amounts: null as boolean | null };
const _ffMode = () => (S.isDemo ? 'demo' : 'real') as 'demo' | 'real';
const _ffAmounts = () => _ff.amounts ?? !S.privacy;

function _ffEl() {
  let el = document.getElementById('s-proches');
  if (!el) {   // conteneur créé à la première ouverture : aucun ajout dans le HTML
    el = document.createElement('div'); el.id = 's-proches'; el.className = 'screen no-nav';
    document.getElementById('app')?.appendChild(el);
  }
  return el;
}
function renderFamilyFileScreen() {
  const el = _ffEl(); if (!el) return;
  const y = el.scrollTop; el.innerHTML = familyFileScreenHTML(); bindEvents('proches', el); el.scrollTop = y;
}
function openFamilyFile() { renderFamilyFileScreen(); go('proches'); }

function _ffSources() {
  let properties: RealEstateProperty[] = [], credits: StoredCredit[] = [];
  try { properties = typeof imRead === 'function' ? imRead() : []; } catch (e) { properties = []; }
  try { credits = typeof crRead === 'function' ? crRead() as StoredCredit[] : []; } catch (e) { credits = []; }
  return { properties, credits };
}
function familyFileTextNow() {
  const { properties, credits } = _ffSources();
  return familyFileText({
    accounts: S.accounts, properties, credits, data: familyFileRead(localStorage, _ffMode()), today: _dayKey(Date.now()),
    withAmounts: _ffAmounts(), fmtValue: (v, c) => fmtNative(v, c), owner: (S.user && S.user.name) || '',
    propertyKinds: typeof IMMO_KINDS !== 'undefined' ? IMMO_KINDS : {}, creditKinds: typeof CREDIT_KINDS !== 'undefined' ? CREDIT_KINDS : {},
  });
}

function familyFileScreenHTML() {
  const data = familyFileRead(localStorage, _ffMode());
  const { properties, credits } = _ffSources();
  const accs = familyAccounts(S.accounts);
  const field = (attrs: string, value: string, ph: string, rows = 0) => rows
    ? `<textarea class="form-input" ${attrs} rows="${rows}" placeholder="${esc(ph)}" style="resize:vertical;font-size:14px;font-weight:500">${esc(value)}</textarea>`
    : `<input class="form-input" ${attrs} value="${esc(value)}" placeholder="${esc(ph)}" style="font-size:14px;font-weight:500">`;
  const accRows = accs.map(a => `<div class="s-item" style="flex-direction:column;align-items:stretch;gap:6px">
      <div class="col" style="gap:2px"><div class="s-name">${esc(a.name)}</div><div class="t-sm">${esc(a.type || '')}${a.bank ? ' · ' + esc(a.bank) : ''}${a.share && a.share < 100 ? ` · détenu à ${a.share} %` : ''}</div></div>
      ${familyNeedsBeneficiary(a.type) ? field(`data-ff-benef="${esc(a.id)}"`, (data.beneficiaries || {})[a.id] || '', 'Bénéficiaires (clause du contrat) : ex. mon conjoint, à défaut mes enfants', 2) : ''}
    </div>`).join('');
  const contacts = FAMILY_ROLES.map((role, i) => {
    const c = (data.contacts || []).find(x => x.role === role) || { role };
    return `<div class="s-item" style="flex-direction:column;align-items:stretch;gap:6px">
      <div class="s-name">${esc(role)}</div>
      <div class="row" style="gap:8px">${field(`data-ff-contact="${i}" data-ff-field="name"`, c.name || '', 'Nom')}${field(`data-ff-contact="${i}" data-ff-field="reach"`, c.reach || '', 'Tél. ou e-mail')}</div></div>`;
  }).join('');
  const others = [
    ...properties.map(p => `<div class="s-item"><div class="col" style="gap:2px"><div class="s-name">${esc(p.name)}</div><div class="t-sm">${esc((typeof IMMO_KINDS !== 'undefined' && IMMO_KINDS[p.kind]) || p.kind)}</div></div></div>`),
    ...credits.map(c => `<div class="s-item"><div class="col" style="gap:2px"><div class="s-name">${esc(c.name)}</div><div class="t-sm">Crédit · ${esc((typeof CREDIT_KINDS !== 'undefined' && (CREDIT_KINDS as Record<string, string>)[c.kind]) || c.kind)}</div></div></div>`),
  ].join('');
  const tog = `<div class="toggle ${_ffAmounts() ? 'on' : ''}"><div class="toggle-thumb"></div></div>`;
  return `${backBarHTML()}
  <div style="padding:6px 20px 0">
    <div style="font-size:22px;font-weight:800;letter-spacing:-.5px">Dossier pour mes proches</div>
    <div class="t-sm" style="margin-top:6px;line-height:1.5">Ce que votre famille doit savoir si vous ne pouvez plus gérer vos affaires : vos comptes et contrats, qui en hérite, qui appeler, où sont les papiers. Rien ne quitte votre téléphone : imprimez le dossier (ou enregistrez-le en PDF) et rangez-le avec vos papiers.${data.updatedAt ? ` Mis à jour le ${fmtDate(data.updatedAt)}.` : ''}</div>
  </div>
  <div class="s-section">Comptes et contrats (${accs.length})</div>
  <div class="s-group">${accRows || '<div class="s-item"><div class="s-sub">Aucun compte.</div></div>'}</div>
  ${others ? `<div class="s-section">Biens et crédits</div><div class="s-group">${others}</div>` : ''}
  <div class="s-section">Contacts utiles</div>
  <div class="s-group">${contacts}</div>
  <div class="s-section">Où trouver les papiers</div>
  <div class="s-group"><div class="s-item" style="flex-direction:column;align-items:stretch">${field('id="ff-docs"', data.documents || '', 'ex. classeur bleu du bureau ; contrats d\'assurance dans le coffre ; mots de passe dans le gestionnaire…', 3)}</div></div>
  <div class="s-section">Message</div>
  <div class="s-group"><div class="s-item" style="flex-direction:column;align-items:stretch">${field('id="ff-msg"', data.message || '', 'Ce que vous voulez dire à vos proches (facultatif)', 3)}</div></div>
  <div class="s-section">Partager le dossier</div>
  <div class="s-group">
    <div class="s-item tap" id="ff-amounts"><div class="flex1 col gap4"><div class="s-name">Montants dans le dossier</div><div class="s-sub">Valeur de chaque compte à la date du jour</div></div>${tog}</div>
    <div class="s-item tap" id="ff-print"><div class="flex1 col gap4"><div class="s-name">Imprimer ou enregistrer en PDF</div><div class="s-sub">Le dossier seul, en texte</div></div></div>
    <div class="s-item tap" id="ff-copy"><div class="flex1 col gap4"><div class="s-name">Copier le texte</div></div></div>
  </div>
  <div class="t-sm" style="padding:14px 20px 30px;color:var(--text3);line-height:1.6">La clause bénéficiaire qui compte est celle du contrat, chez l'assureur ou la caisse : ce dossier sert d'aide-mémoire. Pensez à le mettre à jour après un changement de compte ou de contrat.</div>`;
}

// Impression du texte seul : une feuille de style temporaire masque l'application le temps de l'impression
function _ffPrint(text: string) {
  const doc = document.createElement('div'); doc.id = 'ff-print-doc'; doc.textContent = text;
  const st = document.createElement('style'); st.id = 'ff-print-style';
  st.textContent = '@media screen{#ff-print-doc{display:none}}@media print{body>*:not(#ff-print-doc){display:none!important}#ff-print-doc{display:block!important;white-space:pre-wrap;font:12pt/1.5 Georgia,serif;color:#000;background:#fff;padding:0}}';
  document.body.appendChild(doc); document.head.appendChild(st);
  const clean = () => { doc.remove(); st.remove(); window.removeEventListener('afterprint', clean); };
  window.addEventListener('afterprint', clean);
  try { window.print(); } catch (e) { toast('Impression impossible sur cet appareil : copiez le texte'); }
  setTimeout(clean, 60000);   // filet de sécurité si « afterprint » n'arrive pas
}

SCREEN_BIND.proches = function (el) {
  el.querySelector<HTMLElement>('#js-back')?.addEventListener('click', back);
  const save = () => {
    const data = familyFileRead(localStorage, _ffMode());
    const beneficiaries: Record<string, string> = { ...(data.beneficiaries || {}) };
    el.querySelectorAll<HTMLTextAreaElement>('[data-ff-benef]').forEach(t => { beneficiaries[t.dataset.ffBenef!] = t.value; });
    const contacts = FAMILY_ROLES.map((role, i) => ({
      role,
      name: el.querySelector<HTMLInputElement>(`[data-ff-contact="${i}"][data-ff-field="name"]`)?.value || '',
      reach: el.querySelector<HTMLInputElement>(`[data-ff-contact="${i}"][data-ff-field="reach"]`)?.value || '',
    })).filter(c => c.name.trim() || c.reach.trim());
    const next = { ...data, beneficiaries, contacts,
      documents: el.querySelector<HTMLTextAreaElement>('#ff-docs')?.value ?? data.documents,
      message: el.querySelector<HTMLTextAreaElement>('#ff-msg')?.value ?? data.message };
    try { familyFileSave(localStorage, _ffMode(), next, _dayKey(Date.now())); } catch (e) { toast('Enregistrement impossible : stockage plein ?'); }
  };
  el.querySelectorAll<HTMLElement>('input, textarea').forEach(i => i.addEventListener('change', save));
  el.querySelector<HTMLElement>('#ff-amounts')?.addEventListener('click', () => { _ff.amounts = !_ffAmounts(); renderFamilyFileScreen(); });
  el.querySelector<HTMLElement>('#ff-print')?.addEventListener('click', () => { save(); _ffPrint(familyFileTextNow()); });
  el.querySelector<HTMLElement>('#ff-copy')?.addEventListener('click', () => { save(); _copyText(familyFileTextNow()); });
};

// Ligne des Réglages
function familyFileSettingsRowHTML() {
  const d = familyFileRead(localStorage, _ffMode());
  return `<div class="s-group">
    <div class="s-item tap" id="js-proches-row">
      <div class="s-ico" style="background:rgba(0,214,143,.12)"><svg viewBox="0 0 24 24" fill="#00D68F"><path d="M16 11c1.66 0 2.99-1.34 2.99-3S17.66 5 16 5c-1.66 0-3 1.34-3 3s1.34 3 3 3zm-8 0c1.66 0 2.99-1.34 2.99-3S9.66 5 8 5C6.34 5 5 6.34 5 8s1.34 3 3 3zm0 2c-2.33 0-7 1.17-7 3.5V19h14v-2.5c0-2.33-4.67-3.5-7-3.5zm8 0c-.29 0-.62.02-.97.05 1.16.84 1.97 1.97 1.97 3.45V19h6v-2.5c0-2.33-4.67-3.5-7-3.5z"/></svg></div>
      <div class="flex1 col gap4"><div class="s-name">Dossier pour mes proches</div><div class="s-sub">${d.updatedAt ? 'Mis à jour le ' + fmtDate(d.updatedAt) : 'Comptes, bénéficiaires, contacts, papiers : à imprimer'}</div></div>
      <svg class="chev" width="16" height="16" viewBox="0 0 24 24" fill="currentColor"><path d="M8.59 16.59L13.17 12 8.59 7.41 10 6l6 6-6 6z"/></svg>
    </div>
  </div>`;
}
