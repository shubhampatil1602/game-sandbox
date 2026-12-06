import { GAME_SERVER_PORT, startGameServer } from "@/lib/daytona/utils"
import { getGame } from "@/lib/games/queries"

// Signed links carry their token in the URL, so the iframe needs no headers.
const PREVIEW_LINK_TTL_SECONDS = 60 * 60

// Returns a signed preview URL for the game's server, starting it if needed.
// getGame scopes the lookup to the caller's org, so other orgs get a 404.
export async function GET(
  _request: Request,
  ctx: RouteContext<"/api/games/[id]/preview">
) {
  const { id } = await ctx.params
  const game = await getGame(id)
  if (!game?.sandboxId) {
    return Response.json({ error: "Not found" }, { status: 404 })
  }

  try {
    const { sandbox } = await startGameServer(game.sandboxId)
    const link = await sandbox.ports.signedPreviewLink(GAME_SERVER_PORT, {
      expiresInSeconds: PREVIEW_LINK_TTL_SECONDS,
    })
    return Response.json({ url: link.url, expiresAt: link.expiresAt })
  } catch (error) {
    console.error("Failed to start game preview", error)
    return Response.json(
      { error: "Could not start the game preview" },
      { status: 502 }
    )
  }
}
