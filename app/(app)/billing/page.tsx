import { PricingTable } from "@clerk/nextjs"
import { auth } from "@clerk/nextjs/server"

import { SyncBalance } from "@/components/balance-provider"
import { formatDollars } from "@/lib/billing/format"
import { FREE_CREDIT, getBalance } from "@/lib/billing/ledger"
import { reconcileCredits } from "@/lib/billing/reconcile"

export default async function Page() {
  const { orgId } = await auth.protect({ unauthenticatedUrl: "/sign-in" })

  // Grant any months paid since the last visit before reading the balance.
  let balance = FREE_CREDIT
  if (orgId) {
    await reconcileCredits(orgId)
    balance = await getBalance(orgId)
  }

  return (
    <div className="flex min-h-svh flex-col">
      <header className="flex h-12 shrink-0 items-center border-b px-4">
        <h1 className="text-sm font-medium">Billing</h1>
      </header>

      <main className="mx-auto w-full max-w-3xl px-6 py-10">
        <section className="space-y-3">
          <p className="text-sm text-muted-foreground">Available credits</p>
          <p className="text-4xl font-semibold tracking-tight">
            {formatDollars(balance)}
          </p>
          {/* Reconciling may have just granted credit the sidebar hasn't seen. */}
          {orgId && <SyncBalance balance={balance} />}
          <p className="max-w-xl text-sm leading-relaxed text-muted-foreground">
            Credits cover the models that build and revise your games. A scene
            already in progress can finish below zero; the next build waits for
            more credits.
          </p>
        </section>

        <section className="mt-12 space-y-6">
          <div className="space-y-1">
            <h2 className="text-xl font-semibold tracking-tight">
              Keep the studio running
            </h2>
            <p className="text-sm text-muted-foreground">
              Builder adds $10.00 every month, and unused credits roll over.
            </p>
          </div>
          <PricingTable for="organization" />
        </section>
      </main>
    </div>
  )
}
