'use strict';

const { DatabaseSync } = require('node:sqlite');
const crypto = require('node:crypto');
const path = require('node:path');

const DB_PATH = process.env.DB_PATH || path.join(__dirname, 'data', 'market-fret.db');

function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${hash}`;
}

function verifyPassword(password, stored) {
  const [salt, hash] = String(stored || '').split(':');
  if (!salt || !hash) return false;
  const candidate = crypto.scryptSync(password, salt, 64);
  const expected = Buffer.from(hash, 'hex');
  return candidate.length === expected.length && crypto.timingSafeEqual(candidate, expected);
}

const db = new DatabaseSync(DB_PATH);

db.exec(`
  PRAGMA journal_mode = WAL;
  PRAGMA foreign_keys = ON;

  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    nom TEXT NOT NULL,
    email TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    role TEXT NOT NULL CHECK (role IN ('chargeur', 'transporteur', 'commissionnaire')),
    entreprise TEXT DEFAULT '',
    telephone TEXT DEFAULT '',
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS vehicles (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    transporteur_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    type TEXT NOT NULL,
    capacite_kg REAL NOT NULL,
    immatriculation TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS annonces (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    chargeur_id INTEGER NOT NULL REFERENCES users(id),
    commissionnaire_id INTEGER REFERENCES users(id),
    titre TEXT NOT NULL,
    description TEXT DEFAULT '',
    ville_depart TEXT NOT NULL,
    ville_arrivee TEXT NOT NULL,
    poids_kg REAL NOT NULL,
    type_marchandise TEXT DEFAULT '',
    date_souhaitee TEXT DEFAULT '',
    budget REAL,
    statut TEXT NOT NULL DEFAULT 'ouverte' CHECK (statut IN ('ouverte', 'attribuee', 'terminee', 'annulee')),
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS offres (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    annonce_id INTEGER NOT NULL REFERENCES annonces(id) ON DELETE CASCADE,
    transporteur_id INTEGER NOT NULL REFERENCES users(id),
    vehicle_id INTEGER REFERENCES vehicles(id),
    prix REAL NOT NULL,
    delai_jours INTEGER DEFAULT 1,
    message TEXT DEFAULT '',
    statut TEXT NOT NULL DEFAULT 'en_attente' CHECK (statut IN ('en_attente', 'acceptee', 'refusee')),
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    UNIQUE (annonce_id, transporteur_id)
  );
`);

function seed() {
  const count = db.prepare('SELECT COUNT(*) AS n FROM users').get().n;
  if (count > 0) return;

  const insertUser = db.prepare(
    'INSERT INTO users (nom, email, password_hash, role, entreprise, telephone) VALUES (?, ?, ?, ?, ?, ?)'
  );
  const pass = hashPassword('demo1234');
  const chargeur = insertUser.run('Karim Benali', 'chargeur@demo.fr', pass, 'chargeur', 'Distri Sud', '06 12 34 56 78').lastInsertRowid;
  const transporteur = insertUser.run('Sophie Martin', 'transporteur@demo.fr', pass, 'transporteur', 'TransMartin SARL', '06 98 76 54 32').lastInsertRowid;
  const commissionnaire = insertUser.run('Luc Dupont', 'commissionnaire@demo.fr', pass, 'commissionnaire', 'FretConseil', '06 45 67 89 01').lastInsertRowid;

  db.prepare(
    'INSERT INTO vehicles (transporteur_id, type, capacite_kg, immatriculation) VALUES (?, ?, ?, ?)'
  ).run(transporteur, 'Semi-remorque', 24000, 'AB-123-CD');
  db.prepare(
    'INSERT INTO vehicles (transporteur_id, type, capacite_kg, immatriculation) VALUES (?, ?, ?, ?)'
  ).run(transporteur, 'Fourgon 20m³', 1200, 'EF-456-GH');

  const insertAnnonce = db.prepare(
    `INSERT INTO annonces (chargeur_id, commissionnaire_id, titre, description, ville_depart, ville_arrivee, poids_kg, type_marchandise, date_souhaitee, budget)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );
  insertAnnonce.run(chargeur, null, 'Palettes de bois vers Lyon', '12 palettes de bois brut, chargement entrepôt quai 4.', 'Marseille', 'Lyon', 8500, 'Bois / matériaux', '2025-07-10', 950);
  insertAnnonce.run(chargeur, commissionnaire, 'Électroménager Paris → Lille', 'Cartons fragiles, hayon requis.', 'Paris', 'Lille', 3200, 'Électroménager', '2025-07-12', 700);
  insertAnnonce.run(chargeur, null, 'Produits frais (réfrigéré)', 'Transport sous température dirigée 2-4°C.', 'Nantes', 'Bordeaux', 5000, 'Denrées alimentaires', '2025-07-08', 1200);

  const annonceIds = db.prepare('SELECT id FROM annonces ORDER BY id').all().map((r) => r.id);
  db.prepare(
    'INSERT INTO offres (annonce_id, transporteur_id, vehicle_id, prix, delai_jours, message) VALUES (?, ?, ?, ?, ?, ?)'
  ).run(annonceIds[0], transporteur, 1, 900, 1, 'Disponible immédiatement, semi 24t.');

  console.log('[seed] Données de démonstration créées (comptes @demo.fr, mot de passe : demo1234)');
}

seed();

module.exports = { db, hashPassword, verifyPassword };
