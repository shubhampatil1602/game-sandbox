export const models = [
  { id: "google/gemini-flash-lite-latest", label: "Gemini Flash Lite" },
  { id: "openai/gpt-5.4-mini", label: "GPT-5.4 mini" },
  { id: "openai/gpt-6.2-sol", label: "GPT-6.2 Sol" },
  { id: "anthropic/claude-haiku-5-5", label: "Claude Haiku 5.5" },
  { id: "anthropic/claude-opus-5-5", label: "Claude Opus 5.5" },
] as const

export type ModelId = (typeof models)[number]["id"]

// Flash Lite: covered by Gemini's free tier. Gemini Flash (often hangs under
// high demand) and Gemini Pro (no free-tier quota) were removed.
export const defaultModel: ModelId = "google/gemini-flash-lite-latest"

export function isModelId(value: string): value is ModelId {
  return models.some((model) => model.id === value)
}
