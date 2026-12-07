// Player controllers built on Input and (optionally) the physics world.
//
//   const body = physics.add(hero, { size: [0.8, 1.8, 0.8] })
//   const ctrl = new CharacterController(game, hero, { body, mode: "camera" })
//   ctrl.on("jump", () => sound.play("jump"))
//   ctrl.on("land", () => squash(hero))
//
//   const fps = new FirstPersonController(game, { physics })   // owns game.camera
//
// Models face +Z: the controller turns the object so +Z points where it moves.
import * as THREE from "three"

import { dampAngle, Emitter, moveTowards } from "./utils.js"

const _move = new THREE.Vector2()
const _dir = new THREE.Vector3()
const _forward = new THREE.Vector3()
const _right = new THREE.Vector3()
const UP = new THREE.Vector3(0, 1, 0)

// Walk/run/jump for third-person, top-down and side-scrolling games.
// mode: "camera" — up moves away from the camera (third person)
//       "world"  — up moves toward -Z (top-down, fixed camera)
//       "side"   — left/right on X only (platformers); up/down ignored
// Without a body it moves the object directly and lands on y = groundY.
export class CharacterController extends Emitter {
  constructor(game, object, {
    body = null,
    mode = "camera",
    speed = 6,
    sprintMultiplier = 1.6,
    acceleration = 50, // units/s² toward target speed on ground
    airControl = 0.5, // fraction of acceleration in the air
    jumpSpeed = 12,
    maxJumps = 1, // 2 for double jump
    coyoteTime = 0.1, // can still jump this long after leaving a ledge
    jumpBuffer = 0.12, // a jump pressed this long before landing still fires
    turnSpeed = 14,
    gravity = 30, // only without a body
    groundY = 0, // only without a body
    faceMovement = true,
  } = {}) {
    super()
    Object.assign(this, { game, object, body, mode, speed, sprintMultiplier, acceleration, airControl, jumpSpeed, maxJumps, coyoteTime, jumpBuffer, turnSpeed, gravity, groundY, faceMovement })
    this.velocity = body ? body.velocity : new THREE.Vector3()
    this.enabled = true
    this.onGround = true // so spawning on the ground doesn't fire "land"
    this.jumps = 0
    this.moving = false
    this.speed01 = 0 // 0..1 current horizontal speed / run speed, for animation
    this._sinceGround = 0
    this._sinceJumpPress = Infinity
    game.onUpdate((dt) => this.update(dt))
  }

  update(dt) {
    const input = this.game.input
    const v = this.velocity
    const grounded = this.body ? this.body.onGround : this.object.position.y <= this.groundY + 1e-4

    if (grounded && !this.onGround) {
      this.jumps = 0
      this.emit("land", -v.y)
    }
    this.onGround = grounded
    this._sinceGround = grounded ? 0 : this._sinceGround + dt

    // Desired horizontal direction.
    _dir.set(0, 0, 0)
    if (this.enabled && input) {
      input.move(_move)
      if (this.mode === "side") {
        _dir.set(_move.x, 0, 0)
      } else if (this.mode === "world") {
        _dir.set(_move.x, 0, -_move.y)
      } else {
        this.game.camera.getWorldDirection(_forward)
        _forward.y = 0
        if (_forward.lengthSq() < 1e-6) _forward.set(0, 0, -1)
        _forward.normalize()
        _right.crossVectors(_forward, UP)
        _dir.copy(_forward).multiplyScalar(_move.y).addScaledVector(_right, _move.x)
      }
    }
    const sprint = this.enabled && input?.down("sprint") ? this.sprintMultiplier : 1
    const top = this.speed * sprint
    const accel = this.acceleration * (grounded ? 1 : this.airControl) * dt
    v.x = moveTowards(v.x, _dir.x * top, accel)
    v.z = moveTowards(v.z, _dir.z * top, accel)
    this.moving = _dir.lengthSq() > 0.01
    this.speed01 = Math.min(1, Math.hypot(v.x, v.z) / (this.speed * this.sprintMultiplier))

    // Jump with coyote time, buffering and multi-jump.
    this._sinceJumpPress = this.enabled && input?.pressed("jump") ? 0 : this._sinceJumpPress + dt
    // Walking off a ledge spends the ground jump once coyote time runs out.
    if (!grounded && this.jumps === 0 && this._sinceGround > this.coyoteTime) this.jumps = 1
    if (this._sinceJumpPress <= this.jumpBuffer && this.jumps < this.maxJumps) {
      v.y = this.jumpSpeed
      this.jumps++
      this._sinceJumpPress = Infinity
      this._sinceGround = Infinity
      this.emit("jump", this.jumps)
    }
    // Short hop: releasing jump early cuts the rise.
    if (this.enabled && input?.released("jump") && v.y > 0) v.y *= 0.5

    if (!this.body) {
      v.y -= this.gravity * dt
      this.object.position.addScaledVector(v, dt)
      if (this.object.position.y < this.groundY) {
        this.object.position.y = this.groundY
        v.y = 0
      }
    }

    if (this.faceMovement && this.moving) {
      const angle = this.mode === "side" ? (Math.sign(_dir.x) || 1) * (Math.PI / 2) : Math.atan2(_dir.x, _dir.z)
      this.object.rotation.y = dampAngle(this.object.rotation.y, angle, this.turnSpeed, dt)
    }
  }
}

// WASD + mouse-look walker. Click the canvas to capture the mouse.
// player.position is the feet; game.camera sits at eye height inside it.
export class FirstPersonController extends Emitter {
  constructor(game, { physics = null, position = [0, 0, 5], height = 1.7, radius = 0.35, speed = 6, sprintMultiplier = 1.6, jumpSpeed = 8, sensitivity = 0.0022, gravity = 25 } = {}) {
    super()
    Object.assign(this, { game, speed, sprintMultiplier, jumpSpeed, sensitivity, gravity })
    this.player = new THREE.Object3D()
    this.player.position.set(...position)
    this.pitch = new THREE.Object3D()
    this.pitch.position.y = height
    this.player.add(this.pitch)
    game.camera.position.set(0, 0, 0)
    game.camera.rotation.set(0, 0, 0)
    this.pitch.add(game.camera)
    game.scene.add(this.player)
    this.body = physics ? physics.add(this.player, { size: [radius * 2, height + 0.1, radius * 2], offset: [0, (height + 0.1) / 2, 0] }) : null
    this.velocity = this.body ? this.body.velocity : new THREE.Vector3()
    this.enabled = true
    this.onGround = false
    game.renderer.domElement.addEventListener("click", () => this.enabled && game.input?.requestPointerLock())
    game.onUpdate((dt) => this.update(dt))
  }

  get locked() {
    return !!this.game.input?.locked
  }

  // Forward direction the player looks, flattened to the ground.
  forward(target = new THREE.Vector3()) {
    return target.set(0, 0, -1).applyAxisAngle(UP, this.player.rotation.y)
  }

  update(dt) {
    const input = this.game.input
    if (!input) return
    if (this.enabled) {
      if (input.locked) {
        this.player.rotation.y -= input.pointerDelta.x * this.sensitivity
        this.pitch.rotation.x -= input.pointerDelta.y * this.sensitivity
      }
      this.player.rotation.y -= input.look.x * 2.5 * dt
      this.pitch.rotation.x -= input.look.y * 2 * dt
      this.pitch.rotation.x = Math.max(-1.5, Math.min(1.5, this.pitch.rotation.x))
    }

    const v = this.velocity
    const grounded = this.body ? this.body.onGround : this.player.position.y <= 1e-4
    if (grounded && !this.onGround) this.emit("land")
    this.onGround = grounded

    input.move(_move)
    if (!this.enabled) _move.set(0, 0)
    this.forward(_forward)
    _right.crossVectors(_forward, UP)
    _dir.copy(_forward).multiplyScalar(_move.y).addScaledVector(_right, _move.x)
    const top = this.speed * (input.down("sprint") ? this.sprintMultiplier : 1)
    v.x = _dir.x * top
    v.z = _dir.z * top
    if (this.enabled && grounded && input.pressed("jump")) {
      v.y = this.jumpSpeed
      this.emit("jump")
    }
    if (!this.body) {
      v.y -= this.gravity * dt
      this.player.position.addScaledVector(v, dt)
      if (this.player.position.y < 0) {
        this.player.position.y = 0
        v.y = 0
      }
    }
  }
}
