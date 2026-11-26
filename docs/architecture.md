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

Le moteur calcule les coups légaux et évalue des variantes par recherche minimax avec élagage alpha-bêta. Les paliers Elo règlent le budget, la profondeur et le tirage de coups. Ils représentent des cibles de difficulté internes. Le profil validé fait évoluer la profondeur progressivement. Une finition ou une dalle peut départager des coups proches, sous réserve d’une seconde vérification tactique.

Les workers effectuent la recherche hors du fil de l’interface. Le worker solo choisit le prochain coup. Celui des clandestines génère une trajectoire déterministe à partir des graines de la rencontre. L’interface dévoile les coups selon leurs échéances.

## Sauvegarde

IndexedDB stocke le portefeuille, l’inventaire, la partie active, les bilans et les réglages. Dexie regroupe les opérations liées dans des transactions. Une rencontre clandestine terminée est supprimée en l’absence de mise ou de consultation du direct. Une sauvegarde existante reste accessible sur la même origine et dans le même navigateur.
