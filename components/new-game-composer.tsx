"use client"

import { useRef, useState, useTransition } from "react"

import { ChatComposer, ChatSuggestion } from "@/components/chat-composer"
import { createGame } from "@/lib/games/actions"
import { suggestions } from "@/lib/games/suggestions"
import { defaultGameModel, type GameModelId } from "@/lib/model-catalog"

export function NewGameComposer({
  availableModels,
}: {
  availableModels: readonly GameModelId[]
}) {
  const textareaRef = useRef<HTMLTextAreaElement>(null)
  const [value, setValue] = useState("")
  const [error, setError] = useState<string>()
  const [model, setModel] = useState<GameModelId>(
    availableModels.includes(defaultGameModel)
      ? defaultGameModel
      : (availableModels[0] ?? defaultGameModel)
  )
  const [isPending, startTransition] = useTransition()

  return (
    <>
      <ChatComposer
        textareaRef={textareaRef}
        value={value}
        onValueChange={setValue}
        disabled={isPending}
        error={error}
        modelId={model}
        onModelChange={setModel}
        availableModels={availableModels}
        onSubmit={(prompt) => {
          startTransition(async () => {
            // On success the action redirects to the new game.
            const result = await createGame(prompt, model)
            setError(result.error)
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
