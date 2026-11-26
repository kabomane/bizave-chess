import { readFileSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'

const require = createRequire(new URL('./tools/graphiques/package.json', import.meta.url))
const { compile } = require('vega-lite')
const vega = require('vega')
const path = new URL('./results/', import.meta.url)
const data = JSON.parse(readFileSync(new URL('indicateurs.json', path), 'utf8')).edges
  .filter(edge => [edge.low, edge.high, edge.score].every(Number.isFinite))

const horizontal = { field: 'highElo', type: 'quantitative', title: 'Palier Elo le plus haut dans chaque paire',
  scale: { domain: [225, 2025] }, axis: { tickCount: 10, format: 'd', grid: false } }
const floor = Math.min(.40, ...data.map(edge => Math.floor((edge.low - .02) * 20) / 20))
const ceiling = Math.max(.70, ...data.map(edge => Math.ceil((edge.high + .02) * 20) / 20))
const vertical = { field: 'score', type: 'quantitative', title: 'Score du palier supérieur',
  scale: { domain: [Math.max(0, floor), Math.min(1, ceiling)] }, axis: { format: '.0%' } }
const specification = {
  $schema: 'https://vega.github.io/schema/vega-lite/v5.json',
  title: { text: 'Automate — écarts de force entre paliers adjacents', anchor: 'start', fontSize: 22, subtitle: [
    'Une nulle vaut un demi-point. Les barres montrent un intervalle approché à 95 % sur les paires complètes.',
    'La ligne pointillée supérieure marque les 57,1 % attendus pour un écart de 50 Elo.',
  ], subtitleFontSize: 12, subtitlePadding: 7, offset: 20 },
  width: 980, height: 360, padding: 20,
  data: { values: data },
  layer: [
    { data: { values: [{ score: .5 }, { score: 1 / (1 + 10 ** -.125) }] }, mark: { type: 'rule', color: '#a6774b', strokeDash: [5, 4] },
      encoding: { y: vertical } },
    { mark: { type: 'rule', color: '#5a7d84', opacity: .65 }, encoding: { x: horizontal, y: { ...vertical, field: 'low' }, y2: { field: 'high' } } },
    { mark: { type: 'point', size: 49, filled: true }, encoding: { x: horizontal, y: vertical,
      color: { condition: { test: 'datum.high < 0.5', value: '#b54335' }, value: '#174d59' } } },
  ],
  config: { background: '#fbfaf6', view: { stroke: null }, axis: { labelFont: 'Segoe UI', titleFont: 'Segoe UI', labelFontSize: 12,
    titleFontSize: 13, titlePadding: 9, gridColor: '#ece8df', domainColor: '#d7d1c5' }, title: { font: 'Segoe UI', color: '#242421' } },
}
const view = new vega.View(vega.parse(compile(specification).spec), { renderer: 'none' })
try { writeFileSync(new URL('ecarts-elo.svg', path), await view.toSVG()) } finally { view.finalize() }
