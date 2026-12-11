```text
 ██████╗ ███████╗██████╗  ██████╗ ██████╗ ███╗   ██╗
██╔═══██╗██╔════╝██╔══██╗██╔═══██╗██╔══██╗████╗  ██║
██║   ██║███████╗██████╔╝██║   ██║██████╔╝██╔██╗ ██║
██║   ██║╚════██║██╔══██╗██║   ██║██╔══██╗██║╚██╗██║
╚██████╔╝███████║██████╔╝╚██████╔╝██║  ██║██║ ╚████║
 ╚═════╝ ╚══════╝╚═════╝  ╚═════╝ ╚═╝  ╚═╝╚═╝  ╚═══╝

YOUR GIT & GITHUB ASSISTANT — v0.1.0
Publish, manage and maintain your projects with confidence.
```

[![npm version](https://img.shields.io/npm/v/osborn-cli)](https://www.npmjs.com/package/osborn-cli)
[![Node.js >= 22.12.0](https://img.shields.io/node/v/osborn-cli)](https://www.npmjs.com/package/osborn-cli)
[![License: MIT](https://img.shields.io/github/license/osbornkomi-byte/osborn)](https://github.com/osbornkomi-byte/osborn/blob/main/LICENSE)
[![GitHub](https://img.shields.io/badge/GitHub-osbornkomi--byte%2Fosborn-181717?logo=github)](https://github.com/osbornkomi-byte/osborn)

**OSBORN** est un outil CLI interactif open source développé en TypeScript et Node.js, conçu pour simplifier l'utilisation quotidienne de Git et GitHub grâce à une interface guidée en français directement dans le terminal.

---

## Table des matières

- [Pourquoi OSBORN ?](#pourquoi-osborn-)
- [Fonctionnalités principales](#fonctionnalités-principales)
- [Plateformes prises en charge](#plateformes-prises-en-charge)
- [Installation](#installation)
- [Première utilisation](#première-utilisation)
- [Commandes disponibles](#commandes-disponibles)
- [Fonctionnement](#fonctionnement)
  - [1. Analyse de projet](#1-analyse-de-projet)
  - [2. Authentification GitHub](#2-authentification-github)
  - [3. Première publication sur GitHub](#3-première-publication-sur-github)
  - [4. Mise à jour d'un dépôt existant](#4-mise-à-jour-dun-dépôt-existant)
  - [5. Gestion des branches Git](#5-gestion-des-branches-git)
  - [6. Sécurité et protection Git](#6-sécurité-et-protection-git)
- [Dépannage](#dépannage)
- [Ressources](#ressources)
- [Contribution](#contribution)
- [Licence](#licence)

---

## Pourquoi OSBORN ?

Utiliser Git et GitHub en ligne de commande demande souvent de mémoriser de nombreuses syntaxes, de gérer des identifiants d'authentification et d'éviter des erreurs coûteuses : publication accidentelle d'un fichier `.env`, écrasement d'un historique distant, perte de modifications locales ou suppression involontaire d'une branche.

OSBORN remplace ces opérations manuelles par un parcours clair et progressif qui :

- analyse automatiquement votre répertoire avant toute action critique ;
- vérifie la présence de secrets potentiels avant chaque commit ou push ;
- demande une confirmation explicite avant chaque opération modifiant votre dépôt local ou GitHub ;
- exclut par conception les commandes Git destructrices.

---

## Fonctionnalités principales

- **Analyse automatique de projet** : identifie le projet, les technologies et frameworks, l'état Git réel (branche, fichiers modifiés/non suivis, remotes) et les fichiers potentiellement sensibles, sans rien modifier.
- **Authentification GitHub via OAuth Device Flow** : connexion guidée depuis le navigateur, sans mot de passe ni Personal Access Token saisi à la main, avec stockage dans le trousseau sécurisé du système d'exploitation.
- **Première publication sur GitHub** : parcours complet incluant détection de secrets, préparation non destructive de `.gitignore`, initialisation Git ciblée, premier commit confirmé, création du dépôt personnel (public ou privé) et push sécurisé.
- **Mise à jour d'un projet existant** : inspection des fichiers modifiés, ajoutés, supprimés ou renommés, aperçu du diff filtré, détection des divergences distantes avant push et synchronisation non destructive.
- **Gestion complète des branches** : consultation des branches locales, distantes et non fusionnées, création, basculement protégé, fusion avec détection des conflits, suppression sécurisée et publication sur GitHub.

---

## Plateformes prises en charge

- **Windows** : Windows Terminal, PowerShell 5.1, PowerShell 7+ (stockage des identifiants via *Windows Credential Manager*)
- **macOS** : Terminal / iTerm2 / zsh / bash (stockage via *macOS Keychain*)
- **Linux** : terminaux POSIX avec trousseau *Secret Service* (`gnome-keyring`, KWallet) ou `keyutils`

---

## Installation

### Prérequis

- **Node.js `>= 22.12.0`** et **npm**
- **Git** installé et accessible dans le `PATH`
- Un **trousseau sécurisé système** actif (Windows Credential Manager, macOS Keychain ou Linux Secret Service)

### Installation globale via npm

```bash
npm install -g osborn-cli
```

La commande globale exposée est **`osborn`**. Aucun clonage du dépôt GitHub n'est nécessaire pour utiliser OSBORN.

### Désinstallation

```bash
npm uninstall -g osborn-cli
```

---

## Première utilisation

Vérifiez l'installation et affichez les commandes disponibles :

```bash
osborn --version
osborn --help
```

Déplacez-vous ensuite dans le dossier de n'importe quel projet et lancez OSBORN :

```bash
osborn
```

OSBORN analyse automatiquement votre répertoire courant (`process.cwd()`), affiche son tableau de bord (`SYSTEM STATUS` et `PROJECT INFORMATION`), puis ouvre le menu principal interactif :

- Navigation au clavier avec les flèches `↑` / `↓` et `Entrée`.
- Annulation ou sortie propre à tout moment avec `Ctrl+C`.

---

## Commandes disponibles

| Commande | Options | Description |
| :--- | :--- | :--- |
| `osborn` | `-V, --version`<br>`-h, --help` | Lance l'écran d'accueil et le menu principal interactif dans le répertoire courant. |
| `osborn start` | `-h, --help` | Démarre l'interface interactive OSBORN (équivalent à `osborn`). |
| `osborn analyze [path]` | `-h, --help` | Analyse le projet du répertoire courant (ou du chemin `[path]`) sans modifier aucun fichier. |
| `osborn auth` | `-s, --status`<br>`-h, --help` | Ouvre la gestion interactive du compte GitHub (`--status` affiche uniquement l'état de connexion). |
| `osborn publish` | `-h, --help` | Lance le parcours guidé de première publication d'un projet local sur GitHub. |
| `osborn update` | `-h, --help` | Lance le parcours guidé de mise à jour d'un projet déjà publié sur GitHub. |
| `osborn branches` | `-l, --list`<br>`-h, --help` | Ouvre le gestionnaire interactif des branches Git (`--list` affiche uniquement la liste des branches locales et distantes). |

---

## Fonctionnement

### 1. Analyse de projet

`osborn analyze [path]` coordonne quatre détecteurs locaux (sans exécuter aucun script du projet et sans requête réseau) :

- **Projet** : identifie le répertoire, les fichiers de configuration (`package.json`, `pyproject.toml`, `requirements.txt`, `Cargo.toml`, `go.mod`, `pom.xml`, `composer.json`, `Gemfile`, `index.html`, `README.md`), les dossiers volumineux (`node_modules`, `dist`, etc.) et d'éventuels projets imbriqués.
- **Technologies** : détecte notamment React, Next.js, Vite, Vue.js, Nuxt, Angular, Svelte, SvelteKit, Astro, Express, NestJS, Node.js, TypeScript, Django, Flask, FastAPI, Streamlit, Python, Laravel/PHP, Spring Boot/Java, Go, Rust et Ruby on Rails.
- **Git** : vérifie la disponibilité de Git, l'état d'initialisation, la branche courante, les commits locaux, les fichiers modifiés/non suivis/supprimés et les remotes (avec masquage automatique des éventuels identifiants dans les URLs).
- **Secrets** : recherche les fichiers `.env`, clés privées, certificats et motifs de jetons/mots de passe sans jamais afficher leurs valeurs.

### 2. Authentification GitHub

OSBORN utilise le protocole officiel **GitHub OAuth Device Flow** (via Octokit) :

1. Enregistrez une **OAuth App** sur GitHub (*Settings → Developer settings → OAuth Apps → New OAuth App*) et activez **Enable Device Flow**.
2. Définissez son Client ID public dans la variable d'environnement `OSBORN_GITHUB_CLIENT_ID` :

**Windows PowerShell :**

```powershell
$env:OSBORN_GITHUB_CLIENT_ID = "votre_client_id_oauth"
osborn auth
```

**macOS / Linux (bash / zsh) :**

```bash
export OSBORN_GITHUB_CLIENT_ID="votre_client_id_oauth"
osborn auth
```

3. OSBORN affiche l'URL officielle de vérification GitHub et un code temporaire à saisir dans votre navigateur, vérifie votre identité et enregistre la session dans le trousseau sécurisé système (`@napi-rs/keyring`).

#### Permissions (scopes) demandées

| Scope | Rôle |
| :--- | :--- |
| `read:user` | Identifier le compte connecté et consulter le profil public. |
| `repo` | Créer des dépôts personnels (publics ou privés) et pousser vos commits et branches. |

Pour vous déconnecter, lancez `osborn auth` puis choisissez **Se déconnecter** : les identifiants sont supprimés du trousseau système sans toucher à vos dépôts locaux ou GitHub.

### 3. Première publication sur GitHub

`osborn publish` vous guide étape par étape :

1. Vérification de la session GitHub active et des permissions requises.
2. Analyse complète du projet local et confirmation.
3. Contrôle de sécurité contre les secrets (blocage si un fichier sensible serait publié ; alerte explicite si un fichier sensible est déjà suivi par Git).
4. Configuration interactive du dépôt GitHub (nom validé, description facultative, visibilité publique ou privée).
5. Préparation locale de Git : initialisation ciblée si nécessaire (branche `main`), proposition non destructive d'ajouts au `.gitignore` existant, puis création confirmée du premier commit.
6. Création du dépôt personnel sur GitHub (sans écraser un dépôt existant) et push sécurisé sur `origin`.

### 4. Mise à jour d'un dépôt existant

`osborn update` vérifie l'état réel de votre dépôt local et du dépôt distant :

- Résume les fichiers modifiés, nouveaux, supprimés et renommés, ainsi que les commits locaux en attente.
- Permet de consulter un aperçu du diff tout en filtrant les fichiers sensibles.
- Re-vérifie l'absence de secrets avant le commit.
- Propose un message de commit modifiable (ou suggéré) et interdit les commits vides.
- Vérifie les divergences avec le dépôt distant avant le push et propose une récupération non destructive sur consentement explicite en cas de commits distants absents localement.

### 5. Gestion des branches Git

`osborn branches` (et `osborn branches --list`) permet de :

- lister les branches locales, distantes, la branche active, la branche par défaut et les branches contenant des commits non fusionnés ;
- créer une branche à partir d'une branche de départ existante avec validation du nom ;
- changer de branche uniquement si aucune modification locale ne risque d'être perdue ;
- fusionner deux branches avec détection des conflits (sans jamais écraser ni choisir automatiquement une version) ;
- supprimer une branche locale déjà fusionnée (`git branch -d` uniquement, en protégeant la branche active et la branche par défaut) ou une branche distante sur confirmation explicite ;
- publier une branche locale sur GitHub et suivre une branche distante.

### 6. Sécurité et protection Git

- **Zéro secret en clair** : le jeton OAuth est stocké uniquement dans le trousseau sécurisé natif (`@napi-rs/keyring`). Si celui-ci est indisponible, OSBORN refuse d'écrire le jeton dans un fichier.
- **Push et fetch HTTPS via `GIT_ASKPASS` éphémère** : le jeton n'est jamais enregistré dans `.git/config`, dans l'URL du remote, dans les arguments des commandes Git ni dans les logs. Le script auxiliaire temporaire lit le jeton depuis l'environnement du sous-processus et est supprimé immédiatement après l'opération.
- **Détection locale des secrets** : analyse les fichiers sensibles sans jamais exposer leur contenu et sans envoyer de code à un service tiers.
- **Respect de l'historique Git** : aucune opération destructive automatique (`git push --force`, `git reset --hard`, `git clean -fd`, `git branch -D`).

Pour signaler une vulnérabilité de sécurité, consultez [SECURITY.md](https://github.com/osbornkomi-byte/osborn/blob/main/SECURITY.md).

---

## Dépannage

- **Commande `osborn` introuvable après installation** : vérifiez que le dossier global npm (`npm prefix -g`) figure dans votre variable `PATH`, puis ouvrez un nouveau terminal.
- **Version de Node.js insuffisante** : OSBORN nécessite **Node.js `>= 22.12.0`**. Vérifiez votre version avec `node -v`.
- **`OSBORN_GITHUB_CLIENT_ID` manquant** : créez une OAuth App GitHub avec *Device Flow* activé et exportez son Client ID public dans `OSBORN_GITHUB_CLIENT_ID` avant d'exécuter `osborn auth`.
- **Trousseau système indisponible** : sous Windows, vérifiez que *Windows Credential Manager* est actif ; sous Linux, assurez-vous qu'un service Secret Service (`gnome-keyring`, KWallet ou `keyutils`) est disponible et déverrouillé.
- **Git non détecté** : installez Git et vérifiez que `git --version` fonctionne dans le même terminal.

---

## Ressources

- **Package npm** : https://www.npmjs.com/package/osborn-cli
- **Dépôt GitHub** : https://github.com/osbornkomi-byte/osborn
- **Signaler un bug ou proposer une idée** : https://github.com/osbornkomi-byte/osborn/issues
- **Guide de contribution** : [CONTRIBUTING.md](https://github.com/osbornkomi-byte/osborn/blob/main/CONTRIBUTING.md)
- **Politique de sécurité** : [SECURITY.md](https://github.com/osbornkomi-byte/osborn/blob/main/SECURITY.md)

---

## Contribution

Pour simplement **utiliser** OSBORN, installez le package globalement via `npm install -g osborn-cli`.

Si vous souhaitez **contribuer au code source** (corrections, nouvelles fonctionnalités, tests ou documentation), consultez [CONTRIBUTING.md](https://github.com/osbornkomi-byte/osborn/blob/main/CONTRIBUTING.md) pour configurer l'environnement de développement local (`npm ci`, `npm run dev`, `npm run build`, `npm run typecheck`, `npm test`).

---

## Licence

Distribué sous licence **MIT**. Voir [LICENSE](https://github.com/osbornkomi-byte/osborn/blob/main/LICENSE).
