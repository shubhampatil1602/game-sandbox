// Placeholder shown until the game is built: a welcome message over a
// spinning cube. Replace this whole file with the game.
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js"
import {
  THREE,
  createGame,
  createInput,
  createParticles,
  postProcessing,
  sound,
  squash,
  damp,
} from "engine"

// Welcome message over the scene.
const welcome = document.createElement("div")
welcome.className = "welcome"
welcome.innerHTML = "<h1>New game</h1><p>Describe a game in the chat and it will appear here.</p>"
document.body.append(welcome)

// Logo colors: orange tile, white cube faces at three opacities.
const ORANGE = "#ea580c"
const ORANGE_LIGHT = "#f97316"
const ORANGE_SOFT = "#fb923c"

const game = createGame({ background: null, fov: 40 })
const input = createInput(game)
game.camera.position.set(0, 0.4, 10)
game.camera.lookAt(0, -0.2, 0)

// Soft radial glow behind the cube.
const bg = document.createElement("canvas")
bg.width = bg.height = 512
const ctx = bg.getContext("2d")
const glow = ctx.createRadialGradient(256, 230, 0, 256, 256, 360)
glow.addColorStop(0, "#3a1a0a")
glow.addColorStop(0.45, "#1a0f0a")
glow.addColorStop(1, "#0b0b0f")
ctx.fillStyle = glow
ctx.fillRect(0, 0, 512, 512)
const bgTex = new THREE.CanvasTexture(bg)
bgTex.colorSpace = THREE.SRGBColorSpace
game.scene.background = bgTex

// Lights: white key from the top left like the logo's highlight, warm rim.
game.scene.add(new THREE.HemisphereLight(0xfff1e6, 0x2a1206, 1.2))
const key = new THREE.DirectionalLight(0xffffff, 2.6)
key.position.set(-4, 6, 5)
const fill = new THREE.DirectionalLight(0xffe4d1, 1.1)
fill.position.set(4, 1, 6)
const rim = new THREE.DirectionalLight(ORANGE_LIGHT, 2)
rim.position.set(2, -2, -6)
game.scene.add(key, fill, rim)

// The cube: one orange per axis so each face reads as its own tone.
const faceMaterial = (color) =>
  new THREE.MeshPhysicalMaterial({ color, roughness: 0.35, clearcoat: 1, clearcoatRoughness: 0.2 })
const tones = [ORANGE, ORANGE, ORANGE_SOFT, ORANGE_LIGHT, ORANGE_LIGHT, ORANGE_SOFT].map(faceMaterial)
const cube = new THREE.Group()
const body = new THREE.Mesh(new RoundedBoxGeometry(2, 2, 2, 4, 0.28), tones)
cube.add(body)

// Faint wire shell, like the logo tile around its cube.
const shell = new THREE.LineSegments(
  new THREE.EdgesGeometry(new THREE.BoxGeometry(2.55, 2.55, 2.55)),
  new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.16 }),
)
cube.add(shell)
game.add(cube)

// Orbiting white cubelets in the logo's three opacities.
const orbiters = []
;[0.8, 0.65, 0.5].forEach((opacity, i) => {
  const m = new THREE.Mesh(
    new RoundedBoxGeometry(0.28, 0.28, 0.28, 2, 0.05),
    new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity, toneMapped: false }),
  )
  m.userData.phase = (i / 3) * Math.PI * 2
  orbiters.push(m)
  game.add(m)
})

// Shadow blob under the cube.
const blobCanvas = document.createElement("canvas")
blobCanvas.width = blobCanvas.height = 128
const b = blobCanvas.getContext("2d")
const blobGrad = b.createRadialGradient(64, 64, 0, 64, 64, 64)
blobGrad.addColorStop(0, "rgba(0,0,0,0.55)")
blobGrad.addColorStop(1, "rgba(0,0,0,0)")
b.fillStyle = blobGrad
b.fillRect(0, 0, 128, 128)
const blob = new THREE.Mesh(
  new THREE.PlaneGeometry(4, 4),
  new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(blobCanvas), transparent: true, depthWrite: false }),
)
blob.rotation.x = -Math.PI / 2
blob.position.y = -1.4
game.add(blob)

const fx = createParticles(game, { max: 400 })
postProcessing(game, { bloom: { strength: 0.45, radius: 0.5, threshold: 0.9 } })

// Spin, bob, lean toward the pointer, and react to clicks.
let spinBoost = 0
const tilt = new THREE.Vector2()
game.onUpdate((dt, { time }) => {
  spinBoost = damp(spinBoost, 0, 2.5, dt)
  cube.rotation.y += (0.5 + spinBoost) * dt
  tilt.x = damp(tilt.x, -input.pointer.y * 0.35, 4, dt)
  tilt.y = damp(tilt.y, input.pointer.x * 0.35, 4, dt)
  cube.rotation.x = 0.45 + tilt.x + Math.sin(time * 0.7) * 0.08
  cube.rotation.z = tilt.y * 0.5
  cube.position.y = 0.5 + Math.sin(time * 1.4) * 0.15
  shell.rotation.y = -cube.rotation.y * 0.6 + time * 0.2
  shell.rotation.x = time * 0.15
  const s = 1 - (cube.position.y - 0.5) * 0.4
  blob.scale.setScalar(s)
  blob.material.opacity = 0.7 + (s - 1) * 2

  orbiters.forEach((m, i) => {
    const a = time * 0.8 + m.userData.phase
    m.position.set(Math.cos(a) * 2.6, 0.5 + Math.sin(a * 1.3 + i) * 0.9, Math.sin(a) * 2.6)
    m.rotation.set(time + i, time * 1.3, 0)
  })

  if (input.pressed("Mouse0") || input.pressed("jump")) {
    spinBoost = 6
    squash(cube, 0.18, 0.5)
    fx.burst(cube.position, {
      preset: "sparkle",
      count: 40,
      color: ["#ffffff", ORANGE_LIGHT, "#fed7aa"],
      speed: [3, 7],
      gravity: 3,
    })
    sound.play("powerup", { volume: 0.6 })
  }
})

game.start()
