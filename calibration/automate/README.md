# Calibration de l’Automate

Le [profil humain v3](humain/README.md) documente le moteur actuel, son livre et ses mesures. Les protocoles ci-dessous décrivent le moteur précédent et ses résultats de référence.

Ce dossier contient une copie du moteur JavaScript et de la configuration utilisée par le jeu. Les scripts chargent ces copies localement. Ils n’importent aucun module de `src/` et peuvent fonctionner sans lancer l’application.

## Lecture des résultats

- `results/RAPPORT.txt` rassemble les résultats, les écarts de force, les contrôles de légalité et les comparaisons externes.
- `results/ecarts-elo.svg` montre le score du palier supérieur pour chaque paire adjacente et son intervalle de confiance.
- `results/tournoi/` contient les parties principales en JSON Lines, un fichier par palier cible. Chaque paire contient deux parties, jouées avec les couleurs inversées depuis la même ouverture. `results/tournoi-fins/` contient les parties qui ont eu besoin de dépasser le premier plafond de 300 demi-coups. Le rapport rassemble les deux par palier et numéro de partie.
- `results/budget-jeu/`, `results/stockfish/` et `results/ablation/` contiennent les essais complémentaires. `results/indicateurs.json` présente les indicateurs du rapport sous forme exploitable.
- `results/game-before.json` contient les empreintes des fichiers de jeu relevées avant les essais. `results/integrite.json` donne le résultat de la comparaison.

Le tournoi principal compare chaque palier de 200 à 2000 à ses voisins immédiats. Les paliers extrêmes jouent leurs 1 000 parties contre leur seul voisin. Les autres jouent 500 parties contre chaque voisin. Deux lignes d’un même appariement provenant de paliers cibles différents utilisent des graines différentes. Les résultats plats ou inversés sont à interpréter avec la profondeur réellement obtenue et les parties au budget supérieur.

Les séries utilisent un budget déterministe par nœuds. Le niveau 1 va au bout de son évaluation, même lorsque le plafond nominal est faible. Le contrôle au budget du jeu utilise un plancher de 2 000 nœuds jusqu’à 1000 Elo puis ajoute 10 nœuds par point d’Elo. Le tournoi principal poursuit les parties jusqu’à une fin réglementaire. Les essais annexes signalent les parties interrompues au plafond. Le [profil validé](candidat/README.md) applique ce budget dans les deux modes de l’application.

## Reproduire sous Node.js 24

```powershell
node calibration/automate/openings.mjs
node calibration/automate/tournament.mjs --workers 12
node calibration/automate/terminer.mjs
node calibration/automate/tournament.mjs --levels 350,400,650,700,750,800,1050,1100,1250,1300,1450,1500,1750,1800,1950,2000 --count 8 --budget jeu --workers 3 --out budget-jeu
node calibration/automate/reference.mjs --workers 3
node calibration/automate/diagnostic.mjs
node calibration/automate/temps.mjs
node calibration/automate/ablation.mjs
node calibration/automate/lichess.mjs
node calibration/automate/rapport.mjs
```

Le graphique des écarts est généré en SVG après le rapport. Ses dépendances restent dans le dossier de calibration.

```powershell
npm ci --prefix calibration/automate/tools/graphiques
node calibration/automate/plot.mjs
```

Le tournoi et les matchs de référence reprennent les parties manquantes si un calcul est interrompu. Les autres scripts régénèrent leur sortie. Les ouvertures et leur sélection sont incluses dans `data/`. Leur révision et leur licence figurent dans `data/lichess-revision.txt` et `data/LICENCE-OUVERTURES.txt`. [Catalogue d’ouvertures Lichess](https://github.com/lichess-org/chess-openings)

Télécharge Stockfish 18 et extrais l’archive pour obtenir `tools/stockfish/stockfish-windows-x86-64-avx2.exe`. Les scripts de comparaison acceptent aussi un chemin vers l’exécutable. Utilise `--stockfish` pour `reference.mjs` et un argument positionnel pour `diagnostic.mjs` ou `lichess.mjs`. L’archive Windows AVX2 de référence a pour SHA-256 `6f6c272ebd6ea594377715235c8a7326f75940ef4f4f856f45106028fe6ae900`. [Version officielle Stockfish 18](https://github.com/official-stockfish/Stockfish/releases/tag/sf_18)

Le repère humain utilise uniquement les 16 777 216 premiers octets compressés du fichier des parties d’octobre 2026. Cette taille suffit à constituer un petit échantillon. [Exports Lichess](https://database.lichess.org/)

```powershell
curl.exe --fail --range 0-16777215 --output calibration/automate/data/lichess-octobre-2026-prefix.zst https://database.lichess.org/standard/lichess_db_standard_rated_2026-10.pgn.zst
```
