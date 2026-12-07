// What each game model costs us, and what one step of a reply costs an org.
// No "server-only": the Trigger.dev worker imports this to charge each step.
import type { LanguageModelUsage } from "ai"

import type { GameModelId } from "@/lib/model-catalog"

/** Dollars per million tokens, by the kind of token. */
type Rates = {
  /** Input tokens read fresh, without the prompt cache. */
  input: number
  /** Input tokens read from the prompt cache. */
  cachedInput: number
  /** Input tokens written to the prompt cache (5-minute TTL). */
  cacheWrite: number
  /** Output tokens, reasoning included. */
  output: number
}

type ModelPricing = Rates & {
  /** Different rates once a step's prompt is longer than `aboveTokens`. */
  longPrompt?: Rates & { aboveTokens: number }
}

// Anthropic's first-party rates. Cache reads are 0.05x input on Opus 5.5 and
// 0.1x on Haiku 5.5; 5-minute cache writes are 1.25x input.
//
// OpenAI and Google: standard list prices for input and output only. Their
// cached-input discount isn't filled in yet, so cached tokens are charged at
// the full input rate; neither charges extra to write the cache.
//
// `null`: no price yet. Steps on such a model are not charged (see
// `stepCost`) until a price is filled in.
export const modelPricing: Record<GameModelId, ModelPricing | null> = {
  // Gemini 3.5 Flash-Lite. Charged at list price, though we run it on
  // Google's free tier.
  "google/gemini-flash-lite-latest": {
    input: 0.3,
    cachedInput: 0.3,
    cacheWrite: 0.3,
    output: 2.5,
  },
  "openai/gpt-5.4-mini": {
    input: 0.75,
    cachedInput: 0.75,
    cacheWrite: 0.75,
    output: 4.5,
  },
  "openai/gpt-6.2-sol": {
    input: 2,
    cachedInput: 2,
    cacheWrite: 2,
    output: 10,
  },
  "anthropic/claude-haiku-5-5": {
    input: 0.1,
    cachedInput: 0.01,
    cacheWrite: 0.125,
    output: 0.5,
    longPrompt: {
      aboveTokens: 100_000,
      input: 0.5,
      cachedInput: 0.05,
      cacheWrite: 0.625,
      output: 2.5,
    },
  },
  "anthropic/claude-opus-5-5": {
    input: 4,
    cachedInput: 0.2,
    cacheWrite: 5,
    output: 20,
  },
}

// $1 per million tokens is 1,000 billionths of a dollar per token.
const NANOS_PER_TOKEN_PER_DOLLAR_PER_MILLION = 1_000

/**
 * What one step's token usage costs, in billionths of a dollar (positive).
 * Returns null for a model with no price yet.
 */
export function stepCost(model: GameModelId, usage: LanguageModelUsage) {
  const pricing = modelPricing[model]
  if (!pricing) return null

  const cacheRead = usage.inputTokenDetails.cacheReadTokens ?? 0
  const cacheWrite = usage.inputTokenDetails.cacheWriteTokens ?? 0
  const inputTotal = usage.inputTokens ?? 0
  // Providers that don't split input report only the total; what isn't a
  // cache read or write was read fresh.
  const fresh =
    usage.inputTokenDetails.noCacheTokens ??
    Math.max(0, inputTotal - cacheRead - cacheWrite)
  const output = usage.outputTokens ?? 0

  const rates =
    pricing.longPrompt && inputTotal > pricing.longPrompt.aboveTokens
      ? pricing.longPrompt
      : pricing

  const dollarsPerMillion =
    fresh * rates.input +
    cacheRead * rates.cachedInput +
    cacheWrite * rates.cacheWrite +
    output * rates.output

  return Math.round(dollarsPerMillion * NANOS_PER_TOKEN_PER_DOLLAR_PER_MILLION)
}
