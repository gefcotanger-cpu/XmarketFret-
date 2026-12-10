'use strict';

const BASE = 'http://localhost:' + (process.env.PORT || 3100);

async function req(method, path, { token, body } = {}) {
  const res = await fetch(BASE + path, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  return { status: res.status, data };
}

let failures = 0;
function check(label, cond, extra = '') {
  if (cond) console.log(`  ✔ ${label}`);
  else { failures++; console.error(`  ✘ ${label} ${extra}`); }
}

(async () => {
  console.log('— Inscription / Connexion —');
  const reg = await req('POST', '/api/auth/register', {
    body: { nom: 'Test Chargeur', email: 'test-chargeur@ex.fr', password: 'motdepasse1', role: 'chargeur', entreprise: 'TestCo' },
  });
  check('inscription chargeur (201)', reg.status === 201, JSON.stringify(reg.data));
  const dup = await req('POST', '/api/auth/register', {
    body: { nom: 'X', email: 'test-chargeur@ex.fr', password: 'motdepasse1', role: 'chargeur' },
  });
  check('email dupliqué rejeté (409)', dup.status === 409);
  const badLogin = await req('POST', '/api/auth/login', { body: { email: 'test-chargeur@ex.fr', password: 'faux' } });
  check('mauvais mot de passe rejeté (401)', badLogin.status === 401);

  const chargeur = (await req('POST', '/api/auth/login', { body: { email: 'chargeur@demo.fr', password: 'demo1234' } })).data;
  const transporteur = (await req('POST', '/api/auth/login', { body: { email: 'transporteur@demo.fr', password: 'demo1234' } })).data;
  const comm = (await req('POST', '/api/auth/login', { body: { email: 'commissionnaire@demo.fr', password: 'demo1234' } })).data;
  check('login 3 rôles démo', !!chargeur.token && !!transporteur.token && !!comm.token);
  check('rôle chargeur correct', chargeur.user.role === 'chargeur');

  console.log('— Annonces —');
  const noAuth = await req('GET', '/api/annonces');
  check('annonces sans token rejetées (401)', noAuth.status === 401);
  const liste = await req('GET', '/api/annonces', { token: chargeur.token });
  check('liste annonces seed (3)', liste.data.annonces.length === 3, `got ${liste.data.annonces.length}`);

  const crea = await req('POST', '/api/annonces', {
    token: chargeur.token,
    body: { titre: 'Test acier', ville_depart: 'Lille', ville_arrivee: 'Strasbourg', poids_kg: 12000, budget: 800, type_marchandise: 'Acier' },
  });
  check('chargeur publie une annonce (201)', crea.status === 201, JSON.stringify(crea.data));
  const annonceId = crea.data.annonce.id;

  const interdit = await req('POST', '/api/annonces', {
    token: transporteur.token,
    body: { titre: 'X', ville_depart: 'A', ville_arrivee: 'B', poids_kg: 1 },
  });
  check('transporteur ne peut pas publier (403)', interdit.status === 403);

  const creaComm = await req('POST', '/api/annonces', {
    token: comm.token,
    body: { titre: 'Via commissionnaire', ville_depart: 'Rennes', ville_arrivee: 'Tours', poids_kg: 500, chargeur_email: 'chargeur@demo.fr' },
  });
  check('commissionnaire publie pour un client (201)', creaComm.status === 201, JSON.stringify(creaComm.data));
  check('annonce liée au commissionnaire', creaComm.data.annonce.commissionnaire_nom === 'Luc Dupont');

  console.log('— Véhicules —');
  const veh = await req('POST', '/api/vehicules', {
    token: transporteur.token,
    body: { type: 'Porte-conteneurs 40t', capacite_kg: 40000, immatriculation: 'IJ-789-KL' },
  });
  check('transporteur ajoute un véhicule (201)', veh.status === 201, JSON.stringify(veh.data));
  const vehInterdit = await req('GET', '/api/vehicules', { token: chargeur.token });
  check('chargeur ne peut pas voir les véhicules (403)', vehInterdit.status === 403);

  console.log('— Offres —');
  const off1 = await req('POST', `/api/annonces/${annonceId}/offres`, {
    token: transporteur.token,
    body: { prix: 780, delai_jours: 2, message: 'Dispo demain', vehicle_id: veh.data.vehicle.id },
  });
  check('transporteur propose une offre (201)', off1.status === 201, JSON.stringify(off1.data));
  const off2 = await req('POST', `/api/annonces/${annonceId}/offres`, { token: transporteur.token, body: { prix: 700 } });
  check('offre en double rejetée (409)', off2.status === 409);

  const offresInterdites = await req('GET', `/api/annonces/${annonceId}/offres`, { token: transporteur.token });
  check('transporteur ne voit pas toutes les offres (403)', offresInterdites.status === 403);
  const offres = await req('GET', `/api/annonces/${annonceId}/offres`, { token: chargeur.token });
  check('chargeur voit 1 offre', offres.data.offres.length === 1);

  const accept = await req('PATCH', `/api/offres/${off1.data.offre.id}`, { token: chargeur.token, body: { statut: 'acceptee' } });
  check('offre acceptée', accept.status === 200 && accept.data.offre.statut === 'acceptee', JSON.stringify(accept.data));
  const annonceApres = await req('GET', `/api/annonces/${annonceId}`, { token: chargeur.token });
  check('annonce passée en "attribuee"', annonceApres.data.annonce.statut === 'attribuee');
  const offreTardive = await req('POST', `/api/annonces/${annonceId}/offres`, {
    token: comm.token, body: { prix: 500 },
  });
  check('offre sur annonce attribuée rejetée', offreTardive.status === 400 || offreTardive.status === 403);

  console.log('— Statuts & dashboard —');
  const statut = await req('PATCH', `/api/annonces/${annonceId}/statut`, { token: chargeur.token, body: { statut: 'terminee' } });
  check('annonce terminée', statut.data.annonce?.statut === 'terminee');
  const stats = await req('GET', '/api/stats', { token: comm.token });
  check('stats commissionnaire', stats.status === 200 && stats.data.totalAnnonces >= 5, JSON.stringify(stats.data));

  console.log(failures === 0 ? '\n✅ TOUS LES TESTS PASSENT' : `\n❌ ${failures} test(s) en échec`);
  process.exit(failures === 0 ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(1); });
