# Première publication sur GitHub

Le moteur de **première publication sur GitHub** (`osborn publish` ou **Première publication sur GitHub** dans le menu principal) vous accompagne de bout en bout pour publier un projet local sur votre compte GitHub personnel sans mémoriser les commandes Git.

## Parcours guidé étape par étape

### Étape 1 — Vérification de la session GitHub

OSBORN vérifie que vous êtes connecté à GitHub avec une session valide disposant des permissions `read:user` et `repo`. Si ce n'est pas le cas, OSBORN vous propose de lancer immédiatement la connexion via Device Flow.

### Étape 2 — Analyse du projet local

OSBORN exécute l'[Analyse de projet](/features/project-analysis) complète sur votre répertoire courant et vous présente un résumé clair (nom, technologies, état Git, branche, remotes) avant de vous demander confirmation.

### Étape 3 — Contrôle de sécurité et détection des secrets

Avant d'indexer le moindre fichier, OSBORN recherche les fichiers sensibles et secrets potentiels :

- Propose d'exclure les dossiers volumineux ou générés (`node_modules`, `dist`, `build`, `.venv`, `venv`, `__pycache__`, `.next`, `coverage`) via `.gitignore` sur confirmation.
- Bloque la publication si un secret détecté risque d'être envoyé dans le commit.
- Vous avertit explicitement si un fichier sensible est **déjà suivi dans l'historique Git**, en précisant que l'ajouter au `.gitignore` seul ne nettoie pas les anciens commits.

### Étape 4 — Configuration du dépôt GitHub

Vous renseignez de manière interactive les informations de votre futur dépôt personnel :

1. **Nom du dépôt** (prérempli avec le nom du dossier courant et validé contre les caractères interdits).
2. **Description facultative**.
3. **Visibilité** : Public ou Privé.

OSBORN affiche un récapitulatif complet et attend votre confirmation explicite avant de créer le dépôt.

### Étape 5 — Préparation locale de Git

- **Si Git n'est pas initialisé** : exécute `git init` exactement dans le dossier du projet (jamais dans un dossier parent) avec `main` comme branche initiale.
- **Si Git est déjà initialisé** : réutilise votre dépôt existant sans jamais supprimer son historique ni écraser ses remotes.
- **Préparation non destructive de `.gitignore`** : si `.gitignore` existe déjà, OSBORN ne l'écrase jamais ; il propose uniquement les ajouts utiles et demande votre accord avant de le compléter.
- **Premier commit** : crée un commit initial uniquement si nécessaire, après confirmation, et interdit les commits vides.

### Étape 6 — Création sur GitHub et envoi sécurisé

- Crée votre dépôt personnel via Octokit sans initialiser de fichiers distants conflictuels (`auto_init: false`).
- Refuse d'écraser un dépôt qui existe déjà sous le même nom.
- Configure le remote `origin` proprement (sans jamais remplacer silencieusement un `origin` pointant vers un autre dépôt).
- Envoie la branche en HTTPS grâce au mécanisme éphémère **`GIT_ASKPASS`** : votre jeton GitHub n'apparaît jamais dans `.git/config`, dans l'URL du remote, dans les arguments de commande ni dans les journaux.

### Étape 7 — Résultat de la publication

Une fois l'envoi terminé, OSBORN affiche l'URL de votre dépôt GitHub et vous propose de l'ouvrir directement dans votre navigateur, de revenir au menu principal ou de quitter proprement.
