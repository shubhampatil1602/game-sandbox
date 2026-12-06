"use server"

import { auth } from "@clerk/nextjs/server"
import { auth as triggerAuth } from "@trigger.dev/sdk"
import { chat, type ChatStartSessionParams } from "@trigger.dev/sdk/ai"
import { eq } from "drizzle-orm"

import { db } from "@/db"
import { games } from "@/db/schema"
import { getGame } from "@/lib/games/queries"
import type { gameChat } from "@/trigger/chat"

const startSession = chat.createStartSessionAction<typeof gameChat>("game-chat")

// The chat id comes from the browser: it must name a game in the caller's org.
async function requireGame(chatId: string) {
  const { userId } = await auth()
  if (!userId) throw new Error("Unauthorized")
  const game = await getGame(chatId)
  if (!game) throw new Error("Game not found")
  return game
}

// Creates the game's chat session and its first run, and returns a
// session-scoped token. Idempotent on the chat id.
export async function startChatSession(
  params: ChatStartSessionParams<typeof gameChat>
) {
  const game = await requireGame(params.chatId)
  const result = await startSession(params)
  if (!game.chatSessionStarted) {
    await db
      .update(games)
      .set({ chatSessionStarted: true })
      .where(eq(games.id, game.id))
  }
  return result
}

// Mints a fresh token for one game's chat. The transport calls this when its
// token expires; the game page calls it to reconnect on load.
export async function mintChatAccessToken(chatId: string) {
  await requireGame(chatId)
  return triggerAuth.createPublicToken({
    scopes: {
      read: { sessions: chatId },
      write: { sessions: chatId },
    },
    expirationTime: "1h",
  })
}
