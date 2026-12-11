# Contribuer à OSBORN

Les contributions, signalements de bugs, améliorations documentaires et propositions de fonctionnalités sont les bienvenus.

::: tip Vous souhaitez simplement utiliser OSBORN ?
Les utilisateurs finaux n'ont pas besoin de cloner ce dépôt : installez directement le CLI officiel avec `npm install -g osborn-cli`.
:::

## Prérequis de développement

- **Node.js `>= 22.12.0`** et **npm**
- **Git** installé et accessible dans votre `PATH`
- Un trousseau système actif pour tester manuellement l'authentification locale

## Installation locale

1. Créez un fork du dépôt [osbornkomi-byte/osborn](https://github.com/osbornkomi-byte/osborn) sur GitHub puis clonez votre fork :

```bash
git clone https://github.com/<votre-compte>/osborn.git
cd osborn
```

2. Installez les dépendances de manière reproductible depuis `package-lock.json` :

```bash
npm ci
```

## Configuration OAuth locale

- **Comportement par défaut** : OSBORN utilise automatiquement son **Client ID OAuth GitHub officiel intégré** (`src/services/auth.service.ts`). Aucune configuration supplémentaire n'est nécessaire pour le développement courant.
- **Surcharge facultative pour tests** : si vous souhaitez tester le Device Flow avec une autre application OAuth de test, définissez `OSBORN_GITHUB_CLIENT_ID` dans votre terminal.
- **Règle absolue** : ne commitez jamais de Client Secret, de jeton GitHub ni de fichier `.env` dans le code source, les fixtures de test ou la documentation.

## Commandes de développement et de vérification

```bash
# Exécuter le CLI directement depuis TypeScript avec tsx
npm run dev

# Nettoyer dist/ et compiler TypeScript
npm run clean
npm run build

# Exécuter le CLI compilé
npm start

# Vérifier les types TypeScript en mode strict
npm run typecheck

# Lancer toute la suite Vitest (13 fichiers, 108 tests unitaires et d'intégration)
npm test

# Lancer les tests en mode surveillance
npm run test:watch

# Vérifier le contenu exact de l'archive npm générée
npm pack --dry-run

# Lancer et compiler le site de documentation VitePress en local
npm run docs:dev
npm run docs:build
npm run docs:preview
```

## Convention de commits

Suivez la convention [Conventional Commits](https://www.conventionalcommits.org/) :

- `feat(<scope>): ...` — nouvelle fonctionnalité
- `fix(<scope>): ...` — correction de bug
- `docs: ...` — mise à jour documentaire
- `test(<scope>): ...` — ajout ou correction de tests
- `refactor(<scope>): ...` — refactorisation sans changement fonctionnel
- `chore: ...` — maintenance et outillage

## Liste de contrôle avant Pull Request

Avant d'ouvrir une Pull Request depuis une branche créée à partir de `main` :

1. Exécutez `npm run clean && npm run build && npm run typecheck && npm test`.
2. Exécutez `node dist/cli/index.js analyze` pour vérifier qu'aucun secret n'est exposé.
3. Assurez-vous que les tests automatisés utilisent des mocks pour GitHub et des répertoires temporaires isolés pour Git (aucun appel réel au compte GitHub lors de `npm test`).
4. N'introduisez aucune commande Git destructive (`git push --force`, `git reset --hard`, `git clean -fd`, `git branch -D`).
5. Ne modifiez pas la version dans `package.json` et ne publiez pas sur npm dans une PR (les publications sont gérées par les mainteneurs).

Consultez également [CONTRIBUTING.md](https://github.com/osbornkomi-byte/osborn/blob/main/CONTRIBUTING.md) à la racine du dépôt.
