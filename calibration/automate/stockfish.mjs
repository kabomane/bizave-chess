import { spawn } from 'node:child_process'
import { createInterface } from 'node:readline'
import { fileURLToPath } from 'node:url'

export const defaultStockfish = fileURLToPath(new URL('./tools/stockfish/stockfish-windows-x86-64-avx2.exe', import.meta.url))

export class Stockfish {
  constructor(path = defaultStockfish) {
    this.process = spawn(path, [], { windowsHide: true, stdio: ['pipe', 'pipe', 'inherit'] })
    this.lines = createInterface({ input: this.process.stdout })
    this.process.on('error', error => { this.failure = error; this.pending?.reject(error) })
    this.process.on('exit', (code, signal) => {
      this.failure = new Error(`Stockfish arrêté (${code ?? signal})`)
      this.pending?.reject(this.failure)
    })
    this.lines.on('line', line => {
      const pending = this.pending
      if (!pending) return
      pending.lines.push(line)
      if (pending.done(line)) {
        this.pending = undefined
        pending.resolve(pending.lines)
      }
    })
  }

  async request(commands, done) {
    if (this.failure) throw this.failure
    if (this.pending) throw new Error('Deux commandes Stockfish en parallèle.')
    let timeout
    try {
      return await new Promise((resolve, reject) => {
        this.pending = { resolve, reject, done, lines: [] }
        timeout = setTimeout(() => reject(new Error(`Délai Stockfish pour ${commands.join(' / ')}`)), 60_000)
        this.process.stdin.write(`${commands.join('\n')}\n`, error => { if (error) reject(error) })
      })
    } finally { clearTimeout(timeout); this.pending = undefined }
  }

  async initialize() {
    const identity = await this.request(['uci'], line => line === 'uciok')
    await this.request(['setoption name Threads value 1', 'setoption name Hash value 8', 'isready'], line => line === 'readyok')
    return identity
  }

  async setup(elo) {
    await this.request([
      `setoption name UCI_LimitStrength value ${Boolean(elo)}`,
      ...(elo ? [`setoption name UCI_Elo value ${elo}`] : ['setoption name Skill Level value 0']),
      'ucinewgame', 'isready',
    ], line => line === 'readyok')
  }

  async search(position, limit, rootMove) {
    const lines = await this.request([position, `go ${limit}${rootMove ? ` searchmoves ${rootMove}` : ''}`], line => line.startsWith('bestmove '))
    const move = lines.at(-1).split(' ')[1]
    const info = lines.findLast(line => /\bscore (?:cp|mate) -?\d+/.test(line) && !/\b(?:upperbound|lowerbound)\b/.test(line))
    const [, type, score] = info?.match(/\bscore (cp|mate) (-?\d+)/) ?? []
    return { move, type, score: score === undefined ? undefined : Number(score) }
  }

  close() { if (!this.failure) this.process.stdin.end('quit\n') }
}
