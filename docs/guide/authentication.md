# Authentification GitHub

À partir de la version **`0.1.1`**, OSBORN embarque directement le Client ID public de son **application OAuth GitHub officielle**. La connexion fonctionne immédiatement, sans aucune configuration préalable.

## Aucune configuration requise

Pour utiliser OSBORN, vous n'avez **pas besoin** de :

- Créer votre propre application OAuth GitHub.
- Récupérer ou copier un Client ID.
- Définir la variable d'environnement `OSBORN_GITHUB_CLIENT_ID`.
- Fournir ni enregistrer de Client Secret.
- Créer ni coller de Personal Access Token (PAT).
- Saisir votre mot de passe GitHub dans le terminal.

## Déroulement de la connexion

OSBORN utilise le protocole officiel **GitHub OAuth Device Flow** (via Octokit) :

```text
osborn → Gérer mon compte GitHub → Connecter → Code de vérification → Autorisation sur GitHub → Connecté
```

1. Lancez `osborn` puis choisissez **Gérer mon compte GitHub** (ou exécutez directement `osborn auth`).
2. Sélectionnez **Connecter mon compte GitHub**.
3. OSBORN demande un code temporaire à GitHub et affiche :
   - L'adresse officielle de vérification : `https://github.com/login/device`
   - Votre code temporaire à saisir (par exemple `XXXX-XXXX`)
4. Ouvrez cette adresse dans votre navigateur, saisissez le code et autorisez **OSBORN**.
5. OSBORN confirme automatiquement l'autorisation, vérifie votre profil ainsi que les permissions accordées et enregistre votre session dans le trousseau sécurisé du système (`@napi-rs/keyring`).

Vous pouvez annuler la connexion en cours à tout moment avec `Ctrl+C`.

## Permissions (scopes) demandées

OSBORN demande uniquement les permissions strictement nécessaires à son fonctionnement :

| Scope | Utilisation |
| :--- | :--- |
| `read:user` | Identifier le compte GitHub connecté et afficher votre identifiant, nom public et lien de profil. |
| `repo` | Créer vos dépôts personnels (publics ou privés) et pousser vos commits et branches en HTTPS. |

OSBORN ne demande aucune permission administrative ni d'accès d'organisation inutile.

## Vérifier le statut et se déconnecter

Pour consulter votre état de connexion sans lancer de menu interactif :

```bash
osborn auth --status
```

Pour vous déconnecter :

1. Exécutez `osborn auth`.
2. Sélectionnez **Se déconnecter** puis confirmez.
3. OSBORN supprime la session enregistrée dans le trousseau système. Aucun dépôt Git local ou distant n'est modifié ni supprimé.

## Configuration avancée (développeurs et tests uniquement)

::: warning Réservé aux développeurs
Les utilisateurs finaux d'OSBORN n'ont jamais besoin de configurer de variable d'environnement. Cette section concerne uniquement les contributeurs souhaitant tester OSBORN avec une autre application OAuth GitHub de test.
:::

OSBORN prend en charge la surcharge optionnelle `OSBORN_GITHUB_CLIENT_ID` pour le développement et les tests :

```bash
# Surcharge facultative pour tester avec une OAuth App GitHub dédiée
OSBORN_GITHUB_CLIENT_ID="votre_client_id_de_test" osborn auth
```

Ordre de priorité dans `GitHubAuthService` :

1. Option `clientId` transmise explicitement par le code (ex. tests unitaires).
2. Variable d'environnement `OSBORN_GITHUB_CLIENT_ID` si elle est définie et non vide.
3. Client ID public officiel intégré à OSBORN (utilisé par défaut pour tous les utilisateurs).

Aucun Client Secret n'est jamais demandé, accepté ni embarqué par OSBORN.
