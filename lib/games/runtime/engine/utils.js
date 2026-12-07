// Small helpers every game needs: random, math, events, state machine,
// object pools and saved data.

// ---------- random ----------
export const rand = (min = 0, max = 1) => min + Math.random() * (max - min)
export const randInt = (min, max) => Math.floor(rand(min, max + 1)) // inclusive
export const pick = (array) => array[Math.floor(Math.random() * array.length)]
export const chance = (p) => Math.random() < p
export function shuffle(array) {
  for (let i = array.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[array[i], array[j]] = [array[j], array[i]]
  }
  return array
}

// Seeded generator (mulberry32) for repeatable levels: const r = seeded(42); r()
export function seeded(seed = 1) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

// ---------- math ----------
export const clamp = (v, min, max) => Math.max(min, Math.min(max, v))
export const lerp = (a, b, t) => a + (b - a) * t
export const invLerp = (a, b, v) => (v - a) / (b - a)
export const remap = (v, a1, b1, a2, b2) => lerp(a2, b2, invLerp(a1, b1, v))
// Frame-rate independent smoothing: x = damp(x, target, 10, dt).
// Higher lambda = snappier. Use instead of lerp(x, target, 0.1) in loops.
export const damp = (a, b, lambda, dt) => lerp(a, b, 1 - Math.exp(-lambda * dt))
// Shortest-path angle smoothing in radians, for turning to face a direction.
export function dampAngle(a, b, lambda, dt) {
  let diff = (b - a) % (Math.PI * 2)
  if (diff > Math.PI) diff -= Math.PI * 2
  if (diff < -Math.PI) diff += Math.PI * 2
  return a + diff * (1 - Math.exp(-lambda * dt))
}
export const moveTowards = (a, b, maxStep) =>
  Math.abs(b - a) <= maxStep ? b : a + Math.sign(b - a) * maxStep

// ---------- events ----------
export class Emitter {
  constructor() {
    this._listeners = new Map()
  }

  on(event, fn) {
    if (!this._listeners.has(event)) this._listeners.set(event, new Set())
    this._listeners.get(event).add(fn)
    return () => this.off(event, fn)
  }

  once(event, fn) {
    const off = this.on(event, (...args) => {
      off()
      fn(...args)
    })
    return off
  }

  off(event, fn) {
    this._listeners.get(event)?.delete(fn)
  }

  emit(event, ...args) {
    const set = this._listeners.get(event)
    if (set) for (const fn of [...set]) fn(...args)
  }
}

// ---------- state machine ----------
// const fsm = new StateMachine({
//   idle:  { enter() {}, update(dt) { if (seen) fsm.go("chase") } },
//   chase: { update(dt) {}, exit() {} },
// }, "idle")
// fsm.update(dt) each frame. fsm.state is the current name, fsm.elapsed the
// seconds spent in it.
export class StateMachine {
  constructor(states, initial) {
    this.states = states
    this.state = null
    this.previous = null
    this.elapsed = 0
    if (initial) this.go(initial)
  }

  go(name, ...args) {
    if (!this.states[name]) throw new Error(`Unknown state: ${name}`)
    this.states[this.state]?.exit?.(name)
    this.previous = this.state
    this.state = name
    this.elapsed = 0
    this.states[name].enter?.(this.previous, ...args)
  }

  is(name) {
    return this.state === name
  }

  update(dt) {
    this.elapsed += dt
    this.states[this.state]?.update?.(dt, this.elapsed)
  }
}

// ---------- pools ----------
// Reuses objects instead of creating and destroying them (bullets, enemies).
// const bullets = new Pool(() => makeBullet(), (b) => { b.visible = false })
// const b = bullets.get(); ... bullets.release(b)
export class Pool {
  constructor(create, reset = () => {}) {
    this.create = create
    this.reset = reset
    this.free = []
    this.active = new Set()
  }

  get() {
    const item = this.free.pop() ?? this.create()
    this.active.add(item)
    return item
  }

  release(item) {
    if (!this.active.delete(item)) return
    this.reset(item)
    this.free.push(item)
  }

  releaseAll() {
    for (const item of [...this.active]) this.release(item)
  }

  forEach(fn) {
    for (const item of [...this.active]) fn(item)
  }
}

// ---------- saved data ----------
// localStorage that never throws (it can be blocked in iframes).
const PREFIX = "game:"
export const storage = {
  get(key, fallback = null) {
    try {
      const raw = localStorage.getItem(PREFIX + key)
      return raw === null ? fallback : JSON.parse(raw)
    } catch {
      return fallback
    }
  },
  set(key, value) {
    try {
      localStorage.setItem(PREFIX + key, JSON.stringify(value))
    } catch {}
  },
  remove(key) {
    try {
      localStorage.removeItem(PREFIX + key)
    } catch {}
  },
}

// Saves `score` if it beats the stored best; returns { best, isNew }.
export function submitHighScore(score, key = "highscore") {
  const best = storage.get(key, 0)
  if (score > best) {
    storage.set(key, score)
    return { best: score, isNew: true }
  }
  return { best, isNew: false }
}

export const formatTime = (seconds) => {
  const s = Math.max(0, seconds)
  const m = Math.floor(s / 60)
  return `${m}:${String(Math.floor(s % 60)).padStart(2, "0")}`
}

export const isTouchDevice = () =>
  "ontouchstart" in window || navigator.maxTouchPoints > 0
