import { auth } from "@clerk/nextjs/server"
import {
  APICallError,
  convertToModelMessages,
  createUIMessageStreamResponse,
  RetryError,
  streamText,
  toUIMessageStream,
  type UIMessage,
} from "ai"

import { defaultModel, isModelId } from "@/lib/models"
import { getModel, isModelAvailable } from "@/lib/models.server"

// Shown in the chat, so keep provider details out of it.
function toErrorText(error: unknown) {
  if (RetryError.isInstance(error)) error = error.lastError
  if (APICallError.isInstance(error)) {
    if (error.statusCode === 429) {
      return "This model's quota is used up. Try another model."
    }
    if (error.statusCode === 503) {
      return "This model is busy right now. Try another model."
    }
  }
  return "Something went wrong. Please try again."
}

export async function POST(req: Request) {
  const { userId } = await auth()
  if (!userId) return new Response("Unauthorized", { status: 401 })

  const {
    messages,
    model = defaultModel,
  }: { messages: UIMessage[]; model?: string } = await req.json()

  if (!isModelId(model)) {
    return new Response(`Unknown model: ${model}`, { status: 400 })
  }
  if (!isModelAvailable(model)) {
    return new Response(`No API key configured for ${model}`, { status: 400 })
  }

  const result = streamText({
    model: getModel(model),
    messages: await convertToModelMessages(messages),
    // Stop calling the provider when the client stops the request.
    abortSignal: req.signal,
  })

  return createUIMessageStreamResponse({
    stream: toUIMessageStream({ stream: result.stream, onError: toErrorText }),
  })
}
