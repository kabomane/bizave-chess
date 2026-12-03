# Architecture de Bizave Chess

L’application utilise React, TypeScript et Vite. Firebase Hosting sert les fichiers statiques compilés. Les parties, l’inventaire, la boutique et les mises clandestines fonctionnent dans le navigateur.

## Organisation du code

| Dossier | Rôle |
| --- | --- |
| `src/screens/` | Accueil, composition, partie, armée, boutique, profil et bilans |
| `src/ui/` | Échiquier, composants communs, styles et interactions |
| `src/chess/` | Coups légaux, recherche du moteur et workers des deux modes |
| `src/game/` | Règles de partie, difficulté, économie, apparences et simulation clandestine |
| `src/storage/` | Schéma Dexie, transactions IndexedDB et migrations |
| `test/` | Tests du moteur, de l’économie et des règles de jeu |
| `calibration/automate/` | Banc d’essai autonome, copies du moteur, ouvertures et résultats |

## Moteur

Le moteur calcule les coups légaux et évalue des variantes par recherche minimax avec élagage alpha-bêta et table de transposition. Les paliers de 400 à 2000 Elo règlent le budget, la profondeur et la probabilité d’inattention. Ils représentent des cibles de difficulté internes. La cote du joueur commence à 400 et son coefficient Elo vaut 24, doublé durant les dix premières parties. Le livre d’ouvertures Lichess et le profil par niveau sont communs au solo et aux clandestines v3. Une finition ou une dalle peut départager des coups proches, y compris dans le livre, sous réserve d’une seconde vérification tactique. [Résultats de calibration](../calibration/automate/humain/RESULTATS.md)

## Chronomètre en solo

Le chronomètre et son éventuel incrément s’équipent depuis l’écran de préparation. Chaque objet dispose de 50 utilisations, débitées au lancement d’une partie équipée. Le chrono du joueur démarre à son premier tour après le tirage des couleurs. Chaque coup accepté ajoute l’incrément et arrête son chrono jusqu’à son prochain tour. La sauvegarde conserve l’état du chrono pour reprendre la partie, et le règlement applique le bonus du chrono à une victoire.

## Bonus journalier et finitions de roi

La première ouverture du jeu à une nouvelle date locale fait avancer la série, même si le bonus précédent est resté disponible. Après une journée manquée, la prochaine ouverture démarre au jour 1. Le tirage choisit d’abord une tranche, puis un montant entier équiprobable dans cette tranche. Le montant et la réclamation sont conservés dans la sauvegarde. Le bloc de l’accueil disparaît après la réclamation et le bonus expire à la fin de la journée.

| Série | 100–199 | 200–299 | 300–499 | 500–899 | 900–1 000 |
| --- | ---: | ---: | ---: | ---: | ---: |
| Jour 1 | 67 % | 22 % | 7 % | 3 % | 1 % |
| Jour 2 | 59 % | 24 % | 10 % | 4 % | 3 % |
| Jour 3 | 49 % | 26 % | 13 % | 6 % | 6 % |
| Jour 4 | 41 % | 26 % | 15 % | 8 % | 10 % |
| Jour 5 et suivants | 33 % | 25 % | 16 % | 11 % | 15 % |

Une victoire en solo contre un roi décoré ajoute sa finition à la réserve et l’inscrit au bilan. Tu peux ensuite l’équiper depuis l’Armée. Le marchand et la marketplace proposent aussi des finitions de roi.

## Parties clandestines

Le calendrier tire les créneaux de chaque journée et conserve l’espacement entre les départs. Lors de la génération, seuls les départs futurs sont enregistrés, y compris au premier lancement, après une réinitialisation ou au retour après plusieurs jours. Les rencontres déjà enregistrées continuent jusqu’au résultat, puis les mises sont réglées.

Les workers effectuent la recherche hors du fil de l’interface. Le worker solo choisit le prochain coup. Après la clôture des mises, celui des clandestines passives simule une trajectoire déterministe à partir des graines de la rencontre et publie les coups déjà calculés. L’interface les dévoile selon leurs échéances. Le règlement intervient à la fin de la trajectoire, ou sous forme d’annulation en cas d’échec du calcul.

### Clandestines actives

Le joueur réserve une rencontre depuis l’écran Jouer à partir de 1 000 Elo, avec une armée complète. Une fois réservée, elle est accessible dans la liste des clandestines de l’accueil. La réservation fixe la composition, le roi, le terrain, la couleur, le niveau de l’Automate et un départ dans 10 à 25 minutes. Elle consomme le quota UTC et verrouille le solo et les changements incompatibles. Les passives déjà révélées bloquent l’inscription. Seules les passives encore cachées peuvent être déplacées ou retirées. Chaque résolution sportive fixe un cooldown persistant de 45 à 60 minutes, tiré avec la même fonction que le calendrier.

Les mises ferment deux minutes avant le départ prévu. À partir de cet instant et jusqu’au départ, le salon confirme automatiquement la présence du joueur s’il est visible à l’écran. Au départ, le plateau s’ouvre si la présence a été confirmée. En cas d’absence, le forfait est réglé à l’heure de départ et l’armée est libérée. Les mises virtuelles des bots réutilisent le marché passif. La commande de mise interdit de parier sur sa propre rencontre. La partie interactive utilise le moteur et le worker solo sans engager de chronomètre d’inventaire. Le sablier transfère le temps entre les camps. Le prochain coup de l’Automate est déterministe, conservé dans la sauvegarde et appliqué à son échéance logique.

Le règlement du marché, du combat, du bilan et du cooldown est atomique. Les frais réels du marché remplacent la prime solo ; un abandon volontaire coûte la moitié des frais, arrondie au jeton supérieur. Un incident irrécupérable annule le marché, restaure les biens engagés depuis leur snapshot et rend le quota sans modifier l’Elo. La fermeture ordinaire n’est pas assimilée à un incident.

## Sauvegarde

IndexedDB stocke le portefeuille, l’inventaire, la partie active, les bilans, le calendrier clandestin et les réglages. Dexie regroupe les opérations liées dans des transactions. Une passive terminée est supprimée en l’absence d’audience. Le schéma 12 distingue les actives des passives sans recalculer les trajectoires existantes. La migration vers le schéma 11 relève le plancher Elo à 400 et purge les clandestines antérieures à la v3. Une sauvegarde existante reste accessible sur la même origine et dans le même navigateur.
