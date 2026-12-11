# Politique de sécurité — OSBORN

La sécurité des identifiants GitHub, des dépôts locaux et de l'historique Git est une priorité centrale d'OSBORN.

## Versions prises en charge

| Version (`osborn-cli`) | Prise en charge sécurité |
| :--- | :--- |
| `0.1.x` | Oui |

## Signaler une vulnérabilité

**Merci de ne jamais publier de vulnérabilité exploitable, de secret, de jeton OAuth ou de preuve de concept sensible dans une Issue publique.**

Pour signaler un problème de sécurité de manière responsable :

1. Utilisez prioritairement la fonctionnalité **GitHub Private Vulnerability Reporting** (*Security → Advisories → Report a vulnerability*) sur le dépôt `osbornkomi-byte/osborn` lorsqu'elle est activée.
2. Si le signalement privé GitHub n'est pas disponible, ouvrez une issue minimale sans aucun détail exploitable ni donnée sensible afin de demander un canal de contact privé avec les mainteneurs.

Merci d'inclure (en privé) :

- Une description claire du problème et de son impact potentiel.
- Les étapes de reproduction et l'environnement concerné (OS, version de Node.js, version de Git, version d'OSBORN).
- Toute suggestion de correction si vous en avez une.

## Principes de sécurité appliqués par OSBORN

- **Authentification OAuth Device Flow** : aucun mot de passe GitHub ni Personal Access Token manuel n'est demandé.
- **Stockage système natif** : les sessions OAuth sont stockées via `@napi-rs/keyring` (Windows Credential Manager, macOS Keychain, Linux Secret Service). Si le trousseau est indisponible, OSBORN refuse d'enregistrer le token en clair.
- **Push HTTPS sécurisé (`GIT_ASKPASS`)** : les jetons ne sont jamais écrits dans `.git/config`, dans l'URL du remote, dans les arguments de commande Git ni sur disque (le script auxiliaire `GIT_ASKPASS` lit le jeton uniquement depuis l'environnement du sous-processus et est supprimé immédiatement après l'opération).
- **Détection locale des secrets** : analyse des fichiers sensibles (`.env`, clés privées, certificats, jetons) avant publication ou mise à jour, sans jamais afficher les valeurs détectées.
- **Opérations Git non destructives** : aucun `git push --force`, `git reset --hard`, `git clean -fd` ni `git branch -D`.
