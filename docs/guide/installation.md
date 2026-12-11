# Installation

OSBORN est publié sur le registre public npm sous le nom **`osborn-cli`** et expose la commande globale **`osborn`**.

## Installation globale avec npm

Exécutez cette commande dans PowerShell, Terminal ou votre shell habituel :

<CopyableCommand command="npm install -g osborn-cli" label="PowerShell / Bash" description="Requiert Node.js >= 22.12.0" />

Aucun clonage du dépôt GitHub n'est nécessaire pour utiliser OSBORN.

## Vérifier l'installation

Confirmez que la commande `osborn` est disponible dans votre `PATH` et affiche bien sa version :

```bash
osborn --version
osborn --help
```

Résultat attendu pour la version actuelle :

```text
0.1.1
```

## Mettre à jour OSBORN

Pour installer la dernière version publiée sur npm :

<CopyableCommand command="npm install -g osborn-cli@latest" label="PowerShell / Bash" description="Mise à jour vers la dernière version" />

## Désinstaller OSBORN

Pour supprimer proprement OSBORN de votre installation globale npm :

<CopyableCommand command="npm uninstall -g osborn-cli" label="PowerShell / Bash" description="Suppression du CLI global" />

::: tip La désinstallation ne supprime aucun projet
Désinstaller `osborn-cli` ne supprime jamais vos dépôts Git locaux ni vos dépôts GitHub. Si vous souhaitez également effacer votre session GitHub du trousseau système avant de désinstaller, lancez d'abord `osborn auth` puis choisissez **Se déconnecter**.
:::

## Dépannage du `PATH`

Si votre terminal indique que la commande `osborn` est introuvable après l'installation :

1. Affichez le dossier d'installation global de npm :
   ```bash
   npm prefix -g
   ```
2. Vérifiez que ce répertoire (ou son sous-dossier `bin` sur macOS/Linux) figure dans votre variable d'environnement `PATH`.
3. Ouvrez un nouveau terminal et exécutez `osborn --version`.
