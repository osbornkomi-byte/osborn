# FAQ et dépannage

## Questions générales

### Dois-je créer une application OAuth GitHub ou un Personal Access Token ?

**Non.** Depuis la version `0.1.1`, OSBORN embarque le Client ID public de son application OAuth GitHub officielle. Il vous suffit de lancer `osborn` (ou `osborn auth`), de valider le code de vérification dans votre navigateur sur `https://github.com/login/device`, et votre compte est connecté.

### Dois-je configurer `OSBORN_GITHUB_CLIENT_ID` ou un Client Secret ?

- **Utilisateurs** : jamais. Aucune variable d'environnement n'est nécessaire pour utiliser OSBORN.
- **Client Secret** : OSBORN n'utilise et ne demande jamais de Client Secret.
- **Développeurs / contributeurs** : `OSBORN_GITHUB_CLIENT_ID` reste uniquement disponible en surcharge optionnelle pour les tests sur une application OAuth de développement distincte.

### OSBORN agit-il dans son dossier d'installation npm ou dans mon dossier de projet ?

OSBORN travaille toujours dans votre **répertoire courant** (`process.cwd()`). Placez-vous simplement dans le dossier de votre projet (`cd chemin/vers/projet`) puis lancez `osborn` ou `osborn analyze`.

---

## Sécurité et protection Git

### Où est stocké mon jeton d'authentification GitHub ?

Exclusivement dans le gestionnaire d'identifiants sécurisé natif de votre système via `@napi-rs/keyring` :

- **Windows** : Windows Credential Manager
- **macOS** : Trousseau macOS (Keychain)
- **Linux** : Secret Service (`gnome-keyring` / KWallet) ou `keyutils`

Il n'est jamais écrit dans `.git/config`, dans `.env` ni dans un fichier JSON en clair.

### OSBORN peut-il écraser mon historique Git ou faire un push forcé ?

**Non.** OSBORN interdit par conception les commandes Git destructrices (`git push --force`, `git reset --hard`, `git clean -fd`, `git branch -D`). Si votre branche distante a divergé, OSBORN interrompt le push et vous propose une synchronisation non destructive.

### Pourquoi OSBORN a-t-il refusé de supprimer une branche locale ?

OSBORN refuse de supprimer une branche locale dès qu'une de ces protections s'applique :

1. La branche est actuellement active.
2. La branche est la branche par défaut du dépôt (ex. `main`).
3. Git indique que la branche contient encore des commits non fusionnés par rapport à la branche de référence (OSBORN utilise uniquement `git branch -d` et bloque par sécurité si la vérification Git échoue).

---

## Dépannage courant

### La commande `osborn` est introuvable après `npm install -g osborn-cli`

1. Vérifiez le dossier d'installation global de npm :
   ```bash
   npm prefix -g
   ```
2. Ajoutez ce répertoire (ou `<prefix>/bin` sur macOS/Linux) à votre variable `PATH`.
3. Ouvrez un nouveau terminal et lancez `osborn --version`.

### Erreur de version de Node.js

OSBORN nécessite **Node.js `>= 22.12.0`**. Vérifiez votre version avec `node -v` et mettez Node.js à jour si nécessaire.

### Gestionnaire sécurisé d'identifiants indisponible

- **Windows** : vérifiez que le service *Windows Credential Manager* est actif.
- **macOS** : vérifiez que votre trousseau de session (*Keychain*) est déverrouillé.
- **Linux** : assurez-vous qu'un service *Secret Service* (`gnome-keyring` ou KWallet via D-Bus) ou `keyutils` est disponible et déverrouillé.

### Le code de vérification Device Flow a expiré

Les codes Device Flow GitHub expirent après environ 15 minutes. Relancez simplement `osborn auth` pour obtenir un nouveau code.

### Besoin d'aide supplémentaire ?

Ouvrez un ticket en précisant votre environnement (`osborn --version`, `node -v`, `git --version`, système d'exploitation) sur [GitHub Issues](https://github.com/osbornkomi-byte/osborn/issues) — sans jamais coller de token, de contenu `.env` ni de clé privée.
