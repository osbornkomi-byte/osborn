# Mise à jour d'un dépôt existant

Une fois votre projet publié sur GitHub, utilisez **Mettre à jour un projet existant** (ou la commande `osborn update`) pour examiner vos changements locaux, créer un commit clair, vérifier la synchronisation distante et pousser en toute sécurité.

## Ce que vérifie `osborn update`

1. **Validation du dépôt et du remote** : vérifie que le répertoire courant est un dépôt Git, identifie la branche active, lit `origin` et contrôle l'accès au dépôt GitHub.
2. **Inspection de l'arbre de travail** : détaille les fichiers modifiés, nouveaux, supprimés et renommés, le nombre total de changements ainsi que les commits locaux en attente d'envoi.
3. **Aperçu filtré du diff** : vous propose de consulter le diff de vos modifications tout en masquant les fichiers sensibles afin de ne jamais afficher de secret dans le terminal.
4. **Contrôle de sécurité avant commit** : relance `SecretsDetector` sur les fichiers nouveaux et suivis avant tout commit et bloque l'opération si un nouveau secret est détecté.

## Création du commit

- Si des modifications locales existent, OSBORN vous permet d'accepter un message suggéré, de saisir votre propre message de commit ou d'annuler proprement.
- S'il n'existe ni modification locale ni commit en attente, OSBORN vous informe que la branche est déjà à jour et n'effectue aucun commit vide ni push inutile.
- OSBORN ne réécrit ni n'écrase jamais vos anciens commits.

## Détection des divergences et synchronisation non destructive

Avant le push, OSBORN récupère les informations du dépôt distant de manière sécurisée (`GIT_ASKPASS` éphémère) et compare votre branche locale à la branche distante :

- **Branche locale en avance** : demande votre confirmation puis exécute un `git push` standard.
- **Branche distante en avance ou divergente** : interrompt le push, vous explique clairement la divergence et propose une récupération non destructive (`git pull`) uniquement avec votre accord explicite.
- **Conflits de fusion** : en cas de conflit, OSBORN s'arrête proprement, liste les fichiers concernés et vous laisse résoudre les conflits dans votre éditeur.

::: warning Jamais de push forcé
OSBORN n'exécute jamais automatiquement `git push --force`, `git reset --hard` ni `git clean -fd`.
:::
