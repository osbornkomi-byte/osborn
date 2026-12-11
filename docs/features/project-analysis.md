# Analyse de projet et détection automatique

Avant toute opération Git ou GitHub, OSBORN analyse votre répertoire local grâce à son moteur modulaire **Project Analyzer** (`src/core/project-analyzer.ts`). L'analyse fonctionne strictement en lecture seule : elle n'exécute aucun script du projet, ne modifie aucun fichier et n'effectue aucune requête réseau.

## Quatre détecteurs coordonnés

### 1. Détecteur de projet (`project.detector.ts`)

Examine le répertoire ciblé afin d'identifier :

- Le chemin complet, l'accessibilité et le nom du projet.
- Si le dossier est vide ou contient des manifestes logiciels reconnus :
  - `package.json`, `pyproject.toml`, `requirements.txt`, `Cargo.toml`, `go.mod`, `pom.xml`, `composer.json`, `Gemfile`, `index.html`, `README.md`.
- Les dossiers volumineux ou générés à ne pas publier par erreur (`node_modules`, `dist`, `build`, `.next`, `.venv`, `venv`, `__pycache__`, `coverage`).
- Les projets imbriqués (comme un monorepo) sans confondre les répertoires parents et enfants.

### 2. Détecteur de frameworks et technologies (`framework.detector.ts`)

Lit statiquement les manifestes et fichiers de configuration (sans jamais exécuter le code du projet) et peut identifier plusieurs technologies dans un même dépôt :

- **JavaScript / TypeScript** : React, Next.js, Vue.js, Nuxt, Angular, Svelte, SvelteKit, Astro, Express, NestJS, Vite, Node.js, TypeScript.
- **Python** : Django, Flask, FastAPI, Streamlit, Python.
- **Autres écosystèmes** : Laravel / PHP, Spring Boot / Java, Go, Rust, Ruby on Rails.

Par exemple, un projet dont le `package.json` déclare `react`, `vite` et `typescript` est reconnu comme **React, Vite, TypeScript**.

### 3. Détecteur Git (`git.detector.ts`)

Gère proprement toutes les situations réelles d'un dépôt local sans provoquer de blocage :

| Situation | Comportement d'OSBORN |
| :--- | :--- |
| **Git non installé** | Signale que Git est absent tout en poursuivant la détection du projet, des technologies et des secrets. |
| **Git installé, dépôt non initialisé** | Indique qu'aucun dépôt `.git` n'existe encore, sans initialiser automatiquement. |
| **Dépôt fraîchement initialisé sans commit** | Identifie correctement la branche initiale sans considérer l'absence de commit comme une erreur. |
| **Dépôt initialisé** | Récupère la branche courante, les fichiers modifiés, indexés, non suivis ou supprimés, ainsi que les commits locaux non publiés (déterminés localement sans réseau). |
| **Dépôts distants configurés** | Liste les remotes, masque automatiquement les éventuels identifiants présents dans les URLs, identifie le protocole et reconnaît les dépôts GitHub. |

### 4. Détecteur de secrets (`secrets.detector.ts`)

Inspecte les fichiers pertinents du projet (en ignorant `node_modules`, `.git`, `dist`, `build` et les autres dossiers générés) pour repérer :

- Les fichiers d'environnement (`.env`, `.env.local`, `.env.production`, etc.) tout en respectant les modèles d'exemple sans secret (`.env.example`).
- Les clés privées et certificats privés (`.pem`, `.key`, clés SSH privées).
- Les clés API, jetons d'accès et mots de passe potentiels dans les fichiers de configuration ou le code source.

::: danger Aucune divulgation de secret
OSBORN **n'affiche jamais la valeur réelle d'un secret détecté**, ne l'écrit jamais dans les journaux, n'envoie aucun contenu à un service externe et ne supprime jamais vos fichiers automatiquement. Le rapport indique uniquement le fichier concerné, le type de risque et le niveau de gravité.
:::

## Tolérance aux pannes

Chaque détecteur est isolé : si Git est absent ou qu'un sous-dossier est protégé par des permissions restreintes, OSBORN renvoie quand même le reste du diagnostic.

## Exécuter l'analyse directement

```bash
osborn analyze
osborn analyze ./chemin/vers/un-autre-projet
```
