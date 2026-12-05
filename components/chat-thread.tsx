"use client"

import { useState } from "react"
import Image from "next/image"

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

type ChatMessage = {
  id: string
  role: "user" | "assistant"
  content: string
}

const mockMessages: ChatMessage[] = [
  {
    id: "1",
    role: "user",
    content:
      "Build me a top-down space shooter where I pilot a small ship through an asteroid field.",
  },
  {
    id: "2",
    role: "assistant",
    content:
      "Sounds fun! I've set up a canvas with a triangular ship you steer with WASD and fire with Space. Asteroids drift in from the edges and split into smaller pieces when hit. Give it a spin.",
  },
  {
    id: "3",
    role: "user",
    content: "Nice. Can you add a score counter and three lives?",
  },
  {
    id: "4",
    role: "assistant",
    content:
      "Done. The score sits in the top-left corner and goes up by 10 for large asteroids, 20 for medium and 50 for small. You start with three lives, shown as ship icons in the top-right, and get a brief moment of invulnerability after each hit.",
  },
  {
    id: "5",
    role: "user",
    content: "What about power-ups?",
  },
  {
    id: "6",
    role: "assistant",
    content:
      "I've added two: a blue shield that absorbs one hit, and an orange spread shot that fires three bullets at once for ten seconds. They drop at random from destroyed asteroids.",
  },
  {
    id: "7",
    role: "user",
    content: "Make the asteroids speed up as the score gets higher.",
  },
  {
    id: "8",
    role: "assistant",
    content:
      "Asteroid speed now scales with your score, increasing every 500 points and capping out at twice the starting speed so it stays playable.",
  },
]

function sendMessage(value: string) {
  console.log("sendMessage", value)
}

export function ChatThread() {
  const [value, setValue] = useState("")

  return (
    <MessageScrollerProvider defaultScrollPosition="end">
      <div className="flex h-svh flex-col">
        <MessageScroller className="flex-1">
          <MessageScrollerViewport>
            <MessageScrollerContent className="mx-auto w-full max-w-2xl px-4 py-8">
              {mockMessages.map((message) => (
                <MessageScrollerItem
                  key={message.id}
                  messageId={message.id}
                  scrollAnchor={message.role === "user"}
                >
                  {message.role === "assistant" ? (
                    <Message>
                      <MessageAvatar className="size-8 self-start rounded-lg bg-transparent">
                        <Image src="/logo.svg" alt="" width={32} height={32} />
                      </MessageAvatar>
                      <MessageContent>
                        <Bubble variant="ghost">
                          <BubbleContent>{message.content}</BubbleContent>
                        </Bubble>
                      </MessageContent>
                    </Message>
                  ) : (
                    <Message align="end">
                      <MessageContent>
                        <Bubble variant="secondary" align="end">
                          <BubbleContent>{message.content}</BubbleContent>
                        </Bubble>
                      </MessageContent>
                    </Message>
                  )}
                </MessageScrollerItem>
              ))}
            </MessageScrollerContent>
          </MessageScrollerViewport>
          <MessageScrollerButton />
        </MessageScroller>
        <div className="mx-auto w-full max-w-2xl px-4 pb-8">
          <ChatComposer
            value={value}
            onValueChange={setValue}
            onSubmit={(message) => {
              sendMessage(message)
              setValue("")
            }}
            placeholder="Ask for a change..."
          />
        </div>
      </div>
    </MessageScrollerProvider>
  )
}
