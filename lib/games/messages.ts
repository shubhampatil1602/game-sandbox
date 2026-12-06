import "server-only"

import { auth } from "@clerk/nextjs/server"
import { and, eq } from "drizzle-orm"
import type { UIMessage } from "ai"

import { db } from "@/db"
import { games } from "@/db/schema"

// Replaces the game's whole chat thread.
export async function saveGameMessages(id: string, messages: UIMessage[]) {
  const { orgId } = await auth()
  if (!orgId) return

  await db
    .update(games)
    .set({ messages })
    .where(and(eq(games.id, id), eq(games.orgId, orgId)))
}
