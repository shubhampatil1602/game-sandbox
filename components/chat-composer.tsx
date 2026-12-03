"use client"

import { useActionState, useRef } from "react"
import { ArrowUpIcon, ChevronDownIcon, GripIcon } from "lucide-react"

import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupTextarea,
} from "@/components/ui/input-group"
import { createGame, type CreateGameState } from "@/lib/games/actions"

const PROMPT_ID = "chat-composer-prompt"

const models = ["Kimi K3", "Claude Opus 5.5", "GPT-5"]

export function ChatComposer() {
  const formRef = useRef<HTMLFormElement>(null)
  const [state, formAction, isPending] = useActionState<
    CreateGameState,
    FormData
  >(createGame, {})

  return (
    <form ref={formRef} action={formAction} className="w-full">
      <InputGroup>
        <InputGroupTextarea
          id={PROMPT_ID}
          name="prompt"
          required
          disabled={isPending}
          placeholder="Describe the game you want to build..."
          onKeyDown={(event) => {
            if (
              event.key === "Enter" &&
              !event.shiftKey &&
              !event.nativeEvent.isComposing
            ) {
              event.preventDefault()
              formRef.current?.requestSubmit()
            }
          }}
        />
        <InputGroupAddon align="block-end">
          <DropdownMenu>
            <DropdownMenuTrigger render={<InputGroupButton variant="ghost" />}>
              <GripIcon />
              Kimi K3
              <ChevronDownIcon />
            </DropdownMenuTrigger>
            <DropdownMenuContent className="w-auto">
              {models.map((model) => (
                <DropdownMenuItem key={model}>{model}</DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
          <InputGroupButton
            type="submit"
            variant="default"
            size="icon-sm"
            className="ml-auto rounded-full"
            aria-label="Send"
            disabled={isPending}
          >
            <ArrowUpIcon />
          </InputGroupButton>
        </InputGroupAddon>
      </InputGroup>
      {state.error && (
        <p role="alert" className="mt-2 text-sm text-destructive">
          {state.error}
        </p>
      )}
    </form>
  )
}

export function ChatSuggestion({
  prompt,
  ...props
}: React.ComponentProps<typeof Button> & { prompt: string }) {
  return (
    <Button
      variant="outline"
      className="rounded-full font-normal text-muted-foreground"
      onClick={() => {
        const textarea = document.getElementById(PROMPT_ID)
        if (!(textarea instanceof HTMLTextAreaElement)) return
        textarea.value = prompt
        textarea.focus()
      }}
      {...props}
    />
  )
}
