import { auth } from "@clerk/nextjs/server"

import { ChatThread } from "@/components/chat-thread"
import { getAvailableModelIds } from "@/lib/models.server"

export default async function Page() {
  await auth.protect({ unauthenticatedUrl: "/sign-in" })

  return <ChatThread availableModels={getAvailableModelIds()} />
}
