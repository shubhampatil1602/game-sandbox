// Whether an org may start another build. Checked before a chat session
// starts (in a server action) and before every turn (in the Trigger.dev
// worker), so no "server-only" and no auth(): the caller passes the org id.
import { getBalance } from "./ledger"
import { reconcileCredits } from "./reconcile"

/** Shown in the chat when a build is blocked. */
export const OUT_OF_CREDITS_MESSAGE =
  "Your organization is out of credits. Add more on the Billing page to keep building."

/** Thrown in the agent to end a turn with the out-of-credits message. */
export class OutOfCreditsError extends Error {
  constructor() {
    super(OUT_OF_CREDITS_MESSAGE)
    this.name = "OutOfCreditsError"
  }
}

/**
 * True when the org has credit left. An empty balance may only mean a paid
 * month renewed since the last sync, so sync the subscription once and read
 * the balance again before saying no.
 *
 * Only blocks new builds: a reply already running keeps charging each step
 * and may finish below zero.
 */
export async function hasCredits(orgId: string) {
  if ((await getBalance(orgId)) > 0) return true

  try {
    await reconcileCredits(orgId)
  } catch (error) {
    // Clerk unreachable: the balance we have is still empty, so block.
    console.error("Failed to sync subscription credits", { orgId, error })
    return false
  }
  return (await getBalance(orgId)) > 0
}
