<p align="center">
  <a href="http://nestjs.com/" target="blank"><img src="https://nestjs.com/img/logo-small.svg" width="120" alt="Nest Logo" /></a>
</p>

[circleci-image]: https://img.shields.io/circleci/build/github/nestjs/nest/master?token=abc123def456
[circleci-url]: https://circleci.com/gh/nestjs/nest

  <p align="center">A progressive <a href="http://nodejs.org" target="_blank">Node.js</a> framework for building efficient and scalable server-side applications.</p>
    <p align="center">
<a href="https://www.npmjs.com/~nestjscore" target="_blank"><img src="https://img.shields.io/npm/v/@nestjs/core.svg" alt="NPM Version" /></a>
<a href="https://www.npmjs.com/~nestjscore" target="_blank"><img src="https://img.shields.io/npm/l/@nestjs/core.svg" alt="Package License" /></a>
<a href="https://www.npmjs.com/~nestjscore" target="_blank"><img src="https://img.shields.io/npm/dm/@nestjs/common.svg" alt="NPM Downloads" /></a>
<a href="https://circleci.com/gh/nestjs/nest" target="_blank"><img src="https://img.shields.io/circleci/build/github/nestjs/nest/master" alt="CircleCI" /></a>
<a href="https://discord.gg/G7Qnnhy" target="_blank"><img src="https://img.shields.io/badge/discord-online-brightgreen.svg" alt="Discord"/></a>
<a href="https://opencollective.com/nest#backer" target="_blank"><img src="https://opencollective.com/nest/backers/badge.svg" alt="Backers on Open Collective" /></a>
<a href="https://opencollective.com/nest#sponsor" target="_blank"><img src="https://opencollective.com/nest/sponsors/badge.svg" alt="Sponsors on Open Collective" /></a>
  <a href="https://paypal.me/kamilmysliwiec" target="_blank"><img src="https://img.shields.io/badge/Donate-PayPal-ff3f59.svg" alt="Donate us"/></a>
    <a href="https://opencollective.com/nest#sponsor"  target="_blank"><img src="https://img.shields.io/badge/Support%20us-Open%20Collective-41B883.svg" alt="Support us"></a>
  <a href="https://twitter.com/nestframework" target="_blank"><img src="https://img.shields.io/twitter/follow/nestframework.svg?style=social&label=Follow" alt="Follow us on Twitter"></a>
</p>
  <!--[![Backers on Open Collective](https://opencollective.com/nest/backers/badge.svg)](https://opencollective.com/nest#backer)
  [![Sponsors on Open Collective](https://opencollective.com/nest/sponsors/badge.svg)](https://opencollective.com/nest#sponsor)-->

## Description

[Nest](https://github.com/nestjs/nest) framework TypeScript starter repository.

## Project setup

Use Node.js 22.22.3 or later within version 22, Node.js 24.15.0 or later within version 24, or Node.js 26 and later, as required by the Nest CLI's Angular DevKit dependency. Node.js 24.22.2 was used to validate this project.

```bash
$ npm ci
```

## Compile and run the project

```bash
# development
$ npm run start

# watch mode
$ npm run start:dev

# production mode
$ npm run start:prod
```

## Run tests

```bash
# unit tests
$ npm run test

# e2e tests
$ npm run test:e2e

# test coverage
$ npm run test:cov
```

## Terminal SSH

La page Terminal ouvre une vraie session SSH vers la machine qui exécute Nest.
Le navigateur communique avec `ws://localhost:3001/api/terminal` ; Nest ouvre
ensuite le shell SSH sur `127.0.0.1:22`. Il faut donc un serveur SSH actif sur
cette machine. Le terminal dispose des droits du compte Linux utilisé pour la
connexion.

Sur Ubuntu ou Debian, le service est fourni par le paquet `openssh-server`.
Pour un terminal accessible uniquement par Nest, limiter son écoute à
`127.0.0.1:22`. Avec l'activation par socket de systemd, vérifier aussi l'adresse
d'écoute de `ssh.socket` avec `ss -ltn`.

Dans `backend/.env`, renseigner la cible et l'empreinte de sa clé publique :

```dotenv
SSH_HOST=127.0.0.1
SSH_PORT=22
SSH_HOST_FINGERPRINT=SHA256:empreinte_de_la_cle_du_serveur
FRONTEND_ORIGIN=http://localhost:3000
```

Depuis la console de cette machine, obtenir l'empreinte avec :

```bash
ssh-keygen -lf /etc/ssh/ssh_host_ed25519_key.pub -E sha256
```

Copier uniquement la valeur `SHA256:...` dans `SSH_HOST_FINGERPRINT`. La clé
doit correspondre à celle présentée par le serveur SSH. Une empreinte absente,
invalide ou différente bloque la connexion. Redémarrer Nest après avoir modifié
le fichier `.env`.

Depuis la page Terminal, saisir le nom du compte Linux et son mot de passe,
puis se connecter. Les identifiants sont utilisés pour cette session SSH et ne
sont enregistrés ni dans les fichiers du projet ni dans une URL. Aucun mot de
passe SSH n'est nécessaire dans la configuration Nuxt ou Nest.

Le WebSocket utilise le même port que l'API : seul `npm run start:dev` est
nécessaire côté backend, sans ancien serveur terminal séparé. La cible ne peut
pas être changée par le navigateur. Les frappes clavier, les sorties du shell
et le redimensionnement passent par cette connexion ; quitter la page ferme
la session SSH.

Le backend vérifie l'origine exacte `FRONTEND_ORIGIN`, limite le nombre de
connexions et ferme les clients trop lents ou inactifs pendant la connexion.
En production, servir le front en HTTPS et faire passer `/api/terminal` en WSS
par le reverse proxy, avec les en-têtes WebSocket `Upgrade` et `Connection`.

Les tests `npm run test:e2e` ouvrent un serveur SSH temporaire sur une adresse
locale et vérifient le parcours WebSocket, l'authentification, l'empreinte,
les frappes, les sorties et le redimensionnement. Le shell de test est simulé :
aucune commande n'est exécutée sur le système et aucun compte Linux n'est requis.

## Deployment

When you're ready to deploy your NestJS application to production, there are some key steps you can take to ensure it runs as efficiently as possible. Check out the [deployment documentation](https://docs.nestjs.com/deployment) for more information.

Build the API before starting it in production:

```bash
$ npm ci
$ npm run build
$ npm run start:prod
```

On Linux, install the native ARP scanner with `npm run deploy:native`. The script uses `sudo` for installation and grants `cap_net_raw` to the scanner. The account running Nest must belong to the selected group; see `npm run deploy:native -- --help` for the options.

## Dependency security

The targeted npm overrides keep `glob` and `minimatch` on patched versions while Jest's dependencies still request affected releases. Run `npm audit` after updating dependencies and remove these overrides when upstream packages adopt the fixes.

Jest's `jest-config` still depends on `deepmerge` 4.3.1, affected by [GHSA-gcqx-w48m-w2h4](https://github.com/advisories/GHSA-gcqx-w48m-w2h4). No patched version is available as of November 7, 2026. It is used by development tooling, and the production dependency audit is clean. Keep Jest configuration and presets trusted, and update this dependency when a fix is released.

## Observability

In production applications, observability is essential for understanding how your system behaves, detecting issues early, and maintaining reliable performance.

[NestJS Observe](https://observe.nestjs.com) automatically instruments your NestJS application, giving you deep visibility into your system with minimal setup:

- **Distributed tracing:** Follow requests across services and understand how they flow through your system.
- **Waterfall analysis:** Visualize request execution and identify slow operations, bottlenecks, and unexpected delays.
- **Performance analysis:** Analyze application performance in real time and quickly pinpoint areas that need optimization.
- **Metrics:** Track key application and infrastructure metrics to understand system health and performance trends.
- **Logging:** Centralize and correlate logs with traces and other telemetry to make debugging easier.
- **Error tracking:** Detect errors quickly and investigate their root causes with the surrounding context.
- **SLA monitoring:** Track service-level objectives and identify when your application is approaching or exceeding defined thresholds.
- **Alarms and alerts:** Set up alerts for critical errors, performance degradation, SLA violations, and other anomalies so your team can react quickly.

To add it to this project, run this and approve the code it prints at [observe.nestjs.com/link](https://observe.nestjs.com/link) - signing up for free if you have no account:

```bash
$ npx @nestjs/observe link
```

It installs `@nestjs/observe`, wires it into `AppModule` and `main.ts`, and writes the app key and secret into `.env`, which every `nest start` script (`start`, `start:dev`, `start:debug`) then loads. In production, set `OBSERVE_APP_KEY` and `OBSERVE_APP_SECRET` in the environment instead.

Or do it by hand:

```bash
$ npm install @nestjs/observe
```

Then follow the [setup guide](https://docs.nestjs.com/observability/sdk) - it takes a single import and an app key.

The free plan needs no payment details and covers 300,000 events a month. You can also browse the [live demo](https://www.observe-demo.nestjs.com/dashboard) first - the whole dashboard over a busy service's data, with nothing to install.

## Resources

Check out a few resources that may come in handy when working with NestJS:

- Visit the [NestJS Documentation](https://docs.nestjs.com) to learn more about the framework.
- For questions and support, please visit our [Discord channel](https://discord.gg/G7Qnnhy).
- To dive deeper and get more hands-on experience, check out our official video [courses](https://courses.nestjs.com/).
- Auto-instrument your application with [NestJS Observe](https://observe.nestjs.com). Distributed tracing, metrics, and logging made easy. Error tracking and performance monitoring for your NestJS applications.
- Visualize your application graph and interact with the NestJS application in real-time using [NestJS Devtools](https://devtools.nestjs.com).
- Need help with your project (part-time to full-time)? Check out our official [enterprise support](https://enterprise.nestjs.com).
- To stay in the loop and get updates, follow us on [X](https://x.com/nestframework) and [LinkedIn](https://linkedin.com/company/nestjs).
- Looking for a job, or have a job to offer? Check out our official [Jobs board](https://jobs.nestjs.com).

## Support

Nest is an MIT-licensed open source project. It can grow thanks to the sponsors and support by the amazing backers. If you'd like to join them, please [read more here](https://docs.nestjs.com/support).

## Stay in touch

- Author - [Kamil Myśliwiec](https://twitter.com/kammysliwiec)
- Website - [https://nestjs.com](https://nestjs.com/)
- Twitter - [@nestframework](https://twitter.com/nestframework)

## License

Nest is [MIT licensed](https://github.com/nestjs/nest/blob/master/LICENSE).

## Dashboard serveur

`GET /api/metrics` fournit les métriques de la machine qui exécute Nest : CPU
(échantillon de 250 ms), RAM système, durée de fonctionnement, interfaces IPv4 et
stockage du volume contenant le backend. Le chemin du volume est configurable avec
`METRICS_DISK_PATH`. Un volume inaccessible est renvoyé comme `null` sans bloquer
les autres mesures. La RAM utilisée correspond à total moins mémoire libre du système.

Le dashboard actualise les mesures selon les préférences du compte (cinq secondes
et dix minutes d’historique par défaut). Cet historique est remis à zéro à son ouverture ; il
n'est pas enregistré en base. Les erreurs sont affichées et les anciennes valeurs
restent horodatées. Le résumé du dernier scan LAN est partagé entre pages pour la
session Nuxt, sans relancer automatiquement de scan.


## SQLite, comptes et préférences

Le module `node:sqlite` de Node 24 stocke les comptes, les sessions, les préférences
personnelles, les réglages partagés et les caméras dans `backend/data/atlas.sqlite`.
Sous Node 24, le pilote peut afficher un avertissement expérimental. Aucun serveur
de base de données supplémentaire n'est nécessaire. `ATLAS_DB_PATH` permet de
choisir un autre emplacement privé. Le dossier `data/` reste hors du suivi Git ;
SQLite utilise le mode WAL. Pour une sauvegarde simple, arrêter Nest avant de
copier ce dossier. Une future migration PostgreSQL nécessitera d'adapter l'accès SQL.

Premier démarrage : lancer Nest et Nuxt, puis ouvrir `http://localhost:3000/login`.
Depuis la racine du dépôt, lire la clé d'initialisation privée avec :

```bash
cat backend/data/initial-admin-token
```

Créer un compte avec un nom d'affichage, un identifiant local (lettres, chiffres,
point, tiret ou underscore) et un mot de passe d'au moins 12 caractères. La clé
n'autorise l'initialisation que tant qu'aucun compte n'existe. Ne jamais la mettre
sur le front ou dans Git. Aucun e-mail n'est demandé. Les mots de passe sont hachés
avec scrypt et un sel aléatoire ; les identifiants de session aléatoires sont hachés
en base. Les cookies sont HttpOnly/SameSite=Lax, Secure en mode production.

Toutes les routes de données nécessitent une session ; les mutations vérifient
l'origine `FRONTEND_ORIGIN` et les opérations sensibles vérifient les permissions.
Les routes publiques sont `/api/health`, `/api/auth/status`, `/api/auth/setup` et
`/api/auth/login`. Le premier administrateur gère ensuite les comptes dans Settings.
Le dernier administrateur actif et le compte administrateur courant sont protégés
contre leur suppression ou leur rétrogradation. Modifier les droits ou le mot de
passe révoque les sessions, y compris les connexions SSH ouvertes.

API : `GET/PATCH /api/settings`, `GET/POST/PATCH/DELETE /api/users`,
`GET/POST/DELETE /api/cameras`, et `/api/auth/{me,login,logout,password,status,setup}`.
Les préférences sont isolées par compte. `instanceName`, `scanTimeout` (5–65 s) et
`idleMinutes` sont partagés et modifiables uniquement avec `settings.manage`.
Les seuils d'alerte et préférences visuelles sont personnels. Le délai SSH est
contrôlé côté serveur, avec une vérification toutes les quinze secondes.

En cas de perte du mot de passe administrateur, depuis la machine du backend :

```bash
cd backend
npm run admin:reset -- identifiant
```

Cette commande nécessite l'accès au fichier SQLite, génère un nouveau mot de passe
et ferme les sessions du compte. Aucun service d'e-mail n'est utilisé.

## NAS par SFTP

Le module `NasModule` connecte Atlas au service SFTP du NAS via `ssh2` (déjà utilisé
pour le terminal). Le navigateur passe par Nest ; aucune installation de client FTP
ni aucun montage réseau n’est nécessaire sur la machine qui lance Atlas.

1. Activer SFTP sur le NAS et préparer un compte ayant accès au dossier voulu.
2. Dans **Settings → NAS**, saisir l’adresse ou le nom d’hôte, le port (22 par
   défaut), l’identifiant, le mot de passe et le chemin du dossier tel qu’il apparaît
   dans SFTP. Avec un compte chrooté, ce chemin peut être `/`.
3. Récupérer l’empreinte SSH, la comparer à la clé du serveur affichée dans
   l’administration ou la console du NAS, puis tester et enregistrer la connexion.
4. Ouvrir **Fichiers NAS** dans le menu pour parcourir le partage, télécharger un
   fichier, envoyer un fichier ou créer un dossier.

La configuration est commune à l’instance et nécessite `settings.manage`.
`nas.read` autorise le parcours et le téléchargement ; `nas.write` autorise les
envois et la création de dossiers. L’interface d’administration permet d’accorder
ces droits aux comptes existants. Les nouveaux profils Lecteur incluent la lecture,
les nouveaux profils Opérateur incluent la lecture et l’écriture.

Le mot de passe est chiffré avec AES-256-GCM dans la table SQLite `nas_settings`.
Il n’est jamais renvoyé par l’API ; laisser son champ vide conserve le secret déjà
enregistré pour le même serveur, port et identifiant. La clé locale `nas-secret.key`
est créée à côté de la base avec des permissions `0600`. Pour restaurer une
installation, sauvegarder cette clé avec la base (et la conserver privée).

L’empreinte SSH est vérifiée avant l’authentification. Les chemins demandés sont
résolus sur le NAS et contrôlés pour rester dans le dossier partagé, y compris les
liens symboliques. Les accès restent également soumis aux permissions du compte NAS.
Les fichiers sont transférés en flux ; les envois sont limités à **100 Mio**, sans
remplacement d’un fichier existant. Chaque opération ferme sa connexion ; les
transferts ont un délai maximal de cinq minutes. Un dossier affiche au maximum
5 000 éléments. Le retrait de la configuration ne supprime aucun fichier distant.

API : `GET/PATCH/DELETE /api/nas/config`, `POST /api/nas/fingerprint`,
`POST /api/nas/test`, `GET /api/nas/status`, `GET /api/nas/files?path=/`,
`GET /api/nas/download?path=/fichier`, `POST /api/nas/files?path=/&name=fichier`
(corps `application/octet-stream`) et `POST /api/nas/folders` (`{path,name}`).

Les tests `test/nas.e2e-spec.ts` démarrent un vrai serveur SSH/SFTP de test limité
à un dossier temporaire. Ils couvrent les droits, la vérification de clé, le secret
chiffré, les parcours, les transferts, les tentatives de sortie du partage et la
persistance après redémarrage, sans utiliser un NAS réel.
