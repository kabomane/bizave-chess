# Résultats de calibration de l’Automate v3

Le profil est commun au solo et aux clandestines. Les neuf paliers principaux couvrent 400 à 2000 Elo. Entre eux, la force de recherche suit la table croissante par pas de 50, avec interpolation pour les rencontres clandestines.

## Parties entre Automates

Les 320 parties de validation couvrent huit écarts de 200 points. Chaque paire comporte 40 rencontres, dont 20 avec les Blancs pour le niveau supérieur. La moitié part de la position initiale, l’autre d’ouvertures variées. Les pièces avec finition et les dalles sont présentes dans ces essais. Une victoire vaut un point, une nulle un demi-point. Le niveau supérieur marque en moyenne 76,4 %, pour une cible théorique de 76 %.

| Paliers | Victoires | Nulles | Défaites | Score du palier supérieur |
| --- | ---: | ---: | ---: | ---: |
| 400–600 | 30 | 3 | 7 | 78,8 % |
| 600–800 | 27 | 4 | 9 | 72,5 % |
| 800–1000 | 29 | 2 | 9 | 75 % |
| 1000–1200 | 26 | 2 | 12 | 67,5 % |
| 1200–1400 | 32 | 2 | 6 | 82,5 % |
| 1400–1600 | 32 | 2 | 6 | 82,5 % |
| 1600–1800 | 28 | 7 | 5 | 78,8 % |
| 1800–2000 | 24 | 11 | 5 | 73,8 % |

Les séries ciblées reprennent les résultats de 40 parties quand les deux forces et leur profil de jeu correspondent à la table intégrée. Les fichiers de partie et leurs graines permettent de vérifier les résultats. Les écarts observés sur 40 parties restent des estimations.

- 400–600, graine 287316 ([résultats](../results/humain/validation-bas-retouche/400.jsonl)).
- 600–800, graine 301786 ([résultats](../results/humain/validation-ecarts-retouche/600.jsonl)).
- 800–1000, graine 851921 ([résultats](../results/humain/validation-vision-even/800.jsonl)).
- 1000–1200, graine 851921 ([résultats](../results/humain/validation-vision-even/1000.jsonl)).
- 1200–1400, graine 851921 ([résultats](../results/humain/validation-vision-even/1200.jsonl)).
- 1400–1600, graine 301786 ([résultats](../results/humain/validation-ecarts-retouche/1400.jsonl)).
- 1600–1800, graine 301786 ([résultats](../results/humain/validation-ecarts-retouche/1600.jsonl)).
- 1800–2000, graine 301786 ([résultats](../results/humain/validation-ecarts-retouche/1800.jsonl)).

## Stockfish 18 et parties humaines

Les parties contre Stockfish utilisent un réglage UCI égal au palier Bizave et 12 000 nœuds par coup côté Stockfish. Le score dépend de ce protocole. Un essai séparé sous pendule a été écarté après sept chutes au temps en huit parties. [Version officielle de Stockfish 18](https://github.com/official-stockfish/Stockfish/releases/tag/sf_18)

| Palier | Parties terminées | Score de l’Automate |
| ---: | ---: | ---: |
| 1320 | 8 | 56,3 % |
| 1600 | 8 | 37,5 % |
| 2000 | 12 | 41,7 % |

Le contrôle de style compare 720 positions de parties rapides Lichess de septembre 2026. Stockfish évalue le coup réellement joué et celui de l’Automate ainsi que le meilleur coup trouvé à son budget. Le tableau donne la fréquence d’une perte d’au moins un pion d’évaluation. La cote Lichess sert de repère approximatif selon la tranche et l’Elo affiché reste propre à Bizave. [Exports Lichess, licence CC0](https://database.lichess.org/) · [Positions et scores](../results/humain/profil-vision-even.json)

| Tranche Lichess | Positions | Joueurs Lichess | Automate |
| ---: | ---: | ---: | ---: |
| 600 | 80 | 37,5 % | 26,3 % |
| 800 | 80 | 27,5 % | 23,8 % |
| 1000 | 80 | 28,7 % | 26,3 % |
| 1200 | 80 | 23,8 % | 25 % |
| 1400 | 80 | 20 % | 22,5 % |
| 1600 | 80 | 16,3 % | 18,8 % |
| 1800 | 80 | 15 % | 17,5 % |
| 2000 | 80 | 12,5 % | 13,8 % |
| 2200 | 80 | 10 % | 17,5 % |

Le livre a été construit sur une autre période. Il retient 28 910 parties standard classées d’octobre 2026 et couvre 1 855 positions, jusqu’à 16 demi-coups. Les préférences de finition et de dalle s’appliquent au livre et à la recherche avec une vérification tactique.

## Contrôles de l’application

Les contrôles mesurent 197 281 positions légales à quatre demi-coups depuis le départ standard et 4 085 603 depuis Kiwipete. La recherche à profondeur fixe, mesurée sur douze positions, passe de 297 à 187 ms à profondeur 4 et de 938 à 422 ms à profondeur 5 en médiane sur le poste de test.

Le coefficient Elo est de 24 et passe à 48 durant les dix premières parties. La migration relève le plancher à 400 et purge les anciennes clandestines. Le test navigateur vérifie l’ouverture d’une partie solo reprise avec son chronomètre et la progression du plateau pendant le calcul d’une clandestine. En avançant l’horloge dans le navigateur, il vérifie aussi le verdict, le récapitulatif et la mise à jour du solde. [Archive du moteur précédent](../old/README.md)
