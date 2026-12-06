"use client"

import { ChatPreview } from "@/components/chat-preview"
import { ChatThread } from "@/components/chat-thread"
import {
  ResizableHandle,
  ResizablePanel,
  ResizablePanelGroup,
} from "@/components/ui/resizable"

export function GameChat(props: React.ComponentProps<typeof ChatThread>) {
  return (
    <ResizablePanelGroup orientation="horizontal" className="h-svh">
      <ResizablePanel defaultSize="50" minSize="30">
        <ChatThread {...props} />
      </ResizablePanel>
      <ResizableHandle withHandle />
      <ResizablePanel defaultSize="50" minSize="30">
        <ChatPreview />
      </ResizablePanel>
    </ResizablePanelGroup>
  )
}
