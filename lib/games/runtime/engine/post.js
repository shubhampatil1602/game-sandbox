// Post-processing: bloom (glow on bright/emissive things) and optional
// pixelation, via EffectComposer. Replaces game.render.
//
//   const post = postProcessing(game, { bloom: { strength: 0.8, threshold: 0.85 } })
//   post.bloom.strength = 1.5                 // tweak live
//   postProcessing(game, { pixelSize: 4 })    // retro pixel look
//
// Glow comes from colors brighter than the threshold: emissive materials with
// emissiveIntensity > 1, or MeshBasicMaterial({ color, toneMapped: false }).
import * as THREE from "three"
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js"
import { RenderPass } from "three/addons/postprocessing/RenderPass.js"
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js"
import { OutputPass } from "three/addons/postprocessing/OutputPass.js"
import { RenderPixelatedPass } from "three/addons/postprocessing/RenderPixelatedPass.js"

export function postProcessing(game, { bloom = { strength: 0.7, radius: 0.4, threshold: 0.85 }, pixelSize = 0 } = {}) {
  const composer = new EffectComposer(game.renderer)
  const size = new THREE.Vector2(game.width, game.height)
  if (pixelSize > 0) {
    composer.addPass(new RenderPixelatedPass(pixelSize, game.scene, game.camera, { normalEdgeStrength: 0.3, depthEdgeStrength: 0.4 }))
  } else {
    composer.addPass(new RenderPass(game.scene, game.camera))
  }
  let bloomPass = null
  if (bloom) {
    bloomPass = new UnrealBloomPass(size, bloom.strength ?? 0.7, bloom.radius ?? 0.4, bloom.threshold ?? 0.85)
    composer.addPass(bloomPass)
  }
  composer.addPass(new OutputPass()) // tone mapping + sRGB; always last

  const resize = ({ width, height }) => {
    composer.setPixelRatio(game.renderer.getPixelRatio())
    composer.setSize(width, height)
  }
  resize({ width: game.width, height: game.height })
  game.on("resize", resize)
  game.render = () => composer.render()
  return { composer, bloom: bloomPass }
}
