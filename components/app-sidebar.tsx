"use client"

import { OrganizationSwitcher, UserButton } from "@clerk/nextjs"
import { CoinsIcon, MessageSquareIcon, SquarePenIcon } from "lucide-react"
import Image from "next/image"
import Link from "next/link"
import { usePathname } from "next/navigation"
import { useState } from "react"

import { useBalance } from "@/components/balance-provider"
import { GameActionsMenu } from "@/components/game-actions-menu"
import { Empty, EmptyDescription } from "@/components/ui/empty"
import {
  Popover,
  PopoverContent,
  PopoverHeader,
  PopoverTitle,
  PopoverTrigger,
} from "@/components/ui/popover"
import { formatDollars } from "@/lib/billing/format"
import type { GameListItem } from "@/lib/games/queries"
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuAction,
  SidebarMenuBadge,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarTrigger,
} from "@/components/ui/sidebar"

export function AppSidebar({ games }: { games: GameListItem[] }) {
  const pathname = usePathname()
  const { balance } = useBalance()
  const [recentsOpen, setRecentsOpen] = useState(false)

  return (
    <Sidebar collapsible="icon">
      <SidebarHeader className="flex-row items-center justify-between">
        <Link
          href="/"
          className="flex items-center gap-2 px-2 group-data-[collapsible=icon]:hidden"
        >
          <Image
            src="/logo.svg"
            alt=""
            width={20}
            height={20}
            className="size-5"
          />
          <span className="font-logo text-base">Game Sandbox</span>
        </Link>
        <SidebarTrigger />
      </SidebarHeader>

      <SidebarContent>
        <SidebarGroup>
          <SidebarMenu>
            <SidebarMenuItem>
              <SidebarMenuButton
                render={<Link href="/" />}
                tooltip="New game"
                isActive={pathname === "/"}
              >
                <SquarePenIcon />
                <span>New game</span>
              </SidebarMenuButton>
            </SidebarMenuItem>
          </SidebarMenu>
        </SidebarGroup>

        <SidebarGroup>
          <SidebarGroupLabel>Recents</SidebarGroupLabel>
          <SidebarMenu className="hidden group-data-[collapsible=icon]:flex">
            <SidebarMenuItem>
              <Popover open={recentsOpen} onOpenChange={setRecentsOpen}>
                <SidebarMenuButton
                  tooltip="Recents"
                  render={<PopoverTrigger />}
                >
                  <MessageSquareIcon />
                  <span>Recents</span>
                </SidebarMenuButton>
                <PopoverContent side="right" align="start" className="w-64">
                  <PopoverHeader>
                    <PopoverTitle className="px-2">Recents</PopoverTitle>
                  </PopoverHeader>
                  <GameList
                    games={games}
                    pathname={pathname}
                    onNavigate={() => setRecentsOpen(false)}
                  />
                </PopoverContent>
              </Popover>
            </SidebarMenuItem>
          </SidebarMenu>
          <div className="group-data-[collapsible=icon]:hidden">
            <GameList games={games} pathname={pathname} showActions />
          </div>
        </SidebarGroup>
      </SidebarContent>

      <SidebarFooter>
        <SidebarMenu className="space-y-3">
          <SidebarMenuItem>
            <SidebarMenuButton
              render={<Link href="/billing" />}
              tooltip="Credits"
              isActive={pathname === "/billing"}
            >
              <CoinsIcon />
              <span>Credits</span>
            </SidebarMenuButton>
            {balance !== null && (
              <SidebarMenuBadge>{formatDollars(balance)}</SidebarMenuBadge>
            )}
          </SidebarMenuItem>
          <SidebarMenuItem className="flex items-center justify-between gap-3 px-2">
            <OrganizationSwitcher
              appearance={{
                elements: {
                  rootBox: "min-w-0 group-data-[collapsible=icon]:hidden!",
                  organizationSwitcherTrigger: "max-w-full",
                  organizationPreview: "min-w-0",
                  organizationPreviewTextContainer: "min-w-0",
                  organizationPreviewMainIdentifier: "truncate",
                },
              }}
            />
            <UserButton />
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarFooter>
    </Sidebar>
  )
}

function GameList({
  games,
  pathname,
  onNavigate,
  showActions = false,
}: {
  games: GameListItem[]
  pathname: string
  onNavigate?: () => void
  // Off in the collapsed sidebar's popover: it closes when a dialog opens,
  // and would take the dialog with it.
  showActions?: boolean
}) {
  if (games.length === 0) {
    return (
      <Empty className="border p-3">
        <EmptyDescription className="text-xs">
          Your games will live here.
        </EmptyDescription>
      </Empty>
    )
  }

  return (
    <SidebarMenu>
      {games.map((game) => {
        const href = `/games/${game.id}`
        return (
          <SidebarMenuItem key={game.id}>
            <SidebarMenuButton
              render={<Link href={href} onClick={onNavigate} />}
              isActive={pathname === href}
            >
              <span>{game.title}</span>
            </SidebarMenuButton>
            {showActions && (
              <GameActionsMenu
                gameId={game.id}
                title={game.title}
                trigger={
                  <SidebarMenuAction
                    showOnHover
                    aria-label={`Options for ${game.title}`}
                    className="data-popup-open:opacity-100"
                  />
                }
              />
            )}
          </SidebarMenuItem>
        )
      })}
    </SidebarMenu>
  )
}
