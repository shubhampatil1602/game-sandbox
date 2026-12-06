"use client"

import { useEffect, useState } from "react"

import { Spinner } from "@/components/ui/spinner"

type PreviewState =
  | { status: "loading" }
  | { status: "ready"; url: string }
  | { status: "error"; message: string }

// Shown only once the game has a sandbox: GameChat waits for it.
export function ChatPreview({ gameId }: { gameId: string }) {
  const [state, setState] = useState<PreviewState>({ status: "loading" })

  useEffect(() => {
    // The game page keys GameChat by game id, so a new game remounts this
    // component and starts from "loading" again.
    const controller = new AbortController()

    fetch(`/api/games/${gameId}/preview`, { signal: controller.signal })
      .then(async (response) => {
        const body = (await response.json()) as { url?: string; error?: string }
        if (!response.ok || !body.url) {
          throw new Error(body.error ?? "Could not load the preview")
        }
        setState({ status: "ready", url: body.url })
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return
        setState({
          status: "error",
          message:
            error instanceof Error
              ? error.message
              : "Could not load the preview",
        })
      })

    return () => controller.abort()
  }, [gameId])

  if (state.status === "ready") {
    return (
      <iframe
        src={state.url}
        title="Game preview"
        className="size-full border-0 bg-background"
        allow="autoplay; fullscreen; gamepad"
      />
    )
  }

  return (
    <div className="flex size-full flex-col items-center justify-center gap-2 text-sm text-muted-foreground">
      {state.status === "loading" ? (
        <>
          <Spinner />
          Starting the game…
        </>
      ) : (
        state.message
      )}
    </div>
  )
}
