type Sound = 'tap' | 'coin' | 'move' | 'capture' | 'check' | 'end'
let audio: AudioContext | undefined

export function playSound(sound: Sound) {
  try {
    const Audio = window.AudioContext ?? (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
    if (!Audio) return
    audio ??= new Audio()
    const context = audio
    if (context.state === 'suspended') void context.resume().catch(() => undefined)
    const notes = {
      tap: [[340, 0, .04, .04]],
      move: [[220, 0, .065, .1]],
      capture: [[130, 0, .12, .14]],
      check: [[510, 0, .1, .08], [360, .07, .11, .07]],
      coin: [[880, 0, .11, .065], [1320, .065, .13, .06]],
      end: [[440, 0, .16, .07], [660, .12, .16, .07], [880, .26, .19, .06]],
    }[sound]
    for (const [frequency, delay, length, volume] of notes) {
      const time = context.currentTime + delay
      const oscillator = context.createOscillator()
      const gain = context.createGain()
      oscillator.type = sound === 'coin' || sound === 'end' ? 'sine' : 'triangle'
      oscillator.frequency.setValueAtTime(frequency, time)
      oscillator.frequency.exponentialRampToValueAtTime(frequency * .65, time + length)
      gain.gain.setValueAtTime(.001, time)
      gain.gain.exponentialRampToValueAtTime(volume, time + .008)
      gain.gain.exponentialRampToValueAtTime(.001, time + length)
      oscillator.connect(gain)
      gain.connect(context.destination)
      oscillator.start(time)
      oscillator.stop(time + length)
    }
  } catch {
    // Audio is optional on devices that restrict Web Audio.
  }
}
