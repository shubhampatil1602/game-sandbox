import { idempotencyKeys, logger } from "@trigger.dev/sdk"
import { chat, upsertIncomingMessage } from "@trigger.dev/sdk/ai"
import {
  APICallError,
  createIdGenerator,
  isToolUIPart,
  RetryError,
  type ToolUIPart,
  type UIMessage,
} from "ai"
import { eq } from "drizzle-orm"

import { db } from "@/db/client"
import { games } from "@/db/schema"
import { hasCredits, OutOfCreditsError } from "@/lib/billing/credits"
import { chargeStep } from "@/lib/billing/ledger"
import { stepCost } from "@/lib/billing/pricing"
import { getAgentSettings } from "@/lib/games/agent"
import { gameInstructions } from "@/lib/games/instructions"
import { createGameTools, GameToolError } from "@/lib/games/tools"
import {
  defaultGameModel,
  isGameModelId,
  type GameModelId,
} from "@/lib/model-catalog"
import { createGameSandboxTask } from "@/trigger/sandbox"

// Shown in the chat, so keep provider details out of it.
function toErrorText(error: unknown) {
  // Written for the model and the user, with no internals in it.
  if (error instanceof GameToolError || error instanceof OutOfCreditsError) {
    return error.message
  }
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

// Tool states only the client moves a call into: an answer to ask_player
// (addToolOutput), or an approval.
const CLIENT_RESOLVED_STATES = new Set([
  "output-available",
  "output-error",
  "approval-responded",
  "output-denied",
])

// An answer to a question comes in as the reply's assistant message, holding
// only the answered calls. upsertIncomingMessage leaves it out on purpose: the
// runtime merges it into the thread itself, but only in memory, and only
// stores it when the reply ends. Merged here instead, so the answer is stored
// as soon as it arrives. Only open calls already in the thread change, and
// only in their state and result, as the runtime merges them. Returns whether
// anything changed.
function applyToolResolutions(stored: UIMessage[], incoming: UIMessage[]) {
  let changed = false
  for (const message of incoming) {
    if (message.role !== "assistant") continue
    for (const answer of message.parts) {
      if (!isToolUIPart(answer) || !CLIENT_RESOLVED_STATES.has(answer.state)) {
        continue
      }
      for (const storedMessage of stored) {
        if (storedMessage.role !== "assistant") continue
        const index = storedMessage.parts.findIndex(
          (part) => isToolUIPart(part) && part.toolCallId === answer.toolCallId
        )
        if (index === -1) continue
        const call = storedMessage.parts[index] as ToolUIPart
        // A call that already has a result keeps it.
        if (
          call.state === "output-available" ||
          call.state === "output-error" ||
          call.state === "output-denied" ||
          call.state === answer.state
        ) {
          break
        }
        const resolution = answer as Partial<ToolUIPart> & {
          output?: unknown
          errorText?: string
          approval?: unknown
        }
        storedMessage.parts[index] = {
          ...call,
          state: answer.state,
          ...(answer.state === "output-available"
            ? { output: resolution.output }
            : {}),
          ...(answer.state === "output-error"
            ? { errorText: resolution.errorText }
            : {}),
          ...(resolution.approval !== undefined
            ? { approval: resolution.approval }
            : {}),
        } as ToolUIPart
        changed = true
        break
      }
    }
  }
  return changed
}

// The model picked in the composer, sent by the transport with every turn.
function parseClientData(value: unknown): { model: GameModelId } {
  const model =
    (value as { model?: unknown } | undefined)?.model ?? defaultGameModel
  if (typeof model !== "string" || !isGameModelId(model)) {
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

    // Stored before the model runs, so the user's message, or their answer to
    // a question, is kept even if the reply fails or is stopped, and a reload
    // while the reply streams shows it.
    const added = upsertIncomingMessage(stored, { trigger, incomingMessages })
    const answered = applyToolResolutions(stored, incomingMessages)
    if (added || answered) {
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
    // A reply that continues after an answer shares its id with the message
    // that asked, so only a message that is itself empty is dropped.
    const messages =
      responseMessage && responseMessage.parts.length === 0
        ? uiMessages.filter(
            (message) =>
              message.id !== responseMessage.id || message.parts.length > 0
          )
        : uiMessages
    await db
      .update(games)
      .set({ messages, lastEventId })
      .where(eq(games.id, chatId))
  },

  run: async ({ chatId, messages, clientData, tools, signal, streamText }) => {
    const model = clientData?.model ?? defaultGameModel
    const [game] = await db
      .select({ orgId: games.orgId })
      .from(games)
      .where(eq(games.id, chatId))
      .limit(1)
    if (!game) throw new Error("Game not found")

    // Every turn waits for credit, including the first after the session
    // check. The worker has no auth(), so the org comes from the game row.
    // Thrown here, the turn ends with this message in the chat and the
    // agent waits for the next one. Nothing is checked between steps: a
    // reply that has started finishes, even below zero.
    if (!(await hasCredits(game.orgId))) throw new OutOfCreditsError()

    // A new game's thread holds only the user's prompt. Its first step must
    // ask the player a question: models otherwise skip straight to building,
    // even when the prompt leaves areas open.
    const isNewGame = !messages.some((message) => message.role === "assistant")

    return streamText({
      ...getAgentSettings(model),
      messages,
      tools,
      prepareStep: ({ stepNumber }) =>
        isNewGame && stepNumber === 0
          ? { toolChoice: { type: "tool", toolName: "ask_player" } }
          : {},
      // Stop calling the provider when the user stops the reply.
      abortSignal: signal,
      // Charge the org for each model call as it ends. The SDK awaits this
      // before the next step starts, so the balance is current between steps.
      // A stopped or failed step never ends, so it isn't charged.
      onStepEnd: async ({ usage, response }) => {
        const cost = stepCost(model, usage)
        if (cost === null) {
          logger.warn("No price for model; step not charged", { model })
          return
        }
        try {
          await chargeStep(game.orgId, response.id, cost)
        } catch (error) {
          // The SDK swallows errors from this hook, so log them here.
          logger.error("Failed to charge step", {
            orgId: game.orgId,
            responseId: response.id,
            cost,
            error,
          })
        }
      },
    })
  },
})
