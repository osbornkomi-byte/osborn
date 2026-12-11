# Prérequis

Avant d'installer **OSBORN** (`osborn-cli` `v0.1.1`), vérifiez que votre environnement dispose des éléments suivants.

## Logiciels requis

### 1. Node.js `>= 22.12.0`

OSBORN nécessite **Node.js `22.12.0` ou une version supérieure** (déclaré dans `package.json#engines.node`) ainsi que `npm`.

Vérifiez vos versions installées :

```bash
node -v
npm -v
```

### 2. Git

OSBORN agit sur de véritables dépôts Git locaux via votre binaire `git`. Vérifiez que Git est installé et accessible dans votre `PATH` :

```bash
git --version
```

::: info Git absent ?
Si Git n'est pas installé, `osborn analyze` continue d'analyser votre dossier, vos technologies et vos fichiers sensibles tout en vous indiquant que Git doit être installé avant les opérations de dépôt.
:::

### 3. Gestionnaire d'identifiants système actif

OSBORN n'enregistre jamais votre jeton OAuth GitHub en clair dans un fichier. Votre session est stockée exclusivement via `@napi-rs/keyring` dans le trousseau sécurisé natif de votre système :

| Système d'exploitation | Gestionnaire d'identifiants |
| :--- | :--- |
| **Windows** | Windows Credential Manager |
| **macOS** | Trousseau macOS (Keychain) |
| **Linux** | Secret Service (`gnome-keyring` / KWallet via D-Bus) ou `keyutils` |

## Plateformes et terminaux pris en charge

- **Windows** : Windows Terminal, PowerShell 5.1, PowerShell 7+
- **macOS** : Terminal, iTerm2, `zsh`, `bash`
- **Linux** : terminaux POSIX courants (`bash`, `zsh`, `fish`)

OSBORN adapte automatiquement sa bannière ASCII/Unicode, ses couleurs et sa mise en page à la largeur de votre terminal.

## Compte GitHub

Un simple compte GitHub suffit pour vous authentifier dans votre navigateur lors du flux Device Flow :

- Vous n'avez **pas besoin** de créer une application OAuth GitHub.
- Vous n'avez **pas besoin** de générer un Personal Access Token (PAT).
- Vous n'avez **pas besoin** d'installer GitHub CLI (`gh`).
