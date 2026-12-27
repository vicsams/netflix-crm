// A sale as returned by GET /api/sales. Amounts are cents (Bs or USDT); the
// rate is Bs per USDT used in the sale
export type SaleRow = {
  id: string;
  subscriptionId: string | null;
  clientName: string;
  serviceName: string;
  kind: "NEW" | "RENEWAL";
  grossBs: number;
  rate: number;
  rateSource: "BINANCE" | "CUSTOM";
  grossUsdt: number;
  soldAt: string;
  voidedAt: string | null;
};

export type SalesTotals = {
  count: number;
  newCount: number;
  renewalCount: number;
  grossBs: number;
  grossUsdt: number;
};

export type SalesMonth = {
  month: string;
  totals: SalesTotals;
  rows: SaleRow[];
};

// A business cost as returned by GET /api/costs. Amounts are cents (Bs / USDT)
export type CostRow = {
  id: string;
  activeAccountId: string | null;
  serviceName: string | null;
  accountEmail: string | null;
  note: string | null;
  currency: "BS" | "USDT";
  amountBs: number;
  amountUsdt: number;
  rate: number;
  rateSource: "BINANCE" | "CUSTOM";
  incurredAt: string;
  voidedAt: string | null;
};

export type CostsTotals = {
  count: number;
  amountBs: number;
  amountUsdt: number;
};

export type CostsMonth = {
  month: string;
  totals: CostsTotals;
  rows: CostRow[];
};
