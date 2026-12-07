// Tweens, easing and ready-made "juice" (squash, pop, flash, shake),
// plus Animator for skinned glTF clips.
//
//   tween(mesh.position, { y: 2 }, { duration: 0.4, ease: "outBack" })
//   await tween(mesh.scale, { x: 0, y: 0, z: 0 }, { duration: 0.2 }).finished
//
// Tweens advance with the game loop (game time), so they pause with the game.
import * as THREE from "three"

export const ease = {
  linear: (t) => t,
  inQuad: (t) => t * t,
  outQuad: (t) => 1 - (1 - t) * (1 - t),
  inOutQuad: (t) => (t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2),
  inCubic: (t) => t ** 3,
  outCubic: (t) => 1 - (1 - t) ** 3,
  inOutCubic: (t) => (t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2),
  outQuart: (t) => 1 - (1 - t) ** 4,
  inExpo: (t) => (t === 0 ? 0 : 2 ** (10 * t - 10)),
  outExpo: (t) => (t === 1 ? 1 : 1 - 2 ** (-10 * t)),
  inOutSine: (t) => -(Math.cos(Math.PI * t) - 1) / 2,
  inBack: (t) => 2.70158 * t ** 3 - 1.70158 * t * t,
  outBack: (t) => 1 + 2.70158 * (t - 1) ** 3 + 1.70158 * (t - 1) ** 2,
  outElastic: (t) =>
    t === 0 || t === 1 ? t : 2 ** (-10 * t) * Math.sin((t * 10 - 0.75) * ((2 * Math.PI) / 3)) + 1,
  outBounce: (t) => {
    const n = 7.5625
    const d = 2.75
    if (t < 1 / d) return n * t * t
    if (t < 2 / d) return n * (t -= 1.5 / d) * t + 0.75
    if (t < 2.5 / d) return n * (t -= 2.25 / d) * t + 0.9375
    return n * (t -= 2.625 / d) * t + 0.984375
  },
}

class Tween {
  constructor(target, to, { duration = 0.5, delay = 0, ease: e = "outCubic", repeat = 0, yoyo = false, onUpdate, onComplete } = {}) {
    this.target = target
    this.to = to
    this.duration = Math.max(1e-4, duration)
    this.delay = delay
    this.ease = typeof e === "function" ? e : ease[e] ?? ease.linear
    this.repeat = repeat // number of extra plays; Infinity loops forever
    this.yoyo = yoyo
    this.onUpdate = onUpdate
    this.onComplete = onComplete
    this.elapsed = 0
    this.from = null
    this.done = false
    this.finished = new Promise((resolve) => (this._resolve = resolve))
  }

  _capture() {
    this.from = {}
    for (const key of Object.keys(this.to)) {
      const value = this.target[key]
      // THREE.Color targets accept a hex/CSS value: tween(mat, { color: 0xff0000 })
      if (value?.isColor) {
        this.from[key] = value.clone()
        this.to[key] = new THREE.Color(this.to[key])
      } else {
        this.from[key] = value
      }
    }
  }

  // Returns true when finished.
  step(dt) {
    if (this.done) return true
    if (this.delay > 0) {
      this.delay -= dt
      if (this.delay > 0) return false
      dt = -this.delay
    }
    if (!this.from) this._capture()
    this.elapsed += dt
    const raw = Math.min(this.elapsed / this.duration, 1)
    const k = this.ease(raw)
    for (const key of Object.keys(this.to)) {
      const a = this.from[key]
      const b = this.to[key]
      if (a?.isColor) this.target[key].copy(a).lerp(b, k)
      else this.target[key] = a + (b - a) * k
    }
    this.onUpdate?.(k)
    if (raw < 1) return false
    if (this.repeat > 0) {
      this.repeat--
      this.elapsed = 0
      if (this.yoyo) [this.from, this.to] = [this.to, this.from]
      return false
    }
    this.stop(true)
    return true
  }

  stop(complete = false) {
    if (this.done) return
    this.done = true
    if (complete) this.onComplete?.()
    this._resolve()
  }
}

class TweenManager {
  constructor() {
    this.active = new Set()
  }

  update(dt) {
    for (const t of this.active) if (t.step(dt)) this.active.delete(t)
  }

  // Stops every tween on `target` (call before starting a conflicting one).
  kill(target) {
    for (const t of this.active) {
      if (t.target === target) {
        t.stop()
        this.active.delete(t)
      }
    }
  }

  clear() {
    for (const t of this.active) t.stop()
    this.active.clear()
  }
}

export const tweens = new TweenManager()

export function tween(target, to, options) {
  const t = new Tween(target, { ...to }, options)
  tweens.active.add(t)
  return t
}

// ---------- juice ----------
// Squash and stretch: call on landing or when hit.
export function squash(obj, amount = 0.3, duration = 0.25) {
  const base = obj.userData._baseScale ?? (obj.userData._baseScale = obj.scale.clone())
  tweens.kill(obj.scale)
  obj.scale.set(base.x * (1 + amount), base.y * (1 - amount), base.z * (1 + amount))
  return tween(obj.scale, { x: base.x, y: base.y, z: base.z }, { duration, ease: "outElastic" })
}

// Scale in from zero (spawn) — or out to zero and hide with popOut.
export function popIn(obj, duration = 0.35) {
  const s = obj.userData._baseScale ?? (obj.userData._baseScale = obj.scale.clone())
  obj.scale.setScalar(0.001)
  obj.visible = true
  return tween(obj.scale, { x: s.x, y: s.y, z: s.z }, { duration, ease: "outBack" })
}

export function popOut(obj, duration = 0.2) {
  obj.userData._baseScale ??= obj.scale.clone()
  return tween(obj.scale, { x: 0.001, y: 0.001, z: 0.001 }, { duration, ease: "inBack", onComplete: () => (obj.visible = false) })
}

// Flash every mesh under `obj` with an emissive color (hit feedback).
export function flash(obj, color = 0xffffff, duration = 0.15) {
  obj.traverse((child) => {
    const m = child.material
    if (!m || !m.emissive) return
    // Materials are often shared; flash a private copy so others don't light up.
    if (!child.userData._ownMaterial) {
      child.material = m.clone()
      child.userData._ownMaterial = true
    }
    const mat = child.material
    tweens.kill(mat)
    mat.userData._baseEmissive ??= mat.emissive.clone()
    mat.emissive.set(color)
    tween(mat, { emissive: mat.userData._baseEmissive.getHex() }, { duration, ease: "inQuad" })
  })
}

// Camera/object shake. Uses an offset object so it composes with movement:
// apply shaker.offset after positioning the camera (FollowCamera does it).
export class Shaker {
  constructor() {
    this.trauma = 0
    this.offset = new THREE.Vector3()
    this.decay = 1.6
    this.maxOffset = 0.6
  }

  add(amount = 0.4) {
    this.trauma = Math.min(1, this.trauma + amount)
  }

  update(dt, time) {
    this.trauma = Math.max(0, this.trauma - this.decay * dt)
    const s = this.trauma * this.trauma * this.maxOffset
    this.offset.set(
      Math.sin(time * 47.3) * s,
      Math.sin(time * 39.7 + 1.3) * s,
      Math.sin(time * 43.1 + 2.1) * s,
    )
    return this.offset
  }
}

// Continuous procedural motion. Each returns a function to pass to
// game.onUpdate; base values are captured on the first call.
//   game.onUpdate(bob(coin, { height: 0.2, speed: 3 }))
export function bob(obj, { height = 0.25, speed = 2, phase = Math.random() * 10 } = {}) {
  const y = obj.position.y
  let t = phase
  return (dt) => {
    t += dt
    obj.position.y = y + Math.sin(t * speed) * height
  }
}

export function spin(obj, { speed = 1.5, axis = "y" } = {}) {
  return (dt) => {
    obj.rotation[axis] += speed * dt
  }
}

export function pulse(obj, { amount = 0.08, speed = 4 } = {}) {
  const s = obj.scale.clone()
  let t = 0
  return (dt) => {
    t += dt
    obj.scale.copy(s).multiplyScalar(1 + Math.sin(t * speed) * amount)
  }
}

// ---------- skinned/keyframed clips ----------
// Wraps AnimationMixer with name lookup and crossfades.
//   const anim = new Animator(model, gltf.animations)
//   anim.play("Run")                        // loops, crossfades from current
//   anim.play("Jump", { once: true, then: "Idle" })
//   game.onUpdate((dt) => anim.update(dt))
export class Animator {
  constructor(root, clips = []) {
    this.mixer = new THREE.AnimationMixer(root)
    this.actions = new Map()
    this.current = null
    for (const clip of clips) this.actions.set(clip.name, this.mixer.clipAction(clip))
    this.mixer.addEventListener("finished", (e) => {
      const next = e.action.userData?.then
      if (next) this.play(next)
    })
  }

  get names() {
    return [...this.actions.keys()]
  }

  // Finds a clip by exact name, else by case-insensitive substring ("run"
  // matches "Armature|Running").
  find(name) {
    if (this.actions.has(name)) return this.actions.get(name)
    const lower = name.toLowerCase()
    for (const [key, action] of this.actions) if (key.toLowerCase().includes(lower)) return action
    return null
  }

  play(name, { fade = 0.2, once = false, then = null, timeScale = 1 } = {}) {
    const action = this.find(name)
    if (!action) return null
    if (action === this.current && !once) return action
    action.reset()
    action.timeScale = timeScale
    action.setLoop(once ? THREE.LoopOnce : THREE.LoopRepeat, Infinity)
    action.clampWhenFinished = once
    action.userData = { then }
    action.enabled = true
    action.setEffectiveWeight(1)
    if (this.current && this.current !== action) action.crossFadeFrom(this.current, fade, true)
    action.play()
    this.current = action
    return action
  }

  update(dt) {
    this.mixer.update(dt)
  }
}
