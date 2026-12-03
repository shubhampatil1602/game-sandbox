"use server"

import { auth } from "@clerk/nextjs/server"
import { refresh } from "next/cache"

import { db } from "@/db"
import { games } from "@/db/schema"

const MAX_TITLE_LENGTH = 80

export type CreateGameState = { error?: string }

export async function createGame(
  _prev: CreateGameState,
  formData: FormData
): Promise<CreateGameState> {
  const { orgId } = await auth.protect()
  if (!orgId) return { error: "Select an organization first." }

  const prompt = String(formData.get("prompt") ?? "").trim()
  if (!prompt) return { error: "Describe the game you want to build." }

  const title =
    prompt.length > MAX_TITLE_LENGTH
      ? `${prompt.slice(0, MAX_TITLE_LENGTH - 1).trimEnd()}…`
      : prompt

  await db.insert(games).values({ orgId, title })

  // Re-render the (app) layout so the sidebar picks up the new game.
  refresh()
  return {}
}
