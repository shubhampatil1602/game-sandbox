// Cameras and pointer picking.
//
//   const cam = followCamera(game, player, { offset: [0, 6, 10] })   // chase cam
//   const cam = followCamera(game, player, { orbit: true })         // drag/mouse-look orbit
//   cam.shake(0.5)                                                  // screen shake
//   const hit = pick(game, enemies)                                 // mesh under the pointer
//   const p = pointerOnPlane(game, 0)                               // pointer on ground y=0
import * as THREE from "three"
import { OrbitControls } from "three/addons/controls/OrbitControls.js"

import { Shaker } from "./tween.js"
import { clamp } from "./utils.js"

const _target = new THREE.Vector3()
const _desired = new THREE.Vector3()
const _offset = new THREE.Vector3()
const _euler = new THREE.Euler(0, 0, 0, "YXZ")

export function followCamera(game, target, options) {
  const cam = new FollowCamera(game, target, options)
  game.onLateUpdate((dt) => cam.update(dt))
  return cam
}

// Follows a target with smoothing. With orbit: true the offset swings around
// the target from pointer drag (or pointer-lock movement) and the right stick,
// and the wheel zooms; CharacterController in "camera" mode moves relative to it.
export class FollowCamera {
  constructor(game, target, { offset = [0, 6, 10], lookAt = [0, 1, 0], stiffness = 8, orbit = false, minPitch = -0.2, maxPitch = 1.2, minDistance = 3, maxDistance = 25, sensitivity = 0.005 } = {}) {
    this.game = game
    this.camera = game.camera
    this.target = target
    this.offset = new THREE.Vector3(...offset)
    this.lookAt = new THREE.Vector3(...lookAt)
    this.stiffness = stiffness // higher = tighter follow; Infinity = locked
    this.orbit = orbit
    this.sensitivity = sensitivity
    this.minPitch = minPitch
    this.maxPitch = maxPitch
    this.minDistance = minDistance
    this.maxDistance = maxDistance
    this.distance = this.offset.length()
    this.yaw = Math.atan2(this.offset.x, this.offset.z)
    this.pitch = Math.asin(clamp(this.offset.y / this.distance, -1, 1))
    this.shaker = new Shaker()
    this.enabled = true
    this._dragging = false
    if (orbit) {
      const el = game.renderer.domElement
      el.addEventListener("pointerdown", () => (this._dragging = true))
      window.addEventListener("pointerup", () => (this._dragging = false))
    }
    this.snap()
  }

  shake(amount = 0.4) {
    this.shaker.add(amount)
  }

  // Jumps straight to the follow position (after teleports and restarts).
  snap() {
    this._compute()
    this.camera.position.copy(_desired)
    this.camera.lookAt(_target)
  }

  _compute() {
    this.target.getWorldPosition(_target)
    if (this.orbit) {
      _offset.set(0, 0, this.distance).applyEuler(_euler.set(-this.pitch, this.yaw, 0))
    } else {
      _offset.copy(this.offset)
    }
    _desired.copy(_target).add(_offset)
    _target.add(this.lookAt)
  }

  update(dt) {
    if (!this.enabled || !this.target) return
    const input = this.game.input
    if (this.orbit && input) {
      if (input.locked || this._dragging) {
        this.yaw -= input.pointerDelta.x * this.sensitivity
        this.pitch += input.pointerDelta.y * this.sensitivity
      }
      this.yaw -= input.look.x * 2.5 * dt
      this.pitch += input.look.y * 2 * dt
      this.pitch = clamp(this.pitch, this.minPitch, this.maxPitch)
      if (input.wheel) this.distance = clamp(this.distance * (1 + input.wheel * 0.1), this.minDistance, this.maxDistance)
    }
    this._compute()
    const k = this.stiffness === Infinity ? 1 : 1 - Math.exp(-this.stiffness * dt)
    this.camera.position.lerp(_desired, k)
    this.camera.lookAt(_target)
    this.camera.position.add(this.shaker.update(dt, this.game.time))
  }
}

// Free orbit/pan/zoom around a point — level viewers, strategy and puzzle games.
export function orbitControls(game, { target = [0, 0, 0], ...options } = {}) {
  const controls = new OrbitControls(game.camera, game.renderer.domElement)
  controls.target.set(...target)
  controls.enableDamping = true
  Object.assign(controls, options)
  game.onLateUpdate((dt) => controls.update(dt))
  return controls
}

// Yaw/pitch mouse look for a first-person camera: hold the camera in a yaw
// object. Returns { yaw, pitch } objects; use FirstPersonController for the
// full walker.
export function mouseLook(game, yawObject, pitchObject, { sensitivity = 0.0022, invertY = false } = {}) {
  const el = game.renderer.domElement
  el.addEventListener("click", () => game.input?.requestPointerLock())
  game.onUpdate((dt) => {
    const input = game.input
    if (!input) return
    if (input.locked) {
      yawObject.rotation.y -= input.pointerDelta.x * sensitivity
      pitchObject.rotation.x -= input.pointerDelta.y * sensitivity * (invertY ? -1 : 1)
    }
    yawObject.rotation.y -= input.look.x * 2.5 * dt
    pitchObject.rotation.x -= input.look.y * 2 * dt
    pitchObject.rotation.x = clamp(pitchObject.rotation.x, -1.5, 1.5)
  })
}

const _raycaster = new THREE.Raycaster()
const _plane = new THREE.Plane()
const _hit = new THREE.Vector3()

// First intersection of the pointer ray with `objects` (meshes or groups,
// searched recursively), or null. Each hit has .object, .point, .distance.
// To get your game object from a hit on a child mesh, walk up with
// findAncestor(hit.object, (o) => o.userData.enemy).
export function pick(game, objects, pointer = game.input?.pointer) {
  if (!pointer) return null
  _raycaster.setFromCamera(pointer, game.camera)
  return _raycaster.intersectObjects([objects].flat(), true)[0] ?? null
}

// Where the pointer ray meets the horizontal plane at height y (aiming,
// click-to-move, placing). Returns a new Vector3 or null.
export function pointerOnPlane(game, y = 0, pointer = game.input?.pointer) {
  if (!pointer) return null
  _raycaster.setFromCamera(pointer, game.camera)
  _plane.set(new THREE.Vector3(0, 1, 0), -y)
  return _raycaster.ray.intersectPlane(_plane, _hit) ? _hit.clone() : null
}

export function findAncestor(object, test) {
  for (let o = object; o; o = o.parent) if (test(o)) return o
  return null
}

// Is a world position inside the camera view? (despawn off-screen things)
const _frustum = new THREE.Frustum()
const _m = new THREE.Matrix4()
export function isOnScreen(camera, position, margin = 0) {
  camera.updateMatrixWorld()
  _frustum.setFromProjectionMatrix(_m.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse))
  return margin === 0 ? _frustum.containsPoint(position) : _frustum.intersectsSphere(new THREE.Sphere(position, margin))
}
