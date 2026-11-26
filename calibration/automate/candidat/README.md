# Candidat de calibration · Elo et finitions

Le dossier `snapshot/` reste la référence du premier tournoi. Ce candidat introduit deux changements indépendants dans le banc d’essai. `niveau.mjs` étale la montée de la profondeur et du nombre de captures examinées à l’horizon de recherche. `preferences.mjs` examine les finitions et les dalles quand la recherche a déjà proposé plusieurs coups légalement jouables.

Le profil `lisse` garde le tirage initial des coups. Le profil expérimental `tirage` change aussi la température et le taux de coups moins précis. Les parties rejouent les mêmes ouvertures et les mêmes graines par paire de couleurs dans les différents profils.

## Fonctionnement des préférences

- Prendre une pièce finie et prendre sur une dalle comptent séparément. Une dalle peut appartenir à l’un ou l’autre camp.
- La protection regarde les prises légales que l’adversaire pourrait jouer juste après. Le filtre préfère laisser moins de valeur décorative exposée.
- Le filtre intervient après le choix habituel du moteur. Il ne considère que des scores de recherche exacts compris entre le score du coup choisi et 12 centipions au-dessus. Le tirage cosmétique dispose de sa propre graine. Il s’ouvre au plus 20 % du temps sur les positions éligibles.
- Une confirmation tactique compare les deux coups à profondeur égale, sur trois ou quatre demi-coups en fenêtre complète, avec 1 200 nœuds par coup. Le coup initial est conservé si le remplaçant obtient un score inférieur, si le contrôle dépasse son budget ou si l’évaluation initiale confirmée est sous −400 centipions. Un mat déjà choisi reste prioritaire.

## Intégration dans le jeu

Le jeu utilise le profil `lisse` et le filtre de préférences décrit ci-dessus. En solo, les tables de finitions et de dalles sont construites à partir de l’échiquier courant. Dans les nouvelles clandestines, le simulateur reconstruit les apparences depuis leur graine et suit les finitions et les dalles à chaque coup. Le cœur des échecs utilise ces données dans le filtre final.

## Reproduire les mesures

Depuis la racine du projet, sous Node.js 24 et avec Stockfish 18 dans le dossier de calibration.

```powershell
node --test calibration/automate/candidat/verifier.mjs
node calibration/automate/candidat/banc.mjs --mode transitions
node calibration/automate/candidat/banc.mjs --mode jeu --profile lisse
node calibration/automate/candidat/banc.mjs --mode preferences --profile lisse
node calibration/automate/candidat/stockfish.mjs
node calibration/automate/candidat/bilan.mjs
```

Les résultats complets et les parties avant l’ajout du contrôle tactique figurent dans `results/candidat/`. L’échantillon de préférences couvre les 37 paliers. Son effectif par palier donne un premier contrôle, avec une incertitude importante sur la force exacte à chaque niveau.
