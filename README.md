# Bizave Chess

Jeu d’échecs solo contre l’Automate v3, calibré de 400 à 2000 Elo. Compose ton armée, collectionne des finitions et équipe ton échiquier. Tu peux ajouter un chronomètre et un incrément en solo, ou suivre et miser en jetons virtuels sur les clandestines passives. Dès 1 000 Elo, tu peux aussi réserver une clandestine active par jour et affronter l’Automate avec un sablier de cinq minutes par camp.

Récupère entre 100 et 1 000 jetons avec le bonus journalier. Tes chances de gros gains augmentent jusqu’au cinquième jour de connexion consécutif. Bats un Automate au roi décoré pour récupérer sa finition.

[Jouer à Bizave Chess](https://chess-kabomane.web.app/)

## Lancer en local

Prérequis · Node.js 22.18 ou plus récent et npm. Les scripts de calibration utilisent Node.js 24.

```sh
npm ci
npm run dev
```

Ouvre [localhost:5173](http://localhost:5173/). Pour tester sur un téléphone connecté au même réseau, utilise `npm run dev:lan` puis l’adresse **Network** affichée par Vite.

## Vérifier et compiler

```sh
npm test
npm run build
npm run preview
```

La compilation produit le site statique dans `dist/`. Le jeu enregistre la progression dans IndexedDB, par navigateur et par origine. Une sauvegarde créée sur localhost ou sur une adresse réseau reste associée à cette adresse.

## Documentation

- [Architecture, sauvegarde et moteur](docs/architecture.md)
- [Déploiement Firebase Hosting](docs/deploiement.md)
- [Profil de l’Automate v3 et banc de calibration](calibration/automate/humain/README.md)
- [Résultats contre l’Automate, Stockfish et les parties Lichess](calibration/automate/humain/RESULTATS.md)

Les licences des polices sont dans [public/licenses](public/licenses/). Le corpus d’ouvertures Lichess est accompagné de [sa licence CC0](calibration/automate/data/LICENCE-OUVERTURES.txt).
