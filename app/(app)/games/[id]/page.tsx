import { auth } from "@clerk/nextjs/server"
import { notFound } from "next/navigation"

import { GameChat } from "@/components/game-chat"
import { mintChatAccessToken } from "@/lib/games/chat-actions"
import { getGame } from "@/lib/games/queries"
import { isGameModelId } from "@/lib/model-catalog"
import { getAvailableModelIds } from "@/lib/models"

export default async function Page(props: PageProps<"/games/[id]">) {
  await auth.protect({ unauthenticatedUrl: "/sign-in" })

  const { id } = await props.params
  // Set by createGame: the model picked on the home page.
  const { model } = await props.searchParams
  const game = await getGame(id)
  if (!game) notFound()

  // Once the game's chat session exists, the transport reconnects to it from
  // the stored cursor, picking up a reply that is still streaming.
  const initialSession = game.chatSessionStarted
    ? {
        publicAccessToken: await mintChatAccessToken(game.id),
        lastEventId: game.lastEventId ?? undefined,
      }
    : undefined

  return (
    <GameChat
      key={game.id}
      gameId={game.id}
      hasSandbox={game.sandboxId !== null}
      initialMessages={game.messages}
      initialSession={initialSession}
      availableModels={getAvailableModelIds()}
      initialModel={
        typeof model === "string" && isGameModelId(model) ? model : undefined
      }
    />
  )
}
