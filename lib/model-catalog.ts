// The models a game can be built with. Safe for the client: no providers or
// keys here, only what the composer shows. lib/models.ts holds the providers.
export const gameModels = [
  {
    id: "google/gemini-flash-lite-latest",
    name: "Gemini Flash Lite",
    tagline: "Fast and free",
  },
  {
    id: "openai/gpt-5.4-mini",
    name: "GPT-5.4 mini",
    tagline: "Quick and capable",
  },
  {
    id: "openai/gpt-6.2-sol",
    name: "GPT-6.2 Sol",
    tagline: "Thinks before it builds",
  },
  {
    id: "anthropic/claude-haiku-5-5",
    name: "Claude Haiku 5.5",
    tagline: "Fast, strong with code",
  },
  {
    id: "anthropic/claude-opus-5-5",
    name: "Claude Opus 5.5",
    tagline: "Most capable, slower",
  },
] as const

export type GameModelId = (typeof gameModels)[number]["id"]

// Flash Lite: covered by Gemini's free tier. Gemini Flash (often hangs under
// high demand) and Gemini Pro (no free-tier quota) were removed.
export const defaultGameModel: GameModelId = "google/gemini-flash-lite-latest"

export function isGameModelId(value: string): value is GameModelId {
  return gameModels.some((model) => model.id === value)
}
