# Politique de sécurité — OSBORN

La sécurité des identifiants GitHub, des dépôts locaux et de l'historique Git est une priorité centrale d'OSBORN.

## Versions prises en charge

| Version (`osborn-cli`) | Prise en charge sécurité |
| :--- | :--- |
| `0.1.x` (actuelle : `0.1.1`) | Oui |

## Signaler une vulnérabilité

**Ne publiez jamais de vulnérabilité exploitable, de Client Secret, de token OAuth GitHub, de clé privée ou de preuve de concept sensible dans une Issue publique ou une Pull Request.**

Pour signaler un problème de sécurité de manière privée et responsable :

1. Utilisez prioritairement le canal officiel **GitHub Private Vulnerability Reporting** directement depuis le dépôt :  
   **`osbornkomi-byte/osborn` → Onglet *Security* → *Advisories* → *Report a vulnerability***.
2. Si le signalement privé GitHub n'est pas accessible, ouvrez une Issue minimale **sans aucun détail exploitable ni donnée sensible** afin de demander un canal d'échange privé avec les mainteneurs.

### Informations à fournir (en privé uniquement)

- Une description claire de la vulnérabilité et de son impact potentiel.
- Les étapes précises de reproduction (sans inclure vos propres tokens ou fichiers `.env`).
- Votre environnement : version d'OSBORN (`osborn --version`), système d'exploitation, version de Node.js (`node -v`) et version de Git (`git --version`).
- Toute piste de correction si vous en avez une.

## Gestion des tokens et bonnes pratiques de sécurité

- **Application OAuth officielle sans Client Secret** : OSBORN utilise le flux officiel **GitHub OAuth Device Flow** avec son Client ID public intégré. Aucun Client Secret, aucun mot de passe GitHub et aucun Personal Access Token manuel n'est demandé ni intégré au package.
- **Stockage système natif** : les sessions OAuth sont enregistrées uniquement dans le gestionnaire d'identifiants du système d'exploitation via `@napi-rs/keyring` (*Windows Credential Manager*, *macOS Keychain*, *Linux Secret Service*). Si celui-ci est indisponible, OSBORN refuse d'écrire le token en clair dans un fichier.
- **Authentification Git HTTPS via `GIT_ASKPASS` éphémère** : les jetons ne sont jamais inscrits dans `.git/config`, dans l'URL du remote, dans les arguments des commandes Git ni sur disque (le script auxiliaire lit le jeton uniquement depuis l'environnement du sous-processus et est supprimé immédiatement après l'opération).
- **Rédaction automatique dans les journaux et erreurs** : les motifs de tokens connus sont masqués (`[REDACTED]`) avant tout affichage.
- **Détection locale des secrets** : OSBORN analyse localement les fichiers sensibles (`.env`, clés privées, certificats, jetons) avant toute publication ou mise à jour sans jamais afficher leurs valeurs.
- **Opérations Git non destructives** : OSBORN n'exécute jamais automatiquement `git push --force`, `git reset --hard`, `git clean -fd` ni `git branch -D`.

### Recommandations pour les utilisateurs

- Mettez régulièrement à jour `osborn-cli` via `npm install -g osborn-cli@latest`.
- Ne partagez jamais vos jetons GitHub, vos fichiers `.env` ni aucun Client Secret dans une issue, un log ou une capture d'écran.
- En cas de compromission suspectée d'une machine, déconnectez la session avec `osborn auth` puis révoquez l'autorisation dans les paramètres OAuth de votre compte GitHub.
