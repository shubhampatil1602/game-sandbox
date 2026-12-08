// No "server-only": the Trigger.dev worker imports this to sync a renewed
// month before blocking a build. That rules out `@clerk/nextjs/server` too, so
// Clerk is called through `@clerk/backend` with the secret key.
import { createClerkClient } from "@clerk/backend"
import { isClerkAPIResponseError } from "@clerk/backend/errors"

import { db } from "@/db/client"
import { creditLedger, type NewCreditLedgerEntry } from "@/db/schema"
import { NANOS_PER_DOLLAR } from "./format"

export const MONTHLY_CREDIT = 10 * NANOS_PER_DOLLAR

/**
 * Grants an org $10 of credit for every month it has paid for.
 *
 * Each paid month of each subscription item gets the key
 * `subscription:<itemId>:month:<n>`. The unique (org_id, entry_key) constraint
 * plus `on conflict do nothing` means a month is granted at most once, however
 * often this runs and even when two runs race.
 */
export async function reconcileCredits(orgId: string) {
  const subscription = await getSubscription(orgId)
  if (!subscription) return

  const rows: NewCreditLedgerEntry[] = []
  for (const item of subscription.subscriptionItems) {
    for (let month = 1; month <= paidMonths(item); month++) {
      rows.push({
        orgId,
        entryKey: `subscription:${item.id}:month:${month}`,
        amount: MONTHLY_CREDIT,
      })
    }
  }
  if (rows.length === 0) return

  await db.insert(creditLedger).values(rows).onConflictDoNothing()
}

const clerk = createClerkClient({ secretKey: process.env.CLERK_SECRET_KEY })

type Subscription = Awaited<
  ReturnType<typeof clerk.billing.getOrganizationBillingSubscription>
>
type SubscriptionItem = Subscription["subscriptionItems"][number]

async function getSubscription(orgId: string) {
  try {
    return await clerk.billing.getOrganizationBillingSubscription(orgId)
  } catch (error) {
    // An org that has never had a subscription has nothing to grant.
    if (isClerkAPIResponseError(error) && error.status === 404) return null
    throw error
  }
}

/**
 * How many months an item has been paid for.
 *
 * Clerk doesn't return an org's payments (`lifetimePaid` comes back null), so
 * this counts billing periods instead: an item is billed at the start of each
 * period, from when it was created up to its current `periodStart`. Every
 * period before the current one was paid; the current one is paid unless the
 * item is past due. An annual period is 12 months.
 *
 * Free plans, free trials, and checkouts that never completed grant nothing.
 */
function paidMonths(item: SubscriptionItem) {
  if (item.isFreeTrial || !item.plan?.hasBaseFee) return 0

  let currentPeriodPaid: boolean
  switch (item.status) {
    case "active":
    case "canceled": // still runs, paid, until the period ends
    case "ended":
      currentPeriodPaid = true
      break
    case "past_due":
      currentPeriodPaid = false
      break
    default: // upcoming, incomplete, abandoned, expired
      return 0
  }

  const monthsPerPeriod = item.planPeriod === "annual" ? 12 : 1
  const earlierPeriods = Math.floor(
    monthsBetween(item.createdAt, item.periodStart) / monthsPerPeriod
  )
  const periods = earlierPeriods + (currentPeriodPaid ? 1 : 0)
  return periods * monthsPerPeriod
}

const AVERAGE_MONTH_MS = (365.25 / 12) * 86_400_000

/**
 * Months between an item's creation and the start of a later billing period.
 * Period starts are always whole months apart, but a period anchored on the
 * 31st is shortened in shorter months, so round instead of counting calendar
 * days.
 */
function monthsBetween(from: number, to: number) {
  return Math.max(0, Math.round((to - from) / AVERAGE_MONTH_MS))
}
