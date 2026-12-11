// KrediTrack Admin : le site de gestion. Parle directement à la base (Supabase) ; chaque droit est contrôlé par la base elle-même.
import { BACKEND } from './config.js';

const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmt = (n) => new Intl.NumberFormat('fr-FR').format(Math.round(Number(n) || 0)) + ' GNF';
const when = (d) => d ? new Date(d).toLocaleString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '—';
const day = (d) => d ? new Date(d).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' }) : '—';
const ago = (d) => {
  if (!d) return 'jamais';
  const m = Math.round((Date.now() - new Date(d)) / 60000);
  return m < 2 ? 'à l’instant' : m < 60 ? `il y a ${m} min` : m < 1440 ? `il y a ${Math.round(m / 60)} h` : `il y a ${Math.round(m / 1440)} j`;
};
const countryName = (c) => { try { return new Intl.DisplayNames(['fr'], { type: 'region' }).of(c); } catch (e) { return c; } };

/* ---------- connexion ---------- */
let sess = null;
try { sess = JSON.parse(sessionStorage.getItem('kt-admin') || 'null'); } catch (e) { sess = null; }
let me = null;

async function http(path, { method = 'POST', body, token } = {}) {
  let res;
  try {
    res = await fetch(BACKEND.url.replace(/\/$/, '') + path, {
      method, headers: { 'Content-Type': 'application/json', apikey: BACKEND.key, Authorization: 'Bearer ' + (token || BACKEND.key) },
      body: body === undefined ? undefined : JSON.stringify(body)
    });
  } catch (e) { throw new Error('Pas de connexion internet.'); }
  const txt = await res.text(); let j = null;
  try { j = txt ? JSON.parse(txt) : null; } catch (e) { j = null; }
  if (!res.ok) { const e = new Error((j && (j.message || j.error_description || j.msg)) || 'Erreur ' + res.status); e.status = res.status; throw e; }
  return j;
}
function keep(j) { sess = { uid: (j.user && j.user.id) || (sess && sess.uid), access: j.access_token, refresh: j.refresh_token, exp: Date.now() + (j.expires_in || 3600) * 1000 - 60000 }; sessionStorage.setItem('kt-admin', JSON.stringify(sess)); }
async function token() {
  if (!sess) throw new Error('Non connecté');
  if (sess.exp > Date.now()) return sess.access;
  keep(await http('/auth/v1/token?grant_type=refresh_token', { body: { refresh_token: sess.refresh } }));
  return sess.access;
}
async function call(path, opts = {}) {
  try { return await http(path, { ...opts, token: await token() }); }
  catch (e) { if (e.status === 401) { logout(); } throw e; }
}
const rpc = (n, a) => call('/rest/v1/rpc/' + n, { body: a || {} });
const sel = (t, qs = '') => call('/rest/v1/' + t + '?select=*' + qs, { method: 'GET' });
function logout() { sess = null; me = null; sessionStorage.removeItem('kt-admin'); render(); }
$('#logout').onclick = logout;

/* ---------- petits outils d'interface ---------- */
function toast(t) { const e = document.createElement('div'); e.className = 'toast'; e.textContent = t; document.body.append(e); setTimeout(() => e.remove(), 2600); }
function sheet(html) { $('#layer').innerHTML = '<div class="sheet-bg"><div class="sheet">' + html + '</div></div>'; $('#layer').firstChild.onclick = (e) => { if (e.target === $('#layer').firstChild) closeSheet(); }; }
function closeSheet() { $('#layer').innerHTML = ''; }
async function act(fn, ok) { try { await fn(); if (ok) toast(ok); return true; } catch (e) { toast(e.message === 'interdit' ? 'Tu n’as pas le droit de faire ça.' : e.message); return false; } }
function confirmBtn(b, label, fn) { // deux appuis : le premier demande confirmation
  const old = b.textContent; let armed = false, t;
  b.onclick = () => { if (!armed) { armed = true; b.textContent = label; t = setTimeout(() => { armed = false; b.textContent = old; }, 4000); } else { clearTimeout(t); fn(); } };
}
const pill = (t, c) => `<span class="pill ${c}">${esc(t)}</span>`;
const kpi = (l, v, s) => `<div class="card kpi"><span>${l}</span><b>${v}</b>${s ? `<small>${s}</small>` : ''}</div>`;
const row = (l, r, extra = '') => `<div class="row"><div class="l">${l}</div>${r || ''}${extra}</div>`;

/* ---------- pages ---------- */
const PAGES = [
  ['tableau', 'Tableau de bord', ['proprietaire', 'support', 'comptable']],
  ['marchands', 'Commerçants', ['proprietaire', 'support']],
  ['abonnements', 'Abonnements', ['proprietaire']],
  ['paiements', 'Paiements', ['proprietaire', 'comptable']],
  ['recuperations', 'Récupérations', ['proprietaire', 'support']],
  ['assistance', 'Assistance', ['proprietaire', 'support']],
  ['annonces', 'Annonces', ['proprietaire']],
  ['parrainage', 'Parrainage', ['proprietaire']],
  ['versions', 'Versions', ['proprietaire', 'support']],
  ['pannes', 'Pannes', ['proprietaire', 'support']],
  ['suppressions', 'Suppressions', ['proprietaire', 'support']],
  ['journal', 'Journal', ['proprietaire']],
  ['reglages', 'Réglages', ['proprietaire']],
  ['equipe', 'Équipe', ['proprietaire']]
];
let badges = {};
const V = {};
let settingsCache = null;
async function settings(force) {
  if (!settingsCache || force) { const rows = await sel('settings'); settingsCache = {}; rows.forEach((r) => { settingsCache[r.key] = r.value; }); }
  return settingsCache;
}
const saveSetting = async (k, v) => { await rpc('admin_set_setting', { p_key: k, p_value: v }); await settings(true); };

V.tableau = async () => {
  const d = await rpc('admin_dashboard');
  const mx = Math.max(1, ...d.mois.map((m) => m.n));
  const a = d.a_traiter;
  badges = { paiements: a.paiements, recuperations: a.recuperations, assistance: a.messages, suppressions: a.suppressions };
  return `<h1>Tableau de bord</h1><p class="sub">Vue d’ensemble de KrediTrack.</p>
  <div class="grid">${kpi('Commerçants inscrits', d.inscrits, `+${d.semaine} cette semaine`)}${kpi('Actifs (7 jours)', d.actifs7)}${kpi('Abonnés payants', d.abonnes)}${kpi('Revenus du mois', fmt(d.revenus_mois))}</div>
  <div class="stack">
   <div class="card"><h3>Inscriptions par mois</h3><div class="bars">${d.mois.map((m) => `<div>${m.n}<i style="height:${m.n / mx * 100}%"></i>${m.mois.slice(5)}/${m.mois.slice(2, 4)}</div>`).join('')}</div></div>
   <div class="card"><h3>Par pays</h3>${d.pays.map((p) => row(`<b>${esc(countryName(p.pays))}</b>`, pill(p.n + ' commerçant(s)', 'mut'))).join('') || '<p class="note">Aucun commerçant pour l’instant.</p>'}</div>
   <div class="card"><h3>À traiter</h3>
    ${row(`<b>${a.paiements} paiement(s) à confirmer</b>`, '<a href="#paiements"><button class="sm">Ouvrir</button></a>')}
    ${row(`<b>${a.recuperations} récupération(s) de compte</b>`, '<a href="#recuperations"><button class="sm">Ouvrir</button></a>')}
    ${row(`<b>${a.messages} message(s) non lu(s)</b>`, '<a href="#assistance"><button class="sm">Ouvrir</button></a>')}
    ${row(`<b>${a.suppressions} suppression(s) demandée(s)</b>`, '<a href="#suppressions"><button class="sm">Ouvrir</button></a>')}
   </div></div>`;
};

let mq = '', mf = 'tous';
V.marchands = async () => {
  const list = await rpc('admin_merchants', { p_search: mq, p_profil: mf });
  const pc = { 'Utilisateur régulier': 'ok', 'Actif': 'warn', 'Essai seulement': 'mut' };
  window.__merchants = list;
  return `<h1>Commerçants</h1><p class="sub">Repère les vrais utilisateurs. Tu vois leur activité, jamais le contenu de leur cahier.</p>
  <div class="flex" style="margin-bottom:10px">${['tous', 'Utilisateur régulier', 'Actif', 'Essai seulement'].map((f) => `<button class="sm ${mf === f ? '' : 'ghost'}" data-f="${f}">${f === 'tous' ? 'Tous' : f}</button>`).join('')}</div>
  <input id="q" placeholder="Chercher par nom, numéro, ville…" value="${esc(mq)}">
  <div class="card stack" style="margin-top:10px">${list.map((m) => `<div class="row" data-m="${m.id}" style="cursor:pointer">
    <div class="l"><b>${esc(m.nom)}</b><span>${m.nb_clients} clients · ${m.nb_dettes} dettes · vu ${ago(m.last_seen)}</span></div>
    ${m.status !== 'actif' ? pill(m.status, 'bad') : ''} ${pill(m.profil, pc[m.profil])}</div>`).join('') || '<p class="note">Aucun résultat.</p>'}</div>`;
};
V.marchands.bind = (M, rerender) => {
  M.querySelectorAll('[data-f]').forEach((b) => b.onclick = () => { mf = b.dataset.f; rerender(); });
  const i = $('#q'); let t;
  i.oninput = () => { clearTimeout(t); t = setTimeout(async () => { mq = i.value; const pos = i.selectionStart; await rerender(); const n = $('#q'); n.focus(); n.setSelectionRange(pos, pos); }, 350); };
  M.querySelectorAll('[data-m]').forEach((r) => r.onclick = () => openMerchant(window.__merchants.find((x) => x.id === r.dataset.m), rerender));
};
function openMerchant(m, rerender) {
  sheet(`<h2 style="margin:0 0 4px">${esc(m.nom)}</h2><p class="sub">${esc(m.boutique || 'Pas de nom de commerce')}</p>
  ${row('<span>Téléphone</span><b>' + esc(m.tel) + '</b>')}${row('<span>Lieu</span><b>' + esc(countryName(m.pays)) + ' · ' + esc(m.ville) + '</b>')}
  ${row('<span>Inscrit le</span><b>' + day(m.created_at) + '</b>')}
  ${row('<span>Profil d’usage</span><b>' + esc(m.profil) + '</b>')}
  ${row('<span>Utilisation (sans les noms ni les montants)</span><b>' + m.nb_clients + ' clients · ' + m.nb_dettes + ' dettes · ' + m.nb_paiements + ' paiements</b>')}
  ${row('<span>Jours d’utilisation sur 30 jours</span><b>' + m.jours_actifs + ' jours · dernière visite : ' + ago(m.last_seen) + '</b>')}
  ${row('<span>Application</span><b>version ' + esc(m.app_version || 'inconnue') + '</b>')}
  ${row('<span>Abonnement</span><b>' + esc({ libre: 'Gratuit', essai: 'Essai gratuit', actif: 'Actif', lecture_seule: 'Expiré (lecture seule)' }[m.etat_abo] || m.etat_abo) + (m.sub_until ? ' · jusqu’au ' + day(m.sub_until) : '') + '</b>')}
  ${row('<span>Code de parrainage</span><b>' + esc(m.ref_code || '') + '</b>')}
  <div class="flex" style="margin-top:14px">
   <select id="gm"><option value="1">1 mois</option><option value="3">3 mois</option><option value="6">6 mois</option><option value="12">12 mois</option></select>
   <button id="grant">Offrir</button>
   <button id="susp" class="${m.status === 'suspendu' ? 'ghost' : 'danger'}">${m.status === 'suspendu' ? 'Réactiver le compte' : 'Suspendre le compte'}</button>
   <button id="del" class="danger">Supprimer le compte</button>
  </div><button class="ghost" style="margin-top:10px;width:100%" id="close">Fermer</button>`);
  $('#close').onclick = closeSheet;
  $('#grant').onclick = async () => { if (await act(() => rpc('admin_grant', { p_merchant: m.id, p_mois: +$('#gm').value }), 'Abonnement prolongé')) { closeSheet(); rerender(); } };
  $('#susp').onclick = async () => { if (await act(() => rpc('admin_set_status', { p_merchant: m.id, p_status: m.status === 'suspendu' ? 'actif' : 'suspendu' }), 'Fait')) { closeSheet(); rerender(); } };
  confirmBtn($('#del'), 'Confirmer : tout effacer', async () => { if (await act(() => rpc('admin_delete_merchant', { p_merchant: m.id }), 'Compte supprimé')) { closeSheet(); rerender(); } });
}

V.abonnements = async () => {
  const p = (await settings()).plan || {};
  const o = (v, t, d) => `<label class="opt ${p.mode === v ? 'on' : ''}"><input type="radio" name="mode" value="${v}" ${p.mode === v ? 'checked' : ''}><div><b>${t}</b><span>${d}</span></div></label>`;
  const prev = { gratuit: 'Tout est gratuit, sans limite. Aucun message d’abonnement n’est montré.', limite: `Gratuit jusqu’à ${p.limite} clients. Au-delà, le commerçant ne peut plus ajouter de client sans abonnement.`, essai: `${p.essai_mois} mois gratuits à partir de l’inscription, puis lecture seule sans abonnement.`, payant: 'Abonnement obligatoire dès l’inscription, sinon lecture seule.' }[p.mode];
  return `<h1>Abonnements</h1><p class="sub">Choisis comment l’application est facturée. Le changement s’applique aux téléphones dès qu’ils ont internet.</p>
  <div class="card"><h3>Mode actuel</h3>
  ${o('gratuit', 'Tout gratuit', 'L’abonnement est désactivé (mode du lancement).')}${o('limite', 'Limite de clients', 'Gratuit jusqu’à un nombre de clients, payant au-delà.')}${o('essai', 'Essai gratuit', 'Gratuit pendant quelques mois après l’inscription, puis payant.')}${o('payant', 'Payant dès le départ', 'Abonnement demandé dès l’inscription.')}
  <label>Nombre de clients gratuits (mode « limite »)</label><input id="lim" type="number" min="1" value="${p.limite}">
  <label>Durée de l’essai en mois (mode « essai »)</label><input id="ess" type="number" min="1" value="${p.essai_mois}">
  <label>Prix de l’abonnement (GNF)</label><input id="prix" type="number" min="0" value="${p.prix}">
  <label>Mois obtenus par paiement</label><input id="dur" type="number" min="1" value="${p.duree_mois}">
  <div class="preview"><b>Ce que voit le commerçant :</b><br>${esc(prev)}</div>
  <div class="preview"><b>Quand l’abonnement expire :</b> lecture seule. Il garde son cahier et peut le sauvegarder, mais ne peut plus ajouter de client, de dette ni de paiement. Sans internet, il a ${(settingsCache.app || {}).grace_jours || 30} jours de grâce.</div>
  <button id="save" style="margin-top:14px;width:100%">Enregistrer</button></div>`;
};
V.abonnements.bind = (M, rerender) => {
  let mode = (settingsCache.plan || {}).mode;
  M.querySelectorAll('input[name=mode]').forEach((r) => r.onchange = () => { mode = r.value; M.querySelectorAll('.opt').forEach((o) => o.classList.toggle('on', o.querySelector('input').checked)); });
  $('#save').onclick = async () => { if (await act(() => saveSetting('plan', { mode, limite: +$('#lim').value || 30, essai_mois: +$('#ess').value || 6, prix: +$('#prix').value || 0, duree_mois: +$('#dur').value || 1 }), 'Mode enregistré')) rerender(); };
};

V.paiements = async () => {
  const list = await sel('payments', '&order=created_at.desc&limit=100');
  return `<h1>Paiements</h1><p class="sub">Le commerçant paie par mobile money puis déclare sa référence dans l’application. Tu vérifies, tu confirmes, et son abonnement s’active.</p>
  <div class="card">${list.map((p) => row(`<b>${esc(p.merchant_nom)}</b><span>${esc(p.operateur)} · ${esc(p.ref)} · ${fmt(p.montant)} · ${ago(p.created_at)}</span>`,
    p.etat === 'attente' ? `<span class="flex" style="flex:none"><button class="sm" data-ok="${p.id}">Confirmer</button><button class="sm danger" data-no="${p.id}">Refuser</button></span>` : pill(p.etat === 'confirme' ? 'Confirmé' : 'Refusé', p.etat === 'confirme' ? 'ok' : 'bad'))).join('') || '<p class="note">Aucun paiement pour l’instant.</p>'}</div>`;
};
V.paiements.bind = (M, rerender) => {
  M.querySelectorAll('[data-ok]').forEach((b) => b.onclick = async () => { if (await act(() => rpc('admin_confirm_payment', { p_id: b.dataset.ok }), 'Paiement confirmé, abonnement activé')) rerender(); });
  M.querySelectorAll('[data-no]').forEach((b) => b.onclick = async () => { if (await act(() => rpc('admin_refuse_payment', { p_id: b.dataset.no }), 'Paiement refusé')) rerender(); });
};

V.recuperations = async () => {
  const list = await sel('recoveries', '&order=created_at.desc&limit=50');
  const pend = list.filter((r) => r.etat === 'attente');
  const matches = await Promise.all(pend.map((r) => rpc('admin_recovery_match', { p_id: r.id })));
  window.__matches = {}; pend.forEach((r, i) => { window.__matches[r.id] = matches[i]; });
  const card = (r) => {
    const ms = window.__matches[r.id] || [];
    return `<div class="card" style="margin-top:10px"><div class="row" style="border:0;padding-top:0"><div class="l"><b>${esc(r.nom)}</b><span>${when(r.created_at)}</span></div>${pill('À vérifier', 'warn')}</div>
    ${row('<span>Informations envoyées</span><b>' + esc(r.tel) + '</b><span>' + esc(countryName(r.pays)) + ' · ' + esc(r.ville) + '</span>')}
    <div class="row" style="display:block"><span class="note">Recherche automatique</span>${ms.length ? ms.map((m, i) => `<label class="opt ${i === 0 ? 'on' : ''}" style="margin-top:6px"><input type="radio" name="c${r.id}" value="${m.id}" ${i === 0 ? 'checked' : ''}><div><b>${m.type === 'trouve' ? '✔ Compte trouvé' : '≈ Compte proche'} : ${esc(m.nom)}</b><span>${esc(m.tel)} · ${esc(m.ville)} · inscrit le ${day(m.inscrit)} · ${m.nb_clients} clients${m.boutique ? ' · ' + esc(m.boutique) : ''}</span></div></label>`).join('') : '<b>✘ Aucun compte ne correspond</b>'}</div>
    <label class="sel"><input type="checkbox" id="rv${r.id}" checked><span class="note">Retirer l’accès de l’ancien téléphone (conseillé s’il est perdu ou volé)</span></label>
    <div class="flex" style="margin-top:10px"><button class="ghost" data-call="${esc(r.tel)}">Copier le numéro à appeler</button><button data-ap="${r.id}" ${ms.length ? '' : 'disabled style="opacity:.5"'}>Approuver</button><button class="danger" data-re="${r.id}">Refuser</button></div></div>`;
  };
  return `<h1>Récupérations de compte</h1><p class="sub">Le commerçant a rempli ses informations. Le serveur cherche un compte correspondant ; appelle le numéro pour confirmer avant d’approuver.</p>
  ${pend.map(card).join('') || '<div class="card"><p class="note">Aucune demande en attente.</p></div>'}
  ${list.filter((r) => r.etat !== 'attente').length ? `<div class="card" style="margin-top:10px"><h3>Déjà traitées</h3>${list.filter((r) => r.etat !== 'attente').slice(0, 10).map((r) => row(`<b>${esc(r.nom)}</b><span>${when(r.decided_at)}</span>`, pill(r.etat === 'ok' ? 'Approuvée' : 'Refusée', r.etat === 'ok' ? 'ok' : 'bad'))).join('')}</div>` : ''}`;
};
V.recuperations.bind = (M, rerender) => {
  M.querySelectorAll('[data-call]').forEach((b) => b.onclick = () => { navigator.clipboard?.writeText(b.dataset.call).then(() => toast('Numéro copié : ' + b.dataset.call), () => toast(b.dataset.call)); });
  M.querySelectorAll('[data-ap]').forEach((b) => b.onclick = async () => {
    const id = b.dataset.ap, ch = M.querySelector(`input[name="c${id}"]:checked`);
    if (!ch) return;
    if (await act(() => rpc('admin_approve_recovery', { p_id: id, p_merchant: ch.value, p_revoke_old: $('#rv' + id).checked }), 'Approuvée : le cahier se remet sur son nouveau téléphone')) rerender();
  });
  M.querySelectorAll('[data-re]').forEach((b) => b.onclick = async () => { if (await act(() => rpc('admin_refuse_recovery', { p_id: b.dataset.re }), 'Demande refusée')) rerender(); });
};

let openTicket = null;
V.assistance = async () => {
  const [tk, ms] = await Promise.all([sel('tickets', '&order=created_at.desc&limit=100'), sel('ticket_msgs', '&order=created_at.asc&limit=1000')]);
  const mer = await rpc('admin_merchants', { p_search: '', p_profil: 'tous' });
  const nameOf = (id) => (mer.find((m) => m.id === id) || {}).nom || 'Commerçant';
  if (openTicket) {
    const t = tk.find((x) => x.id === openTicket);
    if (t) {
      if (!t.lu) rpc('admin_mark_ticket_read', { p_ticket: t.id }).catch(() => {});
      return `<h1>${esc(t.sujet)}</h1><p class="sub">${esc(nameOf(t.merchant_id))}</p><div class="card">${ms.filter((m) => m.ticket_id === t.id).map((m) => `<div class="bubble ${m.de === 'a' ? 'me' : ''}">${esc(m.texte)}</div>`).join('')}
      <label>Ta réponse</label><textarea id="rep" rows="3"></textarea><div class="flex" style="margin-top:10px"><button id="send">Envoyer</button><button class="ghost" id="back">Retour</button></div></div>`;
    }
  }
  return `<h1>Assistance</h1><p class="sub">Les questions envoyées depuis la page Aide de l’application.</p><div class="card">${tk.map((t) => row(`<b>${esc(t.sujet)}</b><span>${esc(nameOf(t.merchant_id))} · ${ago(t.created_at)}</span>`, t.lu ? '' : pill('Nouveau', 'warn'), '').replace('class="row"', `class="row" data-t="${t.id}" style="cursor:pointer"`)).join('') || '<p class="note">Aucun message.</p>'}</div>`;
};
V.assistance.bind = (M, rerender) => {
  M.querySelectorAll('[data-t]').forEach((r) => r.onclick = () => { openTicket = r.dataset.t; rerender(); });
  if ($('#back')) $('#back').onclick = () => { openTicket = null; rerender(); };
  if ($('#send')) $('#send').onclick = async () => { const v = $('#rep').value.trim(); if (!v) return toast('Écris une réponse'); if (await act(() => rpc('admin_reply_ticket', { p_ticket: openTicket, p_texte: v }), 'Réponse envoyée')) rerender(); };
};

V.annonces = async () => {
  const list = await sel('annonces', '&order=created_at.desc&limit=30');
  const cibles = [['tous', 'Tous les commerçants'], ['GN', 'Guinée'], ['ML', 'Mali'], ['SN', 'Sénégal'], ['CI', 'Côte d’Ivoire'], ['SL', 'Sierra Leone'], ['LR', 'Liberia'], ['MR', 'Mauritanie']];
  return `<h1>Annonces</h1><p class="sub">Un message affiché dans l’application de tes commerçants (à l’accueil, jusqu’à ce qu’ils le ferment).</p>
  <div class="card"><label>Titre</label><input id="at" maxlength="120"><label>Message</label><textarea id="am" rows="3" maxlength="1000"></textarea>
  <label>Pour qui ?</label><select id="ap">${cibles.map((c) => `<option value="${c[0]}">${c[1]}</option>`).join('')}</select>
  <button id="asend" style="margin-top:12px;width:100%">Envoyer l’annonce</button></div>
  <div class="card" style="margin-top:10px"><h3>Déjà envoyées</h3>${list.map((a) => row(`<b>${esc(a.titre)}</b><span>${when(a.created_at)} · ${esc(a.cible === 'tous' ? 'Tous' : countryName(a.cible))}</span>`)).join('') || '<p class="note">Aucune annonce.</p>'}</div>`;
};
V.annonces.bind = (M, rerender) => { $('#asend').onclick = async () => { if (await act(() => rpc('admin_send_annonce', { p_titre: $('#at').value, p_message: $('#am').value, p_cible: $('#ap').value }), 'Annonce envoyée')) rerender(); }; };

V.parrainage = async () => {
  const p = (await settings()).parrainage || {};
  const top = await rpc('admin_merchants', { p_search: '', p_profil: 'tous' });
  return `<h1>Parrainage</h1><p class="sub">Un commerçant qui invite d’autres commerçants gagne des mois gratuits, et son filleul aussi.</p>
  <div class="card"><label class="opt ${p.actif ? 'on' : ''}"><input type="checkbox" id="pa" ${p.actif ? 'checked' : ''}><div><b>Parrainage activé</b><span>Chaque commerçant a un code à partager. Le filleul l’écrit à l’inscription.</span></div></label>
  <label>Mois offerts au parrain et au filleul</label><input id="pm" type="number" min="1" value="${p.mois || 1}"><button id="psave" style="margin-top:12px;width:100%">Enregistrer</button></div>
  <div class="card" style="margin-top:10px"><h3>Commerçants inscrits</h3><p class="note">${top.length} au total. Le code de chacun est visible dans sa fiche.</p></div>`;
};
V.parrainage.bind = (M, rerender) => { $('#psave').onclick = async () => { if (await act(() => saveSetting('parrainage', { actif: $('#pa').checked, mois: +$('#pm').value || 1 }), 'Enregistré')) rerender(); }; };

V.versions = async () => {
  const [vs, s] = await Promise.all([rpc('admin_versions'), settings().catch(() => ({}))]);
  const total = vs.reduce((a, v) => a + v.n, 0) || 1;
  const min = (s.app || {}).version_min || '1.0.0';
  return `<h1>Versions de l’application</h1><p class="sub">Quelle version utilisent les commerçants, et mise à jour obligatoire.</p>
  <div class="card">${vs.map((v) => row(`<b>Version ${esc(v.version)}</b><span>${v.n} commerçant(s) · ${Math.round(v.n / total * 100)} %</span>`)).join('') || '<p class="note">Aucune donnée.</p>'}</div>
  ${me.role === 'proprietaire' ? `<div class="card" style="margin-top:10px"><label>Version minimale autorisée</label><input id="vm" value="${esc(min)}"><p class="note">Les téléphones plus anciens verront « Mets l’application à jour ». Leur cahier reste lisible hors ligne.</p><button id="vsave" style="margin-top:10px;width:100%">Enregistrer</button></div>` : ''}`;
};
V.versions.bind = (M, rerender) => { if ($('#vsave')) $('#vsave').onclick = async () => { const a = { ...((await settings()).app || {}), version_min: $('#vm').value.trim() || '1.0.0' }; if (await act(() => saveSetting('app', a), 'Enregistré')) rerender(); }; };

V.pannes = async () => {
  const list = window.__err = await rpc('admin_errors');
  return `<h1>Pannes et erreurs</h1><p class="sub">Les problèmes signalés automatiquement par les téléphones, sans aucune donnée de cahier.</p>
  <div class="card">${list.map((e, i) => row(`<b>${esc(e.message)}</b><span>${e.telephones} téléphone(s) · version ${esc(e.version || '?')} · ${ago(e.dernier)}</span>`, e.resolu ? pill('Résolu', 'ok') : `<button class="sm" data-fix="${i}">Marquer résolu</button>`)).join('') || '<p class="note">Aucune erreur signalée.</p>'}</div>`;
};
V.pannes.bind = (M, rerender) => { M.querySelectorAll('[data-fix]').forEach((b) => b.onclick = async () => { const e = window.__err[b.dataset.fix]; if (await act(() => rpc('admin_resolve_error', { p_message: e.message, p_version: e.version }), 'Marquée résolue')) rerender(); }); };

V.suppressions = async () => {
  const list = await sel('merchants', '&status=eq.suppression&order=delete_requested_at.asc');
  return `<h1>Suppressions de compte</h1><p class="sub">Un commerçant peut demander la suppression de son compte depuis l’application (obligatoire pour Apple et Google). Ses données en ligne sont effacées automatiquement après 30 jours.</p>
  <div class="card">${list.map((m) => row(`<b>${esc(m.nom)}</b><span>${esc(m.tel)} · demandé ${ago(m.delete_requested_at)}</span>`, `<span class="flex" style="flex:none"><button class="sm danger" data-del="${m.id}">Supprimer maintenant</button><button class="sm ghost" data-back="${m.id}">Réactiver</button></span>`)).join('') || '<p class="note">Aucune demande.</p>'}</div>`;
};
V.suppressions.bind = (M, rerender) => {
  M.querySelectorAll('[data-del]').forEach((b) => confirmBtn(b, 'Confirmer', async () => { if (await act(() => rpc('admin_delete_merchant', { p_merchant: b.dataset.del }), 'Compte supprimé')) rerender(); }));
  M.querySelectorAll('[data-back]').forEach((b) => b.onclick = async () => { if (await act(() => rpc('admin_set_status', { p_merchant: b.dataset.back, p_status: 'actif' }), 'Compte réactivé')) rerender(); });
};

V.journal = async () => {
  const list = await sel('audit', '&order=id.desc&limit=200');
  return `<h1>Journal d’activité</h1><p class="sub">Tout ce qui est fait dans l’admin : qui, quoi, quand. Impossible à modifier ou à effacer.</p>
  <div class="card">${list.map((j) => row(`<b>${esc(j.action)}</b><span>${esc(j.qui)} · ${when(j.created_at)}</span>`)).join('') || '<p class="note">Rien pour l’instant.</p>'}</div>`;
};

V.reglages = async () => {
  const s = await settings(); const su = s.support || {}, ap = s.app || {}, us = s.usage || {};
  const f = (id, l, v, t = 'text') => `<label>${l}</label><input id="${id}" type="${t}" value="${esc(v)}">`;
  return `<h1>Réglages</h1><p class="sub">Lus par l’application à distance : pas besoin de la republier.</p>
  <div class="card"><h3>Assistance (page Aide)</h3>${f('s1', 'Nom de l’entreprise', su.entreprise)}${f('s2', 'E-mail', su.email)}${f('s3', 'WhatsApp (avec l’indicatif, ex. 224620123456)', su.whatsapp)}${f('s4', 'Pays', su.pays)}<button id="ssave" style="margin-top:12px;width:100%">Enregistrer</button></div>
  <div class="card" style="margin-top:10px"><h3>Application</h3>${f('a1', 'Période de grâce hors ligne (jours)', ap.grace_jours || 30, 'number')}<button id="asave" style="margin-top:12px;width:100%">Enregistrer</button></div>
  <div class="card" style="margin-top:10px"><h3>Profils d’usage</h3><p class="note">« Régulier » : au moins X jours d’usage sur 30 et Y paiements enregistrés. « Actif » : au moins X jours et Y dettes.</p>
  ${f('u1', 'Régulier : jours d’usage', us.regulier_jours, 'number')}${f('u2', 'Régulier : paiements', us.regulier_paiements, 'number')}${f('u3', 'Actif : jours d’usage', us.actif_jours, 'number')}${f('u4', 'Actif : dettes', us.actif_dettes, 'number')}<button id="usave" style="margin-top:12px;width:100%">Enregistrer</button></div>`;
};
V.reglages.bind = (M, rerender) => {
  $('#ssave').onclick = () => act(() => saveSetting('support', { entreprise: $('#s1').value.trim(), email: $('#s2').value.trim(), whatsapp: $('#s3').value.replace(/\D/g, ''), pays: $('#s4').value.trim() }), 'Enregistré');
  $('#asave').onclick = async () => act(async () => saveSetting('app', { ...((await settings()).app || {}), grace_jours: +$('#a1').value || 30 }), 'Enregistré');
  $('#usave').onclick = () => act(() => saveSetting('usage', { regulier_jours: +$('#u1').value || 12, regulier_paiements: +$('#u2').value || 30, actif_jours: +$('#u3').value || 4, actif_dettes: +$('#u4').value || 5 }), 'Enregistré');
};

V.equipe = async () => {
  const team = await rpc('admin_team');
  const rl = { proprietaire: 'Propriétaire : tout', support: 'Support : commerçants, récupérations, assistance', comptable: 'Comptable : paiements' };
  return `<h1>Équipe</h1><p class="sub">Les personnes qui peuvent utiliser cet admin, avec des droits limités.</p>
  <div class="card">${team.map((m) => row(`<b>${esc(m.email || m.user_id)}</b><span>${esc(rl[m.role])}</span>`, m.user_id === me.user_id ? pill('Toi', 'mut') : `<button class="sm danger" data-rm="${m.user_id}">Retirer</button>`)).join('')}</div>
  <div class="card" style="margin-top:10px"><h3>Ajouter quelqu’un</h3><p class="note">La personne doit d’abord avoir un compte (e-mail et mot de passe) : dans Supabase, Authentication → Users → Add user. Écris ensuite son e-mail ici.</p>
  <label>E-mail</label><input id="te" type="email"><label>Rôle</label><select id="tr"><option value="support">Support</option><option value="comptable">Comptable</option><option value="proprietaire">Propriétaire</option></select>
  <button id="tadd" style="margin-top:12px;width:100%">Ajouter</button></div>`;
};
V.equipe.bind = (M, rerender) => {
  $('#tadd').onclick = async () => { if (await act(() => rpc('admin_set_role', { p_email: $('#te').value, p_role: $('#tr').value }), 'Ajouté')) rerender(); };
  M.querySelectorAll('[data-rm]').forEach((b) => confirmBtn(b, 'Confirmer', async () => { if (await act(() => rpc('admin_remove_member', { p_user: b.dataset.rm }), 'Retiré')) rerender(); }));
};

/* ---------- affichage ---------- */
function loginView() {
  $('#top').hidden = true;
  $('#main').innerHTML = `<form class="card login" id="lf"><h1>KrediTrack Admin</h1><p class="sub">Connecte-toi avec ton compte administrateur.</p>
  <label>E-mail</label><input id="le" type="email" autocomplete="username" required><label>Mot de passe</label><input id="lp" type="password" autocomplete="current-password" required>
  <p class="err" id="lerr"></p><button style="width:100%;margin-top:12px">Se connecter</button></form>`;
  $('#lf').onsubmit = async (ev) => {
    ev.preventDefault(); $('#lerr').textContent = '';
    try { keep(await http('/auth/v1/token?grant_type=password', { body: { email: $('#le').value.trim(), password: $('#lp').value } })); render(); }
    catch (e) { $('#lerr').textContent = /Invalid login/i.test(e.message) ? 'E-mail ou mot de passe incorrect.' : e.message; }
  };
}

let seq = 0;
async function render() {
  if (!BACKEND.url || !BACKEND.key) { $('#top').hidden = true; $('#main').innerHTML = '<div class="card login"><h1>À configurer</h1><p>Ouvre le fichier <b>admin/config.js</b> et colle l’adresse et la clé de ton projet Supabase.</p></div>'; return; }
  if (!sess) return loginView();
  const my = ++seq;
  try {
    if (!me) {
      const rows = await sel('admins', '&user_id=eq.' + sess.uid);
      me = rows[0];
      if (!me) { sessionStorage.removeItem('kt-admin'); sess = null; loginView(); $('#lerr').textContent = 'Ce compte n’a pas accès à l’admin.'; return; }
    }
  } catch (e) { return loginView(); }
  const allowed = PAGES.filter((p) => p[2].includes(me.role));
  let cur = (location.hash || '#tableau').slice(1);
  if (!allowed.find((p) => p[0] === cur)) cur = allowed[0][0];
  $('#top').hidden = false;
  const drawNav = () => { $('#nav').innerHTML = allowed.map(([id, l]) => `<a href="#${id}" ${id === cur ? 'aria-current="page"' : ''}>${l}${badges[id] ? `<b>${badges[id]}</b>` : ''}</a>`).join(''); };
  drawNav();
  const M = $('#main');
  const draw = async () => {
    try {
      const html = await V[cur]();
      if (my !== seq) return;
      M.innerHTML = html; drawNav();
      if (V[cur].bind) V[cur].bind(M, draw);
    } catch (e) { M.innerHTML = `<div class="card"><h1>Oups</h1><p>${esc(e.message === 'interdit' ? 'Tu n’as pas le droit de voir cette page.' : e.message)}</p></div>`; }
  };
  await draw();
  if (cur !== 'tableau' && !Object.keys(badges).length) { rpc('admin_dashboard').then((d) => { badges = { paiements: d.a_traiter.paiements, recuperations: d.a_traiter.recuperations, assistance: d.a_traiter.messages, suppressions: d.a_traiter.suppressions }; drawNav(); }).catch(() => {}); }
}
addEventListener('hashchange', () => { closeSheet(); render(); scrollTo(0, 0); });
render();
