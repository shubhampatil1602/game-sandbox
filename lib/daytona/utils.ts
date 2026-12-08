import { readdir, readFile } from "node:fs/promises"
import path from "node:path"

import { NotFoundError, type Sandbox, type SandboxState } from "@daytona/sdk/v2"
import { and, eq, isNull } from "drizzle-orm"

import { db } from "@/db/client"
import { games } from "@/db/schema"
import { daytona } from "@/lib/daytona/client"

export const GAME_DIR = "/home/daytona/game"
export const GAME_INDEX_PATH = `${GAME_DIR}/index.html`
export const GAME_SERVER_PORT = 3000
const GAME_SERVER_TAG = "game-server"
// Without a lifetime, Daytona deletes an ephemeral sandbox after 300 seconds,
// taking the game's files with it. A day is the platform's maximum.
const SANDBOX_LIFETIME_SECONDS = 24 * 60 * 60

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
// one is started and waited for. Goes through getGameSandbox, so a sandbox
// that was deleted is replaced rather than failing. Callers mint whatever
// preview link they need from the returned sandbox.
export async function startGameServer(gameId: string) {
  const { sandbox } = await getGameSandbox(gameId)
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

// Files seeded into every new sandbox's GAME_DIR. Read from disk rather than
// imported, so trigger.config.ts (additionalFiles) and next.config.ts
// (outputFileTracingIncludes) ship the folder with deployed code. Both keep it
// at the same path relative to the working directory.
const RUNTIME_DIR = path.join(process.cwd(), "lib/games/runtime")

// Copies every file under RUNTIME_DIR, subfolders included, to the same
// relative path under GAME_DIR in one request.
async function seedRuntimeFiles(sandbox: Sandbox) {
  const entries = await readdir(RUNTIME_DIR, {
    recursive: true,
    withFileTypes: true,
  })
  const files: Record<string, Uint8Array> = {}
  for (const entry of entries) {
    if (!entry.isFile()) continue
    const localPath = path.join(entry.parentPath, entry.name)
    const relativePath = path.relative(RUNTIME_DIR, localPath)
    files[path.posix.join(GAME_DIR, ...relativePath.split(path.sep))] =
      await readFile(localPath)
  }
  if (Object.keys(files).length === 0) {
    throw new Error(`No runtime files found in ${RUNTIME_DIR}`)
  }
  const { errors } = await sandbox.fs.writeMany(files)
  if (errors.length > 0) {
    throw new Error(`Failed to seed runtime files: ${errors.join(", ")}`)
  }
}

// States a sandbox can still reach "started" from. Anything else (deleted,
// being deleted, failed) means the game needs a new one.
const LIVE_STATES: SandboxState[] = [
  "queued",
  "creating",
  "starting",
  "started",
]

// The sandbox, if it still exists and is live.
async function findLiveSandbox(
  sandboxId: string
): Promise<{ sandbox: Sandbox | null }> {
  try {
    const sandbox = await daytona.v2.get(sandboxId)
    return { sandbox: LIVE_STATES.includes(sandbox.state) ? sandbox : null }
  } catch (error) {
    if (error instanceof NotFoundError) return { sandbox: null }
    throw error
  }
}

// Every sandbox createGameSandbox makes for a game carries this name.
function gameSandboxName(gameId: string) {
  return `game-${gameId}`
}

async function deleteSandbox(sandbox: Sandbox | string) {
  try {
    await daytona.v2.delete(sandbox)
  } catch (error) {
    if (!(error instanceof NotFoundError)) throw error
  }
}

// Deletes the game's stored sandbox and any other live one created for it,
// such as one created but not yet attached when the game was deleted. Call it
// only once the game row is gone, or a tool could attach a new one.
export async function deleteGameSandboxes(
  gameId: string,
  sandboxId: string | null
) {
  if (sandboxId) await deleteSandbox(sandboxId)
  const named = await daytona.v2.findByName(gameSandboxName(gameId))
  await Promise.all(named.map(deleteSandbox))
}

// Thrown when another caller attached a sandbox to the game first.
class SandboxRaceLostError extends Error {}

// Gives a game its own sandbox, seeded with lib/games/runtime, and stores the
// sandbox id on the game. The id is only stored if the game still points at
// `replacing` (null for a game with no sandbox yet), so two concurrent callers
// can't both attach one. A sandbox that fails to start, seed or attach is
// deleted so it doesn't linger unreferenced.
async function createGameSandbox(gameId: string, replacing: string | null) {
  const sandbox = await daytona.v2.create({
    name: gameSandboxName(gameId),
    lifecyclePolicy: {
      timeoutSeconds: SANDBOX_LIFETIME_SECONDS,
      onTimeout: "delete",
    },
  })
  try {
    // create() returns without throwing when the sandbox hasn't started yet.
    if (sandbox.state !== "started") {
      await sandbox.wait({ until: "started", timeoutSeconds: 60 })
    }
    await seedRuntimeFiles(sandbox)
    const attached = await db
      .update(games)
      .set({ sandboxId: sandbox.id })
      .where(
        and(
          eq(games.id, gameId),
          replacing === null
            ? isNull(games.sandboxId)
            : eq(games.sandboxId, replacing)
        )
      )
      .returning({ id: games.id })
    if (attached.length === 0) throw new SandboxRaceLostError()
  } catch (error) {
    await daytona.v2.delete(sandbox).catch(() => {})
    throw error
  }
  return { sandbox }
}

// Returns the game's sandbox, started and ready for commands, for tools that
// act on it. A sandbox that is missing, still being created by
// createGameSandboxTask, or gone (ephemeral sandboxes are deleted when their
// lifetime runs out) is replaced with a fresh one. A replacement starts from
// the runtime files: files of the lost sandbox are not recovered.
export async function getGameSandbox(
  gameId: string
): Promise<{ sandbox: Sandbox }> {
  const [game] = await db
    .select({ sandboxId: games.sandboxId })
    .from(games)
    .where(eq(games.id, gameId))
    .limit(1)
  if (!game) throw new Error("Game not found")

  if (game.sandboxId) {
    const { sandbox } = await findLiveSandbox(game.sandboxId)
    if (sandbox) {
      if (sandbox.state !== "started") {
        await sandbox.wait({ until: "started", timeoutSeconds: 60 })
      }
      return { sandbox }
    }
  }

  try {
    return await createGameSandbox(gameId, game.sandboxId)
  } catch (error) {
    // Another caller attached a sandbox first: use theirs.
    if (error instanceof SandboxRaceLostError) return getGameSandbox(gameId)
    throw error
  }
}
