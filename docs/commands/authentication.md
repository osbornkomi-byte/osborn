# `osborn auth`

Gère votre session GitHub OAuth Device Flow à l'aide de l'application OAuth officielle intégrée à OSBORN et du trousseau sécurisé de votre système d'exploitation.

## Syntaxe

```bash
osborn auth [options]
```

## Options

| Option | Description |
| :--- | :--- |
| `-s, --status` | Affiche uniquement votre état de connexion GitHub actuel et quitte sans ouvrir de menu interactif. |
| `-h, --help` | Affiche l'aide de la commande. |

## Exemples

Ouvrir la gestion interactive de votre compte GitHub :

```bash
osborn auth
```

Vérifier votre état de connexion sans interaction :

```bash
osborn auth --status
```

## Actions interactives

### Si vous n'êtes pas connecté

- **Connecter mon compte GitHub** : démarre le flux GitHub Device Flow (`https://github.com/login/device`), affiche le code temporaire, interroge GitHub en respectant ses intervalles (`slow_down`, expiration, annulation via `Ctrl+C`), vérifie votre profil et enregistre la session dans `@napi-rs/keyring`.
- **Vérifier ma connexion** : contrôle l'état de la session enregistrée.
- **Retour au menu principal** : revient proprement à l'écran précédent.

### Si vous êtes déjà connecté

- **Voir les informations du compte** : affiche votre nom d'utilisateur GitHub, votre nom public et votre lien de profil.
- **Vérifier les autorisations** : contrôle les scopes accordés (`read:user`, `repo`) et signale si une réautorisation est nécessaire.
- **Se déconnecter** : demande une confirmation explicite puis supprime la session du trousseau système sans toucher à vos dépôts locaux ou GitHub.

::: tip Aucune configuration requise
Dans la version `0.1.1`, aucune variable d'environnement ni application OAuth personnelle n'est requise. Consultez [Authentification GitHub](/guide/authentication) pour en savoir plus.
:::
