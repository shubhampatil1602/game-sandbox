import { task } from "@trigger.dev/sdk"
import { eq } from "drizzle-orm"

import { db } from "@/db/client"
import { games } from "@/db/schema"
import { deleteGameSandboxes, getGameSandbox } from "@/lib/daytona/utils"

// Runs apart from the chat so a slow sandbox start never delays a reply.
// A retry, or a second trigger, finds the stored id and creates no second one;
// a tool that needs the sandbox before this finishes creates it instead.
export const createGameSandboxTask = task({
  id: "create-game-sandbox",
  run: async ({ gameId }: { gameId: string }) => {
    const [game] = await db
      .select({ sandboxId: games.sandboxId })
      .from(games)
      .where(eq(games.id, gameId))
      .limit(1)
    if (!game || game.sandboxId) return

    await getGameSandbox(gameId)
  },
})

// Runs after a game is deleted, with retries, so a failed Daytona call doesn't
// leave its sandbox running. The row is already gone, so nothing can attach a
// new sandbox: a createGameSandboxTask still in flight loses the attach race
// and deletes its own.
export const deleteGameSandboxesTask = task({
  id: "delete-game-sandboxes",
  run: async (payload: { gameId: string; sandboxId: string | null }) => {
    await deleteGameSandboxes(payload.gameId, payload.sandboxId)
  },
})
