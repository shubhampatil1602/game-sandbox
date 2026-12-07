// Keyboard, mouse, touch and gamepad behind named actions.
//
//   const input = createInput(game)
//   if (input.pressed("jump")) ...          // true on the frame it went down
//   if (input.down("fire")) ...             // held
//   const { x, y } = input.move()           // WASD / arrows / stick / joystick, length <= 1
//   input.bind("dash", ["ShiftLeft", "Pad1"])
//
// Binding names: KeyboardEvent.code ("KeyW", "Space", "ArrowUp", "Digit1"),
// "Mouse0" / "Mouse1" / "Mouse2", "Pad0".."Pad15" (standard gamepad buttons:
// 0 A, 1 B, 2 X, 3 Y, 4 LB, 5 RB, 6 LT, 7 RT, 8 Back, 9 Start, 12-15 D-pad),
// and touch buttons created with enableTouch(), which press their action.
import * as THREE from "three"

import { isTouchDevice } from "./utils.js"

export const DEFAULT_BINDINGS = {
  up: ["KeyW", "ArrowUp", "Pad12"],
  down: ["KeyS", "ArrowDown", "Pad13"],
  left: ["KeyA", "ArrowLeft", "Pad14"],
  right: ["KeyD", "ArrowRight", "Pad15"],
  jump: ["Space", "Pad0"],
  fire: ["Mouse0", "KeyJ", "Pad2", "Pad7"],
  interact: ["KeyE", "Enter", "Pad3"],
  sprint: ["ShiftLeft", "ShiftRight", "Pad4"],
  pause: ["Escape", "KeyP", "Pad9"],
}

const BLOCKED_KEYS = new Set(["Space", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Tab"])
const STICK_DEADZONE = 0.18

export function createInput(game, options) {
  const input = new Input(game.renderer.domElement, options)
  input.game = game
  game.input = input
  return input
}

export class Input {
  constructor(canvas, { bindings = DEFAULT_BINDINGS } = {}) {
    this.canvas = canvas
    this.bindings = {}
    for (const [action, codes] of Object.entries(bindings)) this.bind(action, codes)

    this._down = new Set() // codes held now
    this._pressed = new Set() // codes that went down this frame
    this._released = new Set()
    this._padPrev = new Set()
    this.gamepad = null

    // Pointer in normalized device coords (-1..1, y up) for raycasting,
    // plus pixel position and movement since last frame.
    this.pointer = new THREE.Vector2()
    this.pointerPx = new THREE.Vector2()
    this.pointerDelta = new THREE.Vector2()
    this.wheel = 0
    this.locked = false

    this.stick = new THREE.Vector2() // left stick or touch joystick
    this.look = new THREE.Vector2() // right stick
    this._touchStick = new THREE.Vector2()

    this._listeners = []
    const on = (target, type, fn, opts) => {
      target.addEventListener(type, fn, opts)
      this._listeners.push(() => target.removeEventListener(type, fn, opts))
    }

    on(window, "keydown", (e) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return
      if (BLOCKED_KEYS.has(e.code)) e.preventDefault()
      if (!e.repeat) this._press(e.code)
    })
    on(window, "keyup", (e) => this._release(e.code))
    on(window, "blur", () => this.reset())

    on(canvas, "pointerdown", (e) => {
      canvas.focus()
      this._setPointer(e)
      this._press(`Mouse${e.button}`)
    })
    on(window, "pointerup", (e) => this._release(`Mouse${e.button}`))
    on(window, "pointermove", (e) => {
      this._setPointer(e)
      this.pointerDelta.x += e.movementX || 0
      this.pointerDelta.y += e.movementY || 0
    })
    on(canvas, "wheel", (e) => (this.wheel += Math.sign(e.deltaY)), { passive: true })
    on(canvas, "contextmenu", (e) => e.preventDefault())
    on(document, "pointerlockchange", () => (this.locked = document.pointerLockElement === canvas))
  }

  _setPointer(e) {
    const rect = this.canvas.getBoundingClientRect()
    this.pointerPx.set(e.clientX - rect.left, e.clientY - rect.top)
    this.pointer.set((this.pointerPx.x / rect.width) * 2 - 1, -(this.pointerPx.y / rect.height) * 2 + 1)
  }

  _press(code) {
    if (!this._down.has(code)) this._pressed.add(code)
    this._down.add(code)
  }

  _release(code) {
    if (this._down.delete(code)) this._released.add(code)
  }

  bind(action, codes) {
    this.bindings[action] = [codes].flat()
  }

  // Action queries. `action` may also be a raw code: input.down("KeyQ").
  down(action) {
    return this._codes(action).some((c) => this._down.has(c))
  }

  pressed(action) {
    return this._codes(action).some((c) => this._pressed.has(c))
  }

  released(action) {
    return this._codes(action).some((c) => this._released.has(c))
  }

  _codes(action) {
    return this.bindings[action] ?? [action]
  }

  // -1..1 from two actions, e.g. axis("left", "right").
  axis(negative, positive) {
    return (this.down(positive) ? 1 : 0) - (this.down(negative) ? 1 : 0)
  }

  // Movement intent: x right, y up/forward. Keys, left stick and the touch
  // joystick combined, clamped to length 1.
  move(target = new THREE.Vector2()) {
    target.set(this.axis("left", "right"), this.axis("down", "up"))
    target.x += this.stick.x
    target.y -= this.stick.y // stick y is down-positive
    if (target.lengthSq() > 1) target.normalize()
    return target
  }

  requestPointerLock() {
    this.canvas.requestPointerLock?.()?.catch?.(() => {})
  }

  exitPointerLock() {
    if (document.pointerLockElement) document.exitPointerLock()
  }

  // Called by the game loop before updates.
  poll() {
    const pads = navigator.getGamepads?.() ?? []
    this.gamepad = [...pads].find((p) => p && p.connected) ?? null
    const now = new Set()
    if (this.gamepad) {
      this.gamepad.buttons.forEach((b, i) => b.pressed && now.add(`Pad${i}`))
      const [lx = 0, ly = 0, rx = 0, ry = 0] = this.gamepad.axes
      this.stick.set(deadzone(lx), deadzone(ly))
      this.look.set(deadzone(rx), deadzone(ry))
    } else {
      this.stick.set(0, 0)
      this.look.set(0, 0)
    }
    for (const code of now) if (!this._padPrev.has(code)) this._press(code)
    for (const code of this._padPrev) if (!now.has(code)) this._release(code)
    this._padPrev = now
    if (this._touchStick.lengthSq() > 0) this.stick.copy(this._touchStick)
  }

  // Called by the game loop after the frame.
  endFrame() {
    this._pressed.clear()
    this._released.clear()
    this.pointerDelta.set(0, 0)
    this.wheel = 0
  }

  reset() {
    for (const code of this._down) this._released.add(code)
    this._down.clear()
    this._touchStick.set(0, 0)
  }

  // On-screen joystick (left) and action buttons (right) for touch screens.
  // Does nothing on devices without touch unless force is true.
  //   input.enableTouch({ buttons: [{ action: "jump", label: "⤒" }, "fire"] })
  enableTouch({ joystick = true, buttons = ["jump"], force = false } = {}) {
    if (!force && !isTouchDevice()) return
    injectTouchStyles()
    const root = document.createElement("div")
    root.className = "touch-controls"
    document.body.appendChild(root)
    this._listeners.push(() => root.remove())

    if (joystick) {
      const pad = document.createElement("div")
      pad.className = "touch-stick"
      const knob = document.createElement("div")
      knob.className = "touch-knob"
      pad.appendChild(knob)
      root.appendChild(pad)
      let id = null
      const radius = 50
      const update = (e) => {
        const r = pad.getBoundingClientRect()
        const v = new THREE.Vector2(e.clientX - (r.left + r.width / 2), e.clientY - (r.top + r.height / 2))
        if (v.length() > radius) v.setLength(radius)
        knob.style.transform = `translate(${v.x}px, ${v.y}px)`
        this._touchStick.set(v.x / radius, v.y / radius)
      }
      pad.addEventListener("pointerdown", (e) => {
        id = e.pointerId
        pad.setPointerCapture(id)
        update(e)
      })
      pad.addEventListener("pointermove", (e) => e.pointerId === id && update(e))
      const end = (e) => {
        if (e.pointerId !== id) return
        id = null
        knob.style.transform = ""
        this._touchStick.set(0, 0)
      }
      pad.addEventListener("pointerup", end)
      pad.addEventListener("pointercancel", end)
    }

    const column = document.createElement("div")
    column.className = "touch-buttons"
    root.appendChild(column)
    for (const spec of buttons) {
      const { action, label } = typeof spec === "string" ? { action: spec, label: spec } : spec
      const code = `Touch:${action}`
      if (!this.bindings[action]?.includes(code)) this.bindings[action] = [...(this.bindings[action] ?? []), code]
      const btn = document.createElement("button")
      btn.className = "touch-button"
      btn.textContent = label
      btn.addEventListener("pointerdown", (e) => {
        e.preventDefault()
        this._press(code)
      })
      const up = () => this._release(code)
      btn.addEventListener("pointerup", up)
      btn.addEventListener("pointerleave", up)
      btn.addEventListener("pointercancel", up)
      column.appendChild(btn)
    }
  }

  dispose() {
    for (const off of this._listeners) off()
    this._listeners = []
  }
}

function deadzone(v) {
  return Math.abs(v) < STICK_DEADZONE ? 0 : (v - Math.sign(v) * STICK_DEADZONE) / (1 - STICK_DEADZONE)
}

let touchStylesInjected = false
function injectTouchStyles() {
  if (touchStylesInjected) return
  touchStylesInjected = true
  const style = document.createElement("style")
  style.textContent = `
.touch-controls { position: fixed; inset: 0; pointer-events: none; z-index: 20; touch-action: none; user-select: none; -webkit-user-select: none; }
.touch-stick { position: absolute; left: 28px; bottom: 28px; width: 130px; height: 130px; border-radius: 50%; background: rgb(255 255 255 / 0.08); border: 2px solid rgb(255 255 255 / 0.18); pointer-events: auto; touch-action: none; display: grid; place-items: center; }
.touch-knob { width: 56px; height: 56px; border-radius: 50%; background: rgb(255 255 255 / 0.35); }
.touch-buttons { position: absolute; right: 28px; bottom: 28px; display: flex; flex-direction: column-reverse; gap: 14px; }
.touch-button { pointer-events: auto; touch-action: none; width: 76px; height: 76px; border-radius: 50%; border: 2px solid rgb(255 255 255 / 0.25); background: rgb(234 88 12 / 0.55); color: #fff; font: 600 14px system-ui, sans-serif; text-transform: uppercase; }
.touch-button:active { background: rgb(234 88 12 / 0.85); transform: scale(0.94); }
`
  document.head.appendChild(style)
}
