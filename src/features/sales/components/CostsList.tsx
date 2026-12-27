"use client";

import CostVoidAction from "@/features/sales/components/CostVoidAction";
import {
  SaleServiceName,
  type ServiceColors,
} from "@/features/sales/components/table/columns";
import {
  RATE_SOURCE_LABEL,
  bs,
  saleDateTime,
  usdt,
} from "@/features/sales/lib/sales";
import type { CostRow } from "@/features/sales/types/sale";
import { formatMoney } from "@/shared/lib/money";
import { cn } from "@/shared/lib/utils";

const struck = "text-muted-foreground line-through opacity-60";

export default function CostsList({
  data,
  colors,
  emptyMessage,
}: {
  data: CostRow[];
  colors: ServiceColors;
  emptyMessage: string;
}) {
  if (data.length === 0) {
    return (
      <div className="text-muted-foreground border-t py-10 text-center text-sm">
        {emptyMessage}
      </div>
    );
  }

  return (
    <ul className="divide-y border-t">
      {data.map((cost) => {
        const voided = !!cost.voidedAt;
        return (
          <li key={cost.id} className="flex flex-col gap-1 px-4 py-3">
            <div className={cn("flex flex-col gap-1", voided && struck)}>
              <div className="flex items-center justify-between gap-3">
                <div className="flex min-w-0 items-center gap-2">
                  <span className="truncate font-medium">
                    {cost.note ?? "Costo"}
                  </span>
                  {cost.serviceName && (
                    <span className="shrink-0">
                      <SaleServiceName name={cost.serviceName} colors={colors} />
                    </span>
                  )}
                </div>
                <span className="shrink-0 font-semibold">
                  {bs(cost.amountBs)}
                </span>
              </div>
              <div className="text-muted-foreground flex justify-between gap-3 text-xs">
                <span className="truncate">
                  {saleDateTime(cost.incurredAt)}
                  {cost.accountEmail ? ` · ${cost.accountEmail}` : ""}
                </span>
                <span className="shrink-0">{usdt(cost.amountUsdt)}</span>
              </div>
            </div>
            <div className="flex items-center justify-between gap-3">
              <span
                className={cn(
                  "text-muted-foreground truncate text-xs",
                  voided && struck,
                )}
              >
                Pagado en {cost.currency === "BS" ? "Bs" : "USDT"} ·{" "}
                {RATE_SOURCE_LABEL[cost.rateSource]} {formatMoney(cost.rate)}{" "}
                Bs/USDT
              </span>
              <span className="-mr-2 shrink-0">
                <CostVoidAction cost={cost} />
              </span>
            </div>
          </li>
        );
      })}
    </ul>
  );
}
