"use client"

import { useRef, useState, useTransition } from "react"

import { ChatComposer, ChatSuggestion } from "@/components/chat-composer"
import { createGame } from "@/lib/games/actions"
import { suggestions } from "@/lib/games/suggestions"

export function NewGameComposer() {
  const textareaRef = useRef<HTMLTextAreaElement>(null)
  const [value, setValue] = useState("")
  const [error, setError] = useState<string>()
  const [isPending, startTransition] = useTransition()

  return (
    <>
      <ChatComposer
        textareaRef={textareaRef}
        value={value}
        onValueChange={setValue}
        disabled={isPending}
        error={error}
        onSubmit={(prompt) => {
          startTransition(async () => {
            const result = await createGame(prompt)
            setError(result.error)
            if (!result.error) setValue("")
          })
        }}
      />
      <div className="flex flex-wrap justify-center gap-2">
        {suggestions.map(({ label, icon: Icon }) => (
          <ChatSuggestion
            key={label}
            onClick={() => {
              setValue(label)
              textareaRef.current?.focus()
            }}
          >
            <Icon data-icon="inline-start" />
            {label}
          </ChatSuggestion>
        ))}
      </div>
    </>
  )
}
