// DOM overlay for score, bars, messages and menus, drawn above the canvas.
//
//   const hud = createHud(game)
//   const score = hud.stat("Score", 0)                 // top-left by default
//   score.set(10)
//   const hp = hud.bar("Health", { value: 100, max: 100, color: "#ef4444" })
//   hp.set(40)
//   hud.toast("Level 2!")
//   await hud.screen({ title: "Space Dodge", subtitle: "Arrows to move", button: "Play" })
//   hud.floatText(enemy.position, "+10")              // rises from a 3D point
//
// Positions: "top-left" | "top" | "top-right" | "left" | "center" | "right" |
// "bottom-left" | "bottom" | "bottom-right".
import * as THREE from "three"

const POSITIONS = ["top-left", "top", "top-right", "left", "center", "right", "bottom-left", "bottom", "bottom-right"]
const _v = new THREE.Vector3()

export function createHud(game, options) {
  const hud = new Hud(game, options)
  game.hud = hud
  return hud
}

export class Hud {
  constructor(game, { accent = "#ea580c", font = "system-ui, -apple-system, sans-serif" } = {}) {
    this.game = game
    injectStyles()
    this.root = document.createElement("div")
    this.root.className = "hud"
    this.root.style.setProperty("--hud-accent", accent)
    this.root.style.setProperty("--hud-font", font)
    document.body.appendChild(this.root)
    this.slots = {}
    for (const pos of POSITIONS) {
      const slot = document.createElement("div")
      slot.className = `hud-slot hud-${pos}`
      this.root.appendChild(slot)
      this.slots[pos] = slot
    }
    this.layer = document.createElement("div") // free-positioned elements (float text, labels)
    this.layer.className = "hud-layer"
    this.root.appendChild(this.layer)
    this._labels = new Set()
    this._unsub = game.onLateUpdate(() => this._updateLabels())
  }

  _slot(position) {
    return this.slots[position] ?? this.slots["top-left"]
  }

  // Plain text element. Returns the element with .set(text).
  text(content = "", { position = "top", className = "", size } = {}) {
    const el = document.createElement("div")
    el.className = `hud-text ${className}`
    if (size) el.style.fontSize = typeof size === "number" ? `${size}px` : size
    el.textContent = content
    el.set = (value) => {
      el.textContent = value
      return el
    }
    this._slot(position).appendChild(el)
    return el
  }

  // Label + value pill, e.g. "Score 120". set() bumps it briefly when it changes.
  stat(label, value = 0, { position = "top-left", icon = "" } = {}) {
    const el = document.createElement("div")
    el.className = "hud-stat"
    el.innerHTML = `<span class="hud-stat-label"></span><span class="hud-stat-value"></span>`
    el.firstChild.textContent = `${icon ? `${icon} ` : ""}${label}`
    const valueEl = el.lastChild
    valueEl.textContent = value
    this._slot(position).appendChild(el)
    let current = value
    el.value = () => current
    el.set = (v) => {
      if (v !== current) {
        current = v
        valueEl.textContent = v
        bump(el)
      }
      return el
    }
    return el
  }

  // Progress/health bar. set(value), setMax(max).
  bar(label = "", { value = 100, max = 100, color = "var(--hud-accent)", position = "top-left", width = 180 } = {}) {
    const el = document.createElement("div")
    el.className = "hud-bar"
    el.style.width = `${width}px`
    el.innerHTML = `<div class="hud-bar-label"></div><div class="hud-bar-track"><div class="hud-bar-fill"></div></div>`
    el.querySelector(".hud-bar-label").textContent = label
    if (!label) el.querySelector(".hud-bar-label").remove()
    const fill = el.querySelector(".hud-bar-fill")
    fill.style.background = color
    this._slot(position).appendChild(el)
    let v = value
    let m = max
    const render = () => (fill.style.transform = `scaleX(${Math.max(0, Math.min(1, v / m))})`)
    el.set = (next) => {
      if (next < v) bump(el, "hud-hit")
      v = next
      render()
      return el
    }
    el.setMax = (next) => {
      m = next
      render()
      return el
    }
    render()
    return el
  }

  // Short message that fades out.
  toast(message, { duration = 1.6, position = "top" } = {}) {
    const el = document.createElement("div")
    el.className = "hud-toast"
    el.textContent = message
    this._slot(position).appendChild(el)
    setTimeout(() => {
      el.classList.add("hud-out")
      setTimeout(() => el.remove(), 300)
    }, duration * 1000)
    return el
  }

  // Big centered message (countdowns, "GO!"). Resolves when it's gone.
  banner(message, { duration = 1 } = {}) {
    const el = document.createElement("div")
    el.className = "hud-banner"
    el.textContent = message
    this.slots.center.appendChild(el)
    return new Promise((resolve) =>
      setTimeout(() => {
        el.classList.add("hud-out")
        setTimeout(() => {
          el.remove()
          resolve()
        }, 250)
      }, duration * 1000),
    )
  }

  // Modal screen for start, pause, game over and level complete. Resolves with
  // the chosen button's value when clicked (Enter/Space picks the first).
  //   const choice = await hud.screen({ title: "Game over", subtitle: `Score ${s}`,
  //     buttons: [{ label: "Retry", value: "retry" }, { label: "Menu", value: "menu" }] })
  screen({ title = "", subtitle = "", body = "", button = null, buttons = null, dim = true } = {}) {
    this.closeScreen()
    const el = document.createElement("div")
    el.className = `hud-screen${dim ? " hud-dim" : ""}`
    const card = document.createElement("div")
    card.className = "hud-card"
    if (title) card.appendChild(Object.assign(document.createElement("h1"), { textContent: title }))
    if (subtitle) card.appendChild(Object.assign(document.createElement("p"), { className: "hud-subtitle", textContent: subtitle }))
    if (body) {
      const b = document.createElement("div")
      b.className = "hud-body"
      if (body instanceof Node) b.appendChild(body)
      else b.innerHTML = body
      card.appendChild(b)
    }
    const list = buttons ?? (button ? [{ label: button, value: true }] : [])
    const row = document.createElement("div")
    row.className = "hud-buttons"
    card.appendChild(row)
    el.appendChild(card)
    this.root.appendChild(el)
    this._screen = el

    return new Promise((resolve) => {
      const choose = (value) => {
        window.removeEventListener("keydown", onKey, true)
        this.closeScreen(el)
        resolve(value)
      }
      const onKey = (e) => {
        if (list.length && (e.code === "Enter" || e.code === "Space")) {
          e.preventDefault()
          e.stopPropagation()
          choose(list[0].value ?? list[0].label)
        }
      }
      list.forEach((spec, i) => {
        const b = document.createElement("button")
        b.className = `hud-button${i > 0 ? " hud-secondary" : ""}`
        b.textContent = spec.label
        b.addEventListener("click", () => choose(spec.value ?? spec.label))
        row.appendChild(b)
      })
      if (list.length) window.addEventListener("keydown", onKey, true)
      el._choose = choose
    })
  }

  closeScreen(el = this._screen) {
    if (!el) return
    if (el === this._screen) this._screen = null
    el.classList.add("hud-out")
    setTimeout(() => el.remove(), 200)
  }

  // Text rising and fading from a world position (damage, points).
  floatText(worldPosition, text, { color = "#fff", size = 22, duration = 0.9 } = {}) {
    const el = document.createElement("div")
    el.className = "hud-float"
    el.textContent = text
    el.style.color = color
    el.style.fontSize = `${size}px`
    el.style.animationDuration = `${duration}s`
    const p = this.toScreen(worldPosition)
    if (!p) return
    el.style.left = `${p.x}px`
    el.style.top = `${p.y}px`
    this.layer.appendChild(el)
    setTimeout(() => el.remove(), duration * 1000)
  }

  // Label that follows an object every frame (names, health over heads).
  // Returns the element; call el.remove() or hud.unlabel(el) to drop it.
  label(object, text, { offset = [0, 1.5, 0], className = "" } = {}) {
    const el = document.createElement("div")
    el.className = `hud-label ${className}`
    el.textContent = text
    el.set = (t) => ((el.textContent = t), el)
    el._target = object
    el._offset = new THREE.Vector3(...offset)
    this.layer.appendChild(el)
    this._labels.add(el)
    return el
  }

  unlabel(el) {
    this._labels.delete(el)
    el.remove()
  }

  _updateLabels() {
    for (const el of this._labels) {
      if (!el.isConnected) {
        this._labels.delete(el)
        continue
      }
      el._target.getWorldPosition(_v).add(el._offset)
      const p = this.toScreen(_v)
      el.style.display = p ? "" : "none"
      if (p) el.style.transform = `translate(${p.x}px, ${p.y}px) translate(-50%, -100%)`
    }
  }

  // World position → CSS pixels, or null when behind the camera.
  toScreen(worldPosition) {
    _v.copy(worldPosition).project(this.game.camera)
    if (_v.z > 1) return null
    const rect = this.game.renderer.domElement.getBoundingClientRect()
    return { x: rect.left + ((_v.x + 1) / 2) * rect.width, y: rect.top + ((1 - _v.y) / 2) * rect.height }
  }

  crosshair() {
    const el = document.createElement("div")
    el.className = "hud-crosshair"
    this.root.appendChild(el)
    return el
  }

  // Full-screen color fade: await hud.fade(1) to black, hud.fade(0) back.
  fade(to = 1, { duration = 0.4, color = "#000" } = {}) {
    if (!this._fader) {
      this._fader = document.createElement("div")
      this._fader.className = "hud-fader"
      this.root.appendChild(this._fader)
    }
    this._fader.style.background = color
    this._fader.style.transitionDuration = `${duration}s`
    requestAnimationFrame(() => (this._fader.style.opacity = to))
    return new Promise((resolve) => setTimeout(resolve, duration * 1000 + 20))
  }

  // Loading overlay with progress (0..1). Returns { set(p), done() }.
  loading(text = "Loading") {
    const el = document.createElement("div")
    el.className = "hud-screen hud-dim"
    el.innerHTML = `<div class="hud-card"><p class="hud-subtitle"></p><div class="hud-bar" style="width:220px"><div class="hud-bar-track"><div class="hud-bar-fill"></div></div></div></div>`
    el.querySelector("p").textContent = text
    const fill = el.querySelector(".hud-bar-fill")
    fill.style.transform = "scaleX(0)"
    this.root.appendChild(el)
    return {
      set: (p) => (fill.style.transform = `scaleX(${p})`),
      done: () => this.closeScreen(el),
    }
  }

  clear() {
    for (const slot of Object.values(this.slots)) slot.replaceChildren()
    this.layer.replaceChildren()
    this._labels.clear()
  }

  dispose() {
    this._unsub()
    this.root.remove()
  }
}

function bump(el, cls = "hud-bump") {
  el.classList.remove(cls)
  void el.offsetWidth // restart the animation
  el.classList.add(cls)
}

let injected = false
function injectStyles() {
  if (injected) return
  injected = true
  const style = document.createElement("style")
  style.textContent = `
.hud { position: fixed; inset: 0; pointer-events: none; z-index: 10; font-family: var(--hud-font); color: #fff; user-select: none; -webkit-user-select: none; }
.hud-slot { position: absolute; display: flex; flex-direction: column; gap: 8px; padding: 16px; }
.hud-top-left { top: 0; left: 0; align-items: flex-start; }
.hud-top { top: 0; left: 50%; transform: translateX(-50%); align-items: center; }
.hud-top-right { top: 0; right: 0; align-items: flex-end; }
.hud-left { top: 50%; left: 0; transform: translateY(-50%); align-items: flex-start; }
.hud-center { top: 50%; left: 50%; transform: translate(-50%, -50%); align-items: center; text-align: center; }
.hud-right { top: 50%; right: 0; transform: translateY(-50%); align-items: flex-end; }
.hud-bottom-left { bottom: 0; left: 0; align-items: flex-start; }
.hud-bottom { bottom: 0; left: 50%; transform: translateX(-50%); align-items: center; }
.hud-bottom-right { bottom: 0; right: 0; align-items: flex-end; }
.hud-layer { position: absolute; inset: 0; overflow: hidden; }
.hud-text { font-weight: 600; font-size: 18px; text-shadow: 0 2px 8px rgb(0 0 0 / 0.5); }
.hud-stat { display: flex; align-items: baseline; gap: 10px; padding: 7px 14px; border-radius: 999px; background: rgb(10 10 14 / 0.55); backdrop-filter: blur(8px); -webkit-backdrop-filter: blur(8px); box-shadow: inset 0 0 0 1px rgb(255 255 255 / 0.08); }
.hud-stat-label { font-size: 12px; font-weight: 600; letter-spacing: 0.06em; text-transform: uppercase; opacity: 0.65; }
.hud-stat-value { font-size: 20px; font-weight: 700; font-variant-numeric: tabular-nums; }
.hud-bump { animation: hud-bump 260ms cubic-bezier(0.2, 0.8, 0.2, 1.2); }
@keyframes hud-bump { 0% { transform: scale(1); } 35% { transform: scale(1.14); } 100% { transform: scale(1); } }
.hud-hit { animation: hud-hit 300ms ease-out; }
@keyframes hud-hit { 0%, 100% { transform: translateX(0); } 20% { transform: translateX(-4px); } 40% { transform: translateX(4px); } 60% { transform: translateX(-2px); } }
.hud-bar { display: flex; flex-direction: column; gap: 4px; }
.hud-bar-label { font-size: 12px; font-weight: 600; letter-spacing: 0.06em; text-transform: uppercase; opacity: 0.75; text-shadow: 0 1px 4px rgb(0 0 0 / 0.5); }
.hud-bar-track { height: 10px; border-radius: 999px; background: rgb(10 10 14 / 0.55); overflow: hidden; box-shadow: inset 0 0 0 1px rgb(255 255 255 / 0.1); }
.hud-bar-fill { height: 100%; transform-origin: left; transition: transform 200ms ease-out; border-radius: inherit; }
.hud-toast { padding: 8px 16px; border-radius: 10px; background: rgb(10 10 14 / 0.7); backdrop-filter: blur(8px); -webkit-backdrop-filter: blur(8px); font-weight: 600; animation: hud-in 220ms cubic-bezier(0.2, 0.8, 0.2, 1); transition: opacity 300ms, transform 300ms; }
.hud-banner { font-size: clamp(40px, 9vw, 96px); font-weight: 800; letter-spacing: -0.02em; text-shadow: 0 6px 30px rgb(0 0 0 / 0.45); animation: hud-pop 380ms cubic-bezier(0.2, 0.8, 0.2, 1.3); transition: opacity 250ms, transform 250ms; }
.hud-out { opacity: 0 !important; transform: translateY(-6px) scale(0.98); }
@keyframes hud-in { from { opacity: 0; transform: translateY(-8px); } }
@keyframes hud-pop { from { opacity: 0; transform: scale(0.6); } }
.hud-screen { position: absolute; inset: 0; display: grid; place-items: center; pointer-events: auto; animation: hud-fade 220ms ease-out; transition: opacity 200ms; }
.hud-dim { background: rgb(5 5 8 / 0.55); backdrop-filter: blur(4px); -webkit-backdrop-filter: blur(4px); }
@keyframes hud-fade { from { opacity: 0; } }
.hud-card { min-width: min(340px, 86vw); max-width: 86vw; padding: 32px 36px; border-radius: 20px; text-align: center; background: rgb(18 18 24 / 0.85); box-shadow: inset 0 0 0 1px rgb(255 255 255 / 0.08), 0 30px 80px rgb(0 0 0 / 0.5); animation: hud-pop 300ms cubic-bezier(0.2, 0.8, 0.2, 1.1); }
.hud-card h1 { margin: 0; font-size: clamp(28px, 5vw, 44px); font-weight: 800; letter-spacing: -0.02em; }
.hud-subtitle { margin: 10px 0 0; font-size: 15px; opacity: 0.7; line-height: 1.5; white-space: pre-line; }
.hud-body { margin-top: 16px; font-size: 14px; line-height: 1.6; opacity: 0.85; }
.hud-buttons { display: flex; gap: 10px; justify-content: center; margin-top: 24px; flex-wrap: wrap; }
.hud-buttons:empty { display: none; }
.hud-button { font: 700 15px var(--hud-font); color: #fff; padding: 12px 28px; border: 0; border-radius: 12px; cursor: pointer; background: var(--hud-accent); box-shadow: 0 6px 20px color-mix(in srgb, var(--hud-accent) 45%, transparent); transition: transform 120ms, filter 120ms; }
.hud-button:hover { filter: brightness(1.1); }
.hud-button:active { transform: scale(0.96); }
.hud-secondary { background: rgb(255 255 255 / 0.1); box-shadow: none; }
.hud-float { position: absolute; transform: translate(-50%, -50%); font-weight: 800; text-shadow: 0 2px 6px rgb(0 0 0 / 0.6); white-space: nowrap; animation: hud-float ease-out forwards; }
@keyframes hud-float { from { opacity: 1; margin-top: 0; } to { opacity: 0; margin-top: -48px; } }
.hud-label { position: absolute; left: 0; top: 0; padding: 2px 8px; border-radius: 6px; font-size: 12px; font-weight: 600; background: rgb(10 10 14 / 0.6); white-space: nowrap; }
.hud-crosshair { position: absolute; left: 50%; top: 50%; width: 6px; height: 6px; margin: -3px 0 0 -3px; border-radius: 50%; background: #fff; box-shadow: 0 0 0 2px rgb(0 0 0 / 0.35); }
.hud-fader { position: absolute; inset: 0; opacity: 0; transition-property: opacity; pointer-events: none; }
@media (prefers-reduced-motion: reduce) { .hud * { animation-duration: 1ms !important; } }
`
  document.head.appendChild(style)
}
