# Contribuer à OSBORN

Merci de l'intérêt que vous portez à **OSBORN** ! Les contributions, signalements de bugs et propositions d'amélioration sont les bienvenus.

> **Vous souhaitez simplement utiliser OSBORN ?** Il n'est pas nécessaire de cloner ce dépôt : installez directement le package officiel via `npm install -g osborn-cli`. Ce guide concerne uniquement l'environnement de développement des contributeurs.

## 1. Prérequis

- **Node.js `>= 22.12.0`** et **npm**
- **Git** installé et accessible dans le `PATH`

## 2. Récupérer le projet

1. Créez un fork du dépôt `osbornkomi-byte/osborn` sur GitHub.
2. Clonez votre fork localement :

```bash
git clone https://github.com/<votre-compte>/osborn.git
cd osborn
```

## 3. Installer les dépendances

```bash
npm ci
```

*(Utilisez `npm install` uniquement si vous ajoutez ou mettez à jour une dépendance.)*

## 4. Lancer le projet en développement

```bash
# Exécution directe en TypeScript via tsx
npm run dev

# Compilation TypeScript vers dist/
npm run build

# Exécution du CLI compilé
npm start
```

## 5. Exécuter les tests et vérifications

Avant toute proposition de modification, vérifiez que l'ensemble des contrôles passe sans erreur :

```bash
npm run clean
npm run build
npm run typecheck
npm test
```

Vous pouvez aussi vérifier le contenu du package npm `osborn-cli` généré :

```bash
npm pack --dry-run
```

## 6. Proposer une modification

1. Créez une branche dédiée depuis `main` :
   ```bash
   git checkout -b feature/ma-proposition
   ```
2. Appliquez vos modifications en respectant l'architecture modulaire (`src/cli/`, `src/core/`, `src/detectors/`, `src/prompts/`, `src/security/`, `src/services/`, `src/ui/`, `src/utils/`, `src/types/`).
3. Ajoutez ou mettez à jour les tests unitaires et d'intégration dans `tests/`.
4. Assurez-vous qu'aucun secret, jeton ou fichier `.env` n'est ajouté au commit (vous pouvez lancer `node dist/cli/index.js analyze` pour vérifier).
5. Ouvrez une Pull Request claire en complétant le modèle fourni.

## Règles de qualité et de sécurité

- TypeScript strict (`strict: true`), ESM (`NodeNext`), zéro dépendance circulaire.
- Aucune commande Git destructive automatique (`git push --force`, `git reset --hard`, `git clean -fd`, `git branch -D`).
- Aucun token ou identifiant sensible dans le code, les fixtures, les logs ou les URLs Git.
- Les tests automatisés doivent utiliser des mocks pour GitHub et des répertoires temporaires isolés pour Git.
- Ne modifiez pas la version dans `package.json` et ne publiez pas sur npm depuis une Pull Request : les publications sont gérées par les mainteneurs.
