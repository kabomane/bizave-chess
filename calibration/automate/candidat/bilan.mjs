import { readFileSync, writeFileSync } from 'node:fs'

const directory = new URL('../results/candidat/', import.meta.url)
const read = name => readFileSync(new URL(name, directory), 'utf8').trim().split('\n').map(JSON.parse)
const point = game => game.result === '*' ? undefined : game.result === '1/2-1/2' ? .5
  : Number(game.result === (game.highlight === 'w' ? '1-0' : '0-1'))
const mean = list => list.reduce((sum, value) => sum + value, 0) / list.length
const pct = value => (100 * value).toFixed(1).replace('.', ',') + ' %'
const res = []
const line = (...lines) => res.push(...lines)

function summarize(games) {
  const points = games.map(point).filter(value => value !== undefined)
  const clusters = Object.values(Object.groupBy(games, g => `${g.edge}-${g.pair}`)).map(group => group.map(point))
    .filter(group => group.length === 2 && group.every(value => value !== undefined)).map(mean)
  const center = mean(clusters)
  const half = 1.96 * Math.sqrt(mean(clusters.map(value => (value - center) ** 2)) / (clusters.length - 1))
  return { played: games.length, valid: points.length, score: mean(points), low: center - half, high: center + half }
}

function transitions(games) {
  return Object.fromEntries(Object.entries(Object.groupBy(games, game => game.profile)).map(([profile, group]) => [profile,
    Object.fromEntries(Object.entries(Object.groupBy(group, game => game.edge)).map(([edge, rows]) => [edge, summarize(rows)]))]))
}

const expected = 1 / (1 + 10 ** (-50 / 400))
const quick = transitions(read('transitions.jsonl'))
const production = transitions(read('jeu-lisse.jsonl'))
const cosmetics = read('preferences-lisse.jsonl')
const stockfish = JSON.parse(readFileSync(new URL('stockfish-preferences.json', directory), 'utf8'))
const preliminary = JSON.parse(readFileSync(new URL('stockfish-sans-verification.json', directory), 'utf8'))

line('AUTOMATE · LISSAGE DE LA DIFFICULTÉ ET PRÉFÉRENCES DES PIÈCES ET DALLES', '',
  'La copie du jeu reste la référence. Le candidat se trouve dans calibration/automate/candidat.',
  'Le grand tournoi initial et ses 37 000 parties restent dans le rapport de référence.',
  'Les nouveaux essais rejouent les mêmes départs et graines, par paires de couleurs inversées.', '')

function showTransitions(label, scenarios) {
  const profiles = Object.keys(scenarios)
  const edges = Object.keys(scenarios.base)
  line(label, `Écart          ${profiles.join('          ')}                   · score du palier supérieur`)
  for (const edge of edges) line(`${edge.padStart(4)} → ${String(Number(edge) + 50).padEnd(4)}    ${profiles.map(p => {
    const row = scenarios[p][edge]
    return `${pct(row.score)} (${row.valid}/${row.played})`
  }).join('    ')}`)
  for (const profile of profiles) {
    const error = mean(Object.values(scenarios[profile]).map(row => Math.abs(row.score - expected)))
    line(`${profile} · écart moyen absolu par rapport à ${pct(expected)} · ${(error * 100).toFixed(1).replace('.', ',')} points de pourcentage`)
  }
  line('')
}
showTransitions('TEST DES TRANSITIONS · 2 304 parties à budget réduit', quick)
showTransitions('CONTRÔLE AU BUDGET EN NŒUDS DU JEU · 192 parties', production)
line('Le profil lissé étale la montée de profondeur et de recherche tactique. Il garde le tirage d’origine.',
  'Le profil tirage réduit aussi la température et le taux d’imprécision. Il donne des écarts moins réguliers sur les transitions testées que le lissage seul.', '')

line('PRÉFÉRENCES · mêmes paliers, un camp avec le filtre et l’autre sans',
  'Les quatre signaux combinent la capture d’une finition, la capture sur une dalle, la protection d’une finition et la protection sur une dalle. Une dalle compte dans les deux camps.',
  'Le moteur choisit d’abord son coup normalement. Le filtre s’ouvre sur 20 % des appels éligibles, à score exact compris entre le score initial et +12 centipions.',
  'Une recherche tactique supplémentaire à fenêtre complète doit confirmer le coup. Elle compare les deux coups à profondeur égale et abandonne le changement si un contrôle manque de budget.',
  'L’échantillon est volontairement riche en finitions et en dalles. Tous les paliers 200–2000 ont 32 parties.',
  'Une nulle vaut un demi-point. Les parties au plafond sont écartées du score. L’intervalle à 95 % utilise les paires de couleurs terminées.')
const aggregate = summarize(cosmetics)
const cosmeticTurns = cosmetics.reduce((sum, row) => sum + row.styledTurns, 0)
const changes = cosmetics.reduce((sum, row) => sum + row.changes, 0)
line(`Ensemble · ${aggregate.valid}/${aggregate.played} parties conclues · ${pct(aggregate.score)} [${pct(aggregate.low)} ; ${pct(aggregate.high)}] · ${changes} coups modifiés sur ${cosmeticTurns} tours décorés (${pct(changes / cosmeticTurns)})`)
for (const [level, games] of Object.entries(Object.groupBy(cosmetics, game => game.edge))) {
  const score = summarize(games)
  line(`${level} · ${score.valid}/${score.played} conclues · ${pct(score.score)} [${pct(score.low)} ; ${pct(score.high)}]`)
}

line('', 'CONTRE-VÉRIFICATION DES COUPS MODIFIÉS AVEC STOCKFISH 18',
  '35 000 nœuds à la racine, avec la même position et les mêmes réglages pour les deux coups. L’audit force l’ouverture du filtre pour observer des remplacements.',
  'Pour chaque version, la sélection retient jusqu’à quatre remplacements par palier. Les deux lots de positions peuvent donc différer.')
for (const [title, group] of [['Sans vérification tactique', preliminary], ['Avec vérification tactique', stockfish]]) {
  const comparable = group.filter(row => row.sfBefore.type === 'cp' && row.sfAfter.type === 'cp')
  const changesCp = comparable.map(row => row.sfAfter.score - row.sfBefore.score)
  const losesMate = group.filter(row => row.sfBefore.type === 'mate' && row.sfBefore.score > 0 &&
    !(row.sfAfter.type === 'mate' && row.sfAfter.score > 0)).length
  const allowsMate = group.filter(row => row.sfAfter.type === 'mate' && row.sfAfter.score < 0 &&
    !(row.sfBefore.type === 'mate' && row.sfBefore.score < 0)).length
  line(`${title} · ${group.length} changements, ${comparable.length} comparables en centipions · différence moyenne ${mean(changesCp).toFixed(1)} cp · dégradations d’au moins 100 cp ${changesCp.filter(delta => delta <= -100).length} · avantage de mat perdu ${losesMate} · mat nouvellement concédé ${allowsMate}.`)
}
line('Les résultats par palier sont exploratoires. La protection du score du moteur est un garde-fou. La précision réelle demande une mesure statistique.', '')

writeFileSync(new URL('BILAN.txt', directory), res.join('\n'))
console.log('Bilan du candidat écrit.')
