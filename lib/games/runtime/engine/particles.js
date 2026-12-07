// Pooled particles drawn as one InstancedMesh (one draw call for all).
//
//   const fx = createParticles(game)
//   fx.burst(enemy.position, { color: "#ef4444", count: 24 })    // explosion
//   fx.burst(coin.position, { preset: "sparkle" })
//   game.onUpdate(() => fx.emit(ship.position, { preset: "trail" }))  // continuous
import * as THREE from "three"

import { rand } from "./utils.js"

const PRESETS = {
  explosion: { count: 30, speed: [4, 10], life: [0.4, 0.9], size: [0.15, 0.35], gravity: 6, color: ["#fde047", "#fb923c", "#ef4444"], spread: 1 },
  sparkle: { count: 16, speed: [2, 5], life: [0.3, 0.7], size: [0.08, 0.16], gravity: -2, color: ["#fef08a", "#ffffff"], spread: 1 },
  dust: { count: 10, speed: [1, 3], life: [0.3, 0.6], size: [0.12, 0.25], gravity: -1, color: ["#d6d3d1", "#a8a29e"], spread: 0.25, up: 0.3 },
  smoke: { count: 6, speed: [0.5, 1.5], life: [0.8, 1.5], size: [0.3, 0.6], gravity: -2, color: ["#71717a", "#a1a1aa"], spread: 1, grow: true },
  trail: { count: 1, speed: [0, 0.5], life: [0.2, 0.4], size: [0.12, 0.2], gravity: 0, color: ["#fb923c", "#fde047"], spread: 1 },
  blood: { count: 14, speed: [2, 6], life: [0.3, 0.6], size: [0.08, 0.18], gravity: 18, color: ["#dc2626", "#991b1b"], spread: 1 },
  confetti: { count: 60, speed: [6, 12], life: [1, 2], size: [0.1, 0.2], gravity: 10, color: ["#ef4444", "#f59e0b", "#22c55e", "#3b82f6", "#a855f7", "#ec4899"], spread: 0.5, up: 1 },
}

export function createParticles(game, options) {
  const p = new Particles(options)
  game.scene.add(p.mesh)
  game.onUpdate((dt) => p.update(dt))
  return p
}

export class Particles {
  constructor({ max = 2000, shape = "box", glow = true } = {}) {
    const geo = shape === "sphere" ? new THREE.IcosahedronGeometry(0.5, 0) : new THREE.BoxGeometry(1, 1, 1)
    // Unlit and tone-mapping-free so colors read bright like light, not paint.
    const material = new THREE.MeshBasicMaterial({ toneMapped: !glow })
    this.mesh = new THREE.InstancedMesh(geo, material, max)
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
    this.mesh.frustumCulled = false
    this.mesh.count = 0
    this.mesh.setColorAt(0, new THREE.Color()) // allocate instanceColor
    this.max = max
    this.alive = 0
    this.pos = new Float32Array(max * 3)
    this.vel = new Float32Array(max * 3)
    this.life = new Float32Array(max * 2) // remaining, total
    this.size = new Float32Array(max)
    this.gravity = new Float32Array(max)
    this.grow = new Uint8Array(max)
    this.rot = new Float32Array(max)
    this._color = new THREE.Color()
    this._m = new THREE.Matrix4()
    this._q = new THREE.Quaternion()
    this._e = new THREE.Euler()
    this._s = new THREE.Vector3()
    this._p = new THREE.Vector3()
    this._dir = new THREE.Vector3()
  }

  // One-shot burst. Options override the preset: count, speed [min,max],
  // life [min,max], size [min,max], gravity, color (one or a list),
  // spread (0 = straight along `direction`, 1 = every direction), up (bias).
  burst(position, options = {}) {
    const o = { ...PRESETS.explosion, ...(PRESETS[options.preset] ?? {}), ...options }
    const colors = [o.color].flat()
    const direction = o.direction ? (o.direction.isVector3 ? o.direction.clone() : new THREE.Vector3(...o.direction)).normalize() : null
    for (let n = 0; n < o.count; n++) {
      if (this.alive >= this.max) return
      const i = this.alive++
      this._dir.randomDirection()
      if (direction) this._dir.lerp(direction, 1 - o.spread).normalize()
      if (o.up) this._dir.y += o.up
      this._dir.multiplyScalar(rand(...o.speed))
      this.pos.set([position.x, position.y, position.z], i * 3)
      this.vel.set([this._dir.x, this._dir.y, this._dir.z], i * 3)
      const life = rand(...o.life)
      this.life[i * 2] = life
      this.life[i * 2 + 1] = life
      this.size[i] = rand(...o.size)
      this.gravity[i] = o.gravity
      this.grow[i] = o.grow ? 1 : 0
      this.rot[i] = Math.random() * 6
      this.mesh.setColorAt(i, this._color.set(colors[Math.floor(Math.random() * colors.length)]))
    }
    this.mesh.instanceColor.needsUpdate = true
  }

  // Same as burst, meant for every frame (trails, exhaust): defaults to the
  // "trail" preset.
  emit(position, options = {}) {
    this.burst(position, { preset: "trail", ...options })
  }

  update(dt) {
    let i = 0
    while (i < this.alive) {
      this.life[i * 2] -= dt
      if (this.life[i * 2] <= 0) {
        this._kill(i)
        continue
      }
      const k = i * 3
      this.vel[k + 1] -= this.gravity[i] * dt
      this.pos[k] += this.vel[k] * dt
      this.pos[k + 1] += this.vel[k + 1] * dt
      this.pos[k + 2] += this.vel[k + 2] * dt
      this.rot[i] += dt * 4
      const t = this.life[i * 2] / this.life[i * 2 + 1] // 1 → 0
      const s = this.size[i] * (this.grow[i] ? 1 + (1 - t) * 2 : t)
      this._p.set(this.pos[k], this.pos[k + 1], this.pos[k + 2])
      this._q.setFromEuler(this._e.set(this.rot[i], this.rot[i] * 0.7, 0))
      this._s.setScalar(Math.max(s, 1e-4))
      this.mesh.setMatrixAt(i, this._m.compose(this._p, this._q, this._s))
      i++
    }
    this.mesh.count = this.alive
    this.mesh.instanceMatrix.needsUpdate = true
  }

  // Swap-remove: move the last live particle into slot i.
  _kill(i) {
    const last = --this.alive
    if (i === last) return
    this.pos.copyWithin(i * 3, last * 3, last * 3 + 3)
    this.vel.copyWithin(i * 3, last * 3, last * 3 + 3)
    this.life.copyWithin(i * 2, last * 2, last * 2 + 2)
    this.size[i] = this.size[last]
    this.gravity[i] = this.gravity[last]
    this.grow[i] = this.grow[last]
    this.rot[i] = this.rot[last]
    this.mesh.getColorAt(last, this._color)
    this.mesh.setColorAt(i, this._color)
    this.mesh.instanceColor.needsUpdate = true
  }

  clear() {
    this.alive = 0
    this.mesh.count = 0
  }
}

export const PARTICLE_PRESETS = Object.keys(PRESETS)
