# Reprise d’une partie clandestine après une absence

## Fonctionnement actuel

- `src/App.tsx` synchronise les rencontres toutes les secondes et lors d’un changement de visibilité de l’onglet.
- `src/storage/clandestine.ts` enregistre les coups du worker dans `pendingMoves` pendant le calcul, puis conserve la trajectoire complète dans `timeline`. `readFrame` reconstruit la position à partir des coups déjà disponibles et de l’heure du direct.
- `src/screens/Clandestine.tsx` relit l’échiquier toutes les 250 ms lorsque l’onglet est visible. Il coupe l’animation du premier saut après une absence. Lorsque le worker est encore en retard, les lectures suivantes peuvent montrer plusieurs coups successifs dont les échéances sont déjà passées.

La lecture avant correction utilisait le préfixe disponible dès sa réception.

```ts
const trajectory = match.timeline ?? (match.pendingMoves && { moves: match.pendingMoves })
if (!trajectory && elapsed >= 500) return
const moves = trajectory?.moves ?? []
const ply = releasedMoveCount(moves, elapsed)
```

## Changement prévu

- Calculer jusqu’à quelle heure la position est vérifiable. Avec une trajectoire partielle, le dernier coup connu et le délai minimal avant le suivant donnent cette limite. Avec une trajectoire complète, son heure de fin sert de limite.
- À la reprise de l’onglet, écarter l’ancien échiquier et ignorer toute lecture lancée avant le changement de visibilité. Reprendre à la position qui correspond à l’heure actuelle dès que le calcul la couvre. Le premier affichage se fait sans animation.
- Masquer sur l’accueil une rencontre arrivée au départ dont l’état est encore en cours de vérification. Sur sa page, afficher un état de synchronisation pendant ce délai.
- Une rencontre terminée passe directement au bilan si elle a été suivie ou si une mise est enregistrée. Dans les autres cas, elle quitte l’accueil. Le règlement utilise la trajectoire complète et la transaction de portefeuille existante.

## Vérifications

- Revenir pendant une partie et afficher directement le coup correspondant à l’heure actuelle.
- Revenir avec un calcul en retard et garder le plateau masqué jusqu’à ce que sa position soit vérifiable.
- Revenir après la fin d’une partie et afficher le bilan d’une mise sans rejouer les coups. Vérifier aussi que la partie sans mise ni suivi disparaît de l’accueil.
- Simuler un retour au premier plan et une restauration de page dans un navigateur en vue mobile.

Les tests ont vérifié le masquage des positions en retard, le saut au coup actuel, le retrait d’un ancien direct et le règlement d’une mise avec affichage du bilan. Les événements de reprise ont été simulés dans Chromium en vue mobile.
