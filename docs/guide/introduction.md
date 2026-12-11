# Introduction

**OSBORN** (`osborn-cli`) est un assistant en ligne de commande (CLI) interactif développé avec TypeScript et Node.js. Il simplifie vos opérations Git et GitHub du quotidien grâce à des menus guidés en français, une analyse automatique de votre projet et des garde-fous de sécurité actifs.

## Quels problèmes OSBORN résout-il ?

Utiliser Git et GitHub en ligne de commande demande souvent de mémoriser de nombreuses syntaxes, de gérer manuellement des jetons d'authentification et d'éviter des erreurs coûteuses :

- Publier par erreur un fichier `.env`, une clé privée ou un jeton API.
- Initialiser Git dans le mauvais dossier parent ou écraser un `.gitignore` existant.
- Pousser à l'aveugle sur une branche distante divergente ou réécrire l'historique par accident.
- Supprimer une branche locale contenant encore des commits non fusionnés, ou changer de branche avec des modifications non enregistrées.

OSBORN transforme ces manipulations sensibles en parcours clairs, guidés et systématiquement confirmés.

## Fonctionnalités principales

| Fonctionnalité | Description |
| :--- | :--- |
| **Analyse automatique de projet** | Inspecte votre répertoire courant (`process.cwd()`), identifie les frameworks et langages, l'état Git, les dépôts distants et les fichiers potentiellement sensibles sans rien modifier. |
| **Authentification GitHub intégrée** | Connecte votre compte via le protocole officiel GitHub OAuth Device Flow avec l'application OAuth officielle d'OSBORN (aucun Client ID manuel, aucun Client Secret, aucun Personal Access Token). |
| **Première publication sur GitHub** | Vous guide d'un dossier local jusqu'à un nouveau dépôt personnel (public ou privé) avec contrôle de sécurité, suggestions `.gitignore` non destructives, premier commit et push HTTPS sécurisé. |
| **Mise à jour sécurisée d'un dépôt** | Résume les fichiers modifiés, ajoutés, supprimés et renommés, propose un aperçu du diff filtré, détecte les divergences distantes et synchronise sans jamais utiliser `git push --force`. |
| **Gestion des branches Git** | Liste les branches locales, distantes et non fusionnées, crée des branches, bascule en toute sécurité, fusionne avec détection des conflits, publie et supprime proprement via `git branch -d`. |

## Cas d'utilisation courants

- **Publier un nouveau projet sur GitHub** en quelques instants sans avoir à retenir `git init`, `git remote add` ou les options de suivi de branche.
- **Maintenir un dépôt actif** avec une revue interactive des modifications avant chaque commit, une vérification des secrets et un contrôle de synchronisation distante.
- **Travailler sur des branches fonctionnelles** sans risquer de perdre des modifications locales ni de supprimer la branche active ou la branche par défaut.
- **Auditer n'importe quel répertoire local** avec `osborn analyze` pour connaître la stack technique, l'état Git et la présence éventuelle de secrets.

## Étapes suivantes

- Vérifiez les [Prérequis](/guide/prerequisites)
- Suivez le guide d'[Installation](/guide/installation)
- Passez directement au [Démarrage rapide](/guide/quick-start)
