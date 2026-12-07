// Game: owns the renderer, scene, camera, clock and frame loop.
//
//   const game = createGame({ background: 0x87ceeb })
//   game.onUpdate((dt) => { ... })
//   game.start()
//
// Frame order: input poll → fixed updates (physics, 60 Hz) → updates and
// actors → tweens → late updates (cameras) → render → input end-of-frame.
// While paused only late updates and render run, so menus still draw.
import * as THREE from "three"

import { Emitter } from "./utils.js"
import { tweens } from "./tween.js"

export function createGame(options) {
  return new Game(options)
}

export class Game extends Emitter {
  constructor({
    container = document.body,
    background = 0x0f0f12,
    camera = "perspective", // "perspective" | "orthographic"
    fov = 60,
    near = 0.1,
    far = 1000,
    viewSize = 20, // orthographic: world units visible vertically
    shadows = true,
    antialias = true,
    maxPixelRatio = 2,
    toneMapping = THREE.ACESFilmicToneMapping,
    exposure = 1,
    fixedStep = 1 / 60,
    maxDelta = 0.1,
  } = {}) {
    super()
    this.container = container
    this.fixedStep = fixedStep
    this.maxDelta = maxDelta
    this.viewSize = viewSize

    this.renderer = new THREE.WebGLRenderer({
      antialias,
      powerPreference: "high-performance",
    })
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, maxPixelRatio))
    this.renderer.toneMapping = toneMapping
    this.renderer.toneMappingExposure = exposure
    this.renderer.shadowMap.enabled = shadows
    this.renderer.shadowMap.type = THREE.PCFShadowMap
    const canvas = this.renderer.domElement
    canvas.classList.add("game-canvas")
    canvas.tabIndex = 0
    container.appendChild(canvas)

    this.scene = new THREE.Scene()
    if (background !== null) this.scene.background = new THREE.Color(background)

    this.camera =
      camera === "orthographic"
        ? new THREE.OrthographicCamera(-1, 1, 1, -1, near, far)
        : new THREE.PerspectiveCamera(fov, 1, near, far)
    this.camera.position.set(0, 6, 12)
    this.camera.lookAt(0, 0, 0)

    this.timer = new THREE.Timer()
    this.timer.connect(document) // freezes delta while the tab is hidden
    this.time = 0 // game time in seconds; stops while paused
    this.delta = 0
    this.frame = 0
    this.paused = false
    this.running = false

    this._fixed = new Set()
    this._update = new Set()
    this._late = new Set()
    this._actors = new Set()
    this._timers = []
    this._accumulator = 0
    this.input = null // set by createInput(game)
    // Replace to change how a frame is drawn (post-processing does).
    this.render = () => this.renderer.render(this.scene, this.camera)

    this._resize = this._resize.bind(this)
    this._resizeObserver = new ResizeObserver(this._resize)
    this._resizeObserver.observe(container === document.body ? document.documentElement : container)
    window.addEventListener("resize", this._resize)
    this._resize()
  }

  get width() {
    return this.container === document.body ? window.innerWidth : this.container.clientWidth
  }

  get height() {
    return this.container === document.body ? window.innerHeight : this.container.clientHeight
  }

  _resize() {
    const w = Math.max(1, this.width)
    const h = Math.max(1, this.height)
    const aspect = w / h
    const cam = this.camera
    if (cam.isPerspectiveCamera) {
      cam.aspect = aspect
    } else {
      const half = this.viewSize / 2
      cam.left = -half * aspect
      cam.right = half * aspect
      cam.top = half
      cam.bottom = -half
    }
    cam.updateProjectionMatrix()
    this.renderer.setSize(w, h)
    this.emit("resize", { width: w, height: h })
  }

  // Callbacks return an unsubscribe function.
  onFixedUpdate(fn) {
    this._fixed.add(fn)
    return () => this._fixed.delete(fn)
  }

  onUpdate(fn) {
    this._update.add(fn)
    return () => this._update.delete(fn)
  }

  onLateUpdate(fn) {
    this._late.add(fn)
    return () => this._late.delete(fn)
  }

  // Adds objects to the scene (or to `parent`). An object with an
  // update(dt, game) method becomes an actor, updated every frame until removed.
  add(...objects) {
    for (const obj of objects) {
      this.scene.add(obj)
      if (typeof obj.update === "function") this._actors.add(obj)
    }
    return objects[0]
  }

  remove(...objects) {
    for (const obj of objects) {
      obj.removeFromParent()
      this._actors.delete(obj)
      obj.traverse?.((child) => this._actors.delete(child))
    }
  }

  // Removes and frees GPU memory. Only for objects whose geometry and
  // materials are not shared with anything still in the scene.
  destroy(...objects) {
    this.remove(...objects)
    for (const obj of objects) disposeObject(obj)
  }

  // Game-time timers: they pause with the game. Return a cancel function.
  after(seconds, fn) {
    const t = { at: this.time + seconds, fn, every: 0 }
    this._timers.push(t)
    return () => (t.cancelled = true)
  }

  every(seconds, fn) {
    const t = { at: this.time + seconds, fn, every: seconds }
    this._timers.push(t)
    return () => (t.cancelled = true)
  }

  // Resolves after `seconds` of game time.
  wait(seconds) {
    return new Promise((resolve) => this.after(seconds, resolve))
  }

  start() {
    if (this.running) return this
    this.running = true
    this.renderer.setAnimationLoop(() => this._tick())
    this.emit("start")
    return this
  }

  stop() {
    this.running = false
    this.renderer.setAnimationLoop(null)
  }

  pause() {
    if (this.paused) return
    this.paused = true
    this.emit("pause")
  }

  resume() {
    if (!this.paused) return
    this.paused = false
    this._accumulator = 0
    this.emit("resume")
  }

  togglePause() {
    this.paused ? this.resume() : this.pause()
  }

  _tick() {
    this.timer.update()
    const dt = Math.min(this.timer.getDelta(), this.maxDelta)
    this.delta = this.paused ? 0 : dt
    this.frame++
    this.input?.poll()

    if (!this.paused) {
      this.time += dt
      this._accumulator += dt
      let steps = 0
      while (this._accumulator >= this.fixedStep && steps < 5) {
        for (const fn of this._fixed) fn(this.fixedStep, this)
        this._accumulator -= this.fixedStep
        steps++
      }
      if (steps === 5) this._accumulator = 0

      for (const fn of this._update) fn(dt, this)
      for (const actor of this._actors) actor.update(dt, this)
      this._runTimers()
      tweens.update(dt)
    }

    for (const fn of this._late) fn(dt, this)
    this.render()
    this.input?.endFrame()
  }

  _runTimers() {
    if (this._timers.length === 0) return
    const due = []
    this._timers = this._timers.filter((t) => {
      if (t.cancelled) return false
      if (this.time < t.at) return true
      due.push(t)
      if (t.every > 0) {
        t.at += t.every
        return true
      }
      return false
    })
    for (const t of due) t.fn()
  }

  dispose() {
    this.stop()
    this._resizeObserver.disconnect()
    window.removeEventListener("resize", this._resize)
    this.timer.dispose()
    this.input?.dispose()
    disposeObject(this.scene)
    this.renderer.dispose()
    this.renderer.domElement.remove()
  }
}

// Frees geometry, materials and textures of an object and its descendants.
export function disposeObject(root) {
  root.traverse((child) => {
    child.geometry?.dispose()
    const materials = child.material ? [child.material].flat() : []
    for (const material of materials) {
      for (const value of Object.values(material)) {
        if (value?.isTexture) value.dispose()
      }
      material.dispose()
    }
  })
}
