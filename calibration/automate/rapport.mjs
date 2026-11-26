import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { botLevel } from './chess.mjs'

const root = new URL('./results/', import.meta.url)
const json = file => JSON.parse(readFileSync(new URL(file, root), 'utf8'))
const rows = file => {
  const url = new URL(file, root)
  return existsSync(url) ? readFileSync(url, 'utf8').split('\n').filter(Boolean).map(line => JSON.parse(line)) : []
}
const one = (value, places = 1) => Number.isFinite(value) ? value.toFixed(places).replace('.', ',') : '—'
const pct = value => one(value * 100) + ' %'
const mean = input => input.reduce((sum, value) => sum + value, 0) / input.length
const sum = input => input.reduce((total, value) => total + value, 0)
const output = []
const line = (...lines) => output.push(...lines)
const score = (game, side) => game.result === '*' ? undefined : game.result === '1/2-1/2' ? .5 : Number(game.result === (side === 'w' ? '1-0' : '0-1'))
const eloGap = fraction => fraction > 0 && fraction < 1 ? 400 * Math.log10(fraction / (1 - fraction)) : NaN

function aggregate(games, sideOf) {
  const values = games.map(game => score(game, sideOf(game))).filter(value => value !== undefined)
  return { n: games.length, wins: values.filter(value => value === 1).length, losses: values.filter(value => value === 0).length,
    draws: values.filter(value => value === .5).length, unfinished: games.length - values.length, score: mean(values) }
}

function pairConfidence(games, sideOf) {
  const clusters = new Map()
  for (const game of games) {
    const key = `${game.elo}-${game.index >> 1}`
    const group = clusters.get(key) ?? []
    const value = score(game, sideOf(game))
    if (value !== undefined) group.push(value)
    clusters.set(key, group)
  }
  const complete = [...clusters.values()].filter(group => group.length === 2).map(mean)
  if (complete.length < 2) return [NaN, NaN]
  const center = mean(complete)
  const error = 1.96 * Math.sqrt(sum(complete.map(value => (value - center) ** 2)) / (complete.length * (complete.length - 1)))
  return [Math.max(0, center - error), Math.min(1, center + error)]
}

function shaft(name) {
  const metadata = json(`${name}/run.json`)
  const byLevel = metadata.levels.map(elo => ({ elo, games: rows(`${name}/${elo}.jsonl`) }))
  for (const { elo, games } of byLevel) {
    if (new Set(games.map(game => game.index)).size !== games.length ||
      games.some(game => game.elo !== elo || game.index < 0 || game.index >= metadata.count)) throw new Error(`Données du palier ${elo} incohérentes.`)
  }
  if (name === 'tournoi') {
    for (const level of byLevel) {
      const continuations = rows(`tournoi-fins/${level.elo}.jsonl`)
      const byIndex = new Map(continuations.map(row => [row.index, row]))
      if (byIndex.size !== continuations.length) throw new Error(`Fin en double au palier ${level.elo}.`)
      level.games = level.games.map(row => row.result === '*' ? byIndex.get(row.index) ?? row : row)
    }
  }
  return { ...metadata, byLevel, all: byLevel.flatMap(item => item.games) }
}

function crossEdges(games) {
  const edges = []
  for (let elo = 200; elo < 2000; elo += 50) {
    const relevant = games.filter(game => Math.min(game.white, game.black) === elo)
    if (!relevant.length) continue
    const higher = game => game.white > game.black ? 'w' : 'b'
    const stats = aggregate(relevant, higher)
    const [low, high] = pairConfidence(relevant, higher)
    edges.push({ lowElo: elo, highElo: elo + 50, ...stats, low, high, delta: eloGap(stats.score) })
  }
  return edges
}

function rank(values) {
  const ranked = values.map((value, index) => ({ value, index })).sort((a, b) => a.value - b.value)
  const ranks = []
  for (let start = 0; start < ranked.length;) {
    let end = start + 1
    while (end < ranked.length && ranked[end].value === ranked[start].value) end++
    for (let cursor = start; cursor < end; cursor++) ranks[ranked[cursor].index] = (start + end - 1) / 2
    start = end
  }
  return ranks
}

function spearman(xs, ys) {
  const x = rank(xs)
  const y = rank(ys)
  const xMean = mean(x)
  const yMean = mean(y)
  return sum(x.map((value, index) => (value - xMean) * (y[index] - yMean))) /
    Math.sqrt(sum(x.map(value => (value - xMean) ** 2)) * sum(y.map(value => (value - yMean) ** 2)))
}

const main = shaft('tournoi')
const complete = main.byLevel.every(item => item.games.length === main.count) && !main.all.some(row => row.result === '*')
const expected = 1 / (1 + 10 ** (-50 / 400))
const edges = crossEdges(main.all)
line(`CALIBRATION DE L’AUTOMATE — ${complete ? 'TOURNOI COMPLET' : 'RÉSULTATS PROVISOIRES'}`,
  `Parties enregistrées · ${main.all.length} / ${main.count * main.levels.length} · ${main.count} prévues pour chaque palier de 200 à 2000.`,
  `Ouvertures · ${main.openings} positions distinctes, départ identique dans les deux couleurs d’une paire. Recherche reproductible par nombre de nœuds.`,
  `Budget principal · ${main.budget} + arrondi((Elo−200)/10) nœuds. La profondeur 1 se termine toujours. Les profondeurs réellement atteintes figurent ci-dessous.`,
  `Les parties qui dépassent ${main.maxPly} demi-coups sont reprises jusqu’à une fin réglementaire. Les scores et deltas utilisent les parties conclues. Une nulle vaut un demi-point.`,
  `Un vrai écart de 50 Elo donne ${pct(expected)} de score attendu. Les intervalles à 95 % sont approchés par paires de couleurs complètes.`,
  'Les deltas mesurent une force relative sous ce protocole. La comparaison aux cotes humaines est présentée séparément.', '')

const overall = aggregate(main.all, () => 'w')
const reasons = Object.entries(Object.groupBy(main.all, row => row.reason)).map(([reason, group]) => `${reason} ${group.length}`).join(' · ')
line(`Toutes parties · ${overall.wins} victoires des Blancs, ${overall.losses} des Noirs, ${overall.draws} nulles, ${overall.unfinished} non conclues.`,
  `Fins · ${reasons}`, '')

line('PAR PALIER CIBLE · V/N/D/NC comptés du point de vue du palier de la ligne', 'Elo   Parties     V     N     D    NC   Score     Prof. moy.    Nœuds moy.')
for (const { elo, games } of main.byLevel) {
  const side = game => elo === game.white ? 'w' : 'b'
  const stats = aggregate(games, side)
  const actions = sum(games.map(game => game.counts[side(game)]))
  const depth = sum(games.map(game => game.depths[side(game)])) / actions
  const nodes = sum(games.map(game => game.nodes[side(game)])) / actions
  line(`${String(elo).padStart(4)} ${[stats.n, stats.wins, stats.draws, stats.losses, stats.unfinished].map(n => String(n).padStart(6)).join(' ')}   ${pct(stats.score).padStart(7)}    ${one(depth, 2).padStart(7)}      ${one(nodes, 0).padStart(7)}`)
}

line('', 'ÉCARTS ADJACENTS · Score du palier le plus haut', 'Paliers      Parties  Score       IC 95 %                  Δ Elo')
for (const edge of edges) line(`${String(edge.lowElo).padStart(4)}–${String(edge.highElo).padEnd(4)}  ${String(edge.n).padStart(7)}  ${pct(edge.score).padStart(7)}     [${pct(edge.low).padStart(7)} ; ${pct(edge.high).padStart(7)}]    ${one(edge.delta, 0).padStart(5)}`)
const inversions = edges.filter(edge => edge.high < .5)
const confident = edges.filter(edge => edge.low > .5)
const closeToTarget = edges.filter(edge => edge.low <= expected && edge.high >= expected)
line(`Le plus haut gagne significativement plus de points sur ${confident.length}/${edges.length} écarts. Inversions significatives : ${inversions.length}.`,
  `Le score attendu de ${pct(expected)} est compatible avec ${closeToTarget.length}/${edges.length} intervalles.`,
  `Scores les plus faibles du palier supérieur · ${[...edges].sort((a, b) => a.score - b.score).slice(0, 5).map(edge => `${edge.lowElo}→${edge.highElo} ${pct(edge.score)}`).join(' · ')}`, '')

const extended = shaft('budget-jeu')
line(`CONTRÔLE AU BUDGET DU JEU · ${extended.all.length}/${extended.count * extended.levels.length} parties`,
  '2 000 nœuds jusque 1 000 Elo, puis +10 nœuds par point. Au-delà de 1 000, c’est le budget des clandestines. Le mode joueur contre Automate se limite en temps.')
for (const edge of crossEdges(extended.all)) line(`${edge.lowElo}→${edge.highElo}   ${edge.n} parties   ${pct(edge.score)}`)

const reference = rows('stockfish/games.jsonl')
line('', `MATCHS CONTRE STOCKFISH 18 · ${reference.length}/100 parties`,
  'Stockfish à 2 000 nœuds par coup ; Automate au budget du jeu. Force déclarée de Stockfish mesurée officiellement à une autre cadence.',
  'Les lignes « Skill 0 » utilisent le premier niveau de Stockfish, pas une attribution d’Elo. Plancher UCI_Elo annoncé : 1320.')
for (const [key, group] of Object.entries(Object.groupBy(reference, row => `${row.elo}-${row.anchor}`)).sort(([a], [b]) => Number(a.split('-')[0]) - Number(b.split('-')[0]))) {
  const [elo, anchor] = key.split('-').map(Number)
  const result = aggregate(group, row => row.automateSide)
  line(`${elo} contre ${anchor ? `UCI_Elo ${anchor}` : 'Skill 0'} · ${result.wins} V, ${result.draws} N, ${result.losses} D, ${result.unfinished} NC · ${pct(result.score)}`)
}

if (existsSync(new URL('stockfish/perft.json', root))) {
  line('', 'LÉGALITÉ · nombre de branches à profondeur fixe comparé avec Stockfish')
  for (const check of json('stockfish/perft.json')) line(`${check.name} à ${check.depth} demi-coups · ${check.automate} / ${check.stockfish} ${check.automate === check.stockfish ? 'OK' : 'ÉCART'}`)
}

if (existsSync(new URL('ablation/', root))) {
  line('', 'TEST DES POIDS POSITIONNELS · évaluation complète contre matériel seul',
    'Matériel partagé · pion 100, cavalier 320, fou 330, tour 500 et dame 900.',
    'L’évaluation complète ajoute le placement des pièces, +30 pour la paire de fous, −12 par pion doublé supplémentaire, −10 par pion isolé, et un bonus de pion passé qui augmente quand il avance.',
    'Les tests retirent ensemble ces termes positionnels. Le moteur, le niveau et le budget sont identiques.')
  for (const elo of [400, 1000, 1650]) {
    const games = rows(`ablation/${elo}.jsonl`)
    const result = aggregate(games, row => row.fullSide)
    const [low, high] = pairConfidence(games, row => row.fullSide)
    line(`${elo} · ${result.n}/120 parties · ${result.wins} V, ${result.draws} N, ${result.losses} D, ${result.unfinished} NC · complet ${pct(result.score)} [${pct(low)} ; ${pct(high)}]`)
  }
}

const quality = []
if (existsSync(new URL('stockfish/positions.json', root))) {
  const positions = json('stockfish/positions.json')
  const evaluated = positions.filter(item => item.best.type === 'cp')
  line('', `ÉVALUATION ET QUALITÉ DES COUPS · ${positions.length} mêmes positions proposées à chaque niveau`,
    'Profondeur variable, Stockfish à 12 000 nœuds. La perte est le score du meilleur coup moins celui du coup joué, ramenée à [0, 1000] pour la moyenne.',
    'Les pertes de centipions sont évaluées sur les cas où les deux scores sont en centipions. Les mats sont comptés séparément.')
  for (const [phase, group] of [['toutes', evaluated], ...Object.entries(Object.groupBy(evaluated, item => item.phase))]) {
    const sf = group.map(item => item.best.score)
    line(`${phase} (${group.length}) · corrélation de rang avec Stockfish · matériau seul ${one(spearman(group.map(item => item.material), sf), 2)} · évaluation complète ${one(spearman(group.map(item => item.automate), sf), 2)}`)
  }
  line('Elo   Profondeur    Même coup   Perte moy.   Écarts ≥ 100 cp    Mats trouvés / proposés')
  for (let elo = 200; elo <= 2000; elo += 50) {
    const comparisons = positions.flatMap(item => item.choices.filter(choice => choice.elo === elo).map(choice => ({ best: item.best, choice })))
    const losses = comparisons.filter(item => item.best.type === 'cp' && item.choice.evaluation.type === 'cp')
      .map(({ best, choice }) => Math.min(1000, Math.max(0, best.score - choice.evaluation.score)))
    const same = comparisons.filter(({ best, choice }) => best.move === choice.move).length
    const mates = comparisons.filter(({ best }) => best.type === 'mate' && best.score > 0)
    const confirms = mates.filter(({ choice }) => choice.evaluation.type === 'mate' && choice.evaluation.score > 0).length
    const item = { elo, depth: mean(comparisons.map(({ choice }) => choice.depth)), same: same / comparisons.length,
      loss: mean(losses), bigLoss: losses.filter(loss => loss >= 100).length / losses.length, confirms, mateCount: mates.length }
    quality.push(item)
    line(`${String(elo).padStart(4)}  ${one(item.depth, 2).padStart(10)}   ${pct(item.same).padStart(10)}   ${one(item.loss).padStart(10)}   ${pct(item.bigLoss).padStart(13)}    ${confirms}/${mates.length}`)
  }
}

if (existsSync(new URL('lichess-rapid.json', root))) {
  const live = json('lichess-rapid.json')
  line('', 'REPÈRE HUMAIN · parties rapides classées de Lichess en octobre 2026',
    `${live.rows.length} positions indépendantes, un coup par partie, sur ${live.rapidGames} parties rapides parmi ${live.inspected} parties lues. Quota de ${live.quota} positions par bande.`,
    'Sur la même position, Stockfish compare le coup humain et celui de l’Automate réglé à la cote arrondie au palier. Analyse à 12 000 nœuds.',
    'La cote rapide de Lichess suit son propre référentiel. Un échantillon de coups renseigne la précision locale, pas une équivalence de cote.',
    'Bande   Positions   Comparables en cp   Perte moyenne humain / Automate   Écarts ≥ 100 cp humain / Automate')
  for (const band of live.bands) {
    const group = live.rows.filter(row => row.band === band)
    const cp = group.filter(row => [row.best, row.human, row.automate].every(item => item.type === 'cp'))
    const loss = side => cp.map(row => Math.min(1000, Math.max(0, row.best.score - row[side].score)))
    const human = loss('human')
    const bot = loss('automate')
    const fraction = values => values.filter(value => value >= 100).length / values.length
    line(`${String(band - 100).padStart(4)}–${band + 99}   ${group.length}   ${cp.length}   ${one(mean(human))} / ${one(mean(bot))} cp   ${pct(fraction(human))} / ${pct(fraction(bot))}`)
  }
}

if (existsSync(new URL('stockfish/budget-temps.json', root))) {
  const times = json('stockfish/budget-temps.json')
  line('', `RÉGLAGE EN TEMPS DU MODE SOLO · ${times.length} recherches sur un sous-échantillon`,
    'Cet essai a tourné pendant le tournoi avec une machine chargée. Les durées donnent un ordre de grandeur du protocole local.')
  for (const [elo, group] of Object.entries(Object.groupBy(times, row => row.elo))) {
    line(`${elo} · ${group.length} positions · budget ${group[0].allowed} ms · profondeur moyenne ${one(mean(group.map(row => row.depth)), 2)} · durée moyenne ${one(mean(group.map(row => row.elapsed)), 0)} ms`)
  }
}

line('', 'PARAMÈTRES DE FORCE AUX RUPTURES DU CODE', 'Elo   Prof. cible   Calme   Température   Taux imprécision   Marge')
for (const elo of [200, 350, 400, 650, 700, 750, 800, 1050, 1100, 1250, 1300, 1450, 1500, 1750, 1800, 2000]) {
  const level = botLevel(elo)
  line(`${elo}   ${level.depth}   ${level.q}   ${level.temp}   ${pct(level.rate)}   ${level.margin}`)
}
line('', 'LECTURE POUR UNE CALIBRATION ULTÉRIEURE',
  'Mesurer en priorité les changements brusques de profondeur et de recherche de calme, puis le tirage des coups proches. Tous ces paramètres influencent la force affichée.',
  'Garder des ouvertures et des parties humaines hors du lot de réglage pour confirmer les changements sur des positions distinctes.',
  'Pour attribuer un effet à un poids précis, rejouer les mêmes paires en modifiant un seul terme, puis confirmer au budget du jeu.')

line('', 'REPRODUCTIBILITÉ',
  'Ouvertures · https://github.com/lichess-org/chess-openings (révision dans data/lichess-revision.txt, CC0).',
  'Stockfish 18 · https://github.com/official-stockfish/Stockfish/releases/tag/sf_18',
  'Les fichiers JSONL conservent les coups UCI, l’ouverture, les couleurs et le résultat de chaque partie.',
  'Les ouvertures sont filtrées par l’évaluation du moteur. Les coups humains proviennent du début de l’export mensuel.',
  'Le test de corrélation mesure la qualité de l’évaluation statique par rapport à une recherche Stockfish. Les poids individuels ne sont pas identifiables sur ce seul test.', '')
writeFileSync(new URL('RAPPORT.txt', root), output.join('\n'))
writeFileSync(new URL('indicateurs.json', root), JSON.stringify({ complete, count: main.all.length, overall, edges, quality }, null, 2) + '\n')
console.log(`${complete ? 'Rapport final' : 'Rapport provisoire'} : ${main.all.length} parties internes, ${reference.length} contre Stockfish`)
