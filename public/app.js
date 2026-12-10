'use strict';

const API = '/api';
const ROLE_LABELS = {
  chargeur: 'Chargeur (client)',
  transporteur: 'Transporteur',
  commissionnaire: 'Commissionnaire',
};

let state = { token: localStorage.getItem('mf_token') || null, user: null };
let view = 'annonces';

// ---------- API helper ----------

async function api(path, options = {}) {
  const headers = { 'Content-Type': 'application/json', ...(options.headers || {}) };
  if (state.token) headers.Authorization = `Bearer ${state.token}`;
  const res = await fetch(API + path, { ...options, headers });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Erreur ${res.status}`);
  return data;
}

// ---------- UI helpers ----------

function toast(msg, type = '') {
  const el = document.getElementById('toast');
  el.textContent = msg;
  el.className = 'toast ' + type;
  setTimeout(() => el.classList.add('hidden'), 3500);
}

function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function fmtPrice(n) {
  return n != null ? Number(n).toLocaleString('fr-FR', { style: 'currency', currency: 'EUR' }) : '—';
}

function badge(statut) {
  return `<span class="badge ${esc(statut)}">${esc(statut)}</span>`;
}

function setView(v) { view = v; showView(v); }

async function showView(v) {
  view = v;
  renderNav();
  const app = document.getElementById('app');
  try {
    if (v === 'annonces') return renderAnnonces(app);
    if (v === 'login') return renderAuth(app, 'login');
    if (v === 'register') return renderAuth(app, 'register');
    if (!state.user) return renderAuth(app, 'login');
    if (v === 'dashboard') return renderDashboard(app);
    if (v === 'mes-annonces') return renderMesAnnonces(app);
    if (v === 'mes-offres') return renderMesOffres(app);
    if (v === 'vehicules') return renderVehicules(app);
    if (v === 'annonce-nouvelle') return renderFormAnnonce(app);
    if (v === 'annonce-detail') return null;
  } catch (e) {
    app.innerHTML = `<div class="card"><p class="empty">${esc(e.message)}</p></div>`;
  }
}

// ---------- Navigation ----------

function renderNav() {
  const nav = document.getElementById('nav');
  const u = state.user;
  const links = [];
  links.push(['annonces', 'Annonces']);
  if (u) {
    links.push(['dashboard', 'Tableau de bord']);
    if (u.role === 'chargeur' || u.role === 'commissionnaire') {
      links.push(['mes-annonces', 'Mes annonces']);
      links.push(['annonce-nouvelle', '+ Publier une annonce']);
    }
    if (u.role === 'transporteur') {
      links.push(['mes-offres', 'Mes offres']);
      links.push(['vehicules', 'Mes véhicules']);
    }
  }
  nav.innerHTML = links
    .map(([v, label]) => `<a class="${view === v ? 'active' : ''}" onclick="setView('${v}')">${label}</a>`)
    .join('');

  const userbox = document.getElementById('userbox');
  if (u) {
    userbox.innerHTML = `
      <div class="who">${esc(u.nom)}<br><small><span class="badge role">${esc(ROLE_LABELS[u.role])}</span></small></div>
      <button class="btn small secondary" onclick="logout()">Déconnexion</button>`;
  } else {
    userbox.innerHTML = `
      <button class="btn small secondary" onclick="setView('login')">Connexion</button>
      <button class="btn small" onclick="setView('register')">Inscription</button>`;
  }
}

function logout() {
  state = { token: null, user: null };
  localStorage.removeItem('mf_token');
  setView('annonces');
  toast('Déconnecté.');
}

// ---------- Annonces (liste publique connectée) ----------

async function renderAnnonces(app) {
  const params = new URLSearchParams();
  const statut = document.getElementById('filter-statut')?.value;
  const q = document.getElementById('filter-q')?.value;
  if (statut) params.set('statut', statut);
  if (q) params.set('q', q);

  if (!state.token) {
    app.innerHTML = heroHTML() + `<div class="card"><p class="empty">Connectez-vous pour consulter et répondre aux annonces de fret.</p>
      <div style="text-align:center"><button class="btn" onclick="setView('login')">Se connecter</button>
      <button class="btn secondary" onclick="setView('register')">Créer un compte</button></div></div>`;
    renderNav();
    return;
  }

  const { annonces } = await api('/annonces' + (params.toString() ? `?${params}` : ''));
  app.innerHTML = `
    ${heroHTML()}
    <div class="card">
      <div style="display:flex; gap:12px; flex-wrap:wrap; margin-bottom:16px">
        <input id="filter-q" placeholder="Rechercher (titre, description)…" style="flex:1; min-width:200px" value="${esc(q || '')}" />
        <select id="filter-statut">
          <option value="">Tous les statuts</option>
          ${['ouverte', 'attribuee', 'terminee', 'annulee'].map((s) => `<option ${statut === s ? 'selected' : ''}>${s}</option>`).join('')}
        </select>
        <button class="btn" onclick="showView('annonces')">Filtrer</button>
      </div>
      ${annonces.length ? `<div class="liste">${annonces.map(annonceItemHTML).join('')}</div>` : '<p class="empty">Aucune annonce trouvée.</p>'}
    </div>`;
  renderNav();
  document.getElementById('filter-q')?.addEventListener('keydown', (e) => { if (e.key === 'Enter') showView('annonces'); });
}

function heroHTML() {
  return `
  <div class="hero">
    <h1>La place de marché du fret 🚚</h1>
    <p>Publiez vos marchandises à transporter, proposez vos services de transport, ou gérez vos opérations en tant que commissionnaire.</p>
    <div class="roles-grid">
      <div class="role-card"><h3>📦 Chargeur</h3><p>Client qui publie ses marchandises à transporter et choisit la meilleure offre.</p></div>
      <div class="role-card"><h3>🚛 Transporteur</h3><p>Professionnel avec ses véhicules, qui répond aux annonces avec ses prix.</p></div>
      <div class="role-card"><h3>🤝 Commissionnaire</h3><p>Intermédiaire qui publie pour ses clients, suit les offres et organise le transport.</p></div>
    </div>
  </div>`;
}

function annonceItemHTML(a) {
  const u = state.user;
  let actions = `<button class="btn small secondary" onclick="openAnnonce(${a.id})">Détails</button>`;
  if (u?.role === 'transporteur' && a.statut === 'ouverte') {
    actions += ` <button class="btn small" onclick="openAnnonce(${a.id}, true)">Proposer une offre</button>`;
  }
  if (u && (u.role === 'commissionnaire' || u.role === 'chargeur')) {
    actions += ` <button class="btn small success" onclick="openAnnonce(${a.id})">Offres (${a.nb_offres})</button>`;
  }
  return `
  <div class="annonce-item">
    <div class="annonce-head">
      <h3>${esc(a.titre)}</h3>
      ${badge(a.statut)}
    </div>
    <div class="trajet">📍 ${esc(a.ville_depart)} → ${esc(a.ville_arrivee)}</div>
    <div class="meta">
      <span>⚖️ ${a.poids_kg} kg</span>
      ${a.type_marchandise ? `<span>📦 ${esc(a.type_marchandise)}</span>` : ''}
      ${a.budget != null ? `<span>💰 Budget : ${fmtPrice(a.budget)}</span>` : ''}
      ${a.date_souhaitee ? `<span>📅 ${esc(a.date_souhaitee)}</span>` : ''}
      <span>👤 ${esc(a.chargeur_entreprise || a.chargeur_nom)}</span>
      ${a.commissionnaire_nom ? `<span>🤝 via ${esc(a.commissionnaire_nom)} (commissionnaire)</span>` : ''}
      <span>💬 ${a.nb_offres} offre(s)</span>
    </div>
    <div class="actions">${actions}</div>
  </div>`;
}

async function openAnnonce(id, formOuvert = false) {
  const app = document.getElementById('app');
  const { annonce: a } = await api(`/annonces/${id}`);
  const u = state.user;
  const estChargeurOuComm = u && (u.role === 'commissionnaire' || a.chargeur_id === u.id || a.commissionnaire_id === u.id);
  const peutVoirOffres = estChargeurOuComm && u.role === 'commissionnaire' ? true : estChargeurOuComm;

  let offresHTML = '';
  if (peutVoirOffres) {
    const { offres } = await api(`/annonces/${id}/offres`);
    offresHTML = `
      <div class="card">
        <h2>Offres reçues (${offres.length})</h2>
        ${offres.length ? `<div class="liste">${offres.map((o) => `
          <div class="offre-row">
            <div>
              <strong>${esc(o.transporteur_entreprise || o.transporteur_nom)}</strong>
              ${o.vehicle_type ? `<div class="meta">🚛 ${esc(o.vehicle_type)} — ${o.capacite_kg} kg max</div>` : ''}
              <div class="meta">⏱ ${o.delai_jours} jour(s) ${o.message ? `— « ${esc(o.message)} »` : ''}</div>
            </div>
            <div style="text-align:right">
              <div class="offre-prix">${fmtPrice(o.prix)}</div>
              ${badge(o.statut)}
              ${o.statut === 'en_attente' && a.statut === 'ouverte' ? `
                <div style="margin-top:8px; display:flex; gap:8px">
                  <button class="btn small success" onclick="traiterOffre(${o.id}, 'acceptee')">Accepter</button>
                  <button class="btn small danger" onclick="traiterOffre(${o.id}, 'refusee')">Refuser</button>
                </div>` : ''}
            </div>
          </div>`).join('')}</div>` : '<p class="empty">Aucune offre pour le moment.</p>'}
      </div>`;
  }

  let proposerHTML = '';
  if (u?.role === 'transporteur' && a.statut === 'ouverte') {
    const { vehicles } = await api('/vehicules');
    proposerHTML = `
      <div class="card">
        <h2>Proposer une offre</h2>
        <form onsubmit="envoyerOffre(event, ${a.id})">
          <div class="form-grid">
            <label>Prix proposé (€)<input name="prix" type="number" step="0.01" min="1" required /></label>
            <label>Délai (jours)<input name="delai_jours" type="number" min="1" value="1" /></label>
            <label>Véhicule
              <select name="vehicle_id">
                <option value="">— Aucun —</option>
                ${vehicles.map((v) => `<option value="${v.id}">${esc(v.type)} (${v.capacite_kg} kg, ${esc(v.immatriculation)})</option>`).join('')}
              </select>
            </label>
          </div>
          <label>Message<textarea name="message" placeholder="Précisions sur votre offre…"></textarea></label>
          <button class="btn">Envoyer l'offre</button>
        </form>
      </div>`;
  }

  let adminHTML = '';
  if (estChargeurOuComm && u.role !== 'transporteur') {
    adminHTML = `
      <div class="card">
        <h2>Gestion de l'annonce</h2>
        <div class="actions">
          ${['ouverte', 'attribuee', 'terminee', 'annulee'].map((s) =>
            s !== a.statut ? `<button class="btn small secondary" onclick="changerStatut(${a.id}, '${s}')">Marquer « ${s} »</button>` : ''
          ).join('')}
        </div>
      </div>`;
  }

  app.innerHTML = `
    <button class="btn secondary small" onclick="setView('annonces')">← Retour aux annonces</button>
    <div class="card" style="margin-top:16px">
      <div class="annonce-head">
        <h2>${esc(a.titre)}</h2>
        ${badge(a.statut)}
      </div>
      <p style="margin:10px 0; color:var(--muted)">${esc(a.description) || 'Pas de description.'}</p>
      <div class="detail-grid">
        <div class="detail-item"><div class="lbl">Trajet</div><div class="val">📍 ${esc(a.ville_depart)} → ${esc(a.ville_arrivee)}</div></div>
        <div class="detail-item"><div class="lbl">Poids</div><div class="val">${a.poids_kg} kg</div></div>
        <div class="detail-item"><div class="lbl">Budget</div><div class="val">${fmtPrice(a.budget)}</div></div>
        <div class="detail-item"><div class="lbl">Date souhaitée</div><div class="val">${esc(a.date_souhaitee) || '—'}</div></div>
        <div class="detail-item"><div class="lbl">Chargeur</div><div class="val">${esc(a.chargeur_entreprise || a.chargeur_nom)}</div></div>
        ${a.commissionnaire_nom ? `<div class="detail-item"><div class="lbl">Commissionnaire</div><div class="val">${esc(a.commissionnaire_nom)}</div></div>` : ''}
      </div>
    </div>
    ${proposerHTML}
    ${offresHTML}
    ${adminHTML}`;
  renderNav();
  if (formOuvert) document.querySelector('.card h2')?.scrollIntoView({ behavior: 'smooth' });
}

async function traiterOffre(id, statut) {
  try {
    await api(`/offres/${id}`, { method: 'PATCH', body: JSON.stringify({ statut }) });
    toast(statut === 'acceptee' ? 'Offre acceptée — transport attribué !' : 'Offre refusée.', 'success');
  } catch (e) { toast(e.message, 'error'); }
}

async function envoyerOffre(event, annonceId) {
  event.preventDefault();
  const f = new FormData(event.target);
  try {
    await api(`/annonces/${annonceId}/offres`, {
      method: 'POST',
      body: JSON.stringify({
        prix: f.get('prix'),
        delai_jours: f.get('delai_jours'),
        message: f.get('message'),
        vehicle_id: f.get('vehicle_id') || null,
      }),
    });
    toast('Offre envoyée !', 'success');
    setView('mes-offres');
  } catch (e) { toast(e.message, 'error'); }
}

async function changerStatut(id, statut) {
  try {
    await api(`/annonces/${id}/statut`, { method: 'PATCH', body: JSON.stringify({ statut }) });
    toast(`Annonce marquée « ${statut} ».`, 'success');
    openAnnonce(id);
  } catch (e) { toast(e.message, 'error'); }
}

// ---------- Auth ----------

function renderAuth(app, mode) {
  const rolesHTML = Object.entries(ROLE_LABELS)
    .map(([v, label]) => `<option value="${v}">${label}</option>`).join('');
  app.innerHTML = `
  <div class="auth-wrap">
    <div class="card">
      <h2>${mode === 'login' ? 'Connexion' : 'Créer un compte'}</h2>
      <form onsubmit="submitAuth(event, '${mode}')">
        ${mode === 'register' ? `
          <label>Nom complet<input name="nom" required /></label>
          <label>Rôle
            <select name="role" required>${rolesHTML}</select>
          </label>
          <div class="form-grid">
            <label>Entreprise<input name="entreprise" placeholder="Optionnel" /></label>
            <label>Téléphone<input name="telephone" placeholder="Optionnel" /></label>
          </div>` : ''}
        <label>Email<input name="email" type="email" required /></label>
        <label>Mot de passe<input name="password" type="password" minlength="8" required /></label>
        <button class="btn">${mode === 'login' ? 'Se connecter' : 'Créer mon compte'}</button>
      </form>
      <div class="auth-switch">
        ${mode === 'login'
          ? `Pas encore de compte ? <a onclick="setView('register')">Inscrivez-vous</a>`
          : `Déjà inscrit ? <a onclick="setView('login')">Connectez-vous</a>`}
      </div>
      <div class="demo-box">
        <strong>Comptes de démonstration</strong> (mot de passe : <code>demo1234</code>)<br>
        📦 <code>chargeur@demo.fr</code> · 🚛 <code>transporteur@demo.fr</code> · 🤝 <code>commissionnaire@demo.fr</code>
      </div>
    </div>
  </div>`;
  renderNav();
}

async function submitAuth(event, mode) {
  event.preventDefault();
  const f = new FormData(event.target);
  const body = Object.fromEntries(f.entries());
  try {
    const data = await api(`/auth/${mode}`, { method: 'POST', body: JSON.stringify(body) });
    state.token = data.token;
    state.user = data.user;
    localStorage.setItem('mf_token', data.token);
    toast(`Bienvenue, ${data.user.nom} !`, 'success');
    setView('dashboard');
  } catch (e) { toast(e.message, 'error'); }
}

// ---------- Dashboard ----------

async function renderDashboard(app) {
  const [stats, annonces] = await Promise.all([api('/stats'), api('/annonces?statut=ouverte')]);
  const u = state.user;
  const cartes = {
    chargeur: [
      [stats.mesAnnonces, 'Mes annonces publiées'],
      [stats.offresRecues, 'Offres reçues'],
      [stats.annoncesOuvertes, 'Annonces ouvertes (plateforme)'],
    ],
    transporteur: [
      [stats.annoncesOuvertes, 'Annonces ouvertes'],
      [stats.mesOffres, 'Mes offres envoyées'],
      [stats.nbTransporteurs, 'Transporteurs inscrits'],
    ],
    commissionnaire: [
      [stats.totalAnnonces, 'Annonces sur la plateforme'],
      [stats.annoncesOuvertes, 'Annonces ouvertes'],
      [stats.nbTransporteurs, 'Transporteurs disponibles'],
    ],
  }[u.role];

  const missions = u.role === 'transporteur'
    ? annonces.annonces.map(annonceItemHTML).join('')
    : annonces.annonces.filter((a) => u.role === 'commissionnaire' || a.chargeur_id === u.id).map(annonceItemHTML).join('');

  app.innerHTML = `
    <div class="card">
      <h2>Bonjour ${esc(u.nom)} 👋 <span class="badge role">${esc(ROLE_LABELS[u.role])}</span></h2>
      <div class="stats-grid">
        ${cartes.map(([n, l]) => `<div class="stat"><div class="num">${n}</div><div class="lbl">${l}</div></div>`).join('')}
      </div>
    </div>
    <div class="card">
      <h2>${u.role === 'transporteur' ? 'Annonces ouvertes à saisir' : 'Vos annonces en cours'}</h2>
      ${missions ? `<div class="liste">${missions}</div>` : '<p class="empty">Rien pour le moment.</p>'}
    </div>`;
  renderNav();
}

// ---------- Mes annonces ----------

async function renderMesAnnonces(app) {
  const { annonces } = await api('/annonces');
  const u = state.user;
  const mine = annonces.filter((a) =>
    u.role === 'commissionnaire' ? a.commissionnaire_id === u.id : a.chargeur_id === u.id
  );
  app.innerHTML = `
    <div class="card">
      <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px">
        <h2>Mes annonces (${mine.length})</h2>
        <button class="btn" onclick="setView('annonce-nouvelle')">+ Publier une annonce</button>
      </div>
      ${mine.length ? `<div class="liste" style="margin-top:16px">${mine.map(annonceItemHTML).join('')}</div>` : '<p class="empty">Vous n\'avez publié aucune annonce.</p>'}
    </div>`;
  renderNav();
}

function renderFormAnnonce(app) {
  const u = state.user;
  app.innerHTML = `
  <div class="card" style="max-width:720px; margin:0 auto">
    <h2>Publier une annonce de fret</h2>
    <form onsubmit="creerAnnonce(event)">
      <label>Titre de l'annonce<input name="titre" required placeholder="Ex : 12 palettes Marseille → Lyon" /></label>
      <div class="form-grid">
        <label>Ville de départ<input name="ville_depart" required /></label>
        <label>Ville d'arrivée<input name="ville_arrivee" required /></label>
      </div>
      <div class="form-grid">
        <label>Poids (kg)<input name="poids_kg" type="number" min="1" required /></label>
        <label>Type de marchandise<input name="type_marchandise" placeholder="Ex : palettes, produits frais…" /></label>
      </div>
      <div class="form-grid">
        <label>Date souhaitée<input name="date_souhaitee" type="date" /></label>
        <label>Budget (€)<input name="budget" type="number" step="0.01" min="0" /></label>
      </div>
      ${u.role === 'commissionnaire' ? `
        <label>Email du chargeur client<input name="chargeur_email" type="email" required placeholder="Le compte chargeur de votre client" /></label>
        <p class="auth-switch" style="text-align:left; font-size:.82rem">En tant que commissionnaire, cette annonce sera créée au nom de votre client et vous en assurez le suivi.</p>` : ''}
      <label>Description<textarea name="description" placeholder="Détails du chargement, contraintes, matériel requis…"></textarea></label>
      <button class="btn">Publier l'annonce</button>
    </form>
  </div>`;
  renderNav();
}

async function creerAnnonce(event) {
  event.preventDefault();
  const body = Object.fromEntries(new FormData(event.target).entries());
  try {
    await api('/annonces', { method: 'POST', body: JSON.stringify(body) });
    toast('Annonce publiée ! Les transporteurs peuvent maintenant proposer leurs offres.', 'success');
    setView('mes-annonces');
  } catch (e) { toast(e.message, 'error'); }
}

// ---------- Mes offres (transporteur) ----------

async function renderMesOffres(app) {
  const { offres } = await api('/mes-offres');
  app.innerHTML = `
  <div class="card">
    <h2>Mes offres (${offres.length})</h2>
    ${offres.length ? `<div class="liste">${offres.map((o) => `
      <div class="offre-row">
        <div>
          <strong>${esc(o.titre)}</strong>
          <div class="trajet">📍 ${esc(o.ville_depart)} → ${esc(o.ville_arrivee)}</div>
          <div class="meta">
            <span>👤 ${esc(o.chargeur_entreprise || o.chargeur_nom)}</span>
            <span>⏱ ${o.delai_jours} jour(s)</span>
            ${o.budget != null ? `<span>💰 Budget annonce : ${fmtPrice(o.budget)}</span>` : ''}
          </div>
        </div>
        <div style="text-align:right">
          <div class="offre-prix">${fmtPrice(o.prix)}</div>
          ${badge(o.statut)} ${badge(o.annonce_statut)}
        </div>
      </div>`).join('')}</div>` : '<p class="empty">Vous n\'avez envoyé aucune offre. Consultez les annonces ouvertes !</p>'}
  </div>`;
  renderNav();
}

// ---------- Véhicules (transporteur) ----------

async function renderVehicules(app) {
  const { vehicles } = await api('/vehicules');
  app.innerHTML = `
  <div class="card" style="max-width:680px; margin:0 auto">
    <h2>Mes véhicules (${vehicles.length})</h2>
    <form onsubmit="ajouterVehicule(event)">
      <div class="form-grid">
        <label>Type<input name="type" required placeholder="Ex : Semi-remorque, Fourgon…" /></label>
        <label>Capacité (kg)<input name="capacite_kg" type="number" min="1" required /></label>
        <label>Immatriculation<input name="immatriculation" required placeholder="AA-123-BB" /></label>
      </div>
      <button class="btn">+ Ajouter le véhicule</button>
    </form>
    <div class="liste" style="margin-top:20px">
      ${vehicles.map((v) => `
        <div class="offre-row">
          <div><strong>🚛 ${esc(v.type)}</strong><div class="meta">⚖️ ${v.capacite_kg} kg max</div></div>
          <span class="badge attribuee">${esc(v.immatriculation)}</span>
        </div>`).join('')}
    </div>
  </div>`;
  renderNav();
}

async function ajouterVehicule(event) {
  event.preventDefault();
  const body = Object.fromEntries(new FormData(event.target).entries());
  try {
    await api('/vehicules', { method: 'POST', body: JSON.stringify(body) });
    toast('Véhicule ajouté !', 'success');
    renderVehicules(document.getElementById('app'));
  } catch (e) { toast(e.message, 'error'); }
}

// ---------- Init ----------

(async function init() {
  if (state.token) {
    try {
      const { user } = await api('/auth/me');
      state.user = user;
    } catch {
      logout();
    }
  }
  showView('annonces');
})();
