# 🚛 Market Fret

Place de marché de fret avec trois profils :

| Profil | Rôle |
|---|---|
| 📦 **Chargeur** (client) | Publie ses marchandises à transporter, compare les offres, accepte la meilleure |
| 🚛 **Transporteur** | Enregistre ses véhicules, consulte les annonces ouvertes, propose des offres de transport |
| 🤝 **Commissionnaire** | Intermédiaire : publie des annonces au nom de ses clients chargeurs, traite les offres, attribue les transports |

## Démarrage

```bash
npm install
npm start
```

L'application est disponible sur **http://localhost:3000**.

## Comptes de démonstration

Mot de passe pour tous : `demo1234`

- Chargeur : `chargeur@demo.fr`
- Transporteur : `transporteur@demo.fr`
- Commissionnaire : `commissionnaire@demo.fr`

## Fonctionnement

1. **Le chargeur** crée une annonce (ville départ/arrivée, poids, type de marchandise, date, budget).
2. **Les transporteurs** parcourent les annonces ouvertes et envoient une offre (prix, délai, véhicule).
3. **Le chargeur** (ou **le commissionnaire**) compare les offres, en accepte une → l'annonce passe en « attribuée » et les autres offres sont refusées automatiquement.
4. Le commissionnaire peut créer des annonces **au nom de ses clients** (via l'email du compte chargeur) et gérer tout le cycle de vie des annonces.

## Stack technique

- **Backend** : Node.js + Express, base de données SQLite intégrée à Node (`node:sqlite`)
- **Auth** : tokens HMAC-SHA256 signés, mots de passe hachés avec scrypt (aucune dépendance externe)
- **Frontend** : SPA vanilla JS (HTML/CSS/JS) servie par Express

## API (principaux endpoints)

| Méthode | Endpoint | Rôle | Description |
|---|---|---|---|
| POST | `/api/auth/register` | — | Inscription (choix du rôle) |
| POST | `/api/auth/login` | — | Connexion |
| GET | `/api/annonces` | connecté | Lister/filtrer les annonces |
| POST | `/api/annonces` | chargeur, commissionnaire | Publier une annonce |
| POST | `/api/annonces/:id/offres` | transporteur | Proposer une offre |
| GET | `/api/annonces/:id/offres` | chargeur, commissionnaire | Voir les offres reçues |
| PATCH | `/api/offres/:id` | chargeur, commissionnaire | Accepter / refuser une offre |
| GET/POST | `/api/vehicules` | transporteur | Gérer ses véhicules |
| PATCH | `/api/annonces/:id/statut` | chargeur, commissionnaire | Changer le statut d'une annonce |
| GET | `/api/stats` | connecté | Statistiques du tableau de bord |

## Variables d'environnement

- `PORT` (défaut : 3000)
- `DB_PATH` (défaut : `./data/market-fret.db`)
- `APP_SECRET` (clé de signature des tokens — à définir en production)
