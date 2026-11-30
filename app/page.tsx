import { OrganizationSwitcher, UserButton } from "@clerk/nextjs"
import Image from "next/image"

import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty"
import { auth } from "@clerk/nextjs/server"

export default async function Page() {
  await auth.protect({ unauthenticatedUrl: "/sign-in" })
  return (
    <main className="flex min-h-svh flex-col items-center pb-8">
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
      </Empty>
      <UserButton />
      <OrganizationSwitcher />
    </main>
  )
}
