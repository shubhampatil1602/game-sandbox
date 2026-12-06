import { auth } from "@clerk/nextjs/server"
import { notFound } from "next/navigation"

import { ChatThread } from "@/components/chat-thread"
import { getGame } from "@/lib/games/queries"
import { isModelId } from "@/lib/models"
import { getAvailableModelIds } from "@/lib/models.server"

export default async function Page(props: PageProps<"/games/[id]">) {
  await auth.protect({ unauthenticatedUrl: "/sign-in" })

  const { id } = await props.params
  // Set by createGame: the model picked on the home page.
  const { model } = await props.searchParams
  const game = await getGame(id)
  if (!game) notFound()

  return (
    <ChatThread
      key={game.id}
      gameId={game.id}
      initialMessages={game.messages}
      availableModels={getAvailableModelIds()}
      initialModel={
        typeof model === "string" && isModelId(model) ? model : undefined
      }
    />
  )
}
