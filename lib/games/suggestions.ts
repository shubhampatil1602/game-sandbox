import {
  CarIcon,
  CrosshairIcon,
  Gamepad2Icon,
  PickaxeIcon,
  PlaneIcon,
  SwordsIcon,
  ZapIcon,
} from "lucide-react"

export const suggestions = [
  {
    label: "Voxel survival",
    icon: PickaxeIcon,
    prompt:
      "Build a first-person voxel survival game. Generate a procedural block world with hills, trees, caves and water. The player can break and place blocks, collect resources into a hotbar inventory, and craft basic tools. Add a day/night cycle where hostile creatures spawn at night, plus health and hunger meters. Controls: WASD to move, mouse to look, left click to mine, right click to place, number keys to switch hotbar slots.",
  },
  {
    label: "Ink samurai duel",
    icon: SwordsIcon,
    prompt:
      "Build a 2D one-on-one samurai duel game in a sumi-e ink painting style: rice-paper background, black brush-stroke characters and red accents. Each fighter has light and heavy slashes, a timed parry, and a dash. Hits spray ink splatter and a clean hit ends the round. Best of three rounds against an AI opponent that reacts to the player's stance. Add a tense standoff intro before each round, with wind and falling leaves.",
  },
  {
    label: "Comic-book firefight",
    icon: ZapIcon,
    prompt:
      "Build a third-person arena shooter styled like a comic book: cel-shaded characters, thick black outlines, halftone dot shading and pop-up onomatopoeia text (BLAM! POW! KRAK!) on shots and hits. The player fights waves of enemies in a city rooftop arena with cover, a pistol, a shotgun and a grenade. Show a score, a wave counter and a health bar framed as comic panels. WASD to move, mouse to aim and shoot, R to reload, Q to throw a grenade.",
  },
  {
    label: "Realistic battlefield",
    icon: PlaneIcon,
    prompt:
      "Build a first-person military shooter on a large, realistic battlefield: open terrain with a ruined village, trenches, trees and dynamic lighting with fog. The player has an assault rifle with recoil, aim-down-sights and limited ammo, and fights AI squads that take cover and flank. Fighter jets fly overhead and artillery strikes hit the map. Include capture points, a minimap, hit markers and a respawn system.",
  },
  {
    label: "Fight-first shooter",
    icon: CrosshairIcon,
    prompt:
      "Build a fast-paced arena FPS that drops the player straight into combat with no menus: one click to start, then instant action. Use tight, responsive movement with sprinting, sliding and double jumping, and a hitscan weapon with satisfying feedback (screen shake, hit markers, kill pops). Enemies rush in endless escalating waves. Show a combo multiplier, a score and a quick restart on death.",
  },
  {
    label: "Jungle expedition drive",
    icon: CarIcon,
    prompt:
      "Build a 3D off-road driving game where the player drives an expedition jeep through a dense jungle. Use physics-based suspension over rough terrain, mud, river crossings and steep hills, with lush vegetation, ruins and wildlife along the way. The goal is to reach a series of checkpoints before the fuel runs out, collecting fuel cans along the route. Include a chase camera, a speedometer, a fuel gauge and a checkpoint timer.",
  },
  {
    label: "Sunny kingdom platformer",
    icon: Gamepad2Icon,
    prompt:
      "Build a bright, cheerful 3D platformer set in a sunny fantasy kingdom with rolling green hills, floating islands, castles and colorful flowers. The player character can run, jump, double jump and ground-pound. Levels include moving platforms, collectible coins and gems, simple patrolling enemies defeated by stomping, and a goal flag at the end. Add a smooth follow camera, a lives counter and a coin counter.",
  },
]
