'use strict';

const crypto = require('node:crypto');
const { db } = require('./db');

const SECRET = process.env.APP_SECRET || crypto.randomBytes(32).toString('hex');

function sign(payload) {
  const body = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const sig = crypto.createHmac('sha256', SECRET).update(body).digest('base64url');
  return `${body}.${sig}`;
}

function verify(token) {
  if (typeof token !== 'string') return null;
  const [body, sig] = token.split('.');
  if (!body || !sig) return null;
  const expected = crypto.createHmac('sha256', SECRET).update(body).digest('base64url');
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const payload = JSON.parse(Buffer.from(body, 'base64url').toString());
    if (payload.exp && Date.now() > payload.exp) return null;
    return payload;
  } catch {
    return null;
  }
}

function authRequired(req, res, next) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;
  const payload = verify(token);
  if (!payload) return res.status(401).json({ error: 'Non authentifié.' });
  const user = db.prepare('SELECT id, nom, email, role, entreprise, telephone FROM users WHERE id = ?').get(payload.sub);
  if (!user) return res.status(401).json({ error: 'Utilisateur introuvable.' });
  req.user = user;
  next();
}

function roleRequired(...roles) {
  return (req, res, next) => {
    if (!req.user || !roles.includes(req.user.role)) {
      return res.status(403).json({ error: `Accès réservé : ${roles.join(', ')}.` });
    }
    next();
  };
}

module.exports = { sign, verify, authRequired, roleRequired };
