// Arcade physics: axis-aligned boxes, gravity, solid collision, triggers.
// Good for platformers, runners, top-down and arena games. Not for stacking,
// rotation or realistic rigid bodies (load cannon-es or rapier for those).
//
//   const physics = createPhysics(game, { gravity: 30 })
//   const player = physics.add(playerMesh, { size: [1, 2, 1] })     // dynamic
//   physics.add(floorMesh, { static: true })                        // size from geometry
//   physics.add(coinMesh, { static: true, sensor: true, tag: "coin" })
//   player.velocity.x = 5
//   if (player.onGround && input.pressed("jump")) player.velocity.y = 12
//   physics.on("collide", (a, b) => ...)                            // every overlapping pair, every step
//   physics.on("enter", (a, b) => ...)                              // first step two bodies touch
//   player.onEnter = (other) => { if (other.tag === "coin") ... }
//
// A body tracks its object's position: move static/kinematic objects by
// moving the object; dynamic bodies move by velocity. Bodies do not rotate.
import * as THREE from "three"

import { Emitter } from "./utils.js"

const AXES = ["x", "y", "z"]
const _box = new THREE.Box3()

export function createPhysics(game, options) {
  const physics = new PhysicsWorld(options)
  game.onFixedUpdate((dt) => physics.step(dt))
  game.physics = physics
  return physics
}

export class Body {
  constructor(object, { size, offset, static: isStatic = false, sensor = false, gravity = 1, tag = null, restitution = 0, friction = 0, mask = null } = {}) {
    this.object = object
    this.static = isStatic
    this.sensor = sensor // reports overlaps, never blocks
    this.gravityScale = gravity
    this.tag = tag
    this.restitution = restitution // 0 = stop on impact, 1 = full bounce
    this.friction = friction // horizontal slowdown per second while on ground (0..~20)
    this.mask = mask // optional set/array of tags this body collides with
    this.velocity = new THREE.Vector3()
    this.onGround = false
    this.ground = null // body stood on
    this.touching = { x: 0, y: 0, z: 0 } // -1/1 when blocked on that side this step
    this.enabled = true
    this.box = new THREE.Box3()
    this.onCollide = null
    this.onEnter = null
    this.onExit = null

    object.updateWorldMatrix(true, true)
    if (size) {
      this.halfSize = (typeof size === "number" ? new THREE.Vector3(size, size, size) : toVector(size)).multiplyScalar(0.5)
      this.offset = toVector(offset)
    } else {
      // Size from the object's world-space bounds at creation time.
      _box.setFromObject(object)
      if (_box.isEmpty()) _box.setFromCenterAndSize(object.getWorldPosition(new THREE.Vector3()), new THREE.Vector3(1, 1, 1))
      this.halfSize = _box.getSize(new THREE.Vector3()).multiplyScalar(0.5)
      this.offset = _box.getCenter(new THREE.Vector3()).sub(object.getWorldPosition(new THREE.Vector3()))
    }
    this.updateBox()
  }

  get position() {
    return this.object.position
  }

  updateBox() {
    const p = this.object.position
    this.box.min.set(p.x + this.offset.x - this.halfSize.x, p.y + this.offset.y - this.halfSize.y, p.z + this.offset.z - this.halfSize.z)
    this.box.max.set(p.x + this.offset.x + this.halfSize.x, p.y + this.offset.y + this.halfSize.y, p.z + this.offset.z + this.halfSize.z)
    return this.box
  }

  canHit(other) {
    if (this.mask && !(Array.isArray(this.mask) ? this.mask.includes(other.tag) : this.mask.has(other.tag))) return false
    return true
  }
}

export class PhysicsWorld extends Emitter {
  constructor({ gravity = 30, groundY = null, maxFall = 60 } = {}) {
    super()
    this.gravity = gravity // units/s² downward
    this.groundY = groundY // optional infinite floor height
    this.maxFall = maxFall
    this.bodies = new Set()
    this._contacts = new Map() // pair key -> [a, b]
    this._ids = new WeakMap()
    this._nextId = 1
  }

  add(object, options) {
    const body = new Body(object, options)
    this._ids.set(body, this._nextId++)
    object.userData.body = body
    this.bodies.add(body)
    return body
  }

  remove(bodyOrObject) {
    const body = bodyOrObject?.isObject3D ? bodyOrObject.userData.body : bodyOrObject
    if (!body) return
    this.bodies.delete(body)
    for (const [key, [a, b]] of this._contacts) if (a === body || b === body) this._contacts.delete(key)
  }

  clear() {
    this.bodies.clear()
    this._contacts.clear()
  }

  step(dt) {
    const solids = []
    for (const b of this.bodies) {
      if (!b.enabled) continue
      // Bodies follow their objects even when they're parented (only safe for
      // unparented or scene-child objects; nest visuals inside, not bodies).
      b.updateBox()
      if (b.static && !b.sensor) solids.push(b)
    }

    for (const body of this.bodies) {
      if (!body.enabled || body.static) continue
      const v = body.velocity
      v.y = Math.max(v.y - this.gravity * body.gravityScale * dt, -this.maxFall)
      body.onGround = false
      body.ground = null
      body.touching.x = body.touching.y = body.touching.z = 0
      if (body.sensor) {
        body.object.position.addScaledVector(v, dt)
        body.updateBox()
        continue
      }

      // Move one axis at a time and push out of solids: gives clean sliding
      // along walls and reliable ground detection.
      for (const axis of AXES) {
        const move = v[axis] * dt
        if (move === 0) continue
        body.object.position[axis] += move
        body.updateBox()
        for (const s of solids) {
          // Strict overlap: boxes that only touch (after a push-out) do not collide.
          if (s === body || !body.canHit(s) || !penetrates(body.box, s.box)) continue
          const push = move > 0 ? s.box.min[axis] - body.box.max[axis] : s.box.max[axis] - body.box.min[axis]
          body.object.position[axis] += push
          body.updateBox()
          body.touching[axis] = Math.sign(move)
          if (axis === "y" && move < 0) {
            body.onGround = true
            body.ground = s
          }
          v[axis] = -v[axis] * body.restitution
          if (Math.abs(v[axis]) < 0.5) v[axis] = 0
        }
      }

      if (this.groundY !== null && body.box.min.y < this.groundY) {
        body.object.position.y += this.groundY - body.box.min.y
        body.updateBox()
        if (v.y < 0) v.y = -v.y * body.restitution
        if (Math.abs(v.y) < 0.5) v.y = 0
        body.onGround = true
        body.touching.y = -1
      }

      if (body.onGround && body.friction > 0) {
        const k = Math.max(0, 1 - body.friction * dt)
        v.x *= k
        v.z *= k
      }
    }

    this._detectContacts()
  }

  _detectContacts() {
    const list = [...this.bodies].filter((b) => b.enabled)
    const seen = new Set()
    for (let i = 0; i < list.length; i++) {
      const a = list[i]
      for (let j = i + 1; j < list.length; j++) {
        const b = list[j]
        if (a.static && b.static) continue
        // Touching faces count: expand slightly so a body resting on a solid
        // still reports it.
        if (!expandedIntersect(a.box, b.box, 0.01)) continue
        if (!a.canHit(b) && !b.canHit(a)) continue
        const key = pairKey(this._ids.get(a), this._ids.get(b))
        seen.add(key)
        if (!this._contacts.has(key)) {
          this._contacts.set(key, [a, b])
          a.onEnter?.(b)
          b.onEnter?.(a)
          this.emit("enter", a, b)
        }
        a.onCollide?.(b)
        b.onCollide?.(a)
        this.emit("collide", a, b)
      }
    }
    for (const [key, [a, b]] of this._contacts) {
      if (seen.has(key)) continue
      this._contacts.delete(key)
      a.onExit?.(b)
      b.onExit?.(a)
      this.emit("exit", a, b)
    }
  }

  // Bodies whose box overlaps `box` (a Box3), optionally only with `tag`.
  query(box, tag = null) {
    const out = []
    for (const b of this.bodies) if (b.enabled && (!tag || b.tag === tag) && b.box.intersectsBox(box)) out.push(b)
    return out
  }

  // Nearest solid hit along a ray, against body boxes: { body, distance, point } or null.
  raycast(origin, direction, maxDistance = Infinity, { tag = null, ignore = null } = {}) {
    const ray = new THREE.Ray(origin, direction.clone().normalize())
    const point = new THREE.Vector3()
    let best = null
    for (const b of this.bodies) {
      if (!b.enabled || b === ignore || b.sensor || (tag && b.tag !== tag)) continue
      if (!ray.intersectBox(b.box, point)) continue
      const distance = point.distanceTo(origin)
      if (distance <= maxDistance && (!best || distance < best.distance)) best = { body: b, distance, point: point.clone() }
    }
    return best
  }
}

function toVector(v) {
  if (!v) return new THREE.Vector3()
  return v.isVector3 ? v.clone() : new THREE.Vector3(v[0] ?? v.x ?? 0, v[1] ?? v.y ?? 0, v[2] ?? v.z ?? 0)
}

const EPS = 1e-5
function penetrates(a, b) {
  return a.max.x > b.min.x + EPS && a.min.x < b.max.x - EPS && a.max.y > b.min.y + EPS && a.min.y < b.max.y - EPS && a.max.z > b.min.z + EPS && a.min.z < b.max.z - EPS
}

function expandedIntersect(a, b, e) {
  return !(a.max.x < b.min.x - e || a.min.x > b.max.x + e || a.max.y < b.min.y - e || a.min.y > b.max.y + e || a.max.z < b.min.z - e || a.min.z > b.max.z + e)
}

function pairKey(a, b) {
  return a < b ? `${a}:${b}` : `${b}:${a}`
}

// Cheap overlap tests for games that skip the physics world.
export const overlaps = {
  spheres: (aPos, aRadius, bPos, bRadius) => aPos.distanceToSquared(bPos) <= (aRadius + bRadius) ** 2,
  boxes: (a, b) => new THREE.Box3().setFromObject(a).intersectsBox(new THREE.Box3().setFromObject(b)),
}
