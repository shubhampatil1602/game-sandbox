"use server"

import { auth } from "@clerk/nextjs/server"
import { generateText } from "ai"
import { refresh } from "next/cache"

import { db } from "@/db"
import { games } from "@/db/schema"
import type { ModelId } from "@/lib/models"
import { getModel, isModelAvailable } from "@/lib/models.server"

const MAX_TITLE_LENGTH = 80

// Fast and cheap (covered by Gemini's free tier): a title doesn't need more.
const TITLE_MODEL: ModelId = "google/gemini-flash-lite-latest"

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

export async function createGame(input: string): Promise<CreateGameState> {
  const { orgId } = await auth.protect()
  if (!orgId) return { error: "Select an organization first." }

  const prompt = input.trim()
  if (!prompt) return { error: "Describe the game you want to build." }

  const title = await generateTitle(prompt)

  await db.insert(games).values({ orgId, title })

  // Re-render the (app) layout so the sidebar picks up the new game.
  refresh()
  return {}
}
