# `osborn publish` & `osborn update`

OSBORN propose deux commandes dédiées pour envoyer un nouveau projet ou publier les évolutions d'un projet déjà hébergé sur GitHub.

---

## `osborn publish`

Vous guide étape par étape pour publier un projet local dans un **nouveau dépôt personnel sur GitHub**.

### Syntaxe

```bash
osborn publish
```

### Options

| Option | Description |
| :--- | :--- |
| `-h, --help` | Affiche l'aide de la commande. |

### Résumé du parcours

1. Vérifie votre session GitHub et les permissions requises (`read:user`, `repo`).
2. Lance l'analyse complète du projet dans `process.cwd()` et demande votre confirmation.
3. Exécute le détecteur de secrets et bloque la publication si un fichier sensible serait envoyé.
4. Demande le nom du dépôt (validé), une description facultative et la visibilité (`Public` ou `Privé`).
5. Initialise Git localement si nécessaire (`main`), propose des ajouts non destructifs au `.gitignore` et confirme le premier commit.
6. Crée le dépôt personnel sur GitHub via Octokit sans jamais écraser un dépôt existant.
7. Configure `origin` en toute sécurité et effectue le push via `GIT_ASKPASS` éphémère.

Consultez [Première publication sur GitHub](/features/github-publication) pour le guide détaillé.

---

## `osborn update`

Vous guide pour examiner vos changements locaux, créer un commit, vérifier l'état du dépôt distant et envoyer vos mises à jour sur un **dépôt GitHub déjà publié**.

### Syntaxe

```bash
osborn update
```

### Options

| Option | Description |
| :--- | :--- |
| `-h, --help` | Affiche l'aide de la commande. |

### Résumé du parcours

1. Vérifie le dépôt Git local, la branche active, le remote `origin` et l'accès au dépôt GitHub.
2. Liste les fichiers modifiés, ajoutés, supprimés et renommés ainsi que les commits locaux en attente.
3. Propose un aperçu filtré du diff (masquant les fichiers sensibles).
4. Relance `SecretsDetector` avant le commit et bloque l'envoi si de nouveaux secrets sont détectés.
5. Demande un message de commit (message suggéré, message personnalisé ou annulation).
6. Vérifie les divergences distantes avant le push et propose une récupération non destructive (`git pull`) sur consentement explicite si le dépôt distant contient des commits absents localement.
7. Pousse de manière sécurisée via `GIT_ASKPASS` éphémère (sans jamais utiliser `--force`).

Consultez [Mise à jour d'un dépôt existant](/features/repository-update) pour plus de détails.
