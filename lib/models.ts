// Server only: it reads provider keys from the environment. No "server-only"
// import, though: the Trigger.dev worker imports this module (through
// lib/games/agent.ts), and that package throws outside Next's server build.
import { anthropic } from "@ai-sdk/anthropic"
import { google } from "@ai-sdk/google"
import { openai } from "@ai-sdk/openai"

import { gameModels, type GameModelId } from "@/lib/model-catalog"

const providers = {
  google: { create: google, apiKey: "GOOGLE_GENERATIVE_AI_API_KEY" },
  openai: { create: openai, apiKey: "OPENAI_API_KEY" },
  anthropic: { create: anthropic, apiKey: "ANTHROPIC_API_KEY" },
}

type Provider = keyof typeof providers

export function parseModelId(id: GameModelId) {
  const [provider, modelName] = id.split("/") as [Provider, string]
  return { provider, modelName }
}

export function isModelAvailable(id: GameModelId) {
  return Boolean(process.env[providers[parseModelId(id).provider].apiKey])
}

export function getAvailableModelIds() {
  return gameModels.map((model) => model.id).filter(isModelAvailable)
}

export function getModel(id: GameModelId) {
  const { provider, modelName } = parseModelId(id)
  return providers[provider].create(modelName)
}
