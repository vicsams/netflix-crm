import * as z from "zod";
import { Prisma } from "@/shared/lib/generated/prisma/client";

// Server only: recording a business cost (account purchase/renewal or general
// operational cost). Client code may only `import type` from here.

export const costInputSchema = z.object({
  // Major units (e.g. 8.50 USDT or 3500.00 Bs), converted to cents here
  amount: z.number().positive().max(1_000_000_000),
  currency: z.enum(["BS", "USDT"]),
  rate: z.number().positive().max(1_000_000_000),
  rateSource: z.enum(["BINANCE", "CUSTOM"]),
});

export type CostInput = z.infer<typeof costInputSchema>;

// Computes both Bs cents and USDT cents frozen at the purchase exchange rate
export function buildCost(
  input: CostInput,
  context: {
    userId: string;
    activeAccountId?: string | null;
    serviceName?: string | null;
    accountEmail?: string | null;
    note?: string | null;
  },
) {
  const rawCents = Math.round(input.amount * 100);
  const amountBs =
    input.currency === "BS" ? rawCents : Math.round(rawCents * input.rate);
  const amountUsdt =
    input.currency === "USDT" ? rawCents : Math.round(rawCents / input.rate);

  return {
    userId: context.userId,
    activeAccountId: context.activeAccountId ?? null,
    serviceName: context.serviceName?.trim() || null,
    accountEmail: context.accountEmail?.trim() || null,
    note: context.note?.trim() || null,
    currency: input.currency,
    amountBs,
    amountUsdt,
    rate: new Prisma.Decimal(input.rate.toFixed(4)),
    rateSource: input.rateSource,
  };
}
