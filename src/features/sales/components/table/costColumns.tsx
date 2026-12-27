"use client";

import type { ColumnDef } from "@tanstack/react-table";
import CostVoidAction from "@/features/sales/components/CostVoidAction";
import {
  Amount,
  SaleServiceName,
  type ServiceColors,
} from "@/features/sales/components/table/columns";
import {
  RATE_SOURCE_LABEL,
  bs,
  saleDateTime,
} from "@/features/sales/lib/sales";
import type { CostRow } from "@/features/sales/types/sale";

export function costColumns(colors: ServiceColors): ColumnDef<CostRow>[] {
  return [
    {
      id: "incurredAt",
      header: "Fecha",
      meta: { className: "w-px" },
      cell: ({ row }) => saleDateTime(row.original.incurredAt),
    },
    {
      id: "concept",
      header: "Concepto / Cuenta",
      cell: ({ row }) => (
        <div>
          <div className="font-medium">{row.original.note ?? "Costo"}</div>
          {row.original.accountEmail && (
            <div className="text-muted-foreground text-xs">
              {row.original.accountEmail}
            </div>
          )}
        </div>
      ),
    },
    {
      id: "service",
      header: "Servicio",
      cell: ({ row }) =>
        row.original.serviceName ? (
          <SaleServiceName name={row.original.serviceName} colors={colors} />
        ) : (
          <span className="text-muted-foreground">-</span>
        ),
    },
    {
      id: "currency",
      header: "Pagado en",
      meta: { className: "w-px" },
      cell: ({ row }) => (row.original.currency === "BS" ? "Bs" : "USDT"),
    },
    {
      id: "amount",
      header: () => <div className="text-right">Costo</div>,
      meta: { className: "w-px" },
      cell: ({ row }) => (
        <div className="font-semibold">
          <Amount
            bsCents={row.original.amountBs}
            usdtCents={row.original.amountUsdt}
          />
        </div>
      ),
    },
    {
      id: "rate",
      header: () => <div className="text-right">Tasa</div>,
      meta: { className: "w-px" },
      cell: ({ row }) => (
        <div className="text-right">
          <div>{bs(Math.round(row.original.rate * 100))}</div>
          <div className="text-muted-foreground text-xs">
            {RATE_SOURCE_LABEL[row.original.rateSource]}
          </div>
        </div>
      ),
    },
    {
      id: "actions",
      header: "",
      meta: { className: "w-px" },
      cell: ({ row }) => <CostVoidAction cost={row.original} />,
    },
  ];
}
