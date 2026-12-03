"use client"

import { useActionState, useRef } from "react"
import {
  ArrowUpIcon,
  CarIcon,
  ChevronDownIcon,
  CrosshairIcon,
  Gamepad2Icon,
  GripIcon,
  PickaxeIcon,
  PlaneIcon,
  SwordsIcon,
  ZapIcon,
} from "lucide-react"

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

const suggestions = [
  { label: "Voxel survival", icon: PickaxeIcon },
  { label: "Ink samurai duel", icon: SwordsIcon },
  { label: "Comic-book firefight", icon: ZapIcon },
  { label: "Realistic battlefield", icon: PlaneIcon },
  { label: "Fight-first shooter", icon: CrosshairIcon },
  { label: "Jungle expedition drive", icon: CarIcon },
  { label: "Sunny kingdom platformer", icon: Gamepad2Icon },
]

const models = ["Kimi K3", "Claude Opus 5.5", "GPT-5"]

export function ChatComposer() {
  const formRef = useRef<HTMLFormElement>(null)
  const textareaRef = useRef<HTMLTextAreaElement>(null)
  const [state, formAction, isPending] = useActionState<
    CreateGameState,
    FormData
  >(createGame, {})

  return (
    <div className="flex w-full flex-col items-center gap-6">
      <form ref={formRef} action={formAction} className="w-full">
        <InputGroup>
          <InputGroupTextarea
            ref={textareaRef}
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
              <DropdownMenuTrigger
                render={<InputGroupButton variant="ghost" />}
              >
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
      <div className="flex flex-wrap justify-center gap-2">
        {suggestions.map(({ label, icon: Icon }) => (
          <Button
            key={label}
            variant="outline"
            className="rounded-full font-normal text-muted-foreground"
            onClick={() => {
              if (!textareaRef.current) return
              textareaRef.current.value = label
              textareaRef.current.focus()
            }}
          >
            <Icon data-icon="inline-start" />
            {label}
          </Button>
        ))}
      </div>
    </div>
  )
}
