"use client"

import { ArrowUpIcon, ChevronDownIcon, GripIcon } from "lucide-react"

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
import { defaultModel, isModelId, models, type ModelId } from "@/lib/models"
import { cn } from "@/lib/utils"

type ChatComposerProps = {
  value: string
  onValueChange: (value: string) => void
  onSubmit: (value: string) => void
  disabled?: boolean
  error?: string
  placeholder?: string
  textareaRef?: React.Ref<HTMLTextAreaElement>
  model?: ModelId
  onModelChange?: (model: ModelId) => void
  availableModels?: readonly ModelId[]
}

export function ChatComposer({
  value,
  onValueChange,
  onSubmit,
  disabled,
  error,
  placeholder = "Describe the game you want to build...",
  textareaRef,
  model = defaultModel,
  onModelChange,
  availableModels,
}: ChatComposerProps) {
  const canSubmit = !disabled && value.trim().length > 0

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
              {models.find(({ id }) => id === model)?.label}
              <ChevronDownIcon />
            </DropdownMenuTrigger>
            <DropdownMenuContent className="w-auto">
              <DropdownMenuRadioGroup
                value={model}
                onValueChange={(value: string) => {
                  if (isModelId(value)) onModelChange?.(value)
                }}
              >
                {models.map(({ id, label }) => {
                  const unavailable =
                    availableModels !== undefined &&
                    !availableModels.includes(id)
                  return (
                    <DropdownMenuRadioItem
                      key={id}
                      value={id}
                      disabled={unavailable}
                    >
                      {label}
                      {unavailable && (
                        <span className="text-muted-foreground">
                          No API key
                        </span>
                      )}
                    </DropdownMenuRadioItem>
                  )
                })}
              </DropdownMenuRadioGroup>
            </DropdownMenuContent>
          </DropdownMenu>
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
