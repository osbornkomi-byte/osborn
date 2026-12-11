# Architecture

OSBORN est développé en **TypeScript strict** (`strict: true`, `noUncheckedIndexedAccess: true`, `noImplicitOverride: true`), en **ESM (`NodeNext`)** et sans **aucune dépendance circulaire**. La logique métier, les prompts interactifs, les services système et le rendu visuel sont strictement séparés.

## Structure du projet

```text
osborn/
├── src/
│   ├── cli/
│   │   ├── index.ts                # Point d'entrée CLI Commander (#!/usr/bin/env node)
│   │   └── commands/               # Commandes légères (start, auth, publish, update, branches)
│   ├── core/
│   │   ├── orchestrator.ts         # Navigation du menu principal et boucle de session interactive
│   │   ├── project-analyzer.ts     # Coordonne les quatre détecteurs locaux
│   │   ├── publication-manager.ts  # Moteur de première publication sur GitHub
│   │   ├── update-manager.ts       # Moteur de mise à jour et de synchronisation des dépôts
│   │   ├── branch-manager.ts       # Moteur sécurisé de gestion des branches Git
│   │   └── workflow-manager.ts     # Point d'extension pour les futurs workflows
│   ├── detectors/
│   │   ├── project.detector.ts     # Détection de dossier, manifestes, dossiers lourds et monorepos
│   │   ├── framework.detector.ts   # Détection statique de plus de 20 frameworks et runtimes
│   │   ├── git.detector.ts         # Disponibilité de Git, statut, branche et remotes nettoyés
│   │   └── secrets.detector.ts     # Détection locale de .env, clés privées, certificats et jetons
│   ├── prompts/                    # Composants interactifs @clack/prompts séparés de la logique
│   ├── security/
│   │   ├── credential-manager.ts   # Adaptateur @napi-rs/keyring et masquage des jetons
│   │   └── validation.ts           # Validation des noms de dépôts, branches et entrées (Zod)
│   ├── services/
│   │   ├── git.service.ts          # LocalGitService (simple-git + execFile + GIT_ASKPASS éphémère)
│   │   ├── github.service.ts       # OctokitGitHubService (profil, scopes, création/lecture dépôts)
│   │   └── auth.service.ts         # GitHub OAuth Device Flow avec Client ID officiel intégré
│   ├── ui/                         # Logo OSBORN, thème terminal, panneaux, progression et messages
│   ├── utils/                      # Logger, erreurs typées OsbornError, utilitaires multi-OS
│   └── types/                      # Types et interfaces TypeScript partagés
├── tests/
│   ├── unit/                       # Tests unitaires avec mocks (détecteurs, auth, publish, update, branches, UI)
│   ├── integration/                # Tests d'intégration CLI et dépôts Git temporaires isolés
│   └── fixtures/                   # Projets de test sans secret (React+Vite, Next.js, FastAPI, monorepo)
└── docs/                           # Site de documentation VitePress (indépendant du build CLI)
```

## Principes architecturaux clés

1. **Point d'entrée CLI léger** : `src/cli/index.ts` déclare les commandes Commander et délègue immédiatement aux gestionnaires dédiés — aucune logique métier n'y réside.
2. **Services indépendants** : `GitService`, `GitHubService` et `AuthService` sont découplés des prompts terminal et acceptent l'injection de dépendances (`fetchFn`, `execFileFn`, `octokitFactory`, `KeyringAdapter`) pour des tests déterministes.
3. **Analyse locale en lecture seule** : `ProjectAnalyzer` agrège des détecteurs isolés afin qu'une indisponibilité (par exemple Git absent) n'empêche pas le reste du diagnostic.
4. **Séparation des composants interactifs** : les prompts dans `src/prompts/` acceptent des flux personnalisés et `AbortSignal`, permettant des tests automatisés fiables sans processus bloqués.
5. **Isolation CLI / documentation** : `tsconfig.json` compile uniquement `src/**/*.ts` vers `dist/`, et `package.json#files` embarque exclusivement `dist`, `README.md` et `LICENSE`, gardant le package npm léger et totalement indépendant de `docs/`.
