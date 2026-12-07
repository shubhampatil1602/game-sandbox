"use client"

import {
  ArrowUpIcon,
  ChevronDownIcon,
  GripIcon,
  SquareIcon,
} from "lucide-react"

import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupTextarea,
} from "@/components/ui/input-group"
import {
  defaultGameModel,
  gameModels,
  isGameModelId,
  type GameModelId,
} from "@/lib/model-catalog"
import { cn } from "@/lib/utils"

type ChatComposerProps = {
  value: string
  onValueChange: (value: string) => void
  onSubmit: (value: string) => void
  disabled?: boolean
  // While a reply is generating, the send button becomes a stop button.
  isGenerating?: boolean
  onStop?: () => void
  error?: string
  placeholder?: string
  textareaRef?: React.Ref<HTMLTextAreaElement>
  model?: GameModelId
  onModelChange?: (model: GameModelId) => void
  availableModels?: readonly GameModelId[]
}

export function ChatComposer({
  value,
  onValueChange,
  onSubmit,
  disabled,
  isGenerating = false,
  onStop,
  error,
  placeholder = "Describe the game you want to build...",
  textareaRef,
  model = defaultGameModel,
  onModelChange,
  availableModels,
}: ChatComposerProps) {
  const canSubmit = !disabled && !isGenerating && value.trim().length > 0

  function submit() {
    if (!canSubmit) return
    onSubmit(value.trim())
  }

  return (
    <form
      className="w-full"
      onSubmit={(event) => {
        event.preventDefault()
        submit()
      }}
    >
      <InputGroup>
        <InputGroupTextarea
          ref={textareaRef}
          name="prompt"
          value={value}
          onChange={(event) => onValueChange(event.target.value)}
          disabled={disabled}
          placeholder={placeholder}
          onKeyDown={(event) => {
            if (
              event.key === "Enter" &&
              !event.shiftKey &&
              !event.nativeEvent.isComposing
            ) {
              event.preventDefault()
              submit()
            }
          }}
        />
        <InputGroupAddon align="block-end">
          <DropdownMenu>
            <DropdownMenuTrigger render={<InputGroupButton variant="ghost" />}>
              <GripIcon />
              {gameModels.find(({ id }) => id === model)?.name}
              <ChevronDownIcon />
            </DropdownMenuTrigger>
            <DropdownMenuContent className="w-auto">
              <DropdownMenuRadioGroup
                value={model}
                onValueChange={(value: string) => {
                  if (isGameModelId(value)) onModelChange?.(value)
                }}
              >
                {gameModels.map(({ id, name, tagline }) => {
                  const unavailable =
                    availableModels !== undefined &&
                    !availableModels.includes(id)
                  return (
                    <DropdownMenuRadioItem
                      key={id}
                      value={id}
                      disabled={unavailable}
                    >
                      <span className="flex flex-col">
                        {name}
                        <span className="text-xs text-muted-foreground">
                          {unavailable ? "No API key" : tagline}
                        </span>
                      </span>
                    </DropdownMenuRadioItem>
                  )
                })}
              </DropdownMenuRadioGroup>
            </DropdownMenuContent>
          </DropdownMenu>
          {isGenerating && onStop ? (
            <InputGroupButton
              type="button"
              variant="default"
              size="icon-sm"
              className="ml-auto rounded-full"
              aria-label="Stop"
              onClick={onStop}
            >
              <SquareIcon className="fill-current" />
            </InputGroupButton>
          ) : (
            <InputGroupButton
              type="submit"
              variant="default"
              size="icon-sm"
              className="ml-auto rounded-full"
              aria-label="Send"
              disabled={!canSubmit}
            >
              <ArrowUpIcon />
            </InputGroupButton>
          )}
        </InputGroupAddon>
      </InputGroup>
      {error && (
        <p role="alert" className="mt-2 text-sm text-destructive">
          {error}
        </p>
      )}
    </form>
  )
}

export function ChatSuggestion({
  className,
  ...props
}: React.ComponentProps<typeof Button>) {
  return (
    <Button
      type="button"
      variant="outline"
      className={cn(
        "rounded-full font-normal text-muted-foreground",
        className
      )}
      {...props}
    />
  )
}
