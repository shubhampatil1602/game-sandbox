// Scene setup: lighting presets, sky, fog, ground and level layout helpers.
//
//   const { sun } = lights(game, "day")      // "day" | "sunset" | "night" | "studio" | "space"
//   sky(game, "#7dd3fc", "#e0f2fe")           // vertical gradient background
//   ground(game, { size: 200, color: "#65a30d", grid: true })
//   scatter(game, () => models.tree(), { count: 40, radius: 60, avoid: 8 })
import * as THREE from "three"

import { mat, palette } from "./models.js"
import { rand } from "./utils.js"

const PRESETS = {
  day: { sky: 0xbfe3ff, ground: 0x6b8f4e, hemi: 1.6, sun: 0xffffff, sunIntensity: 2.6, sunPos: [12, 20, 8], background: ["#7cc4f5", "#dff1ff"], fog: 0xdff1ff },
  sunset: { sky: 0xffc59e, ground: 0x4a3b5c, hemi: 1.2, sun: 0xffa060, sunIntensity: 2.8, sunPos: [-20, 8, 6], background: ["#3b2a63", "#ff9a5c"], fog: 0xff9a5c },
  night: { sky: 0x6b80c0, ground: 0x283350, hemi: 1.4, sun: 0xaabfff, sunIntensity: 1.5, sunPos: [-8, 16, -6], background: ["#04060f", "#16213e"], fog: 0x16213e },
  studio: { sky: 0xffffff, ground: 0x444455, hemi: 1.3, sun: 0xffffff, sunIntensity: 2.4, sunPos: [6, 12, 8], background: ["#26262e", "#101014"], fog: null },
  space: { sky: 0x8890ff, ground: 0x000000, hemi: 0.5, sun: 0xffffff, sunIntensity: 2.5, sunPos: [10, 6, 10], background: ["#000005", "#0b0b24"], fog: null },
}

// Hemisphere fill + one shadow-casting directional "sun". The sun's shadow
// box follows `follow` (e.g. the player) so shadows stay sharp in big levels.
export function lights(game, preset = "day", { shadows = true, shadowSize = 30, follow = null, background = true, fog = false } = {}) {
  const p = PRESETS[preset] ?? PRESETS.day
  const hemi = new THREE.HemisphereLight(p.sky, p.ground, p.hemi)
  const sun = new THREE.DirectionalLight(p.sun, p.sunIntensity)
  const sunOffset = new THREE.Vector3(...p.sunPos)
  sun.position.copy(sunOffset)
  sun.castShadow = shadows
  if (shadows) {
    sun.shadow.mapSize.set(2048, 2048)
    const c = sun.shadow.camera
    c.left = c.bottom = -shadowSize / 2
    c.right = c.top = shadowSize / 2
    c.near = 0.5
    c.far = sunOffset.length() + shadowSize * 2
    c.updateProjectionMatrix()
    sun.shadow.bias = -0.0005
    sun.shadow.normalBias = 0.02
  }
  game.scene.add(hemi, sun, sun.target)
  if (background) sky(game, ...p.background)
  if (fog && p.fog !== null) game.scene.fog = new THREE.Fog(p.fog, 30, 120)
  if (follow) {
    game.onLateUpdate(() => {
      sun.target.position.copy(follow.position)
      sun.position.copy(follow.position).add(sunOffset)
    })
  }
  return { hemi, sun }
}

// Vertical gradient background (top → bottom), drawn behind everything.
export function sky(game, top = "#7cc4f5", bottom = "#dff1ff") {
  const canvas = document.createElement("canvas")
  canvas.width = 2
  canvas.height = 256
  const ctx = canvas.getContext("2d")
  const g = ctx.createLinearGradient(0, 0, 0, 256)
  g.addColorStop(0, top)
  g.addColorStop(1, bottom)
  ctx.fillStyle = g
  ctx.fillRect(0, 0, 2, 256)
  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  game.scene.background = tex // a plain texture fills the screen: exactly a gradient
  return tex
}

// Random stars on a far sphere (space and night scenes).
export function starfield(game, { count = 1500, radius = 400, size = 1.5, color = 0xffffff } = {}) {
  const positions = new Float32Array(count * 3)
  const v = new THREE.Vector3()
  for (let i = 0; i < count; i++) {
    v.randomDirection().multiplyScalar(radius * rand(0.7, 1))
    positions.set([v.x, v.y, v.z], i * 3)
  }
  const geo = new THREE.BufferGeometry()
  geo.setAttribute("position", new THREE.BufferAttribute(positions, 3))
  const points = new THREE.Points(geo, new THREE.PointsMaterial({ color, size, sizeAttenuation: false, fog: false }))
  game.scene.add(points)
  return points
}

// Big flat ground on y = 0 that receives shadows. grid: true adds lines.
export function ground(game, { size = 200, color = palette.grass, grid = false, gridColor = 0x000000 } = {}) {
  const geo = new THREE.PlaneGeometry(size, size)
  geo.rotateX(-Math.PI / 2)
  const mesh = new THREE.Mesh(geo, mat(color, { roughness: 1 }))
  mesh.receiveShadow = true
  mesh.name = "ground"
  game.scene.add(mesh)
  if (grid) {
    const g = new THREE.GridHelper(size, size / 2, gridColor, gridColor)
    g.material.opacity = 0.12
    g.material.transparent = true
    g.position.y = 0.01
    game.scene.add(g)
  }
  return mesh
}

// Places `count` objects from make() at random spots on a disc, skipping a
// clear circle of radius `avoid` around the center. Returns them.
export function scatter(game, make, { count = 20, radius = 40, avoid = 0, center = [0, 0], scale = [0.8, 1.3], rotate = true } = {}) {
  const out = []
  for (let i = 0; i < count; i++) {
    let x
    let z
    do {
      const a = Math.random() * Math.PI * 2
      const r = Math.sqrt(Math.random()) * radius
      x = center[0] + Math.cos(a) * r
      z = center[1] + Math.sin(a) * r
    } while (Math.hypot(x - center[0], z - center[1]) < avoid)
    const obj = make(i)
    obj.position.set(x, obj.position.y, z)
    if (rotate) obj.rotation.y = Math.random() * Math.PI * 2
    obj.scale.multiplyScalar(rand(scale[0], scale[1]))
    game.scene.add(obj)
    out.push(obj)
  }
  return out
}

// Builds a level from rows of characters. Each character maps to a function
// (x, z, cell) placing something there; "." and " " are empty.
//   grid(game, [
//     "#########",
//     "#P..C...#",
//     "#########",
//   ], { "#": (x, z) => wall(x, z), P: (x, z) => player.position.set(x, 0, z) }, { cell: 2 })
// Rows run along +Z, columns along +X, centered on the origin.
export function grid(game, rows, legend, { cell = 1, center = true } = {}) {
  const depth = rows.length
  const width = Math.max(...rows.map((r) => r.length))
  const ox = center ? ((width - 1) * cell) / 2 : 0
  const oz = center ? ((depth - 1) * cell) / 2 : 0
  const placed = []
  rows.forEach((row, rz) => {
    ;[...row].forEach((ch, cx) => {
      const fn = legend[ch]
      if (!fn) return
      const result = fn(cx * cell - ox, rz * cell - oz, { col: cx, row: rz, char: ch })
      if (result) placed.push(result)
    })
  })
  return placed
}
