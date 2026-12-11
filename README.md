# OSBORN

**YOUR GIT & GITHUB ASSISTANT**  
*Publish, manage and maintain your projects with confidence.*

OSBORN est un outil CLI moderne et interactif développé en TypeScript et Node.js, conçu pour simplifier l'utilisation quotidienne de Git et GitHub grâce à des parcours guidés en français.

---

## Pourquoi OSBORN ?

Utiliser Git et GitHub en ligne de commande impose souvent de mémoriser de nombreuses commandes, de gérer manuellement les tokens d'authentification et de risquer des erreurs coûteuses (envoi accidentel d'un fichier `.env`, conflits non anticipés, perte de modifications locales ou suppression involontaire d'une branche).

OSBORN répond à ces problèmes en offrant :

- Un assistant interactif lisible et guidé de bout en bout.
- Une analyse automatique de votre projet avant chaque action critique.
- Des garde-fous de sécurité actifs contre les fuites de secrets et les opérations Git destructrices.

---

## Fonctionnalités principales

- **Analyse automatique de projet (`osborn analyze`)** : identifie le projet, les technologies (React, Next.js, Vite, Vue, Angular, Svelte, Astro, Express, NestJS, Node.js, Python/Django/Flask/FastAPI/Streamlit, Laravel, Spring Boot, Go, Rust, Ruby on Rails), l'état Git réel et les fichiers potentiellement sensibles.
- **Authentification GitHub sécurisée (`osborn auth`)** : connexion via **GitHub OAuth Device Flow** (sans mot de passe ni Personal Access Token manuel) et stockage natif dans le trousseau sécurisé du système (`@napi-rs/keyring`).
- **Première publication sur GitHub (`osborn publish`)** : vérification de sécurité, préparation non destructive de `.gitignore`, initialisation Git ciblée, premier commit confirmé, création du dépôt personnel (public ou privé) via Octokit et push sécurisé via `GIT_ASKPASS` éphémère.
- **Mise à jour d'un projet existant (`osborn update`)** : résumé des changements (modifiés, ajoutés, supprimés, renommés), aperçu de diff filtré, détection des divergences distantes avant push et synchronisation non destructive sur consentement explicite.
- **Gestion complète des branches (`osborn branches`)** : affichage local/distant et commits non fusionnés, création, basculement protégé, fusion avec détection des conflits, suppression sécurisée (`git branch -d` uniquement, protection de la branche active et de la branche par défaut) et publication sur GitHub.

---

## Prérequis

- **Node.js `>= 22.12.0`** et **npm**
- **Git** installé et accessible dans le `PATH`
- **Trousseau système actif** :
  - **Windows** : Windows Credential Manager
  - **macOS** : macOS Keychain
  - **Linux** : Secret Service (D-Bus / `gnome-keyring` / KWallet) ou `keyutils`

---

## Installation globale (npm — à venir)

> **Statut** : le package npm **`osborn-cli`** (commande globale `osborn`) est préparé et testé localement, mais sa publication sur le registre public npm est **à venir**.

Dès la publication disponible, l'installation globale s'effectuera via :

```powershell
npm install -g osborn-cli
```

En attendant la publication npm, vous pouvez compiler et installer OSBORN localement depuis les sources :

```powershell
git clone https://github.com/osbornkomi-byte/osborn.git
cd osborn
npm install
npm run build
npm pack
npm install -g .\osborn-cli-0.1.0.tgz
```

---

## Première utilisation

Placez-vous dans le répertoire de n'importe quel projet et lancez :

```powershell
osborn
```

OSBORN analyse automatiquement votre répertoire courant (`process.cwd()`), affiche son tableau de bord (`SYSTEM STATUS` et `PROJECT INFORMATION`), puis ouvre le menu principal interactif (flèches `↑`/`↓`, `Entrée`, et `Ctrl+C` pour quitter proprement à tout moment).

---

## Authentification GitHub

OSBORN utilise le protocole officiel **GitHub OAuth Device Flow**.

1. Enregistrez une **OAuth App** sur GitHub (*Settings → Developer settings → OAuth Apps → New OAuth App*) et activez **« Enable Device Flow »**.
2. Définissez son Client ID public dans la variable d'environnement `OSBORN_GITHUB_CLIENT_ID` :

**Windows PowerShell :**

```powershell
$env:OSBORN_GITHUB_CLIENT_ID = "votre_client_id_oauth"
osborn
```

**macOS / Linux (bash / zsh) :**

```bash
export OSBORN_GITHUB_CLIENT_ID="votre_client_id_oauth"
osborn
```

### Scopes demandés

| Scope | Utilisation |
| :--- | :--- |
| `read:user` | Identifier le compte connecté et consulter les informations publiques du profil. |
| `repo` | Créer des dépôts personnels publics ou privés et pousser vos projets/branches sur GitHub. |

Pour vous déconnecter, ouvrez **Gérer mon compte GitHub** (ou `osborn auth`) puis sélectionnez **Se déconnecter**. Aucun dépôt local ou distant n'est supprimé.

---

## Commandes disponibles

| Commande | Description |
| :--- | :--- |
| `osborn` | Affiche l'écran d'accueil et ouvre le menu principal interactif dans le dossier courant. |
| `osborn start` | Équivalent explicite à `osborn`. |
| `osborn analyze [path]` | Analyse un projet local (technologies, état Git, fichiers sensibles) sans rien modifier. |
| `osborn auth` | Ouvre la gestion interactive de votre compte GitHub. |
| `osborn auth --status` | Affiche uniquement l'état de connexion GitHub actuel. |
| `osborn publish` | Lance le parcours guidé de première publication sur GitHub. |
| `osborn update` | Lance le parcours guidé de mise à jour d'un projet déjà publié. |
| `osborn branches` | Ouvre le gestionnaire interactif des branches Git. |
| `osborn branches --list` | Affiche rapidement les branches locales, distantes et non fusionnées. |
| `osborn --version` | Affiche la version installée (`0.1.0`). |
| `osborn --help` | Affiche l'aide complète des commandes. |

---

## Sécurité

- **Zéro secret en clair** : les sessions OAuth sont enregistrées uniquement dans le trousseau sécurisé du système (`@napi-rs/keyring`). Si celui-ci est indisponible, OSBORN refuse d'écrire le jeton dans un fichier.
- **Push HTTPS sécurisé (`GIT_ASKPASS`)** : le jeton n'apparaît jamais dans `.git/config`, dans l'URL du remote, dans les arguments de commande Git ni dans les logs.
- **Détection locale des secrets** : scanne les fichiers `.env`, clés privées, certificats et jetons sans jamais afficher leurs valeurs.
- **Protection de l'historique Git** : aucune commande destructive automatique (`git push --force`, `git reset --hard`, `git clean -fd`, `git branch -D`).

Pour signaler une vulnérabilité, consultez [SECURITY.md](SECURITY.md).

---

## Tests

Le projet dispose d'une suite automatisée complète (unitaires et intégration Git en dépôts temporaires isolés) exécutée avec Vitest :

```powershell
npm run build
npm run typecheck
npm test
```

---

## Contributions

Les contributions sont les bienvenues ! Consultez [CONTRIBUTING.md](CONTRIBUTING.md) pour installer l'environnement de développement, lancer les tests et proposer une Pull Request.

---

## Licence

Distribué sous licence **MIT**. Voir [LICENSE](LICENSE).
