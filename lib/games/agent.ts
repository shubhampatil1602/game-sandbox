import type { OpenAIResponsesProviderOptions } from "@ai-sdk/openai"
import { isStepCount } from "ai"

import type { GameModelId } from "@/lib/model-catalog"
import { getModel, isModelAvailable, parseModelId } from "@/lib/models"

// The streamText settings for a game agent turn on the given model. The run
// adds what belongs to it: messages, tools and the abort signal.
export function getAgentSettings(id: GameModelId) {
  // Provider keys live in the Trigger.dev environment, not the Next server.
  if (!isModelAvailable(id)) {
    throw new Error(`No API key configured for ${id}`)
  }

  return {
    model: getModel(id),
    // Room to list, read and write several files in one turn; the default
    // stops after the first tool call.
    stopWhen: isStepCount(40),
    // OpenAI reasoning models think silently before any text; summaries
    // stream that thinking as reasoning parts, so the client can see the
    // model is working.
    ...(parseModelId(id).provider === "openai" && {
      providerOptions: {
        openai: {
          reasoningSummary: "auto",
        } satisfies OpenAIResponsesProviderOptions,
      },
    }),
  }
}
