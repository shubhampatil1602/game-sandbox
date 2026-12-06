import Image from "next/image"

import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty"
import { NewGameComposer } from "@/components/new-game-composer"
import { getAvailableModelIds } from "@/lib/models.server"
import { auth } from "@clerk/nextjs/server"

export default async function Page() {
  await auth.protect({ unauthenticatedUrl: "/sign-in" })
  return (
    <div className="flex min-h-svh flex-col items-center pb-8">
      <Empty className="flex-1">
        <EmptyHeader>
          <EmptyMedia>
            <Image src="/logo.svg" alt="" width={48} height={48} priority />
          </EmptyMedia>
          <EmptyTitle className="text-2xl">
            What should we build today?
          </EmptyTitle>
          <EmptyDescription>
            Build your own racers, shooters, puzzles and whole worlds using your
            own words. If you can describe it, you can play it.
          </EmptyDescription>
        </EmptyHeader>
        <EmptyContent className="max-w-2xl gap-6">
          <NewGameComposer availableModels={getAvailableModelIds()} />
        </EmptyContent>
      </Empty>
    </div>
  )
}
