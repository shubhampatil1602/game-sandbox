"use client"

import { useCallback, useEffect, useState } from "react"

import { useBalance } from "@/components/balance-provider"
import { ChatPreview } from "@/components/chat-preview"
import { ChatThread } from "@/components/chat-thread"
import {
  ResizableHandle,
  ResizablePanel,
  ResizablePanelGroup,
} from "@/components/ui/resizable"

// The sandbox is created in the background once the chat starts, and its
// start can take up to a minute, so keep asking for a while before giving up.
const POLL_INTERVAL_MS = 2_000
const POLL_TIMEOUT_MS = 120_000

// Whether the game has a sandbox, asking the server until it does.
function useHasSandbox(gameId: string, initialHasSandbox: boolean) {
  const [hasSandbox, setHasSandbox] = useState(initialHasSandbox)

  useEffect(() => {
    if (hasSandbox) return
    const controller = new AbortController()
    const deadline = Date.now() + POLL_TIMEOUT_MS
    let timer: ReturnType<typeof setTimeout> | undefined

    async function check() {
      try {
        const response = await fetch(`/api/games/${gameId}/sandbox`, {
          signal: controller.signal,
        })
        const body = (await response.json()) as { ready?: boolean }
        if (body.ready) return setHasSandbox(true)
        // A missing game won't gain a sandbox, so stop asking.
        if (!response.ok) return
      } catch {
        if (controller.signal.aborted) return
      }
      if (Date.now() < deadline) timer = setTimeout(check, POLL_INTERVAL_MS)
    }
    void check()

    return () => {
      controller.abort()
      clearTimeout(timer)
    }
  }, [gameId, hasSandbox])

  return hasSandbox
}

type GameChatProps = Omit<
  React.ComponentProps<typeof ChatThread>,
  "onTurnFinish" | "onStepStart"
> & {
  hasSandbox: boolean
}

export function GameChat({ hasSandbox, ...props }: GameChatProps) {
  const showPreview = useHasSandbox(props.gameId, hasSandbox)
  // Bumped after every turn so the preview reloads with the agent's changes.
  const [revision, setRevision] = useState(0)
  const reloadPreview = useCallback(() => setRevision((r) => r + 1), [])
  // Each step of a reply is charged as it ends, so the sidebar balance drops
  // as the game builds.
  const { refreshBalance } = useBalance()
  const finishTurn = useCallback(() => {
    reloadPreview()
    refreshBalance()
  }, [reloadPreview, refreshBalance])

  // One group either way: the preview panel is added beside the chat, so the
  // chat stays mounted and a reply that is streaming when it appears goes on.
  return (
    <ResizablePanelGroup orientation="horizontal" className="h-full">
      <ResizablePanel id="chat" defaultSize="50" minSize="30">
        <ChatThread
          {...props}
          onTurnFinish={finishTurn}
          onStepStart={refreshBalance}
        />
      </ResizablePanel>
      {showPreview && (
        <>
          <ResizableHandle id="preview-handle" withHandle />
          <ResizablePanel id="preview" defaultSize="50" minSize="30">
            <ChatPreview gameId={props.gameId} revision={revision} />
          </ResizablePanel>
        </>
      )}
    </ResizablePanelGroup>
  )
}
