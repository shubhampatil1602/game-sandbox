import type { Sandbox } from "@daytona/sdk/v2"
import { eq } from "drizzle-orm"

import { db } from "@/db/client"
import { games } from "@/db/schema"
import { daytona } from "@/lib/daytona/client"

export const GAME_DIR = "/home/daytona/game"
export const GAME_INDEX_PATH = `${GAME_DIR}/index.html`
export const GAME_SERVER_PORT = 3000
const GAME_SERVER_TAG = "game-server"

// Asks the server from inside the sandbox, so a live process that stopped
// answering counts as down.
async function isGameServerHealthy(sandbox: Sandbox) {
  const { exitCode } = await sandbox.process.run(
    `curl -sf --max-time 2 -o /dev/null http://localhost:${GAME_SERVER_PORT}/`,
    { timeoutSeconds: 5 }
  )
  return exitCode === 0
}

// Serves the game directory (index.html at /) on GAME_SERVER_PORT. A server
// that already answers is reused; otherwise any stale one is killed and a new
// one is started and waited for. Callers mint whatever preview link they need
// from the returned sandbox.
export async function startGameServer(sandboxId: string) {
  const sandbox = await daytona.v2.get(sandboxId)
  if (await isGameServerHealthy(sandbox)) return { sandbox }

  await sandbox.process.killAll({ tag: GAME_SERVER_TAG })
  await sandbox.process.start(
    `python3 -m http.server ${GAME_SERVER_PORT} --bind 0.0.0.0`,
    { cwd: GAME_DIR, tag: GAME_SERVER_TAG }
  )
  for (let attempt = 0; attempt < 20; attempt++) {
    if (await isGameServerHealthy(sandbox)) return { sandbox }
    await new Promise((resolve) => setTimeout(resolve, 250))
  }
  throw new Error("Game server did not become healthy")
}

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
