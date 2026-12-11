# `osborn branches`

Fournit un gestionnaire interactif et une vue en lecture seule de vos branches Git, avec des protections intégrées contre la perte de modifications et la suppression accidentelle.

## Syntaxe

```bash
osborn branches [options]
```

## Options

| Option | Description |
| :--- | :--- |
| `-l, --list` | Affiche les branches locales, les branches distantes, la branche active/par défaut et l'état de fusion, puis quitte sans ouvrir le menu interactif. |
| `-h, --help` | Affiche l'aide de la commande. |

## Exemples

Ouvrir le gestionnaire interactif des branches :

```bash
osborn branches
```

Afficher rapidement la liste des branches sans interaction :

```bash
osborn branches --list
```

## Actions du menu interactif

1. **Voir toutes les branches** — lister les branches locales, distantes, la branche par défaut, la branche active et les branches non fusionnées.
2. **Créer une branche** — valider le nom de la branche, choisir la branche de départ et confirmer la création.
3. **Changer de branche** — vérifier l'absence de modifications locales à risque avant de basculer.
4. **Fusionner des branches** — choisir la source et la destination, vérifier le résumé et fusionner avec détection des conflits.
5. **Supprimer une branche** — supprimer une branche locale déjà fusionnée (`git branch -d` uniquement ; branche active et branche par défaut protégées) ou une branche distante après confirmation explicite.
6. **Publier une branche sur GitHub** — pousser une branche locale sur `origin` avec suivi distant et actualiser les références distantes.
7. **Retourner au menu principal** — quitter proprement le gestionnaire.

Consultez [Gestion des branches Git](/features/branch-management) pour le détail complet des protections.
