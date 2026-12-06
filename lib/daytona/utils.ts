import { eq } from "drizzle-orm"

import { db } from "@/db/client"
import { games } from "@/db/schema"
import { daytona } from "@/lib/daytona/client"

export const GAME_INDEX_PATH = "/home/daytona/game/index.html"

// Gives a game its own sandbox, seeded with a placeholder page, and stores the
// sandbox id on the game. A sandbox that fails to start or seed is deleted so
// it doesn't linger unreferenced.
export async function createGameSandbox(gameId: string) {
  const sandbox = await daytona.v2.create({ name: `game-${gameId}` })
  try {
    // create() returns without throwing when the sandbox hasn't started yet.
    if (sandbox.state !== "started") {
      await sandbox.wait({ until: "started", timeoutSeconds: 60 })
    }
    await sandbox.fs.writeText(GAME_INDEX_PATH, "New game")
    await db
      .update(games)
      .set({ sandboxId: sandbox.id })
      .where(eq(games.id, gameId))
  } catch (error) {
    await daytona.v2.delete(sandbox).catch(() => {})
    throw error
  }
  return sandbox
}
