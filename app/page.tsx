import Image from "next/image"

import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty"

export default function Page() {
  return (
    <Empty className="min-h-svh">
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
  )
}
