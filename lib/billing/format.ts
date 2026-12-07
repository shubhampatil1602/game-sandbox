// Amounts are stored in billionths of a dollar (see `credit_ledger.amount`).
export const NANOS_PER_DOLLAR = 1_000_000_000

const dollars = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
})

/** Renders an amount in billionths of a dollar as dollars, e.g. `$8.80`. */
export function formatDollars(nanos: number) {
  return dollars.format(nanos / NANOS_PER_DOLLAR)
}
