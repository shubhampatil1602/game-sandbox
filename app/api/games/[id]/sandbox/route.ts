import { getGame } from "@/lib/games/queries"

// Whether the game's sandbox exists yet. It is created in the background once
// the chat starts, so the game page asks until it does.
// getGame scopes the lookup to the caller's org, so other orgs get a 404.
export async function GET(
  _request: Request,
  ctx: RouteContext<"/api/games/[id]/sandbox">
) {
  const { id } = await ctx.params
  const game = await getGame(id)
  if (!game) {
    return Response.json({ error: "Not found" }, { status: 404 })
  }
  return Response.json({ ready: game.sandboxId !== null })
}
