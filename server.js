'use strict';

const express = require('express');
const path = require('node:path');
const { db, hashPassword, verifyPassword } = require('./db');
const { sign, authRequired, roleRequired } = require('./auth');

const app = express();
const PORT = process.env.PORT || 3000;

app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

const ROLES = ['chargeur', 'transporteur', 'commissionnaire'];

// ---------- Auth ----------

app.post('/api/auth/register', (req, res) => {
  const { nom, email, password, role, entreprise, telephone } = req.body || {};
  if (!nom || !email || !password || !role) {
    return res.status(400).json({ error: 'Nom, email, mot de passe et rôle sont obligatoires.' });
  }
  if (!ROLES.includes(role)) {
    return res.status(400).json({ error: `Rôle invalide. Rôles acceptés : ${ROLES.join(', ')}.` });
  }
  if (String(password).length < 8) {
    return res.status(400).json({ error: 'Le mot de passe doit contenir au moins 8 caractères.' });
  }
  const exists = db.prepare('SELECT id FROM users WHERE email = ?').get(String(email).toLowerCase());
  if (exists) return res.status(409).json({ error: 'Un compte existe déjà avec cet email.' });

  const info = db
    .prepare('INSERT INTO users (nom, email, password_hash, role, entreprise, telephone) VALUES (?, ?, ?, ?, ?, ?)')
    .run(nom.trim(), String(email).toLowerCase().trim(), hashPassword(password), role, entreprise || '', telephone || '');

  const user = db.prepare('SELECT id, nom, email, role, entreprise, telephone FROM users WHERE id = ?').get(info.lastInsertRowid);
  const token = sign({ sub: user.id, role: user.role, exp: Date.now() + 7 * 24 * 3600 * 1000 });
  res.status(201).json({ token, user });
});

app.post('/api/auth/login', (req, res) => {
  const { email, password } = req.body || {};
  if (!email || !password) return res.status(400).json({ error: 'Email et mot de passe requis.' });
  const row = db.prepare('SELECT * FROM users WHERE email = ?').get(String(email).toLowerCase().trim());
  if (!row || !verifyPassword(password, row.password_hash)) {
    return res.status(401).json({ error: 'Identifiants incorrects.' });
  }
  const user = { id: row.id, nom: row.nom, email: row.email, role: row.role, entreprise: row.entreprise, telephone: row.telephone };
  const token = sign({ sub: user.id, role: user.role, exp: Date.now() + 7 * 24 * 3600 * 1000 });
  res.json({ token, user });
});

app.get('/api/auth/me', authRequired, (req, res) => res.json({ user: req.user }));

// ---------- Annonces ----------

const ANNONCE_SELECT = `
  SELECT a.*, u.nom AS chargeur_nom, u.entreprise AS chargeur_entreprise,
         c.nom AS commissionnaire_nom,
         (SELECT COUNT(*) FROM offres o WHERE o.annonce_id = a.id) AS nb_offres
  FROM annonces a
  JOIN users u ON u.id = a.chargeur_id
  LEFT JOIN users c ON c.id = a.commissionnaire_id
`;

app.get('/api/annonces', authRequired, (req, res) => {
  const { statut, ville, q } = req.query;
  const clauses = [];
  const params = [];
  if (statut) { clauses.push('a.statut = ?'); params.push(statut); }
  if (ville) { clauses.push('(a.ville_depart LIKE ? OR a.ville_arrivee LIKE ?)'); params.push(`%${ville}%`, `%${ville}%`); }
  if (q) { clauses.push('(a.titre LIKE ? OR a.description LIKE ?)'); params.push(`%${q}%`, `%${q}%`); }
  const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
  const rows = db.prepare(`${ANNONCE_SELECT} ${where} ORDER BY a.created_at DESC`).all(...params);
  res.json({ annonces: rows });
});

app.get('/api/annonces/:id', authRequired, (req, res) => {
  const annonce = db.prepare(`${ANNONCE_SELECT} WHERE a.id = ?`).get(req.params.id);
  if (!annonce) return res.status(404).json({ error: 'Annonce introuvable.' });
  res.json({ annonce });
});

app.post('/api/annonces', authRequired, roleRequired('chargeur', 'commissionnaire'), (req, res) => {
  const { titre, description, ville_depart, ville_arrivee, poids_kg, type_marchandise, date_souhaitee, budget, chargeur_email } = req.body || {};
  if (!titre || !ville_depart || !ville_arrivee || poids_kg == null) {
    return res.status(400).json({ error: 'Titre, villes de départ/arrivée et poids sont obligatoires.' });
  }
  let chargeurId = req.user.id;
  let commissionnaireId = null;

  if (req.user.role === 'commissionnaire') {
    if (!chargeur_email) {
      return res.status(400).json({ error: 'En tant que commissionnaire, indiquez l\'email du chargeur client (chargeur_email).' });
    }
    const client = db.prepare("SELECT id FROM users WHERE email = ? AND role = 'chargeur'").get(String(chargeur_email).toLowerCase().trim());
    if (!client) return res.status(404).json({ error: 'Aucun chargeur trouvé avec cet email. Le client doit d\'abord créer un compte.' });
    chargeurId = client.id;
    commissionnaireId = req.user.id;
  }

  const info = db.prepare(
    `INSERT INTO annonces (chargeur_id, commissionnaire_id, titre, description, ville_depart, ville_arrivee, poids_kg, type_marchandise, date_souhaitee, budget)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    chargeurId, commissionnaireId, titre.trim(), description || '', ville_depart.trim(), ville_arrivee.trim(),
    Number(poids_kg), type_marchandise || '', date_souhaitee || '', budget != null ? Number(budget) : null
  );
  const annonce = db.prepare(`${ANNONCE_SELECT} WHERE a.id = ?`).get(info.lastInsertRowid);
  res.status(201).json({ annonce });
});

app.patch('/api/annonces/:id/statut', authRequired, (req, res) => {
  const { statut } = req.body || {};
  const valid = ['ouverte', 'attribuee', 'terminee', 'annulee'];
  if (!valid.includes(statut)) return res.status(400).json({ error: `Statut invalide. Valeurs : ${valid.join(', ')}.` });
  const annonce = db.prepare('SELECT * FROM annonces WHERE id = ?').get(req.params.id);
  if (!annonce) return res.status(404).json({ error: 'Annonce introuvable.' });
  const autorise =
    req.user.role === 'commissionnaire' ||
    annonce.chargeur_id === req.user.id ||
    annonce.commissionnaire_id === req.user.id;
  if (!autorise) return res.status(403).json({ error: 'Seul le chargeur propriétaire ou le commissionnaire peut modifier cette annonce.' });
  db.prepare('UPDATE annonces SET statut = ? WHERE id = ?').run(statut, annonce.id);
  res.json({ annonce: db.prepare(`${ANNONCE_SELECT} WHERE a.id = ?`).get(annonce.id) });
});

// ---------- Offres ----------

app.get('/api/annonces/:id/offres', authRequired, (req, res) => {
  const annonce = db.prepare('SELECT * FROM annonces WHERE id = ?').get(req.params.id);
  if (!annonce) return res.status(404).json({ error: 'Annonce introuvable.' });
  const autorise = req.user.role === 'commissionnaire' || annonce.chargeur_id === req.user.id;
  if (!autorise) return res.status(403).json({ error: 'Seul le chargeur ou le commissionnaire peut voir toutes les offres.' });
  const offres = db.prepare(
    `SELECT o.*, u.nom AS transporteur_nom, u.entreprise AS transporteur_entreprise, v.type AS vehicle_type, v.capacite_kg
     FROM offres o
     JOIN users u ON u.id = o.transporteur_id
     LEFT JOIN vehicles v ON v.id = o.vehicle_id
     WHERE o.annonce_id = ? ORDER BY o.prix ASC`
  ).all(annonce.id);
  res.json({ offres });
});

app.post('/api/annonces/:id/offres', authRequired, roleRequired('transporteur'), (req, res) => {
  const { prix, delai_jours, message, vehicle_id } = req.body || {};
  const annonce = db.prepare('SELECT * FROM annonces WHERE id = ?').get(req.params.id);
  if (!annonce) return res.status(404).json({ error: 'Annonce introuvable.' });
  if (annonce.statut !== 'ouverte') return res.status(400).json({ error: 'Cette annonce n\'accepte plus d\'offres.' });
  if (prix == null || Number(prix) <= 0) return res.status(400).json({ error: 'Prix invalide.' });

  let vehicleId = null;
  if (vehicle_id != null) {
    const v = db.prepare('SELECT id FROM vehicles WHERE id = ? AND transporteur_id = ?').get(vehicle_id, req.user.id);
    if (!v) return res.status(400).json({ error: 'Véhicule introuvable ou ne vous appartenant pas.' });
    vehicleId = v.id;
  }

  const deja = db.prepare('SELECT id FROM offres WHERE annonce_id = ? AND transporteur_id = ?').get(annonce.id, req.user.id);
  if (deja) return res.status(409).json({ error: 'Vous avez déjà envoyé une offre pour cette annonce.' });

  const info = db.prepare(
    'INSERT INTO offres (annonce_id, transporteur_id, vehicle_id, prix, delai_jours, message) VALUES (?, ?, ?, ?, ?, ?)'
  ).run(annonce.id, req.user.id, vehicleId, Number(prix), delai_jours ? Number(delai_jours) : 1, message || '');
  res.status(201).json({ offre: db.prepare('SELECT * FROM offres WHERE id = ?').get(info.lastInsertRowid) });
});

app.get('/api/mes-offres', authRequired, roleRequired('transporteur'), (req, res) => {
  const offres = db.prepare(
    `SELECT o.*, a.titre, a.ville_depart, a.ville_arrivee, a.statut AS annonce_statut, a.budget,
            u.nom AS chargeur_nom, u.entreprise AS chargeur_entreprise
     FROM offres o
     JOIN annonces a ON a.id = o.annonce_id
     JOIN users u ON u.id = a.chargeur_id
     WHERE o.transporteur_id = ? ORDER BY o.created_at DESC`
  ).all(req.user.id);
  res.json({ offres });
});

app.patch('/api/offres/:id', authRequired, (req, res) => {
  const { statut } = req.body || {};
  if (!['acceptee', 'refusee'].includes(statut)) {
    return res.status(400).json({ error: 'Statut invalide : acceptee ou refusee.' });
  }
  const offre = db.prepare('SELECT o.*, a.chargeur_id, a.commissionnaire_id, a.statut AS annonce_statut FROM offres o JOIN annonces a ON a.id = o.annonce_id WHERE o.id = ?').get(req.params.id);
  if (!offre) return res.status(404).json({ error: 'Offre introuvable.' });
  const autorise = req.user.role === 'commissionnaire' || offre.chargeur_id === req.user.id || offre.commissionnaire_id === req.user.id;
  if (!autorise) return res.status(403).json({ error: 'Seul le chargeur ou le commissionnaire peut traiter cette offre.' });
  if (offre.annonce_statut !== 'ouverte') return res.status(400).json({ error: 'L\'annonce n\'est plus ouverte.' });

  db.prepare('UPDATE offres SET statut = ? WHERE id = ?').run(statut, offre.id);
  if (statut === 'acceptee') {
    db.prepare("UPDATE offres SET statut = 'refusee' WHERE annonce_id = ? AND id != ?").run(offre.annonce_id, offre.id);
    db.prepare("UPDATE annonces SET statut = 'attribuee' WHERE id = ?").run(offre.annonce_id);
  }
  res.json({ offre: db.prepare('SELECT * FROM offres WHERE id = ?').get(offre.id) });
});

// ---------- Véhicules ----------

app.get('/api/vehicules', authRequired, roleRequired('transporteur'), (req, res) => {
  const vehicles = db.prepare('SELECT * FROM vehicles WHERE transporteur_id = ? ORDER BY created_at DESC').all(req.user.id);
  res.json({ vehicles });
});

app.post('/api/vehicules', authRequired, roleRequired('transporteur'), (req, res) => {
  const { type, capacite_kg, immatriculation } = req.body || {};
  if (!type || capacite_kg == null || !immatriculation) {
    return res.status(400).json({ error: 'Type, capacité (kg) et immatriculation sont obligatoires.' });
  }
  const info = db.prepare(
    'INSERT INTO vehicles (transporteur_id, type, capacite_kg, immatriculation) VALUES (?, ?, ?, ?)'
  ).run(req.user.id, type.trim(), Number(capacite_kg), String(immatriculation).toUpperCase().trim());
  res.status(201).json({ vehicle: db.prepare('SELECT * FROM vehicles WHERE id = ?').get(info.lastInsertRowid) });
});

// ---------- Dashboard ----------

app.get('/api/stats', authRequired, (req, res) => {
  const totalAnnonces = db.prepare('SELECT COUNT(*) AS n FROM annonces').get().n;
  const annoncesOuvertes = db.prepare("SELECT COUNT(*) AS n FROM annonces WHERE statut = 'ouverte'").get().n;
  const mesAnnonces = db.prepare('SELECT COUNT(*) AS n FROM annonces WHERE chargeur_id = ?').get(req.user.id).n;
  const mesOffres = db.prepare('SELECT COUNT(*) AS n FROM offres WHERE transporteur_id = ?').get(req.user.id).n;
  const offresRecues = db.prepare(
    'SELECT COUNT(*) AS n FROM offres o JOIN annonces a ON a.id = o.annonce_id WHERE a.chargeur_id = ? OR a.commissionnaire_id = ?'
  ).get(req.user.id, req.user.id).n;
  const nbTransporteurs = db.prepare("SELECT COUNT(*) AS n FROM users WHERE role = 'transporteur'").get().n;
  const nbChargeurs = db.prepare("SELECT COUNT(*) AS n FROM users WHERE role = 'chargeur'").get().n;
  res.json({ totalAnnonces, annoncesOuvertes, mesAnnonces, mesOffres, offresRecues, nbTransporteurs, nbChargeurs });
});

// ---------- Fallback SPA ----------

app.get(/^\/(?!api\/).*/, (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

app.listen(PORT, () => {
  console.log(`Market Fret démarré sur http://localhost:${PORT}`);
});
