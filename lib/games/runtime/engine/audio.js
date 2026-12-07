// Synthesized sound effects and music with Web Audio: no files needed.
//
//   import { sound } from "engine"
//   sound.play("coin")                         // presets listed in SFX below
//   sound.play("hit", { pitch: 1.3, volume: 0.5 })
//   sound.tone({ freq: 440, to: 880, duration: 0.2, type: "square" })
//   sound.music("adventure")                   // looping tune; sound.stopMusic()
//   await sound.load("roar", "assets/roar.mp3"); sound.play("roar")
//   sound.toggleMute()                         // remembered between visits
//
// Browsers block audio until the user interacts; the engine unlocks it on the
// first key or pointer press, and sounds played before that are dropped.
import { storage } from "./utils.js"

const NOTE = { C: -9, D: -7, E: -5, F: -4, G: -2, A: 0, B: 2 }

// "C4", "F#3", "Bb5" -> Hz. Numbers pass through.
export function noteToFreq(note) {
  if (typeof note === "number") return note
  const m = /^([A-G])([#b]?)(-?\d)$/.exec(note)
  if (!m) return 440
  const semis = NOTE[m[1]] + (m[2] === "#" ? 1 : m[2] === "b" ? -1 : 0) + (Number(m[3]) - 4) * 12
  return 440 * 2 ** (semis / 12)
}

// Each preset is a list of layers: tone layers sweep freq → to, noise layers
// are filtered white noise.
const SFX = {
  jump: [{ type: "square", freq: 280, to: 620, duration: 0.14, volume: 0.25 }],
  land: [{ noise: true, duration: 0.08, volume: 0.25, filter: 900 }],
  coin: [
    { type: "square", freq: 988, duration: 0.07, volume: 0.2 },
    { type: "square", freq: 1319, duration: 0.22, volume: 0.2, delay: 0.07 },
  ],
  pickup: [{ type: "triangle", freq: 600, to: 1200, duration: 0.12, volume: 0.35 }],
  powerup: [
    { type: "square", freq: 330, to: 660, duration: 0.12, volume: 0.18 },
    { type: "square", freq: 440, to: 880, duration: 0.12, volume: 0.18, delay: 0.1 },
    { type: "square", freq: 660, to: 1320, duration: 0.2, volume: 0.18, delay: 0.2 },
  ],
  laser: [{ type: "sawtooth", freq: 1400, to: 200, duration: 0.16, volume: 0.18 }],
  shoot: [
    { noise: true, duration: 0.1, volume: 0.3, filter: 2500 },
    { type: "square", freq: 500, to: 120, duration: 0.08, volume: 0.15 },
  ],
  hit: [
    { type: "square", freq: 220, to: 60, duration: 0.15, volume: 0.3 },
    { noise: true, duration: 0.1, volume: 0.25, filter: 1500 },
  ],
  hurt: [{ type: "sawtooth", freq: 400, to: 90, duration: 0.3, volume: 0.25 }],
  explosion: [
    { noise: true, duration: 0.6, volume: 0.5, filter: 700, to: 80 },
    { type: "sine", freq: 120, to: 30, duration: 0.5, volume: 0.5 },
  ],
  click: [{ type: "square", freq: 1800, duration: 0.03, volume: 0.12 }],
  select: [
    { type: "triangle", freq: 660, duration: 0.06, volume: 0.25 },
    { type: "triangle", freq: 990, duration: 0.1, volume: 0.25, delay: 0.06 },
  ],
  step: [{ noise: true, duration: 0.05, volume: 0.12, filter: 600 }],
  whoosh: [{ noise: true, duration: 0.3, volume: 0.2, filter: 400, to: 3000, attack: 0.12 }],
  win: [
    { type: "square", freq: "C5", duration: 0.12, volume: 0.18 },
    { type: "square", freq: "E5", duration: 0.12, volume: 0.18, delay: 0.12 },
    { type: "square", freq: "G5", duration: 0.12, volume: 0.18, delay: 0.24 },
    { type: "square", freq: "C6", duration: 0.4, volume: 0.18, delay: 0.36 },
  ],
  lose: [
    { type: "triangle", freq: "G4", duration: 0.2, volume: 0.3 },
    { type: "triangle", freq: "Eb4", duration: 0.2, volume: 0.3, delay: 0.2 },
    { type: "triangle", freq: "C4", to: "G3", duration: 0.6, volume: 0.3, delay: 0.4 },
  ],
}

// Songs: bpm, steps per beat, and tracks of notes ("-" rest). Each track
// loops on its own length.
const SONGS = {
  adventure: {
    bpm: 128,
    tracks: [
      { type: "square", volume: 0.07, notes: "C5 - E5 G5 A5 - G5 E5 D5 - F5 A5 G5 - E5 C5".split(" ") },
      { type: "triangle", volume: 0.18, notes: "C3 C3 G2 G2 A2 A2 F2 G2".split(" "), length: 2 },
    ],
  },
  chill: {
    bpm: 84,
    tracks: [
      { type: "sine", volume: 0.1, notes: "E5 - G5 - B5 - A5 G5 E5 - D5 - E5 - - -".split(" ") },
      { type: "triangle", volume: 0.16, notes: "C3 A2 F2 G2".split(" "), length: 4 },
    ],
  },
  tense: {
    bpm: 150,
    tracks: [
      { type: "sawtooth", volume: 0.05, notes: "A4 A4 C5 A4 D5 A4 C5 B4".split(" ") },
      { type: "square", volume: 0.08, notes: "A2 - A2 A2 G2 - G2 G2".split(" ") },
    ],
  },
}

class Sound {
  constructor() {
    this.ctx = null
    this.master = null
    this.buffers = new Map()
    this.muted = storage.get("muted", false)
    this.volume = 0.8
    this._music = null
    this._lastPlayed = new Map()
    const unlock = () => {
      this.unlock()
      if (this.ctx?.state === "running") {
        window.removeEventListener("pointerdown", unlock, true)
        window.removeEventListener("keydown", unlock, true)
      }
    }
    window.addEventListener("pointerdown", unlock, true)
    window.addEventListener("keydown", unlock, true)
  }

  get ready() {
    return this.ctx?.state === "running"
  }

  unlock() {
    if (!this.ctx) {
      const Ctx = window.AudioContext || window.webkitAudioContext
      if (!Ctx) return
      this.ctx = new Ctx()
      this.master = this.ctx.createGain()
      this.master.gain.value = this.muted ? 0 : this.volume
      this.master.connect(this.ctx.destination)
      this._noise = this._makeNoise()
    }
    if (this.ctx.state === "suspended") this.ctx.resume()
  }

  setVolume(v) {
    this.volume = v
    if (this.master && !this.muted) this.master.gain.value = v
  }

  setMuted(muted) {
    this.muted = muted
    storage.set("muted", muted)
    if (this.master) this.master.gain.value = muted ? 0 : this.volume
  }

  toggleMute() {
    this.setMuted(!this.muted)
    return this.muted
  }

  // Loads an audio file so play(name) uses it instead of a preset.
  async load(name, url) {
    this.unlock()
    const data = await (await fetch(url)).arrayBuffer()
    const ctx = this.ctx ?? new OfflineAudioContext(1, 1, 44100)
    this.buffers.set(name, await ctx.decodeAudioData(data))
  }

  // Plays a loaded file or preset. pitch scales frequency/rate; pan -1..1.
  // The same sound is throttled to one per 30 ms so loops can't stack 60 copies.
  play(name, { volume = 1, pitch = 1, pan = 0, loop = false } = {}) {
    if (!this.ready) return null
    const now = this.ctx.currentTime
    if (now - (this._lastPlayed.get(name) ?? -1) < 0.03) return null
    this._lastPlayed.set(name, now)
    const out = this._output(volume, pan)
    const buffer = this.buffers.get(name)
    if (buffer) {
      const src = this.ctx.createBufferSource()
      src.buffer = buffer
      src.playbackRate.value = pitch
      src.loop = loop
      src.connect(out)
      src.start()
      return src
    }
    const preset = SFX[name]
    if (!preset) {
      console.warn(`sound.play: no sound named "${name}". Presets: ${Object.keys(SFX).join(", ")}`)
      return null
    }
    for (const layer of preset) this._layer(layer, out, pitch, now)
    return null
  }

  // A single synthesized tone. freq/to accept Hz or note names.
  tone({ type = "square", freq = 440, to = null, duration = 0.2, volume = 0.3, attack = 0.005, delay = 0, pan = 0 } = {}) {
    if (!this.ready) return
    this._layer({ type, freq, to, duration, volume, attack, delay }, this._output(1, pan), 1, this.ctx.currentTime)
  }

  noise({ duration = 0.2, volume = 0.3, filter = 1200, to = null, delay = 0, pan = 0 } = {}) {
    if (!this.ready) return
    this._layer({ noise: true, duration, volume, filter, to, delay }, this._output(1, pan), 1, this.ctx.currentTime)
  }

  _output(volume, pan) {
    const gain = this.ctx.createGain()
    gain.gain.value = volume
    if (pan && this.ctx.createStereoPanner) {
      const p = this.ctx.createStereoPanner()
      p.pan.value = Math.max(-1, Math.min(1, pan))
      gain.connect(p).connect(this.master)
    } else {
      gain.connect(this.master)
    }
    return gain
  }

  _layer(l, out, pitch, now) {
    const ctx = this.ctx
    const start = now + (l.delay ?? 0)
    const dur = l.duration ?? 0.2
    const attack = l.attack ?? 0.005
    const env = ctx.createGain()
    env.gain.setValueAtTime(0.0001, start)
    env.gain.exponentialRampToValueAtTime(l.volume ?? 0.3, start + attack)
    env.gain.exponentialRampToValueAtTime(0.0001, start + dur)
    env.connect(out)
    let src
    if (l.noise) {
      src = ctx.createBufferSource()
      src.buffer = this._noise
      src.loop = true
      const filter = ctx.createBiquadFilter()
      filter.type = "lowpass"
      filter.frequency.setValueAtTime((l.filter ?? 1200) * pitch, start)
      if (l.to) filter.frequency.exponentialRampToValueAtTime(l.to * pitch, start + dur)
      src.connect(filter).connect(env)
    } else {
      src = ctx.createOscillator()
      src.type = l.type ?? "square"
      src.frequency.setValueAtTime(noteToFreq(l.freq) * pitch, start)
      if (l.to) src.frequency.exponentialRampToValueAtTime(noteToFreq(l.to) * pitch, start + dur)
      src.connect(env)
    }
    src.start(start)
    src.stop(start + dur + 0.02)
  }

  _makeNoise() {
    const len = this.ctx.sampleRate
    const buffer = this.ctx.createBuffer(1, len, this.ctx.sampleRate)
    const data = buffer.getChannelData(0)
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1
    return buffer
  }

  // Loops a song: a name from SONGS ("adventure", "chill", "tense") or your
  // own { bpm, tracks: [{ type, volume, notes: ["C4", "-", ...], length }] }
  // where length is steps per note (default 1, a step is an eighth note).
  // Starts once audio is unlocked if called before.
  music(song = "adventure", { volume = 1 } = {}) {
    this.stopMusic()
    const spec = typeof song === "string" ? SONGS[song] : song
    if (!spec) return
    const state = { spec, volume, step: 0, next: 0, timer: null, stopped: false }
    this._music = state
    const stepTime = 60 / spec.bpm / 2
    const schedule = () => {
      if (state.stopped) return
      if (!this.ready) {
        state.timer = setTimeout(schedule, 200)
        return
      }
      if (state.next === 0) state.next = this.ctx.currentTime + 0.05
      // Schedule ahead in small batches for steady timing.
      while (state.next < this.ctx.currentTime + 0.2) {
        for (const track of spec.tracks) {
          const len = track.length ?? 1
          if (state.step % len !== 0) continue
          const note = track.notes[(state.step / len) % track.notes.length]
          if (!note || note === "-") continue
          this._layer(
            { type: track.type, freq: note, duration: stepTime * len * 0.9, volume: (track.volume ?? 0.1) * state.volume, attack: 0.01 },
            this.master,
            1,
            state.next,
          )
        }
        state.step++
        state.next += stepTime
      }
      state.timer = setTimeout(schedule, 50)
    }
    schedule()
  }

  stopMusic() {
    if (!this._music) return
    this._music.stopped = true
    clearTimeout(this._music.timer)
    this._music = null
  }
}

export const sound = new Sound()
export const SFX_PRESETS = Object.keys(SFX)
export const SONG_PRESETS = Object.keys(SONGS)
