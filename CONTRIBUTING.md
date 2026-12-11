# Contribuer à OSBORN

Merci de l'intérêt que vous portez à **OSBORN** ! Les contributions, signalements de bugs, améliorations documentaires et propositions de fonctionnalités sont les bienvenus.

> **Vous souhaitez simplement utiliser OSBORN ?** Il n'est pas nécessaire de cloner ce dépôt : installez directement le package officiel via `npm install -g osborn-cli`. Ce guide concerne uniquement l'environnement de développement des contributeurs.

---

## 1. Prérequis de développement

- **Node.js `>= 22.12.0`** et **npm**
- **Git** installé et accessible dans le `PATH`
- Un **trousseau système actif** pour tester l'authentification localement (Windows Credential Manager, macOS Keychain ou Linux Secret Service)

---

## 2. Récupérer le projet et installer les dépendances

1. Créez un fork du dépôt `osbornkomi-byte/osborn` sur GitHub.
2. Clonez votre fork localement :

```bash
git clone https://github.com/<votre-compte>/osborn.git
cd osborn
```

3. Installez les dépendances de manière reproductible :

```bash
npm ci
```

*(Utilisez `npm install` uniquement si vous ajoutez ou mettez à jour une dépendance.)*

---

## 3. Configuration locale (authentification OAuth)

- **Configuration par défaut** : OSBORN intègre son **Client ID OAuth GitHub officiel** (`Device Flow` activé) dans `src/services/auth.service.ts`. Aucune configuration ni variable d'environnement n'est nécessaire pour développer ou tester normalement.
- **Surcharge optionnelle pour tests spécifiques** : si vous souhaitez tester le Device Flow avec une autre application OAuth GitHub dédiée à vos tests, vous pouvez définir temporairement la variable d'environnement `OSBORN_GITHUB_CLIENT_ID`.
- **Règle stricte** : n'intégrez **jamais** de Client Secret, de token GitHub ou de fichier `.env` dans le code source, les fixtures de tests ou vos commits.

---

## 4. Commandes de développement, compilation et tests

```bash
# Exécution directe en TypeScript (développement)
npm run dev

# Nettoyage du dossier dist/
npm run clean

# Compilation TypeScript vers dist/
npm run build

# Exécution du CLI compilé
npm start

# Vérification stricte des types TypeScript
npm run typecheck

# Exécution complète des tests unitaires et d'intégration (Vitest)
npm test

# Exécution des tests en mode surveillance
npm run test:watch

# Contrôle du contenu exact de l'archive npm générée
npm pack --dry-run
```

---

## 5. Structure du projet

```text
osborn/
├── src/
│   ├── cli/          # Point d'entrée CLI (`index.ts`) et commandes (`start`, `auth`, `publish`, `update`, `branches`)
│   ├── core/         # Orchestration métier (`orchestrator`, `project-analyzer`, `publication-manager`, `update-manager`, `branch-manager`)
│   ├── detectors/    # Détecteurs locaux (`project`, `git`, `framework`, `secrets`)
│   ├── prompts/      # Composants interactifs (@clack/prompts)
│   ├── security/     # Stockage sécurisé (@napi-rs/keyring) et validations
│   ├── services/     # Services Git, GitHub (Octokit) et Auth (OAuth Device Flow)
│   ├── ui/           # Identité visuelle, logo ASCII, thème, panneaux et messages
│   ├── utils/        # Logger, erreurs typées et helpers multi-plateformes
│   └── types/        # Types TypeScript partagés
├── tests/
│   ├── unit/         # Tests unitaires (avec mocks GitHub/keyring)
│   ├── integration/  # Tests d'intégration CLI et Git (en répertoires temporaires isolés)
│   └── fixtures/     # Projets d'exemple sans aucun secret réel
└── .github/          # Modèles d'Issues et de Pull Requests
```

---

## 6. Convention de commits

Utilisez des messages clairs au format **Conventional Commits** en anglais :

- `feat(<scope>): ...` — nouvelle fonctionnalité (ex. `feat(auth): integrate official GitHub OAuth Client ID`)
- `fix(<scope>): ...` — correction de bug (ex. `fix(branches): prevent false positive on merged branch deletion`)
- `docs: ...` — mise à jour de documentation (ex. `docs: update official documentation for v0.1.1`)
- `test(<scope>): ...` — ajout ou mise à jour de tests
- `refactor(<scope>): ...` — refactorisation sans changement fonctionnel
- `chore: ...` — maintenance et outillage

---

## 7. Processus de Pull Request

1. Créez une branche dédiée depuis `main` :
   ```bash
   git checkout -b feature/ma-proposition
   ```
2. Implémentez vos changements en respectant la séparation modulaire (`cli` / `core` / `services` / `detectors` / `prompts` / `ui` / `security`).
3. Ajoutez ou mettez à jour les tests unitaires et d'intégration correspondants dans `tests/`.
4. Exécutez l'ensemble des vérifications avant de pousser :
   ```bash
   npm run clean
   npm run build
   npm run typecheck
   npm test
   node dist/cli/index.js analyze
   ```
5. Ouvrez une Pull Request claire en complétant le modèle fourni dans `.github/PULL_REQUEST_TEMPLATE.md`.

---

## Règles de qualité et de sécurité

- TypeScript strict (`strict: true`), ESM (`NodeNext`), zéro dépendance circulaire.
- Aucune commande Git destructive automatique (`git push --force`, `git reset --hard`, `git clean -fd`, `git branch -D`).
- Aucun Client Secret, token GitHub ou identifiant sensible dans le code, les fixtures, les logs ou les URLs Git.
- Les tests automatisés doivent utiliser des mocks pour GitHub et des répertoires temporaires isolés pour Git (sans appel réel au compte GitHub lors de `npm test`).
- Ne modifiez pas la version dans `package.json` et ne publiez pas sur npm depuis une Pull Request : les versions et publications npm sont gérées par les mainteneurs.
