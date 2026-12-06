import { idempotencyKeys } from "@trigger.dev/sdk"
import { chat, upsertIncomingMessage } from "@trigger.dev/sdk/ai"
import { APICallError, createIdGenerator, isStepCount, RetryError } from "ai"
import { eq } from "drizzle-orm"

import { db } from "@/db/client"
import { games } from "@/db/schema"
import { gameInstructions } from "@/lib/games/instructions"
import { createGameTools, GameToolError } from "@/lib/games/tools"
import { defaultModel, isModelId, type ModelId } from "@/lib/models"
import { getModel, isModelAvailable } from "@/lib/models.server"
import { createGameSandboxTask } from "@/trigger/sandbox"

// Shown in the chat, so keep provider details out of it.
function toErrorText(error: unknown) {
  // Written for the model and the user, with no internals in it.
  if (error instanceof GameToolError) return error.message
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

// The model picked in the composer, sent by the transport with every turn.
function parseClientData(value: unknown): { model: ModelId } {
  const model =
    (value as { model?: unknown } | undefined)?.model ?? defaultModel
  if (typeof model !== "string" || !isModelId(model)) {
    throw new Error(`Unknown model: ${String(model)}`)
  }
  return { model }
}

// Each game is one chat: the chat id is the game id. Only the two server
// actions in lib/games/chat-actions.ts hand out access to a chat, and both
// check the game belongs to the caller's org, so the id can be trusted here.
export const gameChat = chat.agent({
  id: "game-chat",
  // Read by the run's streamText, so every turn gets it.
  system: gameInstructions.join("\n\n"),
  clientDataSchema: parseClientData,
  // The game's file tools, bound to its sandbox. Declared here so the run
  // gets them back and history conversion sees them on later turns.
  tools: ({ chatId }) => createGameTools(chatId),
  uiMessageStreamOptions: {
    onError: toErrorText,
    // Server-side ids stay stable once the reply is stored.
    generateMessageId: createIdGenerator({ prefix: "msg", size: 16 }),
  },

  // Fires once per chat, on its first message, so each game gets one sandbox.
  // Only the trigger is awaited: the sandbox is created in its own run while
  // the model replies. The global key keeps it to one run per game.
  onChatStart: async ({ chatId }) => {
    await createGameSandboxTask.trigger(
      { gameId: chatId },
      {
        idempotencyKey: await idempotencyKeys.create(`game-sandbox-${chatId}`, {
          scope: "global",
        }),
      }
    )
  },

  // The game row is the source of truth for the thread: createGame stores the
  // first prompt there before any chat exists. The client sends only its new
  // message; a regenerate sends none and replies to the stored thread instead.
  hydrateMessages: async ({ chatId, trigger, incomingMessages }) => {
    const [game] = await db
      .select({ messages: games.messages })
      .from(games)
      .where(eq(games.id, chatId))
      .limit(1)
    if (!game) throw new Error("Game not found")
    const stored = game.messages

    if (trigger === "regenerate-message") {
      // Drop the reply being replaced, if any, and answer the user's message.
      if (stored.at(-1)?.role === "assistant") stored.pop()
      if (stored.at(-1)?.role !== "user") throw new Error("Nothing to reply to")
      return stored
    }

    // Stored before the model runs, so the user's message is kept even if the
    // reply fails or is stopped.
    if (upsertIncomingMessage(stored, { trigger, incomingMessages })) {
      await db
        .update(games)
        .set({ messages: stored })
        .where(eq(games.id, chatId))
    }
    return stored
  },

  // Runs on success, error and stop. A reply with nothing in it is dropped
  // rather than stored empty. One update writes the thread and the resume
  // cursor together, so a reload can't see one without the other.
  onTurnComplete: async ({
    chatId,
    uiMessages,
    responseMessage,
    lastEventId,
  }) => {
    const messages =
      responseMessage && responseMessage.parts.length === 0
        ? uiMessages.filter((message) => message.id !== responseMessage.id)
        : uiMessages
    await db
      .update(games)
      .set({ messages, lastEventId })
      .where(eq(games.id, chatId))
  },

  run: async ({ messages, clientData, tools, signal, streamText }) => {
    const model = clientData?.model ?? defaultModel
    // Provider keys live in the Trigger.dev environment, not the Next server.
    if (!isModelAvailable(model)) {
      throw new Error(`No API key configured for ${model}`)
    }

    return streamText({
      model: getModel(model),
      messages,
      tools,
      // Room to list, read and write several files in one turn; the default
      // stops after the first tool call.
      stopWhen: isStepCount(40),
      // Stop calling the provider when the user stops the reply.
      abortSignal: signal,
      // OpenAI reasoning models think silently before any text; summaries
      // stream that thinking as reasoning parts, so the client can see the
      // model is working. Other providers ignore the `openai` options.
      providerOptions: { openai: { reasoningSummary: "auto" } },
    })
  },
})
