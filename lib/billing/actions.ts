"use server"

import { auth } from "@clerk/nextjs/server"

import { getBalance } from "./ledger"

/** The caller's org balance in billionths of a dollar; null without an org. */
export async function getCurrentBalance() {
  const { orgId } = await auth()
  if (!orgId) return null
  return getBalance(orgId)
}
