# Profil humain de l’Automate

Le [rapport de calibration](RESULTATS.md) contient les scores par paire, leurs graines et les comparaisons avec Stockfish et Lichess.

Le solo et les clandestines v3 utilisent le même choix de coup. La recherche réutilise les positions déjà évaluées. Le profil par niveau combine une profondeur, un budget en nœuds et une probabilité d’inattention. Le livre propose des coups rencontrés dans les parties humaines. Le filtre de finitions et de dalles conserve son tirage indépendant et soumet ses choix à une vérification tactique, y compris dans le livre.

Le banc conserve une copie du moteur, du livre et de la table pour que les essais soient reproductibles. Le test de parité exerce le chemin du jeu et celui du banc à graine identique.

## Données et références

- Livre construit à partir des 16 premiers Mio compressés des parties standard classées Lichess d’octobre 2026. Blitz, rapides et longues, écart entre joueurs de 300 Elo maximum, fréquence minimale de 8 coups dans l’échantillon. Maximum de 16 demi-coups dans le livre. [Exports Lichess, licence CC0](https://database.lichess.org/)
- Les positions servant à comparer les erreurs avec Stockfish se prennent dans des mois distincts de celui du livre. Les mesures utilisent Stockfish 18 avec 12 000 nœuds par analyse, y compris pour les coups candidats.
- Maia 1100 à 1900 se lance dans Lc0 avec un nœud par coup. Les réseaux sont des repères humains de niveau et leur force en match peut dépasser leur cote d’entraînement. [Maia Chess](https://github.com/CSSLab/maia-chess)
- Le classement Bizave Chess est interne au jeu. Les correspondances avec les tranches Lichess et les valeurs UCI d’un moteur dépendent de l’adversaire, de la cadence et du protocole.

## Reproduire sous Node.js 24

```powershell
node calibration/automate/humain/livre.mjs calibration/automate/data/lichess-octobre-2026-prefix.zst --min 8
node calibration/automate/humain/banc.mjs --count 40 --workers 8 --out mesure --seed 0
node calibration/automate/humain/ajuster.mjs --input mesure --out niveaux-candidat.json
node calibration/automate/humain/banc.mjs --count 40 --workers 8 --table calibration/automate/results/humain/niveaux-candidat.json --out validation --seed 17731
node calibration/automate/humain/profil.mjs calibration/automate/tools/stockfish/stockfish-windows-x86-64-avx2.exe --source calibration/automate/data/lichess-septembre-2026-validation.zst
node calibration/automate/humain/ancrage.mjs --lc0 chemin/lc0.exe --maia chemin/maia --games 8 --out ancrage-maia.json
node calibration/automate/humain/ancrage.mjs --stockfish calibration/automate/tools/stockfish/stockfish-windows-x86-64-avx2.exe --stockfish-nodes 12000 --levels 1320,1600,2000 --games 8 --out ancrage-stockfish.json
node calibration/automate/humain/banc.mjs --mode fins
node --test calibration/automate/humain/verifier.mjs
```

Chaque série de 40 alterne les couleurs. La moitié part de la position initiale, l’autre d’ouvertures variées. Les résultats sont repris si l’empreinte du moteur, du livre, des niveaux et de la graine correspond à la mesure d’origine. Le score théorique du palier supérieur pour un écart de 200 points est d’environ 76 %. La validation utilise une graine indépendante du réglage.

Après validation, copier le livre et la table dans `src/chess/` et leurs emplacements homologues du banc, puis relancer les tests. Les fichiers de données brutes et les exécutables restent locaux. Le moteur avant v3 est une archive hors de l’application dans `../old/`.
