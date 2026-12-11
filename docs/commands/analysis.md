# `osborn analyze`

Inspecte un répertoire local et présente les informations du projet, les technologies détectées, l'état Git, les dépôts distants, les dossiers volumineux et les fichiers potentiellement sensibles — strictement en lecture seule.

## Syntaxe

```bash
osborn analyze [path]
```

## Arguments et options

| Argument / Option | Requis | Description |
| :--- | :--- | :--- |
| `[path]` | Non | Dossier à analyser. Par défaut, utilise votre répertoire courant (`process.cwd()`). |
| `-h, --help` | Non | Affiche l'aide de la commande. |

## Exemples

Analyser le répertoire courant :

```bash
osborn analyze
```

Analyser un autre dossier via un chemin relatif ou absolu :

```bash
osborn analyze ../mon-projet
```

## Ce que vérifie la commande

- **Identité du projet** : accessibilité du dossier, nom du projet, fichiers de configuration, projets imbriqués et dossiers volumineux ou générés.
- **Technologies** : React, Next.js, Vite, Vue.js, Nuxt, Angular, Svelte, SvelteKit, Astro, Express, NestJS, Node.js, TypeScript, Django, Flask, FastAPI, Streamlit, Python, Laravel, Spring Boot, Go, Rust, Ruby on Rails.
- **État Git** : disponibilité et version de Git, initialisation du dépôt, branche actuelle (y compris dépôt sans commit), fichiers modifiés/indexés/non suivis/supprimés, commits locaux non publiés et URLs distantes nettoyées de tout identifiant.
- **Sécurité** : fichiers `.env`, clés privées, certificats et motifs de secrets potentiels, sans jamais afficher les valeurs détectées.

## Garanties

- **Aucune** modification de fichier.
- **Aucune** exécution de script du projet.
- **Aucune** requête réseau.
- Fonctionne sans terminal interactif (compatible scripts et CI).
