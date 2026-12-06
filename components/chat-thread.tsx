"use client"

import { useCallback, useEffect, useState } from "react"
import Image from "next/image"
import { useChat } from "@ai-sdk/react"
import type { ChatSessionPersistedState } from "@trigger.dev/sdk/chat"
import { useTriggerChatTransport } from "@trigger.dev/sdk/chat/react"
import { APICallError, isToolUIPart, type UIMessage } from "ai"
import { Streamdown } from "streamdown"

import { ChatComposer } from "@/components/chat-composer"
import { Bubble, BubbleContent } from "@/components/ui/bubble"
import { Message, MessageAvatar, MessageContent } from "@/components/ui/message"
import {
  MessageScroller,
  MessageScrollerButton,
  MessageScrollerContent,
  MessageScrollerItem,
  MessageScrollerProvider,
  MessageScrollerViewport,
} from "@/components/ui/message-scroller"
import { Spinner } from "@/components/ui/spinner"
import { mintChatAccessToken, startChatSession } from "@/lib/games/chat-actions"
import { defaultModel, type ModelId } from "@/lib/models"
import type { gameChat } from "@/trigger/chat"

// How long to wait for any sign of a reply before giving up. Once text or
// reasoning is streaming there is no limit, so long replies and reasoning
// models that think for a while still finish.
const FIRST_OUTPUT_TIMEOUT_MS = 30_000

function hasText(message: UIMessage) {
  return message.parts.some((part) => part.type === "text" && part.text)
}

// Reasoning parts arrive while a reasoning model thinks, and tool parts while
// it works on the game's files, both before any text.
function hasOutput(message: UIMessage) {
  return (
    hasText(message) ||
    message.parts.some((p) => p.type === "reasoning" || isToolUIPart(p))
  )
}

const GENERIC_ERROR = "Something went wrong. Please try again."

// Stream errors carry the route's own readable text. A 5xx response body may be
// an HTML error page, so fall back to a generic message for those.
function errorText(error: Error) {
  if (APICallError.isInstance(error) && (error.statusCode ?? 500) >= 500) {
    return GENERIC_ERROR
  }
  return error.message || GENERIC_ERROR
}

function MessageText({ message }: { message: UIMessage }) {
  return message.parts.map((part, index) =>
    part.type === "text" ? <span key={index}>{part.text}</span> : null
  )
}

// Replies are markdown. Streamdown also copes with markdown cut off mid-stream.
function AssistantText({
  message,
  isStreaming,
}: {
  message: UIMessage
  isStreaming: boolean
}) {
  return message.parts.map((part, index) =>
    part.type === "text" ? (
      <Streamdown key={index} isAnimating={isStreaming}>
        {part.text}
      </Streamdown>
    ) : null
  )
}

function AssistantMessage({ children }: { children: React.ReactNode }) {
  return (
    <Message>
      <MessageAvatar className="size-8 self-start rounded-lg bg-transparent">
        <Image src="/logo.svg" alt="" width={32} height={32} />
      </MessageAvatar>
      <MessageContent>
        <Bubble variant="ghost">
          <BubbleContent>{children}</BubbleContent>
        </Bubble>
      </MessageContent>
    </Message>
  )
}

export function ChatThread({
  gameId,
  initialMessages,
  initialSession,
  availableModels,
  initialModel,
}: {
  gameId: string
  initialMessages: UIMessage[]
  initialSession?: ChatSessionPersistedState
  availableModels: readonly ModelId[]
  initialModel?: ModelId
}) {
  const [value, setValue] = useState("")
  const [model, setModel] = useState<ModelId>(
    initialModel && availableModels.includes(initialModel)
      ? initialModel
      : availableModels.includes(defaultModel)
        ? defaultModel
        : (availableModels[0] ?? defaultModel)
  )
  const [timeoutError, setTimeoutError] = useState<string>()
  // The agent keeps the thread, so the transport sends only the new message.
  // The picked model goes with every turn as client data.
  const transport = useTriggerChatTransport<typeof gameChat>({
    task: "game-chat",
    accessToken: ({ chatId }) => mintChatAccessToken(chatId),
    startSession: ({ chatId, clientData }) =>
      startChatSession({ chatId, clientData }),
    clientData: { model },
    sessions: initialSession ? { [gameId]: initialSession } : undefined,
  })
  const { messages, sendMessage, regenerate, status, error, stop } = useChat({
    id: gameId,
    messages: initialMessages,
    transport,
    // Reconnect to a reply that was still streaming when the page loaded.
    resume: initialSession !== undefined,
  })

  // A new game opens with the user's prompt and no reply yet, so ask for one.
  // Deferred so Strict Mode's mount-unmount-mount in development sends it once:
  // the first mount's request would be cancelled by useChat stopping the chat
  // on unmount, so the cleanup cancels it before it starts.
  // Once a session exists the first reply is already under way, and `resume`
  // picks it up instead.
  useEffect(() => {
    if (initialMessages.at(-1)?.role !== "user" || initialSession) return
    const timer = setTimeout(() => regenerate())
    return () => clearTimeout(timer)
    // Only on mount: later replies are sent from the composer.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Busy until the assistant's reply has some text in it.
  const lastMessage = messages.at(-1)
  const isBusy = status === "submitted" || status === "streaming"
  const isWaiting =
    isBusy && !(lastMessage?.role === "assistant" && hasText(lastMessage))

  // useChat's stop() doesn't reach the agent after a resume, so stop the reply
  // there too. The agent keeps its run alive for the next message.
  const stopReply = useCallback(() => {
    stop()
    void transport.stopGeneration(gameId)
  }, [stop, transport, gameId])

  // The timeout only covers silence: a model that is thinking is still working,
  // even though the "Thinking…" row stays up until its first words.
  const isSilent =
    isBusy && !(lastMessage?.role === "assistant" && hasOutput(lastMessage))

  useEffect(() => {
    if (!isSilent) return
    const timer = setTimeout(() => {
      stopReply()
      setTimeoutError(
        `The model didn't respond in ${FIRST_OUTPUT_TIMEOUT_MS / 1000} seconds. It may be busy, so try another model.`
      )
    }, FIRST_OUTPUT_TIMEOUT_MS)
    return () => clearTimeout(timer)
  }, [isSilent, stopReply])

  // A reply shares one row with the "Thinking…" placeholder before it, keyed by
  // the user message it answers. Swapping one row for another makes the
  // scroller re-pin to an older user message, collapsing the space under the
  // newest one, so the row must stay mounted when the first words arrive.
  const rows: React.ReactNode[] = []
  let lastUserId: string | undefined
  for (const message of messages) {
    if (message.role === "user") {
      lastUserId = message.id
      rows.push(
        <MessageScrollerItem
          key={message.id}
          messageId={message.id}
          scrollAnchor
        >
          <Message align="end">
            <MessageContent>
              <Bubble variant="secondary" align="end">
                <BubbleContent>
                  <MessageText message={message} />
                </BubbleContent>
              </Bubble>
            </MessageContent>
          </Message>
        </MessageScrollerItem>
      )
    } else if (hasText(message)) {
      rows.push(
        <MessageScrollerItem
          key={lastUserId ? `reply-${lastUserId}` : message.id}
          messageId={message.id}
        >
          <AssistantMessage>
            <AssistantText
              message={message}
              isStreaming={status === "streaming" && message === lastMessage}
            />
          </AssistantMessage>
        </MessageScrollerItem>
      )
    }
    // Replies with no text yet are shown as the thinking row below.
  }
  if (isWaiting) {
    rows.push(
      <MessageScrollerItem
        key={lastUserId ? `reply-${lastUserId}` : "thinking"}
        messageId="thinking"
      >
        <AssistantMessage>
          <span className="flex items-center gap-2 text-muted-foreground">
            <Spinner />
            Thinking…
          </span>
        </AssistantMessage>
      </MessageScrollerItem>
    )
  }

  return (
    <MessageScrollerProvider defaultScrollPosition="end">
      <div className="flex h-svh flex-col">
        <MessageScroller className="flex-1">
          <MessageScrollerViewport>
            <MessageScrollerContent className="mx-auto w-full max-w-2xl px-4 py-8">
              {rows}
            </MessageScrollerContent>
          </MessageScrollerViewport>
          <MessageScrollerButton />
        </MessageScroller>
        <div className="mx-auto w-full max-w-2xl px-4 pb-8">
          <ChatComposer
            value={value}
            onValueChange={setValue}
            onSubmit={(text) => {
              setTimeoutError(undefined)
              sendMessage({ text })
              setValue("")
            }}
            isGenerating={isBusy}
            onStop={stopReply}
            error={timeoutError ?? (error ? errorText(error) : undefined)}
            placeholder="Ask for a change..."
            model={model}
            onModelChange={setModel}
            availableModels={availableModels}
          />
        </div>
      </div>
    </MessageScrollerProvider>
  )
}
