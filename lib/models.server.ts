import { anthropic } from "@ai-sdk/anthropic"
import { google } from "@ai-sdk/google"
import { openai } from "@ai-sdk/openai"

import { models, type ModelId } from "@/lib/models"

const providers = {
  google: { create: google, apiKey: "GOOGLE_GENERATIVE_AI_API_KEY" },
  openai: { create: openai, apiKey: "OPENAI_API_KEY" },
  anthropic: { create: anthropic, apiKey: "ANTHROPIC_API_KEY" },
}

type Provider = keyof typeof providers

function parse(id: ModelId) {
  const [provider, modelName] = id.split("/") as [Provider, string]
  return { provider: providers[provider], modelName }
}

export function isModelAvailable(id: ModelId) {
  return Boolean(process.env[parse(id).provider.apiKey])
}

export function getAvailableModelIds() {
  return models.map((model) => model.id).filter(isModelAvailable)
}

export function getModel(id: ModelId) {
  const { provider, modelName } = parse(id)
  return provider.create(modelName)
}
