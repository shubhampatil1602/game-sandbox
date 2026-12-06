import { auth } from "@clerk/nextjs/server"
import {
  APICallError,
  convertToModelMessages,
  createIdGenerator,
  createUIMessageStreamResponse,
  RetryError,
  streamText,
  toUIMessageStream,
  TypeValidationError,
  validateUIMessages,
  type UIMessage,
} from "ai"

import { saveGameMessages } from "@/lib/games/messages"
import { getGame } from "@/lib/games/queries"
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

  // The client sends only its new message; the thread is loaded from the game.
  // A regenerate sends no message and replies to the stored thread instead.
  const {
    id,
    message,
    trigger = "submit-message",
    model = defaultModel,
  }: {
    id: string
    message?: UIMessage
    trigger?: "submit-message" | "regenerate-message"
    model?: string
  } = await req.json()

  if (!isModelId(model)) {
    return new Response(`Unknown model: ${model}`, { status: 400 })
  }
  if (!isModelAvailable(model)) {
    return new Response(`No API key configured for ${model}`, { status: 400 })
  }

  const game = await getGame(id)
  if (!game) return new Response("Game not found", { status: 404 })
  let thread: UIMessage[]
  if (trigger === "regenerate-message") {
    // Drop the reply being replaced, if any, and answer the user's message.
    thread =
      game.messages.at(-1)?.role === "assistant"
        ? game.messages.slice(0, -1)
        : game.messages
    if (thread.at(-1)?.role !== "user") {
      return new Response("Nothing to reply to", { status: 400 })
    }
  } else {
    if (message?.role !== "user") {
      return new Response("Invalid message", { status: 400 })
    }
    thread = [...game.messages, message]
  }

  let messages: UIMessage[]
  try {
    messages = await validateUIMessages({ messages: thread })
  } catch (error) {
    if (TypeValidationError.isInstance(error)) {
      return new Response("Invalid message", { status: 400 })
    }
    throw error
  }

  const result = streamText({
    model: getModel(model),
    messages: await convertToModelMessages(messages),
    // Stop calling the provider when the client stops the request.
    abortSignal: req.signal,
  })

  return createUIMessageStreamResponse({
    stream: toUIMessageStream({
      stream: result.stream,
      onError: toErrorText,
      originalMessages: messages,
      // Server-side ids stay stable once the reply is stored.
      generateMessageId: createIdGenerator({ prefix: "msg", size: 16 }),
      // Runs on success, error and abort, so the user's message is always kept.
      // A reply with nothing in it is dropped rather than stored empty.
      onEnd: ({ messages: thread, responseMessage }) =>
        saveGameMessages(
          game.id,
          responseMessage.parts.length > 0 ? thread : messages
        ),
    }),
  })
}
