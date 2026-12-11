# Sécurité et garde-fous

La protection de vos identifiants GitHub, la prévention des fuites de secrets et la préservation de votre historique Git sont au cœur de l'architecture d'OSBORN.

## 1. OAuth Device Flow officiel sans aucun Client Secret

- OSBORN s'authentifie sur GitHub via le protocole officiel **OAuth Device Flow** avec son Client ID public intégré.
- **Aucun Client Secret** n'est intégré dans le code source, embarqué dans le package npm ou demandé à l'utilisateur.
- Vous ne saisissez jamais votre mot de passe GitHub dans OSBORN et vous n'avez jamais à copier de Personal Access Token.
- Les permissions sont strictement limitées à `read:user` et `repo`.

## 2. Stockage natif dans le trousseau système (`@napi-rs/keyring`)

Dans `src/security/credential-manager.ts`, OSBORN confie le stockage de session exclusivement au gestionnaire d'identifiants sécurisé de votre système d'exploitation :

- **Windows** : Windows Credential Manager
- **macOS** : Trousseau macOS (Keychain)
- **Linux** : Secret Service (`gnome-keyring` / KWallet) ou `keyutils`

::: danger Politique de refus en cas d'indisponibilité
Si le gestionnaire sécurisé de votre système est indisponible ou verrouillé, OSBORN **refuse d'enregistrer votre jeton en clair**. Il n'écrit jamais votre token dans `.env`, `package.json` ou un fichier JSON non chiffré.
:::

## 3. Authentification Git HTTPS éphémère (`GIT_ASKPASS`)

Pour les opérations Git distantes (`push`, `fetch`, `pull`, suppression d'une branche distante), OSBORN authentifie HTTPS à l'aide d'un script auxiliaire `GIT_ASKPASS` temporaire :

- Le script lit le jeton **uniquement depuis l'environnement du sous-processus** (`OSBORN_GIT_ASKPASS_TOKEN`) : le token n'est jamais écrit sur disque, jamais stocké dans `.git/config`, jamais placé dans l'URL du remote et jamais transmis dans les arguments de commande.
- Le dossier temporaire et le script sont supprimés immédiatement dans un bloc `finally` dès la fin, l'échec ou l'annulation de la commande Git.

## 4. Masquage automatique des journaux et erreurs

La fonction `redactSensitiveData()` (`src/security/credential-manager.ts`) filtre les messages d'erreur et les journaux contre les motifs de jetons GitHub connus (`ghp_*`, `gho_*`, `ghu_*`, `ghs_*`, `ghr_*`, `github_pat_*`, `Bearer ...`, `access_token=...`) ainsi que tout secret connu en mémoire, en les remplaçant par `[REDACTED]`.

De même, `GitDetector` nettoie automatiquement les URLs de dépôts distants avant tout affichage afin de masquer d'éventuels identifiants intégrés.

## 5. Détection locale des secrets (`SecretsDetector`)

Avant chaque commit ou envoi vers GitHub, OSBORN analyse localement les fichiers du projet pour repérer :

- Les fichiers `.env` et fichiers d'environnement (tout en respectant les fichiers d'exemple sûrs comme `.env.example`).
- Les clés privées et certificats (`.pem`, `.key`, clés SSH privées).
- Les clés API, jetons et affectations d'identifiants.

OSBORN **n'affiche jamais la valeur des secrets détectés**, n'envoie aucun fichier à un service externe et bloque la publication si un fichier sensible risque d'être inclus. Si un secret figure déjà dans l'historique Git, OSBORN vous avertit explicitement que l'ajout au `.gitignore` ne suffit pas à effacer les anciens commits.

## 6. Politique Git non destructive

OSBORN interdit par conception les commandes Git destructrices automatiques :

- Jamais de `git push --force`
- Jamais de `git reset --hard`
- Jamais de `git clean -fd`
- Jamais de `git branch -D` (utilise uniquement `git branch -d` avec vérification Git stricte de fusion)
- Aucun écrasement d'un `.gitignore` existant ni remplacement silencieux d'un remote `origin` existant

## Signaler une vulnérabilité

**Ne publiez jamais de vulnérabilité de sécurité, de Client Secret, de token GitHub, de clé privée ou de fichier `.env` dans une Issue publique ou une Pull Request.**

Signalez toute faille en privé via **GitHub Private Vulnerability Reporting** :

1. Ouvrez [osbornkomi-byte/osborn](https://github.com/osbornkomi-byte/osborn).
2. Accédez à **Security → Advisories → Report a vulnerability**.
3. Décrivez clairement le problème, les étapes de reproduction et votre environnement (`osborn --version`, OS, `node -v`, `git --version`).

Consultez [SECURITY.md](https://github.com/osbornkomi-byte/osborn/blob/main/SECURITY.md) pour la politique complète.
