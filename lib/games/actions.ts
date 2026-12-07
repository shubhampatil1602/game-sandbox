"use server"

import { auth } from "@clerk/nextjs/server"
import { generateId, generateText, type UIMessage } from "ai"
import { refresh } from "next/cache"
import { redirect } from "next/navigation"

import { db } from "@/db"
import { games } from "@/db/schema"
import { isGameModelId, type GameModelId } from "@/lib/model-catalog"
import { getModel, isModelAvailable } from "@/lib/models"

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
