"use client"

import { useEffect, useState } from "react"
import Image from "next/image"
import { useChat } from "@ai-sdk/react"
import { APICallError, type UIMessage } from "ai"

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
import { defaultModel, type ModelId } from "@/lib/models"

// How long to wait for the first words of a reply before giving up.
// Once text is streaming there is no limit, so long replies still finish.
const FIRST_TEXT_TIMEOUT_MS = 30_000

function hasText(message: UIMessage) {
  return message.parts.some((part) => part.type === "text" && part.text)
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
  availableModels,
}: {
  availableModels: readonly ModelId[]
}) {
  const [value, setValue] = useState("")
  const [model, setModel] = useState<ModelId>(
    availableModels.includes(defaultModel)
      ? defaultModel
      : (availableModels[0] ?? defaultModel)
  )
  const [timeoutError, setTimeoutError] = useState<string>()
  const { messages, sendMessage, status, error, stop } = useChat()

  // Busy until the assistant's reply has some text in it.
  const lastMessage = messages.at(-1)
  const isBusy = status === "submitted" || status === "streaming"
  const isWaiting =
    isBusy && !(lastMessage?.role === "assistant" && hasText(lastMessage))

  useEffect(() => {
    if (!isWaiting) return
    const timer = setTimeout(() => {
      stop()
      setTimeoutError(
        `The model didn't respond in ${FIRST_TEXT_TIMEOUT_MS / 1000} seconds. It may be busy, so try another model.`
      )
    }, FIRST_TEXT_TIMEOUT_MS)
    return () => clearTimeout(timer)
  }, [isWaiting, stop])

  return (
    <MessageScrollerProvider defaultScrollPosition="end">
      <div className="flex h-svh flex-col">
        <MessageScroller className="flex-1">
          <MessageScrollerViewport>
            <MessageScrollerContent className="mx-auto w-full max-w-2xl px-4 py-8">
              {messages.map((message) =>
                // Replies with no text yet are shown as the thinking row below.
                message.role === "assistant" && !hasText(message) ? null : (
                  <MessageScrollerItem
                    key={message.id}
                    messageId={message.id}
                    scrollAnchor={message.role === "user"}
                  >
                    {message.role === "assistant" ? (
                      <AssistantMessage>
                        <MessageText message={message} />
                      </AssistantMessage>
                    ) : (
                      <Message align="end">
                        <MessageContent>
                          <Bubble variant="secondary" align="end">
                            <BubbleContent>
                              <MessageText message={message} />
                            </BubbleContent>
                          </Bubble>
                        </MessageContent>
                      </Message>
                    )}
                  </MessageScrollerItem>
                )
              )}
              {isWaiting && (
                <MessageScrollerItem messageId="thinking">
                  <AssistantMessage>
                    <span className="flex items-center gap-2 text-muted-foreground">
                      <Spinner />
                      Thinking…
                    </span>
                  </AssistantMessage>
                </MessageScrollerItem>
              )}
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
              sendMessage({ text }, { body: { model } })
              setValue("")
            }}
            disabled={isBusy}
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
