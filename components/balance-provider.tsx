"use client"

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react"

import { getCurrentBalance } from "@/lib/billing/actions"

type BalanceContextValue = {
  /** Billionths of a dollar; null without an active org. */
  balance: number | null
  /** Reads the balance again, e.g. after a step of a reply was charged. */
  refreshBalance: () => void
  /** Sets a balance a server component just read. */
  setBalance: (balance: number | null) => void
}

const BalanceContext = createContext<BalanceContextValue | null>(null)

// The layout reads the balance once; the chat re-reads it as a game builds,
// without re-rendering the page under a streaming reply.
export function BalanceProvider({
  initialBalance,
  children,
}: {
  initialBalance: number | null
  children: React.ReactNode
}) {
  const [balance, setBalanceState] = useState(initialBalance)
  // Each read or set bumps this, so a slow read can't overwrite a newer one.
  const latest = useRef(0)

  const setBalance = useCallback((next: number | null) => {
    latest.current++
    setBalanceState(next)
  }, [])

  // A new layout render (an org switch, a refresh) brings a fresh balance.
  const [seen, setSeen] = useState(initialBalance)
  if (seen !== initialBalance) {
    setSeen(initialBalance)
    setBalanceState(initialBalance)
  }

  const refreshBalance = useCallback(() => {
    const request = ++latest.current
    void getCurrentBalance().then(
      (next) => {
        if (request === latest.current) setBalanceState(next)
      },
      () => {} // Keep showing the last balance.
    )
  }, [])

  return (
    <BalanceContext value={{ balance, refreshBalance, setBalance }}>
      {children}
    </BalanceContext>
  )
}

export function useBalance() {
  const value = useContext(BalanceContext)
  if (!value) throw new Error("useBalance needs a BalanceProvider")
  return value
}

/** Puts a balance a server component read into the sidebar. */
export function SyncBalance({ balance }: { balance: number }) {
  const { setBalance } = useBalance()
  useEffect(() => setBalance(balance), [balance, setBalance])
  return null
}
