# Gestion des branches Git

Le **gestionnaire de branches Git** (`osborn branches` ou **Gérer les branches** dans le menu principal) vous offre un parcours interactif complet et protégé pour administrer vos branches locales et distantes.

## Opérations disponibles

### 1. Voir toutes les branches

Affiche une vue claire et structurée :

- Toutes les branches locales (avec mise en évidence de la branche active).
- Toutes les branches distantes (`origin/*`) et la branche par défaut du dépôt lorsqu'elle est disponible.
- Les branches contenant des **commits non fusionnés**.
- La distinction entre branches locales uniquement et branches distantes.

Vous pouvez aussi afficher directement cette liste sans ouvrir le menu interactif :

```bash
osborn branches --list
```

### 2. Créer une branche

- Saisissez le nom de votre nouvelle branche (vérifié selon les règles de nommage Git).
- Choisissez la branche de départ.
- Empêche l'écrasement d'une branche déjà existante.
- Demande une confirmation explicite avant la création.

### 3. Changer de branche (basculement protégé)

Avant de basculer sur une autre branche locale, OSBORN vérifie :

- Les modifications non enregistrées.
- Les fichiers non suivis susceptibles d'être affectés.
- Les risques de conflit lors du changement de branche.

Si des modifications risquent d'être perdues, OSBORN bloque le basculement et vous explique comment les enregistrer ou les traiter avant de continuer — aucune modification locale n'est jamais supprimée automatiquement.

### 4. Fusionner deux branches

- Sélectionnez la branche source puis la branche de destination.
- Vérifiez le résumé présenté avant de confirmer explicitement.
- Exécute une fusion Git classique qui préserve l'historique.
- Si des conflits surviennent, OSBORN les détecte de manière fiable, affiche les fichiers concernés, interrompt proprement l'opération et vous laisse résoudre les conflits dans votre éditeur (sans jamais choisir automatiquement une version).

### 5. Supprimer une branche (suppression sécurisée uniquement)

OSBORN applique des protections strictes avant toute suppression :

- **Protection de la branche active** : interdit de supprimer la branche sur laquelle vous travaillez.
- **Protection de la branche par défaut** : protège la branche principale du dépôt (`main` / branche par défaut distante).
- **Vérification réelle de fusion** : contrôle les commits non fusionnés via Git (`git branch --merged` / `git rev-list`, avec refus par sécurité si une vérification Git échoue).
- **Suppression douce exclusivement** : utilise uniquement `git branch -d` — **jamais `git branch -D`**.
- **Suppression d'une branche distante** : jamais automatique ; exige une confirmation particulièrement explicite et utilise `GIT_ASKPASS`.

### 6. Publier et synchroniser des branches sur GitHub

- Envoie une nouvelle branche locale vers `origin` avec suivi distant (sans jamais utiliser `--force`).
- Met à jour les références des branches distantes (`git fetch`).
- Crée une branche locale de suivi depuis une branche distante lorsque c'est nécessaire.
