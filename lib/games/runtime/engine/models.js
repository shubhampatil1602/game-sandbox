// Procedural low-poly models and glTF loading.
//
// Every builder returns a THREE.Group (or Mesh) standing on y = 0, facing +Z,
// roughly 1 unit = 1 meter, with shadows on. Pass { color } to recolor.
//
//   const hero = models.character({ color: "#3b82f6" })
//   game.onUpdate((dt) => animateCharacter(hero, ctrl.speed01, game.time))
//   const coin = models.coin()
//   const { scene, animations } = await loadModel("assets/fox.glb")
import * as THREE from "three"
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js"
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js"
import * as SkeletonUtils from "three/addons/utils/SkeletonUtils.js"

import { rand } from "./utils.js"

export const palette = {
  orange: "#ea580c",
  amber: "#f59e0b",
  yellow: "#facc15",
  lime: "#84cc16",
  green: "#22c55e",
  teal: "#14b8a6",
  sky: "#38bdf8",
  blue: "#3b82f6",
  indigo: "#6366f1",
  purple: "#a855f7",
  pink: "#ec4899",
  red: "#ef4444",
  white: "#f8fafc",
  stone: "#a8a29e",
  slate: "#475569",
  dark: "#1e1e24",
  skin: "#f1c27d",
  wood: "#8b5a2b",
  leaf: "#4ade80",
  grass: "#65a30d",
  sand: "#e7c98b",
  water: "#38bdf8",
  gold: "#fbbf24",
}

// Shared materials keyed by their settings: same look = one material, fewer
// shader programs. Clone before changing one per object.
const materialCache = new Map()
export function mat(color = palette.white, { flat = true, roughness = 0.7, metalness = 0, emissive = null, emissiveIntensity = 1, opacity = 1 } = {}) {
  const key = [color, flat, roughness, metalness, emissive, emissiveIntensity, opacity].join("|")
  let m = materialCache.get(key)
  if (!m) {
    m = new THREE.MeshStandardMaterial({ color, flatShading: flat, roughness, metalness, transparent: opacity < 1, opacity })
    if (emissive) {
      m.emissive.set(emissive)
      m.emissiveIntensity = emissiveIntensity
    }
    materialCache.set(key, m)
  }
  return m
}

function mesh(geometry, material, { x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, shadows = true } = {}) {
  const m = new THREE.Mesh(geometry, material)
  m.position.set(x, y, z)
  m.rotation.set(rx, ry, rz)
  m.castShadow = shadows
  m.receiveShadow = shadows
  return m
}

function group(...children) {
  const g = new THREE.Group()
  g.add(...children)
  return g
}

// ---------- primitives (bottom at y = 0) ----------
export function box({ size = [1, 1, 1], color = palette.orange, radius = 0, ...m } = {}) {
  const [w, h, d] = [size].flat().length === 1 ? [size, size, size] : size
  const geo = radius > 0 ? new RoundedBoxGeometry(w, h, d, 3, radius) : new THREE.BoxGeometry(w, h, d)
  geo.translate(0, h / 2, 0)
  return mesh(geo, mat(color, { flat: radius === 0, ...m }))
}

export function sphere({ radius = 0.5, color = palette.blue, detail = 1, smooth = false, ...m } = {}) {
  const geo = smooth ? new THREE.SphereGeometry(radius, 32, 16) : new THREE.IcosahedronGeometry(radius, detail)
  geo.translate(0, radius, 0)
  return mesh(geo, mat(color, { flat: !smooth, ...m }))
}

export function cylinder({ radius = 0.5, height = 1, color = palette.stone, sides = 12, ...m } = {}) {
  const geo = new THREE.CylinderGeometry(radius, radius, height, sides)
  geo.translate(0, height / 2, 0)
  return mesh(geo, mat(color, m))
}

export function cone({ radius = 0.5, height = 1, color = palette.red, sides = 8, ...m } = {}) {
  const geo = new THREE.ConeGeometry(radius, height, sides)
  geo.translate(0, height / 2, 0)
  return mesh(geo, mat(color, m))
}

// Flat plane on the XZ plane, centered at the origin.
export function plane({ size = [20, 20], color = palette.grass, ...m } = {}) {
  const [w, d] = [size].flat().length === 1 ? [size, size] : size
  const geo = new THREE.PlaneGeometry(w, d)
  geo.rotateX(-Math.PI / 2)
  const p = mesh(geo, mat(color, m))
  p.castShadow = false
  return p
}

// ---------- characters ----------
// Blocky humanoid with named parts for animateCharacter():
// hero.userData.parts = { body, head, armL, armR, legL, legR }
export function character({ color = palette.blue, skin = palette.skin, pants = palette.slate, height = 1.6, eyes = palette.dark } = {}) {
  const s = height / 1.6
  const root = new THREE.Group()
  const torso = mesh(new RoundedBoxGeometry(0.6, 0.6, 0.36, 2, 0.08), mat(color), { y: 0.95 })
  const head = group(
    mesh(new RoundedBoxGeometry(0.46, 0.44, 0.44, 2, 0.1), mat(skin)),
    mesh(new THREE.BoxGeometry(0.07, 0.09, 0.02), mat(eyes), { x: -0.1, y: 0.02, z: 0.225 }),
    mesh(new THREE.BoxGeometry(0.07, 0.09, 0.02), mat(eyes), { x: 0.1, y: 0.02, z: 0.225 }),
  )
  head.position.y = 1.5
  const limb = (w, h, c, x, y) => {
    // Pivot at the top so rotation.x swings the limb.
    const pivot = new THREE.Group()
    pivot.position.set(x, y, 0)
    const geo = new RoundedBoxGeometry(w, h, w, 2, 0.05)
    geo.translate(0, -h / 2, 0)
    pivot.add(mesh(geo, mat(c)))
    return pivot
  }
  const armL = limb(0.18, 0.55, color, -0.4, 1.22)
  const armR = limb(0.18, 0.55, color, 0.4, 1.22)
  const legL = limb(0.22, 0.65, pants, -0.15, 0.65)
  const legR = limb(0.22, 0.65, pants, 0.15, 0.65)
  // Hands
  armL.add(mesh(new THREE.BoxGeometry(0.16, 0.14, 0.16), mat(skin), { y: -0.6 }))
  armR.add(mesh(new THREE.BoxGeometry(0.16, 0.14, 0.16), mat(skin), { y: -0.6 }))
  const body = group(torso, head, armL, armR, legL, legR)
  root.add(body)
  root.scale.setScalar(s)
  root.userData.parts = { body, head, armL, armR, legL, legR }
  return root
}

// Walk/run/idle pose from speed (0..1) and time. In the air pass airborne=true.
export function animateCharacter(char, speed01, time, { airborne = false } = {}) {
  const p = char.userData.parts
  if (!p) return
  if (airborne) {
    p.armL.rotation.x = p.armR.rotation.x = -2.6
    p.legL.rotation.x = 0.4
    p.legR.rotation.x = -0.3
    p.body.position.y = 0
    return
  }
  const swing = Math.sin(time * (6 + speed01 * 8)) * speed01 * 0.9
  p.armL.rotation.x = swing
  p.armR.rotation.x = -swing
  p.legL.rotation.x = -swing
  p.legR.rotation.x = swing
  p.body.position.y = Math.abs(Math.sin(time * (6 + speed01 * 8))) * 0.06 * speed01 + Math.sin(time * 2) * 0.01
  p.head.rotation.z = Math.sin(time * 1.3) * 0.03
}

// Round jelly enemy with eyes. userData.parts.body squashes nicely.
export function slime({ color = palette.lime, size = 0.8 } = {}) {
  const geo = new THREE.SphereGeometry(size / 2, 16, 12, 0, Math.PI * 2, 0, Math.PI / 2)
  geo.scale(1, 1.2, 1)
  const body = mesh(geo, mat(color, { flat: false, roughness: 0.3 }))
  const eye = (x) => group(
    mesh(new THREE.SphereGeometry(size * 0.1, 10, 8), mat(palette.white, { flat: false })),
    mesh(new THREE.SphereGeometry(size * 0.05, 8, 6), mat(palette.dark, { flat: false }), { z: size * 0.07 }),
  )
  const eyeL = eye()
  eyeL.position.set(-size * 0.15, size * 0.32, size * 0.36)
  const eyeR = eye()
  eyeR.position.set(size * 0.15, size * 0.32, size * 0.36)
  const root = group(body, eyeL, eyeR)
  root.userData.parts = { body }
  return root
}

// ---------- props ----------
export function tree({ height = 2.4, color = palette.leaf, trunk = palette.wood, style = "round" } = {}) {
  const trunkH = height * 0.4
  const t = cylinder({ radius: height * 0.06, height: trunkH, color: trunk, sides: 6 })
  let top
  if (style === "pine") {
    top = group(
      cone({ radius: height * 0.3, height: height * 0.45, color, sides: 7 }),
      cone({ radius: height * 0.23, height: height * 0.38, color, sides: 7 }),
    )
    top.children[0].position.y = trunkH * 0.7
    top.children[1].position.y = trunkH * 0.7 + height * 0.3
  } else {
    top = sphere({ radius: height * 0.3, color, detail: 0 })
    top.position.y = trunkH * 0.75
  }
  return group(t, top)
}

export function rock({ size = 0.8, color = palette.stone } = {}) {
  const geo = new THREE.DodecahedronGeometry(size / 2, 0)
  const pos = geo.attributes.position
  for (let i = 0; i < pos.count; i++) pos.setXYZ(i, pos.getX(i) * rand(0.8, 1.2), pos.getY(i) * rand(0.6, 1), pos.getZ(i) * rand(0.8, 1.2))
  geo.computeVertexNormals()
  geo.translate(0, size * 0.3, 0)
  return mesh(geo, mat(color))
}

export function coin({ radius = 0.35, color = palette.gold } = {}) {
  const geo = new THREE.CylinderGeometry(radius, radius, radius * 0.25, 20)
  geo.rotateX(Math.PI / 2)
  const m = mesh(geo, mat(color, { metalness: 0.6, roughness: 0.25, emissive: color, emissiveIntensity: 0.25 }), { y: radius + 0.3 })
  return group(m)
}

export function gem({ size = 0.5, color = palette.pink } = {}) {
  const geo = new THREE.OctahedronGeometry(size / 2, 0)
  geo.scale(1, 1.4, 1)
  return group(mesh(geo, mat(color, { roughness: 0.15, metalness: 0.2, emissive: color, emissiveIntensity: 0.35 }), { y: size }))
}

export function heart({ size = 0.6, color = palette.red } = {}) {
  const s = new THREE.Shape()
  s.moveTo(0, -0.5)
  s.bezierCurveTo(-0.1, -0.35, -0.55, -0.15, -0.55, 0.15)
  s.bezierCurveTo(-0.55, 0.45, -0.2, 0.55, 0, 0.3)
  s.bezierCurveTo(0.2, 0.55, 0.55, 0.45, 0.55, 0.15)
  s.bezierCurveTo(0.55, -0.15, 0.1, -0.35, 0, -0.5)
  const geo = new THREE.ExtrudeGeometry(s, { depth: 0.2, bevelEnabled: true, bevelSize: 0.05, bevelThickness: 0.05, bevelSegments: 2 })
  geo.center()
  geo.scale(size, size, size)
  return group(mesh(geo, mat(color, { flat: false, roughness: 0.3, emissive: color, emissiveIntensity: 0.2 }), { y: size }))
}

export function star({ size = 0.6, color = palette.yellow, points = 5 } = {}) {
  const s = new THREE.Shape()
  for (let i = 0; i <= points * 2; i++) {
    const r = i % 2 === 0 ? 0.5 : 0.22
    const a = (i / (points * 2)) * Math.PI * 2 + Math.PI / 2
    i === 0 ? s.moveTo(Math.cos(a) * r, Math.sin(a) * r) : s.lineTo(Math.cos(a) * r, Math.sin(a) * r)
  }
  const geo = new THREE.ExtrudeGeometry(s, { depth: 0.15, bevelEnabled: true, bevelSize: 0.04, bevelThickness: 0.04, bevelSegments: 1 })
  geo.center()
  geo.scale(size, size, size)
  return group(mesh(geo, mat(color, { roughness: 0.3, emissive: color, emissiveIntensity: 0.3 }), { y: size }))
}

export function crate({ size = 1, color = palette.wood } = {}) {
  const g = group(box({ size: [size, size, size], color }))
  const trim = mat("#6b4423")
  const t = size * 0.08
  for (const y of [t / 2, size - t / 2]) {
    g.add(mesh(new THREE.BoxGeometry(size * 1.02, t, size * 1.02), trim, { y }))
  }
  return g
}

export function spikes({ width = 1, color = palette.slate, count = 3 } = {}) {
  const g = new THREE.Group()
  for (let i = 0; i < count; i++) {
    const c = cone({ radius: width / count / 2, height: width * 0.5, color, sides: 4, metalness: 0.4, roughness: 0.4 })
    c.position.x = (i - (count - 1) / 2) * (width / count)
    g.add(c)
  }
  return g
}

export function platform({ size = [4, 0.5, 4], color = palette.grass, sides = palette.sand } = {}) {
  const [w, h, d] = size
  const base = box({ size: [w, h * 0.75, d], color: sides })
  const top = box({ size: [w, h * 0.25, d], color })
  top.position.y = h * 0.75
  const g = group(base, top)
  // Top surface at y = 0 so platforms sit like floors.
  g.children.forEach((c) => (c.position.y -= h))
  return g
}

export function house({ width = 3, depth = 3, height = 2, color = palette.white, roof = palette.red } = {}) {
  const walls = box({ size: [width, height, depth], color })
  const roofGeo = new THREE.ConeGeometry(Math.max(width, depth) * 0.8, height * 0.7, 4)
  roofGeo.rotateY(Math.PI / 4)
  roofGeo.translate(0, height + height * 0.35, 0)
  const r = mesh(roofGeo, mat(roof))
  const door = box({ size: [width * 0.25, height * 0.5, 0.05], color: palette.wood })
  door.position.z = depth / 2
  return group(walls, r, door)
}

export function car({ color = palette.red, length = 2.2 } = {}) {
  const s = length / 2.2
  const body = box({ size: [1.1, 0.4, 2.2], color, radius: 0.08 })
  body.position.y = 0.25
  const cabin = box({ size: [0.95, 0.35, 1.1], color: palette.white, radius: 0.08 })
  cabin.position.set(0, 0.65, -0.15)
  const g = group(body, cabin)
  const wheelGeo = new THREE.CylinderGeometry(0.22, 0.22, 0.2, 14)
  wheelGeo.rotateZ(Math.PI / 2)
  const wheels = []
  for (const [x, z] of [[-0.55, 0.7], [0.55, 0.7], [-0.55, -0.7], [0.55, -0.7]]) {
    const w = mesh(wheelGeo, mat(palette.dark), { x, y: 0.22, z })
    wheels.push(w)
    g.add(w)
  }
  g.scale.setScalar(s)
  g.userData.parts = { body, cabin, wheels }
  return g
}

export function ship({ color = palette.sky, accent = palette.orange } = {}) {
  const hull = new THREE.ConeGeometry(0.4, 1.6, 6)
  hull.rotateX(Math.PI / 2)
  const g = group(mesh(hull, mat(color)))
  const wing = new THREE.BoxGeometry(1.8, 0.08, 0.5)
  g.add(mesh(wing, mat(color), { z: -0.3 }))
  const fin = new THREE.BoxGeometry(0.08, 0.4, 0.4)
  g.add(mesh(fin, mat(accent), { y: 0.2, z: -0.55 }))
  const flame = mesh(new THREE.ConeGeometry(0.18, 0.5, 8), mat(accent, { emissive: accent, emissiveIntensity: 2 }), { z: -1, rx: -Math.PI / 2, shadows: false })
  g.add(flame)
  g.children.forEach((c) => (c.position.y += 0.5))
  g.userData.parts = { flame }
  return g
}

export function cloud({ size = 2, color = palette.white } = {}) {
  const g = new THREE.Group()
  for (let i = 0; i < 4; i++) {
    const s = sphere({ radius: size * rand(0.25, 0.4), color, detail: 1 })
    s.position.set((i - 1.5) * size * 0.3, rand(0, size * 0.15), rand(-0.2, 0.2) * size)
    s.castShadow = false
    g.add(s)
  }
  return g
}

export function flag({ color = palette.red, height = 2 } = {}) {
  const pole = cylinder({ radius: 0.05, height, color: palette.white, sides: 6 })
  const cloth = mesh(new THREE.BoxGeometry(0.7, 0.45, 0.03), mat(color), { x: 0.35, y: height - 0.3 })
  return group(pole, cloth)
}

// Text on a camera-facing sprite (labels, signs, world-space numbers).
export function textSprite(text, { color = "#ffffff", background = "rgba(0,0,0,0)", size = 1, font = "700 64px system-ui, sans-serif", padding = 16 } = {}) {
  const canvas = document.createElement("canvas")
  const ctx = canvas.getContext("2d")
  ctx.font = font
  const w = Math.ceil(ctx.measureText(text).width) + padding * 2
  const h = 96
  canvas.width = w
  canvas.height = h
  ctx.font = font
  ctx.fillStyle = background
  ctx.fillRect(0, 0, w, h)
  ctx.fillStyle = color
  ctx.textAlign = "center"
  ctx.textBaseline = "middle"
  ctx.fillText(text, w / 2, h / 2)
  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true }))
  sprite.scale.set((w / h) * size, size, 1)
  return sprite
}

// ---------- files ----------
const gltfLoader = new GLTFLoader()
const gltfCache = new Map()

// Loads a .glb/.gltf (relative path or URL). Each call returns its own copy,
// skinned meshes included: { scene, animations }. Shadows are turned on.
// Use with Animator from tween.js to play its clips.
export async function loadModel(url, { shadows = true } = {}) {
  if (!gltfCache.has(url)) gltfCache.set(url, gltfLoader.loadAsync(url))
  const gltf = await gltfCache.get(url)
  const scene = SkeletonUtils.clone(gltf.scene)
  if (shadows) {
    scene.traverse((o) => {
      if (o.isMesh) o.castShadow = o.receiveShadow = true
    })
  }
  return { scene, animations: gltf.animations }
}

const textureLoader = new THREE.TextureLoader()
// Color texture with sRGB set and optional tiling: texture("grass.png", { repeat: [8, 8] })
export function texture(url, { repeat = null, pixelated = false } = {}) {
  const t = textureLoader.load(url)
  t.colorSpace = THREE.SRGBColorSpace
  if (repeat) {
    t.wrapS = t.wrapT = THREE.RepeatWrapping
    t.repeat.set(...repeat)
  }
  if (pixelated) {
    t.magFilter = THREE.NearestFilter
    t.minFilter = THREE.NearestMipmapNearestFilter
  }
  return t
}

// Scales a loaded model so its largest dimension is `size`, and stands it on y = 0.
export function fitModel(object, size = 1) {
  const box = new THREE.Box3().setFromObject(object)
  const dims = box.getSize(new THREE.Vector3())
  object.scale.multiplyScalar(size / Math.max(dims.x, dims.y, dims.z, 1e-6))
  box.setFromObject(object)
  object.position.y -= box.min.y
  return object
}

export const models = { box, sphere, cylinder, cone, plane, character, slime, tree, rock, coin, gem, heart, star, crate, spikes, platform, house, car, ship, cloud, flag, textSprite }
