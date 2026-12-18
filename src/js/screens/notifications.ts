// Réglages › Notifications : abonnement Web Push de cet appareil, préférences, envoi du plan au worker.
// Section ajoutée à l'écran Réglages sans le modifier, en enveloppant son binding (comme js/screens/lang.ts, chargé avant).
// Règles du plan : js/features/notif-plan.ts. Worker : worker/notifications.ts. Spécification : docs/notifications.md.
// Dépend, À L'APPEL seulement, de S, PROXY_URL, toast, esc, homeOpen, crRead, imRead, oaRead, taxMilestonesSoon, pillar3aStatus…
//
// Stockage :
//   patrimoine-notif-prefs  : types activés, heure, veille → DANS la sauvegarde (réglage de l'utilisateur)
//   patrimoine-notif-device : identifiant et jeton de CET appareil auprès du worker → hors sauvegarde (BACKUP_EXCLUDE)
//
// Le plan est renvoyé au worker à l'ouverture de l'appli, quand elle passe en arrière-plan (toutes les modifications
// de la session sont alors prises en compte) et à chaque changement de réglage. Jamais en mode démo.

const NOTIF_PREFS_KEY = 'patrimoine-notif-prefs';
const NOTIF_DEVICE_KEY = 'patrimoine-notif-device';

interface NotifDevice { id: string; token: string; endpoint: string; since: string; hash?: string; sentDay?: string; error?: string }

function notifReadJson<T>(key: string): T | null { try { const v = JSON.parse(localStorage.getItem(key) || 'null'); return v && typeof v === 'object' ? v as T : null; } catch (e) { return null; } }
function notifPrefs() { return notifPrefsFrom(notifReadJson(NOTIF_PREFS_KEY)); }
function notifSavePrefs(p: NotifPrefs) { try { localStorage.setItem(NOTIF_PREFS_KEY, JSON.stringify(p)); } catch (e) {} }
function notifDevice(): NotifDevice | null {
  const d = notifReadJson<NotifDevice>(NOTIF_DEVICE_KEY);
  return d && typeof d.id === 'string' && typeof d.token === 'string' ? d : null;
}
function notifSaveDevice(d: NotifDevice | null) { try { if (d) localStorage.setItem(NOTIF_DEVICE_KEY, JSON.stringify(d)); else localStorage.removeItem(NOTIF_DEVICE_KEY); } catch (e) {} }

// Ce que permet le navigateur : 'ok', 'ios-install' (iPhone hors écran d'accueil), 'denied' (refusé dans le navigateur), 'unsupported'
function notifSupport(): 'ok' | 'ios-install' | 'denied' | 'unsupported' {
  const nav = navigator as Navigator & { standalone?: boolean };
  const ios = /iPhone|iPad|iPod/.test(nav.userAgent || '') || (nav.platform === 'MacIntel' && (nav.maxTouchPoints || 0) > 1);
  const standalone = nav.standalone === true || (typeof matchMedia === 'function' && matchMedia('(display-mode: standalone)').matches);
  if (ios && !standalone) return 'ios-install';
  if (!('serviceWorker' in navigator) || typeof PushManager === 'undefined' || typeof Notification === 'undefined') return 'unsupported';
  if (Notification.permission === 'denied') return 'denied';
  return 'ok';
}

async function notifCall<T = Record<string, unknown>>(action: string, body?: unknown, keepalive = false): Promise<{ status: number; data: T | null }> {
  const init: RequestInit = body === undefined ? { method: 'GET' } : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), keepalive };
  const r = await fetch(PROXY_URL + '?push=' + action, { ...init, signal: keepalive ? undefined : AbortSignal.timeout(15000) });
  return { status: r.status, data: await r.json().catch(() => null) as T | null };
}
function _notifB64ToBytes(s: string) {
  const b = atob(s.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - s.length % 4) % 4));
  return Uint8Array.from(b, c => c.charCodeAt(0));
}
const _notifToday = () => _dayKey(Date.now());
const _notifLang = (): NotifLang => (APP_LANG === 'en' ? 'en' : 'fr');
const _notifTz = () => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone || 'Europe/Paris'; } catch (e) { return 'Europe/Paris'; } };

// ── Données de l'appli → entrée de notifBuildPlan ──
function _notifSource(ticker: string, ccy: string): Pick<NotifWatchInput, 'src' | 'sym' | 'vs'> {
  const cg = typeof cgIdFor === 'function' ? cgIdFor(ticker) : undefined;
  return cg ? { src: 'cg', sym: cg, vs: (ccy || 'USD').toLowerCase() } : { src: 'yahoo', sym: yahooSymbolFor(ticker) };
}
function notifCollect(dev: NotifDevice): NotifInput {
  const today = _notifToday(), prefs = notifPrefs();
  const input: NotifInput = { today, lang: _notifLang(), tz: _notifTz(), prefs };
  try { input.dca = S.dca ? S.dca.programs : []; } catch (e) { console.warn('[notif] dca', e); }
  try {
    const dates = (s: ReturnType<typeof loanSchedule>) => (s ? s.rows.map(r => r.date).filter(d => d >= today) : []);
    input.loans = [
      ...crRead().map(c => ({ id: 'c' + c.id, label: c.name || CREDIT_KINDS[c.kind], dates: dates(creditSchedule(c, today)) })),
      ...imRead().flatMap(p => immoLoanSchedules(p, today).map(({ L, s }, i) => ({ id: 'p' + p.id + '-' + (L.id || i), property: p.name, label: L.label || p.name, dates: dates(s) }))),
    ];
  } catch (e) { console.warn('[notif] crédits', e); }
  try {
    const d = oaRead(), watches: NotifWatchInput[] = [];
    for (const a of d.alerts) {
      const ccy = a.ccy || oaQuote(S.accounts, S.watchlist, a.ticker)?.ccy || 'EUR';
      watches.push({ id: a.id, kind: 'alert', ticker: a.ticker, ..._notifSource(a.ticker, ccy), op: notifAlertOp(a.dir), level: a.price, ccy });
    }
    for (const o of d.orders) {
      const t = oaFindTarget(S.accounts, o, S.watchlist);
      const ticker = t?.h.ticker || o.sec?.ticker;
      if (!ticker) continue;
      const ccy = t?.h.currency || o.sec?.ccy || 'EUR';
      watches.push({ id: o.id, kind: 'order', ticker, ..._notifSource(ticker, ccy), op: notifOrderOp(o.type), level: o.limit, ccy, side: o.type });
    }
    input.watches = watches;
  } catch (e) { console.warn('[notif] ordres et alertes', e); }
  try {
    input.milestones = taxMilestonesSoon(S.accounts, { today, conv: (v: number, c: string) => toRefCcy(v, c) }, NOTIF_HORIZON_DAYS)
      .filter(x => x.info!.milestone!.date)
      .map(({ acc, info }) => ({ accId: String(acc.id), account: acc.name, short: info!.short, years: info!.milestone!.years, date: info!.milestone!.date! }));
  } catch (e) { console.warn('[notif] enveloppes', e); }
  try {
    const t = lastBackupAt(localStorage);
    input.backup = { last: t ? _dayKey(t) : null, since: dev.since };
  } catch (e) { console.warn('[notif] sauvegarde', e); }
  try {
    const p3 = S.accounts.filter(a => isPillar3aAccount(a) && !a.observer);
    if (p3.length) {
      const conv = (v: number, ccy: string) => ccy === 'CHF' ? v : toRefCcy(v, ccy) / (toRefCcy(1, 'CHF') || 1);
      const st = pillar3aStatus(S.accounts, today, conv);
      input.pillar3a = { accId: String(p3[0].id), year: st.year, remaining: st.remaining, max: st.current.max, nextMax: pillar3aMax(st.year + 1).amount };
    }
  } catch (e) { console.warn('[notif] 3a', e); }
  return input;
}

// Envoie le plan au worker. Plan identique au dernier envoyé le même jour : rien n'est envoyé (sauf force).
let _notifSyncing = false;
async function notifSync(force = false, keepalive = false) {
  const dev = notifDevice();
  if (!dev || S.isDemo || _notifSyncing) return;
  let plan: NotifPlanOut;
  try { plan = notifBuildPlan(notifCollect(dev)); } catch (e) { console.warn('[notif] plan', e); return; }
  const json = JSON.stringify(plan), today = _notifToday();
  let hash = 0;
  for (let i = 0; i < json.length; i++) hash = (hash * 31 + json.charCodeAt(i)) | 0;
  if (!force && dev.hash === String(hash) && dev.sentDay === today) return;
  _notifSyncing = true;
  try {
    // keepalive (passage en arrière-plan) : limité à 64 Ko par le navigateur
    const r = await notifCall('plan', { id: dev.id, token: dev.token, plan }, keepalive && json.length < 60000);
    const cur = notifDevice();
    if (!cur || cur.id !== dev.id) return;
    if (r.status === 404) { notifSaveDevice({ ...cur, error: 'unknown' }); return; }   // effacé côté worker (abonnement expiré) : à réactiver
    if (r.status >= 200 && r.status < 300) notifSaveDevice({ ...cur, hash: String(hash), sentDay: today, error: undefined });
    else notifSaveDevice({ ...cur, error: (r.data as { error?: string } | null)?.error || String(r.status) });
  } catch (e) { /* hors ligne : nouvel essai à la prochaine ouverture */ }
  finally { _notifSyncing = false; }
}

async function notifEnable() {
  if (S.isDemo) { toast('Pas de notifications en mode démo'); return; }
  const sup = notifSupport();
  if (sup !== 'ok') { notifRender(); return; }
  try {
    const perm = await Notification.requestPermission();   // après un appui : obligatoire sur iPhone
    if (perm !== 'granted') { toast('Notifications refusées'); notifRender(); return; }
    const key = await notifCall<{ publicKey?: string }>('key');
    if (key.status === 501) { toast('Service de notifications pas encore installé'); return; }
    if (!key.data?.publicKey) { toast('Service de notifications injoignable'); return; }
    const reg = await navigator.serviceWorker.ready;
    let sub = await reg.pushManager.getSubscription();
    if (sub) await sub.unsubscribe().catch(() => {});   // clé du serveur peut-être changée : abonnement neuf
    sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: _notifB64ToBytes(key.data.publicKey) });
    const r = await notifCall<{ id?: string; token?: string; error?: string }>('subscribe', { subscription: sub.toJSON() });
    if (!r.data?.id || !r.data.token) { toast('Activation impossible : ' + (r.data?.error || r.status)); return; }
    notifSaveDevice({ id: r.data.id, token: r.data.token, endpoint: sub.endpoint, since: _notifToday() });
    await notifSync(true);
    toast('Notifications activées ✓');
  } catch (e) {
    toast('Activation impossible : ' + ((e as Error | null)?.message || 'erreur'));
  }
  notifRender();
}
async function notifDisable() {
  const dev = notifDevice();
  if (dev) await notifCall('unsubscribe', { id: dev.id, token: dev.token }).catch(() => null);
  try { const reg = await navigator.serviceWorker.ready; const sub = await reg.pushManager.getSubscription(); if (sub) await sub.unsubscribe(); } catch (e) {}
  notifSaveDevice(null);
  toast('Notifications désactivées');
  notifRender();
}
async function notifTest() {
  const dev = notifDevice();
  if (!dev) return;
  const T = NOTIF_TEXTS[_notifLang()];
  try {
    const r = await notifCall<{ error?: string }>('test', { id: dev.id, token: dev.token, title: T.testTitle, body: T.testBody });
    if (r.status === 404 || r.status === 410) { notifSaveDevice({ ...dev, error: 'unknown' }); notifRender(); toast('Abonnement expiré : réactivez les notifications'); return; }
    toast(r.status === 200 ? 'Notification de test envoyée' : 'Envoi impossible : ' + (r.data?.error || r.status));
  } catch (e) { toast('Service de notifications injoignable'); }
}

// ── Section des Réglages ──
const NOTIF_TYPE_LABELS: Record<typeof NOTIF_TYPES[number], [string, string]> = {
  dca: ['Investissements programmés', 'Le jour de l\'échéance, puis chaque jour tant qu\'elle n\'est pas confirmée'],
  loan: ['Échéances de crédit', 'Nom du bien et du prêt, date'],
  alert: ['Alertes de cours', 'Titre, cours atteint et seuil'],
  order: ['Ordres limite', 'Titre, limite et cours, sans la quantité'],
  backup: ['Rappel de sauvegarde', 'Tous les 10 jours sans sauvegarde'],
  tax: ['Anniversaires des enveloppes', 'PEA 5 ans, assurance-vie 8 ans'],
  p3a: ['Pilier 3a', 'Le 1er du mois : reste à verser de l\'année ; rappel le 20 décembre'],
};
const _notifBell = '<svg viewBox="0 0 24 24" fill="#F59E0B"><path d="M12 22c1.1 0 2-.9 2-2h-4a2 2 0 0 0 2 2zm6-6v-5c0-3.07-1.64-5.64-4.5-6.32V4a1.5 1.5 0 0 0-3 0v.68C7.63 5.36 6 7.92 6 11v5l-2 2v1h16v-1l-2-2z"/></svg>';
const _notifTog = (on: boolean, id: string) => `<div class="toggle ${on ? 'on' : ''}" ${id}><div class="toggle-thumb"></div></div>`;

function notifStatusText(dev: NotifDevice | null) {
  if (S.isDemo) return 'Indisponible en mode démo';
  const sup = notifSupport();
  if (sup === 'ios-install') return 'Sur iPhone : ajoutez l\'appli à l\'écran d\'accueil depuis Safari (Partager › Sur l\'écran d\'accueil), puis ouvrez-la depuis son icône';
  if (sup === 'unsupported') return 'Ce navigateur ne gère pas les notifications';
  if (sup === 'denied') return 'Refusées dans le navigateur : autorisez-les dans les réglages du site, puis réactivez';
  if (dev?.error === 'unknown') return 'Abonnement expiré : réactivez les notifications';
  if (dev) return dev.error ? 'Actives · dernier envoi des rappels en échec (' + dev.error + ')' : 'Actives sur cet appareil';
  return 'Rappels et alertes, même appli fermée';
}
function notifSectionHTML() {
  const dev = notifDevice(), on = !!dev && dev.error !== 'unknown', p = notifPrefs();
  const can = !S.isDemo && notifSupport() === 'ok';
  let h = `<div class="s-section">Notifications</div>
  <div class="s-group">
    <div class="s-item tap" id="js-notif-tog">
      <div class="s-ico" style="background:rgba(245,158,11,.12)">${_notifBell}</div>
      <div class="flex1 col gap4"><div class="s-name">Notifications sur cet appareil</div><div class="s-sub" id="js-notif-status">${esc(notifStatusText(dev))}</div></div>
      ${can || on ? _notifTog(on, 'id="js-notif-inner"') : ''}
    </div>`;
  if (on) {
    h += NOTIF_TYPES.map(k => `<div class="s-item tap" data-notif-type="${k}">
      <div class="flex1 col gap4"><div class="s-name">${NOTIF_TYPE_LABELS[k][0]}</div><div class="s-sub">${NOTIF_TYPE_LABELS[k][1]}</div></div>
      ${_notifTog(p[k], '')}</div>`).join('');
    const hours = [];
    for (let x = NOTIF_HOURS.min; x <= NOTIF_HOURS.max; x++) hours.push(`<option value="${x}"${x === p.hour ? ' selected' : ''}>${x} h</option>`);
    h += `<div class="s-item">
      <div class="flex1 col gap4"><div class="s-name">Heure des rappels</div><div class="s-sub">Rappels datés : investissements, crédits, sauvegarde, enveloppes, 3a</div></div>
      <select class="form-input" id="js-notif-hour" style="width:auto;min-width:86px">${hours.join('')}</select></div>
    <div class="s-item tap" id="js-notif-eve">
      <div class="flex1 col gap4"><div class="s-name">Prévenir la veille</div><div class="s-sub">Investissements programmés et échéances de crédit</div></div>
      ${_notifTog(p.eve, '')}</div>
    <div class="s-item tap" id="js-notif-test">
      <div class="flex1 col gap4"><div class="s-name">Envoyer une notification de test</div><div class="s-sub">Vérifie toute la chaîne, du serveur au téléphone</div></div></div>`;
  }
  h += `</div><div class="s-sub" style="margin:8px 24px 0">Pour vous prévenir appli fermée, le serveur de l'appli reçoit les noms de vos investissements programmés, de vos biens et de vos crédits, les dates, les titres suivis et leurs seuils, et le reste à verser sur votre 3a. Aucun autre montant, aucune quantité, aucun nom de compte.</div>`;
  return h;
}
function notifRender() {
  const box = document.getElementById('js-notif-box');
  if (!box) return;
  box.innerHTML = notifSectionHTML();
  notifBind(box);
}
function notifBind(box: HTMLElement) {
  box.querySelector('#js-notif-tog')?.addEventListener('click', () => {
    const dev = notifDevice();
    if (dev && dev.error !== 'unknown') notifDisable(); else notifEnable();
  });
  const change = (mut: (p: NotifPrefs) => void) => { const p = notifPrefs(); mut(p); notifSavePrefs(p); notifRender(); notifSync(true); };
  box.querySelectorAll<HTMLElement>('[data-notif-type]').forEach(r => r.addEventListener('click', () => {
    const k = r.dataset.notifType as typeof NOTIF_TYPES[number];
    change(p => { p[k] = !p[k]; });
  }));
  box.querySelector<HTMLSelectElement>('#js-notif-hour')?.addEventListener('change', e => change(p => { p.hour = +(e.target as HTMLSelectElement).value; }));
  box.querySelector('#js-notif-eve')?.addEventListener('click', () => change(p => { p.eve = !p.eve; }));
  box.querySelector('#js-notif-test')?.addEventListener('click', () => notifTest());
}
{
  const _bindSettings = SCREEN_BIND.settings;
  SCREEN_BIND.settings = function (el: HTMLElement, id: string) {
    if (_bindSettings) _bindSettings.call(this, el, id);
    if (el.querySelector('#js-notif-box')) return;
    const anchor = Array.from(el.querySelectorAll<HTMLElement>('.s-section')).find(s => /Données|Data/.test(s.textContent || ''));
    const box = document.createElement('div');
    box.id = 'js-notif-box';
    if (anchor) anchor.parentNode!.insertBefore(box, anchor); else el.appendChild(box);
    notifRender();
  };
}

// ── Ouverture depuis une notification : ?go=écran[&acc=compte] au démarrage, ou message du service worker ──
function notifOpen(target: string | null, acc?: string | null) {
  if (!target || !/^[a-z0-9]{1,20}$/.test(target)) return;
  try { homeOpen(target, acc || undefined); } catch (e) { console.warn('[notif] ouverture', e); }
}
if (typeof window !== 'undefined' && typeof window.addEventListener === 'function' && typeof location !== 'undefined') {
  window.addEventListener('load', () => setTimeout(() => {
    const q = new URLSearchParams(location.search), target = q.get('go');
    if (target) {
      notifOpen(target, q.get('acc'));
      try { history.replaceState(null, '', location.pathname); } catch (e) {}   // un rechargement ne rouvre pas l'écran
    }
    notifSync();
  }, 1500));
  if ('serviceWorker' in navigator) navigator.serviceWorker.addEventListener('message', e => {
    const d = e.data as { type?: string; go?: string; acc?: string } | null;
    if (d && d.type === 'notif-open') notifOpen(d.go || null, d.acc);
  });
  // Arrière-plan : les modifications de la session partent avant la fermeture
  document.addEventListener('visibilitychange', () => { if (document.hidden) notifSync(false, true); });
}
