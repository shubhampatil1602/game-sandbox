// The game engine seeded into every sandbox from lib/games/runtime/engine.
// Keep this in step with that folder: names and signatures here are what the
// model writes against. Each module's header comment holds the full usage.
export const engine = `# Engine

Every game directory starts with a small three.js game engine in \`engine/\`. Build games on it rather than from scratch: it handles the renderer, loop, input, physics, HUD, sound, particles and models, so your code can be about the game. Read a module with \`read_file\` (for example \`engine/physics.js\`) when you need more than this summary; each file starts with usage notes. Don't edit engine files unless a game truly needs different behavior; put game code in your own files.

## Page setup

Keep this \`<head>\` in \`index.html\`: \`engine/errors.js\` shows runtime errors over the game (so a broken game explains itself), and the import map lets modules import \`three\`, \`three/addons/...\` and \`engine\`.

\`\`\`html
<link rel="stylesheet" href="style.css" />
<script src="engine/errors.js"></script>
<script type="importmap">
  {
    "imports": {
      "three": "https://cdn.jsdelivr.net/npm/three@0.186.0/build/three.module.js",
      "three/addons/": "https://cdn.jsdelivr.net/npm/three@0.186.0/examples/jsm/",
      "engine": "./engine/index.js"
    }
  }
</script>
\`\`\`

\`index.html\` ends \`<body>\` with \`<script type="module" src="game.js"></script>\`: \`game.js\` is the game's entry point, so keep that tag and write the game there. \`style.css\` makes the canvas (class \`game-canvas\`) fill the page; the \`.welcome\` rules in it belong to the placeholder and can go. For a large game split code into modules (\`js/player.js\`, \`js/level.js\`) that import from \`engine\`, and import them from \`game.js\`.

## Skeleton

\`\`\`js
import { THREE, createGame, createInput, createHud, createPhysics, CharacterController,
  followCamera, lights, ground, models, createParticles, sound, squash } from "engine"

const game = createGame({ background: 0x87ceeb })   // renderer, scene, camera, loop
const input = createInput(game)
input.enableTouch({ buttons: ["jump"] })            // on-screen controls on touch devices
const hud = createHud(game)
const physics = createPhysics(game, { groundY: 0 })
const fx = createParticles(game)
lights(game, "day")
ground(game, { size: 200 })

const hero = models.character({ color: "#3b82f6" })
game.add(hero)
const body = physics.add(hero, { size: [0.8, 1.7, 0.8], offset: [0, 0.85, 0] })
const player = new CharacterController(game, hero, { body, mode: "camera" })
player.on("jump", () => sound.play("jump"))
player.on("land", () => squash(hero, 0.2))
const cam = followCamera(game, hero, { orbit: true })

const score = hud.stat("Score", 0)
let points = 0

game.onUpdate((dt) => {
  if (input.pressed("pause")) game.togglePause()
  // game rules here
})

await hud.screen({ title: "My Game", subtitle: "WASD to move, Space to jump", button: "Play" })
game.start()
\`\`\`

Start the loop after the title screen (or start it first and keep the game idle until Play) so the player isn't hurt before they're ready. For restarts, reset the state you created (positions, velocities, score, arrays) in a \`reset()\` function rather than reloading the page.

## Modules

All exports come from \`"engine"\`; \`THREE\` is re-exported too.

- **core** — \`createGame(options)\` returns \`game\` with \`scene\`, \`camera\`, \`renderer\`, \`time\` (game seconds), \`paused\`. Options: \`background\` (color or null), \`camera: "perspective" | "orthographic"\`, \`fov\`, \`viewSize\` (orthographic height in world units), \`shadows\`. Loop hooks: \`onFixedUpdate(fn)\` (60 Hz, physics), \`onUpdate(fn)\`, \`onLateUpdate(fn)\` (cameras; runs while paused); each gets \`(dt, game)\` and returns an unsubscribe function. \`game.add(obj)\` adds to the scene and calls \`obj.update(dt, game)\` every frame if it has one; \`remove(obj)\`, \`destroy(obj)\` (also frees GPU memory). Game-time timers that pause with the game: \`after(s, fn)\`, \`every(s, fn)\`, \`await wait(s)\`. \`pause()\`, \`resume()\`, \`togglePause()\`, events \`game.on("pause" | "resume" | "resize", fn)\`. Replace \`game.render\` to draw differently.
- **input** — \`createInput(game)\`. Actions: \`up down left right jump fire interact sprint pause\` bound to keyboard, mouse and gamepad (WASD/arrows, Space, mouse/J, E/Enter, Shift, Esc/P). \`down(a)\` held, \`pressed(a)\` this frame, \`released(a)\`; raw codes work too (\`input.pressed("KeyQ")\`). \`move()\` gives a Vector2 (x right, y forward) from keys, stick and touch joystick. \`axis("left", "right")\`, \`bind(action, ["KeyQ", "Pad1"])\`, \`pointer\` (NDC for raycasts), \`pointerDelta\`, \`wheel\`, \`requestPointerLock()\`, \`enableTouch({ joystick, buttons })\`.
- **controls** — \`new CharacterController(game, object, { body, mode, speed, jumpSpeed, maxJumps })\` with \`mode\` "camera" (third person), "world" (top-down, up is -Z) or "side" (platformer on X); coyote time, jump buffering, variable jump height, sprint; emits \`jump\` and \`land\`; \`speed01\` and \`onGround\` drive animation. \`new FirstPersonController(game, { physics, position })\` takes over \`game.camera\` with click-to-lock mouse look; \`player\` is its body object.
- **camera** — \`followCamera(game, target, { offset, lookAt, stiffness, orbit })\` with \`.shake(amount)\` and \`.snap()\`. \`orbitControls(game, { target })\` for free orbit. \`pick(game, objects)\` raycasts the pointer, \`pointerOnPlane(game, y)\` gives where the pointer meets the ground, \`findAncestor(obj, test)\`, \`isOnScreen(camera, pos)\`.
- **physics** — \`createPhysics(game, { gravity, groundY })\` is arcade physics with axis-aligned boxes, no rotation. \`physics.add(object, { size, offset, static, sensor, tag, gravity, restitution, friction, mask })\` returns a body (size defaults to the object's bounds). Dynamic bodies move by \`body.velocity\` and get \`onGround\`, \`ground\`, \`touching\`; static bodies follow their object, so move platforms by moving the object. Sensors only report. Events: \`body.onEnter = (other) => ...\`, \`onExit\`, \`onCollide\`, or \`physics.on("enter", (a, b) => ...)\`; check \`other.tag\`. \`physics.remove(obj)\` when destroying. \`raycast(origin, dir, max)\`, \`query(box, tag)\`. For simple games \`overlaps.spheres(aPos, aR, bPos, bR)\` may be all you need.
- **hud** — \`createHud(game)\`: \`stat(label, value)\` and \`.set(v)\`, \`bar(label, { value, max, color })\` and \`.set(v)\`, \`text(str, { position })\`, \`toast(msg)\`, \`await banner("GO!")\`, \`await screen({ title, subtitle, body, button | buttons: [{ label, value }] })\` resolves with the chosen value, \`floatText(worldPos, "+10")\`, \`label(obj, text)\`, \`crosshair()\`, \`await fade(1)\`, \`loading()\`. Positions: top-left, top, top-right, left, center, right, bottom-left, bottom, bottom-right.
- **audio** — \`sound.play(name, { volume, pitch, pan })\` with synthesized presets \`jump land coin pickup powerup laser shoot hit hurt explosion click select step whoosh win lose\`; vary \`pitch\` slightly (0.9 to 1.1) so repeats don't sound robotic. \`sound.music("adventure" | "chill" | "tense")\` or your own \`{ bpm, tracks }\`, \`stopMusic()\`, \`tone({ freq, to, duration, type })\`, \`await sound.load(name, url)\` for files, \`toggleMute()\`. Audio unlocks on the first input by itself.
- **tween** — \`tween(target, { prop: value }, { duration, ease, delay, repeat, yoyo, onComplete })\` with \`.finished\` promise; works on numbers and colors (\`tween(mat, { color: 0xff0000 })\`); \`tweens.kill(target)\`. Eases: linear, in/out/inOut Quad and Cubic, outQuart, in/outExpo, inOutSine, in/outBack, outElastic, outBounce. Juice: \`squash(obj)\`, \`popIn(obj)\`, \`popOut(obj)\`, \`flash(obj, color)\`. Per-frame motion for \`game.onUpdate\`: \`bob(obj)\`, \`spin(obj)\`, \`pulse(obj)\`. \`new Animator(model, clips)\` plays glTF clips with crossfades: \`play("run")\` matches clip names loosely, \`play("jump", { once: true, then: "idle" })\`, call \`update(dt)\` each frame.
- **particles** — \`createParticles(game)\`, then \`fx.burst(position, { preset })\` with presets \`explosion sparkle dust smoke trail blood confetti\`, or override \`count speed life size gravity color spread direction\`. \`fx.emit(pos)\` each frame makes a trail.
- **models** — Low-poly builders, all standing on y = 0 and facing +Z: \`models.character\` (with \`animateCharacter(obj, speed01, time, { airborne })\` for walk cycles), \`slime\`, \`tree({ style: "round" | "pine" })\`, \`rock\`, \`coin\`, \`gem\`, \`heart\`, \`star\`, \`crate\`, \`spikes\`, \`platform\` (top at y = 0), \`house\`, \`car\`, \`ship\`, \`cloud\`, \`flag\`, primitives \`box sphere cylinder cone plane\` (with \`{ size | radius, color }\`), \`textSprite(text)\`. \`palette\` holds named colors and \`mat(color, opts)\` gives cached flat-shaded materials. Files: \`await loadModel(url)\` returns \`{ scene, animations }\` (a fresh copy every call), \`fitModel(obj, size)\`, \`texture(url, { repeat, pixelated })\`.
- **world** — \`lights(game, "day" | "sunset" | "night" | "studio" | "space", { follow, fog })\` sets hemisphere light, a shadow-casting sun and a gradient sky; pass \`follow: player\` in big levels so shadows follow. \`sky(game, top, bottom)\`, \`starfield(game)\`, \`ground(game, { size, color, grid })\`, \`scatter(game, makeFn, { count, radius, avoid })\`, \`grid(game, rows, legend, { cell })\` builds a level from an ASCII map.
- **post** — \`postProcessing(game, { bloom: { strength, threshold }, pixelSize })\` adds glow (for emissive or \`toneMapped: false\` materials) or a retro pixel look.
- **utils** — \`rand randInt pickRandom chance shuffle seeded clamp lerp remap damp dampAngle moveTowards\`, \`new StateMachine({ idle: { enter, update, exit } }, "idle")\` for game flow and enemy AI, \`new Pool(create, reset)\`, \`storage.get/set\` (never throws), \`submitHighScore(score)\`, \`formatTime(s)\`, \`Emitter\`.

## three.js rules

The engine pins three.js r186. Use APIs that exist there:

- Import addons from \`three/addons/...\` (never \`three/examples/jsm/...\`), and only import \`three\` through the import map; there is no global \`THREE\` script.
- \`THREE.Clock\` is deprecated: use \`game.time\` and the \`dt\` the hooks pass. Never start your own \`requestAnimationFrame\` loop; use the game hooks.
- Point and spot light intensities are in candela: values in the tens to hundreds, not 1. \`PCFSoftShadowMap\` is deprecated; the engine already sets shadows up.
- Colored textures need \`texture.colorSpace = THREE.SRGBColorSpace\` (\`texture()\` does it).
- \`Object3D.dispose()\` frees nothing of its children, geometry or materials: use \`game.destroy(obj)\` for objects nothing else shares.
- Clone skinned models with \`SkeletonUtils.clone\` (\`loadModel\` already returns a fresh copy).

## Making it feel good

- Use \`dt\` for all motion and \`damp(a, b, lambda, dt)\` instead of \`lerp(a, b, 0.1)\`, so speed doesn't depend on frame rate.
- Pair every event with feedback: a sound, a particle burst, a squash or flash, a camera shake, a HUD bump. Big hits get \`cam.shake(0.5)\` too.
- Build scenes from \`models\` and \`palette\` with a coherent color scheme; give the player a distinct, saturated color against a calmer world. Use \`lights\` with shadows on, and fog in large outdoor scenes.
- Reuse geometry and materials (\`mat()\` caches them) and use \`Pool\` for things spawned often. Keep a few hundred meshes at most; use \`THREE.InstancedMesh\` for many copies of one thing.
- Save the best score with \`submitHighScore\` and show it on the game-over screen.`
