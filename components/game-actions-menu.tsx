"use client"

import { EllipsisIcon, PencilIcon, Trash2Icon } from "lucide-react"
import { usePathname } from "next/navigation"
import { useState, useTransition } from "react"

import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { deleteGame, renameGame } from "@/lib/games/actions"

// The "⋯" menu for one game: rename and delete, each confirmed in a dialog.
// `trigger` is the element the menu opens from. The dialogs live here, so
// keep this mounted while they are open: not inside a popover that closes.
export function GameActionsMenu({
  gameId,
  title,
  trigger,
  children,
}: {
  gameId: string
  title: string
  trigger: React.ReactElement
  children?: React.ReactNode
}) {
  const [dialog, setDialog] = useState<"rename" | "delete" | null>(null)

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger render={trigger}>
          {children ?? <EllipsisIcon />}
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-40">
          <DropdownMenuItem onClick={() => setDialog("rename")}>
            <PencilIcon />
            Rename
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem
            variant="destructive"
            onClick={() => setDialog("delete")}
          >
            <Trash2Icon />
            Delete
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      <RenameDialog
        gameId={gameId}
        title={title}
        open={dialog === "rename"}
        onOpenChange={(open) => setDialog(open ? "rename" : null)}
      />
      <DeleteDialog
        gameId={gameId}
        title={title}
        open={dialog === "delete"}
        onOpenChange={(open) => setDialog(open ? "delete" : null)}
      />
    </>
  )
}

type DialogProps = {
  gameId: string
  title: string
  open: boolean
  onOpenChange: (open: boolean) => void
}

function RenameDialog({ gameId, title, open, onOpenChange }: DialogProps) {
  const [error, setError] = useState<string>()
  const [pending, startTransition] = useTransition()

  function handleOpenChange(next: boolean) {
    if (pending) return
    setError(undefined)
    onOpenChange(next)
  }

  function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const name = String(new FormData(event.currentTarget).get("title") ?? "")
    if (name.trim() === title) return onOpenChange(false)

    startTransition(async () => {
      const result = await renameGame(gameId, name)
      if (result.error) setError(result.error)
      else onOpenChange(false)
    })
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent>
        <form onSubmit={handleSubmit} className="grid gap-4">
          <DialogHeader>
            <DialogTitle>Rename game</DialogTitle>
          </DialogHeader>
          <div className="grid gap-2">
            <Label htmlFor="game-title" className="sr-only">
              Name
            </Label>
            <Input
              id="game-title"
              name="title"
              defaultValue={title}
              maxLength={80}
              required
              autoFocus
              onFocus={(event) => event.currentTarget.select()}
              aria-invalid={error ? true : undefined}
              disabled={pending}
            />
            {error && <p className="text-sm text-destructive">{error}</p>}
          </div>
          <DialogFooter>
            <DialogClose
              render={<Button variant="outline" disabled={pending} />}
            >
              Cancel
            </DialogClose>
            <Button type="submit" disabled={pending}>
              {pending ? "Saving…" : "Save"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

function DeleteDialog({ gameId, title, open, onOpenChange }: DialogProps) {
  const pathname = usePathname()
  const [error, setError] = useState<string>()
  const [pending, startTransition] = useTransition()

  function handleOpenChange(next: boolean) {
    if (pending) return
    setError(undefined)
    onOpenChange(next)
  }

  function handleDelete() {
    startTransition(async () => {
      // Leave the game's page if it's the one open: the action redirects
      // home. From anywhere else, the page stays and the game drops out of
      // the sidebar.
      const result = await deleteGame(gameId, {
        redirectHome: pathname === `/games/${gameId}`,
      })
      if (result.error) setError(result.error)
      else onOpenChange(false)
    })
  }

  return (
    <AlertDialog open={open} onOpenChange={handleOpenChange}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Delete this game?</AlertDialogTitle>
          <AlertDialogDescription>
            &ldquo;{title}&rdquo;, its chat and its files will be deleted for
            everyone in your organization. This can&rsquo;t be undone.
          </AlertDialogDescription>
        </AlertDialogHeader>
        {error && <p className="text-sm text-destructive">{error}</p>}
        <AlertDialogFooter>
          <AlertDialogCancel disabled={pending}>Cancel</AlertDialogCancel>
          <Button
            variant="destructive"
            onClick={handleDelete}
            disabled={pending}
          >
            {pending ? "Deleting…" : "Delete"}
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
