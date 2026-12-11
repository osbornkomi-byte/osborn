# Démarrage rapide

Une fois `osborn-cli` installé globalement, vous pouvez lancer `osborn` dans n'importe quel dossier de projet. OSBORN travaille toujours sur votre **répertoire courant** (`process.cwd()`), jamais sur son propre dossier d'installation npm.

## Prise en main en 5 étapes

### 1. Ouvrez un terminal dans le dossier de votre projet

```bash
cd chemin/vers/votre-projet
```

### 2. Lancez OSBORN

```bash
osborn
```

### 3. Consultez le tableau de bord de démarrage

OSBORN affiche sa bannière ainsi que deux encadrés de diagnostic en temps réel :

- **SYSTEM STATUS** : état d'initialisation d'OSBORN, version de Git détectée, statut réel de votre connexion GitHub et disponibilité de l'analyseur de projet.
- **PROJECT INFORMATION** : nom du projet détecté, chemin du dossier, technologies identifiées, branche Git active et état de l'arbre de travail.

### 4. Choisissez une action dans le menu interactif

Naviguez avec les flèches directionnelles `↑` / `↓` et validez avec la touche `Entrée` :

1. **Première publication sur GitHub** — publier un projet local vers un nouveau dépôt GitHub.
2. **Mettre à jour un projet existant** — consulter vos changements, créer un commit et pousser vers GitHub.
3. **Gérer les branches** — lister, créer, basculer, fusionner, supprimer et publier vos branches Git.
4. **Gérer mon compte GitHub** — vous connecter, vérifier votre profil et vos permissions, ou vous déconnecter.
5. **Analyser le projet courant** — afficher un rapport complet sur le projet, Git et les fichiers sensibles.
6. **Paramètres** — consulter l'aperçu de la configuration.
7. **Quitter OSBORN** — fermer proprement l'application.

Appuyez sur `Ctrl+C` à tout moment pour annuler proprement sans laisser de processus bloqué.

### 5. Connectez votre compte GitHub lorsque cela est demandé

Si vous n'êtes pas encore connecté à GitHub, sélectionnez **Gérer mon compte GitHub** (ou exécutez `osborn auth`) puis validez le code de vérification dans votre navigateur. Consultez la page [Authentification GitHub](/guide/authentication) pour tous les détails.

## Sous-commandes directes

Vous pouvez aussi déclencher chaque fonctionnalité sans passer par le menu principal :

```bash
osborn analyze           # Analyser le dossier courant sans rien modifier
osborn auth              # Gérer votre compte GitHub de manière interactive
osborn auth --status     # Vérifier votre état de connexion sans interaction
osborn publish           # Lancer la première publication guidée sur GitHub
osborn update            # Lancer la mise à jour guidée d'un dépôt existant
osborn branches          # Ouvrir le gestionnaire interactif des branches
osborn branches --list   # Afficher la liste des branches locales et distantes
```
