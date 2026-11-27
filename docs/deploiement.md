# Déploiement Firebase Hosting

Le site de production utilise le projet et le site Firebase `chess-kabomane`. La configuration `firebase.json` publie uniquement `dist/`. Le compte Firebase sélectionné doit disposer d’un accès au projet. [Site de production](https://chess-kabomane.web.app/)

Depuis la racine du dépôt, avec Node.js 22.18 ou plus récent, installe les dépendances, lance les tests et génère les fichiers de production.

```sh
npm ci
npm test
npm run build
```

Connecte le CLI Firebase si nécessaire, puis publie le site.

```sh
npx firebase-tools@15.37.0 login
npx firebase-tools@15.37.0 deploy --only hosting --project chess-kabomane
```

Après le déploiement, ouvre le site et vérifie que l’accueil charge. Utilise un profil de navigateur dédié pour contrôler le premier démarrage et la réinitialisation en soirée. La nouvelle sauvegarde part à 400 Elo et le calendrier ne crée que les rencontres dont le départ est à venir. L’origine de production reste la même d’une version à l’autre, ce qui permet à la sauvegarde locale d’être relue et migrée par l’application.
