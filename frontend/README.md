# Atlas

Atlas est une plateforme de supervision et de gestion d'infrastructure domestique.

L'objectif est de centraliser l'ensemble des services et équipements d'un réseau domestique au sein d'une interface web unique, moderne et sécurisée.

---

# 🚀 Fonctionnalités

Atlas permet de superviser et contrôler :

* Les appareils du réseau local
* Les caméras de surveillance
* Les capteurs environnementaux (température, humidité, etc.)
* Les services auto-hébergés
* L'accès au NAS local
* Les ressources système des serveurs
* Un terminal distant sécurisé
* Un dashboard global de la maison

---

# 🎯 Objectif du projet

Créer un véritable **Home Infrastructure Control Center** permettant de visualiser, surveiller et administrer l'ensemble de l'infrastructure d'une maison depuis une seule interface.

Atlas vise à fournir :

* Une vue centralisée de tous les équipements
* Une supervision en temps réel
* Une gestion simplifiée des services locaux
* Une architecture extensible pour l'ajout futur de nouveaux modules

---

# 🏗️ Architecture

Le projet est organisé autour d'une architecture Frontend / Backend séparée.

## Frontend

Le frontend est développé avec Nuxt 4 et fournit :

* Interface utilisateur
* Dashboard
* Authentification
* Visualisation des données
* Gestion des équipements

### Stack

* Nuxt 4
* Vue 3
* TypeScript
* Pinia
* Tailwind CSS

## Backend

Le backend centralise la logique métier et l'accès aux ressources de l'infrastructure.

### Stack

* NestJS
* TypeScript
* WebSockets
* REST API

## Base de données

* PostgreSQL

---

# 📡 Fonctionnalités temps réel

Atlas utilise les WebSockets pour :

* La supervision en temps réel
* Les notifications
* La mise à jour des capteurs
* Le suivi de l'état des équipements

---

# 🔒 Sécurité

* Authentification utilisateur
* Gestion des rôles et permissions
* Sessions sécurisées
* Communication chiffrée
* Journalisation des événements

---

# 🐳 Déploiement

Le projet est conçu pour être déployé via Docker afin de simplifier l'installation et la maintenance.

---

# ⚙️ Installation

## Prérequis

* Node.js 22.22.3+ (branche 22), 24.15.0+ (branche 24) ou 26+
* PostgreSQL
* Docker (optionnel)

## Installation

```bash
npm ci
```

## Lancement du serveur de développement

```bash
npm run dev
```

Le frontend sera accessible à l'adresse :

```text
http://localhost:3000
```

## Caméras de la page d'accueil

La tuile « Ajouter une caméra » ouvre un formulaire avec un nom et une URL de flux
HLS HTTP(S). Le bouton de suppression retire une caméra et « Annuler » permet de
la restaurer. La grille s'adapte au nombre de caméras et à la taille de l'écran.

La liste est enregistrée dans SQLite via l'API Nest et partagée entre les comptes.
`cameras.read` permet de consulter les flux ; `cameras.manage` permet de les ajouter
et supprimer. La base démarre sans caméra. Un bouton permet d'ajouter explicitement
les six caméras de démonstration. Les anciens flux du navigateur ne sont pas importés
automatiquement.

Les origines des playlists et des segments vidéo doivent être autorisées dans la
CSP. Les trois origines des caméras de démonstration le sont par défaut. Pour une
autre caméra, adapter `NUXT_PUBLIC_CAMERA_ORIGINS` dans `frontend/.env`, par exemple :

```dotenv
NUXT_PUBLIC_CAMERA_ORIGINS=https://camera.example,http://192.168.1.20
```

Cette variable remplace la liste par défaut. Redémarrer Nuxt après modification et
la définir aussi lors du build de production. Le serveur vidéo doit permettre les
requêtes CORS ; une page HTTPS doit utiliser des flux HTTPS. Les URL RTSP ne sont
pas lues directement par le navigateur et nécessitent une passerelle vers HLS.
Les identifiants intégrés aux URL sont refusés pour ne pas les conserver en clair.

## Configuration et comptes locaux

Atlas utilise des comptes locaux (identifiant et mot de passe, sans e-mail).
Les préférences sont enregistrées par compte dans SQLite côté Nest ; les réglages
partagés `instanceName`, `scanTimeout` et `idleMinutes` nécessitent `settings.manage`.
La page `/settings` sauvegarde chaque panneau et applique les valeurs aux modules :
apparence, nom de l'instance, fuseau et dates, dashboard, grille/lecture des caméras,
interface et plage proposées pour le scan, police du terminal et seuils d'alerte.
Les alertes sont affichées dans le dashboard lors du dépassement des seuils.
Le chargement et l’enregistrement passent par `GET/PATCH /api/settings` avec la
session du compte. Seuls les champs modifiés du panneau actif sont envoyés ; les
modifications en attente dans les autres panneaux sont conservées dans le formulaire.
Si le chargement échoue, les champs restent désactivés et un bouton permet de réessayer.

Au premier démarrage, ouvrir `/login`, puis créer le premier administrateur avec
la clé privée indiquée dans `backend/data/initial-admin-token` (lire depuis le
terminal local du serveur). Choisir un identifiant et un mot de passe de 12 caractères
minimum. Le bouton de déconnexion ferme la session Atlas. Le compte SSH demandé
par le terminal reste le compte du système, distinct du compte Atlas.

Le panneau Administration crée de vrais utilisateurs, modifie leurs rôles/droits,
et permet de désactiver ou supprimer un compte. Ces opérations sont vérifiées par
Nest. Les anciens profils de démonstration du navigateur ne sont pas importés comme
comptes réels. Les anciennes préférences locales ne sont plus utilisées ; les
réglages sauvegardés dans SQLite font autorité.

Les sessions sont conservées dans des cookies HttpOnly, sans jeton dans le stockage
local. Pour le développement, utiliser le même nom d'hôte pour le front et l'API
(par défaut `localhost`) et une origine exacte dans `FRONTEND_ORIGIN`. En production,
utiliser HTTPS/WSS et définir les bonnes URL lors du build (CSP).

## Terminal SSH

La page `/terminal` ouvre une vraie session SSH sur la machine qui exécute le backend.
Le composant xterm communique avec Nest par WebSocket sur `/api/terminal`, sur le même
port que l'API. Il n'y a plus de serveur terminal séparé à lancer dans le frontend.

1. Configurer le serveur SSH et son empreinte dans `backend/.env`, comme indiqué dans
   le README du backend, puis démarrer Nest avec `npm run start:dev` depuis `backend/`.
2. Démarrer Nuxt avec `npm run dev` depuis `frontend/`.
3. Ouvrir `/terminal`, renseigner le compte SSH du serveur et son mot de passe, puis
   cliquer sur « Connecter ». « Déconnecter » ferme la session SSH.

Les identifiants sont transmis pour cette connexion uniquement. Le frontend ne les
stocke pas et efface le champ du mot de passe après l'envoi. Les commandes et les
raccourcis clavier sont transmis au shell distant ; les réponses ne sont plus simulées.

Les URL publiques peuvent être définies dans `frontend/.env` :

```dotenv
NUXT_PUBLIC_API_BASE=http://localhost:3001
NUXT_PUBLIC_WS_BASE=ws://localhost:3001
```

Pour une publication en HTTPS, utiliser une API HTTPS et une URL `wss://`, avec un
reverse proxy qui transmet les connexions WebSocket vers Nest. Ces variables doivent
aussi être définies lors du build pour autoriser les bonnes origines dans la CSP.
L'origine du frontend doit correspondre à `FRONTEND_ORIGIN` dans le backend.
Ne jamais mettre de mot de passe ou de clé privée dans une variable `NUXT_PUBLIC_*`.

## Vérification des dépendances

```bash
npm audit
npm audit --omit=dev
npm run build
```

Les overrides de `package.json` ciblent uniquement `glob` dans `@vercel/nft`
et `minimatch` dans `readdir-glob`. Ils utilisent les versions corrigées tant
que ces outils de compilation gardent des plages de versions vulnérables.
Le build vérifie notamment le traçage des fichiers de Nitro avec ces versions.

L'alerte faible [GHSA-gcqx-w48m-w2h4 sur deepmerge](https://github.com/advisories/GHSA-gcqx-w48m-w2h4)
reste présente au 7 novembre 2026 : aucun correctif n'est publié pour `deepmerge`
4.3.1. Elle vient de `@rollup/plugin-node-resolve`, utilisé par Nitro, et remonte
dans les paquets Nuxt qui en dépendent. Elle apparaît aussi avec `--omit=dev`,
car Nuxt est déclaré dans les dépendances du projet. On conserve ce signalement
en attendant un correctif amont, sans rétrograder Nuxt ni remplacer la bibliothèque
par un fork non vérifié.

---

# 📌 Roadmap

* [X] Dashboard principal
* [ ] Authentification
* [ ] Découverte des équipements réseau
* [ ] Gestion des caméras
* [ ] Monitoring des serveurs
* [x] Accès SFTP au NAS : parcours, téléchargement, envoi et création de dossiers
* [ ] Terminal distant
* [ ] Notifications temps réel
* [ ] Gestion multi-utilisateurs
* [ ] Déploiement Docker

## Fichiers du NAS

Le panneau **Settings → NAS** configure une connexion SFTP partagée : adresse,
port, identifiant, mot de passe, dossier et empreinte SSH. La configuration se fait
avec `settings.manage` ; le mot de passe est conservé chiffré côté Nest, sans
copie dans le stockage du navigateur. Les boutons permettent de relever l’empreinte,
tester les paramètres et enregistrer la connexion. L’empreinte doit être comparée
à celle du NAS avant utilisation.

La page `/cloud`, accessible par **Fichiers NAS**, affiche les fichiers distants :
parcours des dossiers, fil d’Ariane, tri et téléchargements natifs du navigateur.
Avec `nas.write`, elle propose les envois (100 Mio maximum par fichier, sans
écrasement) et la création de dossiers. `nas.read` est nécessaire pour accéder à
la page. Le statut reflète la connexion SFTP réelle ; les erreurs de connexion et
de transfert sont affichées. L’ancien endpoint Nuxt qui listait le répertoire du
projet a été supprimé.

## Mode présentation

Le mode présentation permet de montrer Atlas sans lancer le backend ni connecter
une infrastructure. Depuis `frontend/`, ajouter dans `.env` :

```dotenv
NUXT_PUBLIC_PRESENTATION_MODE=true
```

Relancer `npm run dev`. Il est également possible de l’activer pour un seul lancement :

```bash
NUXT_PUBLIC_PRESENTATION_MODE=true npm run dev
```

Pour le serveur compilé, fournir la variable au processus Node :

```bash
NUXT_PUBLIC_PRESENTATION_MODE=true node .output/server/index.mjs
```

La valeur par défaut est `false` dans `nuxt.config.ts` et `.env.example`. Repasser
à `false` et relancer le frontend rétablit l’accès à l’API, aux comptes et à SQLite.
Les clés du backend et les contrôles d’accès de Nest ne sont pas modifiés par ce mode.

Un bandeau identifie la présentation sur chaque page. Le dashboard propose des
mesures qui évoluent et un historique de graphiques déjà rempli. Les caméras ont
des aperçus dessinés localement, le LAN renvoie un inventaire fictif et le NAS expose
un partage de démonstration. Le terminal simule quelques commandes sans ouvrir de
session SSH. Le bouton Actualiser du dashboard a été retiré ; les mesures continuent
d’être actualisées automatiquement selon les préférences.

Les actions passent par une API simulée dans le navigateur : ajout/suppression de
caméras, scans, fichiers, utilisateurs et préférences. Elles ne contactent pas le
backend, le réseau local, les flux vidéo ou un NAS réel et ne modifient pas SQLite.
Aucun mot de passe n’est conservé dans les données de présentation. Les envois NAS
ne gardent que les métadonnées ; un téléchargement produit un petit fichier fictif.
Le bandeau permet de réinitialiser la démo ; un rechargement remet aussi les exemples
initiaux. Les données de démonstration restent distinctes des données réelles.
