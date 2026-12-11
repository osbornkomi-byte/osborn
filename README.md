```text
 ██████╗ ███████╗██████╗  ██████╗ ██████╗ ███╗   ██╗
██╔═══██╗██╔════╝██╔══██╗██╔═══██╗██╔══██╗████╗  ██║
██║   ██║███████╗██████╔╝██║   ██║██████╔╝██╔██╗ ██║
██║   ██║╚════██║██╔══██╗██║   ██║██╔══██╗██║╚██╗██║
╚██████╔╝███████║██████╔╝╚██████╔╝██║  ██║██║ ╚████║
 ╚═════╝ ╚══════╝╚═════╝  ╚═════╝ ╚═╝  ╚═╝╚═╝  ╚═══╝

YOUR GIT & GITHUB ASSISTANT — v0.1.1
Publish, manage and maintain your projects with confidence.
```

[![npm version](https://img.shields.io/npm/v/osborn-cli)](https://www.npmjs.com/package/osborn-cli)
[![Node.js >= 22.12.0](https://img.shields.io/node/v/osborn-cli)](https://www.npmjs.com/package/osborn-cli)
[![Documentation](https://img.shields.io/badge/Documentation-En%20ligne-2563EB)](https://osbornkomi-byte.github.io/osborn/)
[![License: MIT](https://img.shields.io/github/license/osbornkomi-byte/osborn)](https://github.com/osbornkomi-byte/osborn/blob/main/LICENSE)
[![GitHub](https://img.shields.io/badge/GitHub-osbornkomi--byte%2Fosborn-181717?logo=github)](https://github.com/osbornkomi-byte/osborn)

**OSBORN** est un assistant CLI interactif open source développé en TypeScript et Node.js. Il simplifie l'utilisation quotidienne de Git et GitHub grâce à une interface guidée en français directement dans votre terminal.

**Documentation officielle :** https://osbornkomi-byte.github.io/osborn/

---

## Table des matières

- [Présentation](#présentation)
- [Fonctionnalités](#fonctionnalités)
- [Prérequis](#prérequis)
- [Installation](#installation)
- [Première utilisation](#première-utilisation)
- [Authentification GitHub](#authentification-github)
- [Commandes disponibles](#commandes-disponibles)
- [Sécurité](#sécurité)
- [Dépannage](#dépannage)
- [Liens utiles](#liens-utiles)
- [Configuration avancée (développeurs et tests)](#configuration-avancée-développeurs-et-tests)
- [Contribution](#contribution)
- [Licence](#licence)

---

## Présentation

Utiliser Git et GitHub en ligne de commande impose souvent de mémoriser de nombreuses syntaxes, de gérer manuellement des identifiants d'authentification et de s'exposer à des erreurs coûteuses : publication accidentelle d'un fichier `.env`, écrasement d'un historique distant, perte de modifications locales ou suppression involontaire d'une branche.

**OSBORN** résout ces difficultés en proposant un parcours clair, vérifié et guidé de bout en bout.

### Public cible

- **Développeurs souhaitant gagner du temps** sur la publication, la synchronisation et la gestion quotidienne de leurs dépôts GitHub.
- **Étudiants, freelances et créateurs de projets** qui veulent publier proprement leur code sans mémoriser toutes les commandes Git.
- **Équipes et mainteneurs** attachés à des garde-fous locaux contre les fuites de secrets et les commandes Git destructrices.

### Plateformes prises en charge

- **Windows** : Windows Terminal, PowerShell 5.1, PowerShell 7+ (*Windows Credential Manager*)
- **macOS** : Terminal, iTerm2, zsh, bash (*macOS Keychain*)
- **Linux** : terminaux POSIX avec trousseau *Secret Service* (`gnome-keyring`, KWallet) ou `keyutils`

---

## Fonctionnalités

- **Analyse automatique des projets** : inspecte le répertoire courant (`process.cwd()`) pour identifier le projet, sa structure, les dossiers volumineux (`node_modules`, `dist`, etc.), les projets imbriqués et l'état Git réel, sans jamais modifier aucun fichier ni exécuter les scripts du projet.
- **Détection des technologies et frameworks** : reconnaît notamment React, Next.js, Vite, Vue.js, Nuxt, Angular, Svelte, SvelteKit, Astro, Express, NestJS, Node.js, TypeScript, Django, Flask, FastAPI, Streamlit, Python, Laravel/PHP, Spring Boot/Java, Go, Rust et Ruby on Rails.
- **Détection des secrets et informations sensibles** : repère localement les fichiers `.env`, clés privées, certificats et motifs de jetons ou mots de passe avant toute publication ou mise à jour, sans jamais afficher leur contenu.
- **Authentification GitHub sécurisée** : connexion directe via **GitHub OAuth Device Flow** avec l'application OAuth officielle d'OSBORN intégrée, sans configuration manuelle et avec stockage natif dans le trousseau système (`@napi-rs/keyring`).
- **Publication initiale d'un projet sur GitHub** : vérifie la sécurité, prépare un `.gitignore` de manière non destructive, initialise Git sur le dossier exact si besoin, crée le premier commit confirmé, crée le dépôt personnel (public ou privé) sur GitHub et pousse le projet en HTTPS sécurisé.
- **Mise à jour d'un dépôt existant** : affiche un résumé clair des fichiers modifiés, ajoutés, supprimés et renommés, propose un aperçu du diff filtré, détecte les divergences avec le dépôt distant avant le push et propose une synchronisation non destructive.
- **Gestion complète des branches Git** : consulte les branches locales, distantes et non fusionnées, crée des branches, bascule en protégeant les modifications locales, fusionne avec détection des conflits, supprime de manière sécurisée (`git branch -d` uniquement, en protégeant la branche active et la branche par défaut) et publie les branches sur GitHub.
- **Interface interactive en terminal** : menus navigables aux flèches directionnelles (`↑` / `↓`), validation par `Entrée`, retours fluides et annulation propre via `Ctrl+C`.
- **Logo, messages et affichage professionnels** : bannière ASCII OSBORN adaptative à la largeur du terminal, tableau de bord réel (`SYSTEM STATUS` et `PROJECT INFORMATION`), indicateurs de progression discrets et messages uniformisés (`[✓]`, `[i]`, `[!]`, `[✗]`, `[↩]`).

---

## Prérequis

- **Node.js `>= 22.12.0`** et **npm**
- **Git** installé et accessible dans le `PATH`
- Un **gestionnaire d'identifiants système actif** :
  - **Windows** : Windows Credential Manager
  - **macOS** : macOS Keychain
  - **Linux** : Secret Service (`gnome-keyring`, KWallet) ou `keyutils`

---

## Installation

Installez OSBORN globalement depuis npm :

```bash
npm install -g osborn-cli
```

La commande globale exposée est **`osborn`**. Aucun clonage du dépôt GitHub n'est nécessaire pour utiliser OSBORN.

Pour désinstaller OSBORN :

```bash
npm uninstall -g osborn-cli
```

---

## Première utilisation

1. Ouvrez un terminal dans le dossier de votre projet.
2. Exécutez :

```bash
osborn
```

3. Choisissez l'action souhaitée dans le menu principal interactif (analyse, première publication, mise à jour, gestion des branches, compte GitHub).
4. Connectez votre compte GitHub lorsque cela est demandé.
5. Suivez les instructions interactives et confirmez chaque opération critique.

Vous pouvez également vérifier rapidement votre installation à tout moment :

```bash
osborn --version
osborn --help
```

---

## Authentification GitHub

À partir de la version **`0.1.1`**, l'authentification GitHub fonctionne immédiatement, sans aucune configuration préalable :

- OSBORN possède sa **propre application OAuth GitHub officielle**.
- Le **Client ID public officiel** est directement intégré au package `osborn-cli`.
- La connexion repose sur le protocole officiel **GitHub Device Flow** (via Octokit).
- Vous n'avez **pas besoin de créer une application OAuth GitHub**.
- Vous n'avez **pas besoin de fournir de Client ID**.
- Vous n'avez **pas besoin de définir `OSBORN_GITHUB_CLIENT_ID`**.
- **Aucun Client Secret** n'est demandé à l'utilisateur ni embarqué dans le package.

### Parcours de connexion

```text
osborn → Gérer mon compte GitHub (ou `osborn auth`) → Connecter mon compte GitHub → Code de vérification → Autorisation sur GitHub
```

1. Lancez `osborn` puis choisissez **Gérer mon compte GitHub** (ou exécutez directement `osborn auth`).
2. Sélectionnez **Connecter mon compte GitHub**.
3. OSBORN affiche l'URL officielle GitHub (https://github.com/login/device) et un code temporaire.
4. Ouvrez cette adresse dans votre navigateur, saisissez le code et validez l'autorisation.
5. OSBORN confirme votre identité et enregistre automatiquement votre session dans le trousseau sécurisé du système.

### Permissions (scopes) demandées

| Scope | Rôle |
| :--- | :--- |
| `read:user` | Identifier votre compte GitHub connecté et consulter les informations publiques du profil. |
| `repo` | Créer vos dépôts personnels (publics ou privés) et pousser vos commits et branches sur GitHub. |

### Déconnexion

Lancez `osborn auth` puis choisissez **Se déconnecter** : la session est supprimée du trousseau système sans modifier ni supprimer aucun dépôt local ou distant.

---

## Commandes disponibles

| Commande | Options | Description |
| :--- | :--- | :--- |
| `osborn` | `-V, --version`<br>`-h, --help` | Affiche l'écran d'accueil et ouvre le menu principal interactif dans le répertoire courant. |
| `osborn start` | `-h, --help` | Démarre l'interface interactive OSBORN (équivalent explicite à `osborn`). |
| `osborn analyze [path]` | `-h, --help` | Analyse le projet dans le répertoire courant (ou le chemin `[path]`) sans rien modifier. |
| `osborn auth` | `-s, --status`<br>`-h, --help` | Gère votre compte GitHub (`--status` affiche uniquement l'état de connexion actuel). |
| `osborn publish` | `-h, --help` | Lance le parcours guidé de première publication d'un projet local sur GitHub. |
| `osborn update` | `-h, --help` | Lance le parcours guidé de mise à jour d'un projet existant sur GitHub. |
| `osborn branches` | `-l, --list`<br>`-h, --help` | Ouvre le gestionnaire interactif des branches Git (`--list` affiche uniquement les branches locales et distantes). |

Exemples rapides :

```bash
osborn --version
osborn --help
osborn analyze
osborn auth --status
osborn branches --list
```

---

## Sécurité

- **Gestion sécurisée des identifiants** : les sessions GitHub sont stockées exclusivement dans le gestionnaire d'identifiants natif du système d'exploitation via `@napi-rs/keyring` (Windows Credential Manager, macOS Keychain, Linux Secret Service). Si le trousseau est indisponible, OSBORN refuse d'écrire le jeton en clair sur disque.
- **Absence totale de Client Secret** : seul le Client ID public officiel du Device Flow est intégré ; aucun Client Secret ni jeton personnel n'est inclus dans le code source ou dans le package npm.
- **Protection contre l'exposition des tokens** : les opérations Git HTTPS (`push`, `fetch`, `pull`) utilisent un mécanisme `GIT_ASKPASS` éphémère qui lit le jeton depuis l'environnement du sous-processus et supprime le script auxiliaire immédiatement après l'opération. Le token n'apparaît jamais dans `.git/config`, dans l'URL du remote, dans les arguments des commandes Git ni dans les logs.
- **Détection locale des secrets** : scanne les fichiers `.env`, clés privées, certificats et motifs sensibles avant publication ou mise à jour, sans afficher leur valeur ni transmettre de fichiers à un service externe.
- **Opérations Git non destructives** : aucune commande destructive automatique (`git push --force`, `git reset --hard`, `git clean -fd`, `git branch -D`).

Pour signaler une vulnérabilité de sécurité, consultez [SECURITY.md](https://github.com/osbornkomi-byte/osborn/blob/main/SECURITY.md).

---

## Dépannage

- **Commande `osborn` introuvable après installation** : vérifiez que le dossier global npm (`npm prefix -g`) figure dans votre `PATH`, puis ouvrez un nouveau terminal.
- **Version de Node.js insuffisante** : OSBORN nécessite **Node.js `>= 22.12.0`**. Vérifiez votre version avec `node -v`.
- **Échec de la connexion GitHub (Device Flow)** : vérifiez votre connexion Internet vers `github.com` et relancez `osborn auth` si le code temporaire a expiré.
- **Trousseau système indisponible** : vérifiez que *Windows Credential Manager* (Windows), *Keychain* (macOS) ou un service *Secret Service* / `keyutils` (Linux) est actif et déverrouillé.
- **Git non détecté** : installez Git et vérifiez que `git --version` répond dans le même terminal.

---

## Liens utiles

- **Dépôt GitHub** : https://github.com/osbornkomi-byte/osborn
- **Package npm (`osborn-cli`)** : https://www.npmjs.com/package/osborn-cli
- **Documentation officielle** : https://osbornkomi-byte.github.io/osborn/
- **Issues et suggestions GitHub** : https://github.com/osbornkomi-byte/osborn/issues
- **Guide de contribution** : [CONTRIBUTING.md](https://github.com/osbornkomi-byte/osborn/blob/main/CONTRIBUTING.md)
- **Politique de sécurité** : [SECURITY.md](https://github.com/osbornkomi-byte/osborn/blob/main/SECURITY.md)

---

## Configuration avancée (développeurs et tests)

Cette option est **exclusivement destinée aux développeurs et contributeurs** souhaitant tester OSBORN avec une autre application OAuth GitHub de test. Les utilisateurs d'OSBORN n'ont jamais besoin de la configurer.

La variable d'environnement optionnelle `OSBORN_GITHUB_CLIENT_ID` permet de surcharger temporairement le Client ID officiel intégré :

```bash
# Exemple uniquement pour les tests de développement
OSBORN_GITHUB_CLIENT_ID="votre_client_id_de_test" osborn auth
```

Si cette variable n'est pas définie (ou vide), OSBORN utilise automatiquement son Client ID OAuth officiel intégré.

---

## Contribution

Pour utiliser OSBORN, installez simplement le package global avec `npm install -g osborn-cli`.

Pour contribuer au code source, aux tests ou à la documentation, consultez le guide complet dans [CONTRIBUTING.md](https://github.com/osbornkomi-byte/osborn/blob/main/CONTRIBUTING.md).

---

## Licence

Distribué sous licence **MIT**. Voir [LICENSE](https://github.com/osbornkomi-byte/osborn/blob/main/LICENSE).
