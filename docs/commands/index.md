<script setup>
const commandColumns = [
  { key: 'command', label: 'Commande', mono: true },
  { key: 'options', label: 'Options / Arguments', mono: true },
  { key: 'description', label: 'Description' },
];

const commandRows = [
  {
    command: 'osborn',
    options: '-V, --version · -h, --help',
    description: 'Affiche le tableau de bord d’accueil et ouvre le menu principal interactif dans le répertoire courant.',
  },
  {
    command: 'osborn start',
    options: '-h, --help',
    description: 'Démarre l’interface interactive OSBORN (équivalent explicite à osborn).',
  },
  {
    command: 'osborn analyze [path]',
    options: '[path] · -h, --help',
    description: 'Analyse le projet dans le répertoire courant (ou le chemin [path]) sans modifier aucun fichier.',
  },
  {
    command: 'osborn auth',
    options: '-s, --status · -h, --help',
    description: 'Gère votre compte GitHub de manière interactive, ou affiche uniquement le statut de connexion avec --status.',
  },
  {
    command: 'osborn publish',
    options: '-h, --help',
    description: 'Lance le parcours guidé de première publication d’un projet local sur GitHub.',
  },
  {
    command: 'osborn update',
    options: '-h, --help',
    description: 'Lance le parcours guidé de mise à jour d’un dépôt GitHub déjà publié.',
  },
  {
    command: 'osborn branches',
    options: '-l, --list · -h, --help',
    description: 'Ouvre le gestionnaire interactif des branches Git, ou affiche la liste des branches avec --list.',
  },
];
</script>

# Référence des commandes CLI

Toutes les commandes documentées ci-dessous correspondent exactement aux commandes et options réellement implémentées dans `src/cli/index.ts` pour **`osborn-cli` `v0.1.1`**.

## Syntaxe générale

<CopyableCommand command="osborn [options] [command]" label="Utilisation" description="À exécuter dans n'importe quel dossier de projet" />

### Options globales

| Option | Description |
| :--- | :--- |
| `-V, --version` | Affiche la version installée d'OSBORN (`0.1.1`) puis quitte. |
| `-h, --help` | Affiche l'aide complète des commandes puis quitte. |

## Commandes disponibles

<DocumentationTable
  :columns="commandColumns"
  :rows="commandRows"
  searchable
  search-placeholder="Filtrer les commandes OSBORN (ex. auth, branches, analyze)..."
  caption="Commandes vérifiées et disponibles dans osborn-cli v0.1.1."
/>

## Comportement en environnement non interactif (sans TTY)

Lorsqu'OSBORN est appelé sans terminal interactif (par exemple dans un script ou un flux redirigé) :

- Les commandes en lecture seule (`osborn --version`, `osborn --help`, `osborn analyze`, `osborn auth --status`, `osborn branches --list`) affichent leur résultat et se terminent proprement avec le code `0`.
- Les commandes interactives (`osborn`, `osborn auth`, `osborn publish`, `osborn update`, `osborn branches`) détectent l'absence de TTY, affichent un message explicatif clair et se terminent proprement sans jamais rester bloquées.

## Guides détaillés par commande

- [`osborn analyze`](/commands/analysis)
- [`osborn auth`](/commands/authentication)
- [`osborn publish` & `osborn update`](/commands/publication)
- [`osborn branches`](/commands/branches)
