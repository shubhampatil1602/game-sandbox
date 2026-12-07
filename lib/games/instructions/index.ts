import { engine } from "./engine"
import { runtime } from "./runtime"
import { workflow } from "./workflow"

// Joined into the game chat's system prompt, in this order.
export const gameInstructions = [workflow, runtime, engine]
