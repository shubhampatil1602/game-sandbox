"use server"

import { auth } from "@clerk/nextjs/server"
import { tasks } from "@trigger.dev/sdk"
import { generateId, generateText, type UIMessage } from "ai"
import { and, eq } from "drizzle-orm"
import { refresh } from "next/cache"
import { redirect } from "next/navigation"

import { db } from "@/db"
import { games } from "@/db/schema"
import { isGameModelId, type GameModelId } from "@/lib/model-catalog"
import { getModel, isModelAvailable } from "@/lib/models"
import type { deleteGameSandboxesTask } from "@/trigger/sandbox"

const MAX_TITLE_LENGTH = 80

// Fast and cheap (covered by Gemini's free tier): a title doesn't need more.
const TITLE_MODEL: GameModelId = "google/gemini-flash-lite-latest"

export type CreateGameState = { error?: string }

function truncate(text: string) {
  return text.length > MAX_TITLE_LENGTH
    ? `${text.slice(0, MAX_TITLE_LENGTH - 1).trimEnd()}…`
    : text
}

async function generateTitle(prompt: string) {
  if (!isModelAvailable(TITLE_MODEL)) return truncate(prompt)

  try {
    const { text } = await generateText({
      model: getModel(TITLE_MODEL),
      instructions:
        "Write a short, catchy title (2-6 words) for the game the user describes. Reply with the title only: no quotes, no punctuation at the end.",
      prompt,
      maxOutputTokens: 30,
      timeout: 5000,
    })
    const title = text.trim().replace(/^["']|["']$/g, "")
    return title ? truncate(title) : truncate(prompt)
  } catch (error) {
    console.error("Failed to generate game title", error)
    return truncate(prompt)
  }
}

export async function createGame(
  input: string,
  model: GameModelId
): Promise<CreateGameState> {
  const { orgId } = await auth.protect()
  if (!orgId) return { error: "Select an organization first." }

  const prompt = input.trim()
  if (!prompt) return { error: "Describe the game you want to build." }

  if (!isGameModelId(model) || !isModelAvailable(model)) {
    return { error: "Pick another model." }
  }

  const title = await generateTitle(prompt)

  // The prompt is the thread's first message. The game page sees it has no
  // reply yet and asks for one.
  const firstMessage: UIMessage = {
    id: generateId(),
    role: "user",
    parts: [{ type: "text", text: prompt }],
  }

  const [game] = await db
    .insert(games)
    .values({ orgId, title, messages: [firstMessage] })
    .returning({ id: games.id })

  // Re-render the (app) layout so the sidebar picks up the new game.
  refresh()
  // The game page answers the prompt with the model picked here.
  redirect(`/games/${game.id}?model=${encodeURIComponent(model)}`)
}

export type GameActionState = { error?: string }

export async function renameGame(
  id: string,
  input: string
): Promise<GameActionState> {
  const { orgId } = await auth.protect()
  if (!orgId) return { error: "Select an organization first." }

  const title = input.trim()
  if (!title) return { error: "Give the game a name." }
  if (title.length > MAX_TITLE_LENGTH) {
    return { error: `Keep the name under ${MAX_TITLE_LENGTH} characters.` }
  }

  // Scoped to the org, so a game id from another org matches nothing.
  const renamed = await db
    .update(games)
    .set({ title })
    .where(and(eq(games.id, id), eq(games.orgId, orgId)))
    .returning({ id: games.id })
  if (renamed.length === 0) return { error: "This game no longer exists." }

  // Re-render the header and the sidebar with the new name.
  refresh()
  return {}
}

// `redirectHome` is set when the caller is on the game's own page, which
// would otherwise re-render as a 404.
export async function deleteGame(
  id: string,
  { redirectHome }: { redirectHome: boolean }
): Promise<GameActionState> {
  const { orgId } = await auth.protect()
  if (!orgId) return { error: "Select an organization first." }

  // The row goes first: with it gone, no tool or sandbox task can attach a
  // new sandbox to the game, so the cleanup below can't miss one.
  const [deleted] = await db
    .delete(games)
    .where(and(eq(games.id, id), eq(games.orgId, orgId)))
    .returning({ id: games.id, sandboxId: games.sandboxId })
  if (!deleted) return { error: "This game no longer exists." }

  // Deleting a sandbox waits for its teardown, so it runs in a task, which
  // also retries it. Should even the trigger fail, the sandbox's lifecycle
  // policy deletes it within a day.
  try {
    await tasks.trigger<typeof deleteGameSandboxesTask>(
      "delete-game-sandboxes",
      { gameId: deleted.id, sandboxId: deleted.sandboxId }
    )
  } catch (error) {
    console.error("Failed to schedule sandbox cleanup", {
      gameId: deleted.id,
      error,
    })
  }

  // Drop the game from the sidebar.
  refresh()
  if (redirectHome) redirect("/")
  return {}
}
