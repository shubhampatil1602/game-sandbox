// No "server-only": the Trigger.dev worker imports this to charge each step,
// and that package throws outside Next's server build.
import { eq, sql } from "drizzle-orm"

import { db } from "@/db/client"
import { creditLedger } from "@/db/schema"
import { NANOS_PER_DOLLAR } from "./format"

// Every org starts with $1 that is never written to the ledger.
export const FREE_CREDIT = NANOS_PER_DOLLAR

/** An org's credit balance in billionths of a dollar. */
export async function getBalance(orgId: string) {
  // Postgres returns sum(bigint) as numeric, which the driver hands back as a
  // string; coalesce makes an org with no rows sum to 0.
  const [row] = await db
    .select({
      total: sql<string>`coalesce(sum(${creditLedger.amount}), 0)`,
    })
    .from(creditLedger)
    .where(eq(creditLedger.orgId, orgId))

  return FREE_CREDIT + Number(row.total)
}

/**
 * Charges an org for one model step: a negative row for `cost` billionths of
 * a dollar. Keyed by the step's response id, so recording the same step again
 * (a retried hook, a replayed run) charges nothing more.
 */
export async function chargeStep(
  orgId: string,
  responseId: string,
  cost: number
) {
  await db
    .insert(creditLedger)
    .values({ orgId, entryKey: `step:${responseId}`, amount: -cost })
    .onConflictDoNothing()
}
