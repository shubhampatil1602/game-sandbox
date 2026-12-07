"use client"

import { ChevronDownIcon, GripIcon } from "lucide-react"

import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { InputGroupButton } from "@/components/ui/input-group"
import {
  gameModels,
  isGameModelId,
  type GameModelId,
} from "@/lib/model-catalog"

type ModelPickerProps = {
  modelId: GameModelId
  onModelChange: (modelId: GameModelId) => void
  // Models with a key on the server. Others are listed but can't be picked.
  availableModels: readonly GameModelId[]
}

// Controlled: the chat above holds the selection and sends it as client data.
export function ModelPicker({
  modelId,
  onModelChange,
  availableModels,
}: ModelPickerProps) {
  const selected = gameModels.find(({ id }) => id === modelId)

  return (
    <DropdownMenu>
      <DropdownMenuTrigger render={<InputGroupButton variant="ghost" />}>
        <GripIcon />
        {selected?.name}
        <ChevronDownIcon />
      </DropdownMenuTrigger>
      <DropdownMenuContent className="w-auto">
        <DropdownMenuRadioGroup
          value={modelId}
          onValueChange={(value: string) => {
            if (isGameModelId(value)) onModelChange(value)
          }}
        >
          {gameModels.map(({ id, name, tagline }) => {
            const unavailable = !availableModels.includes(id)
            return (
              <DropdownMenuRadioItem key={id} value={id} disabled={unavailable}>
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
  )
}
