"use client";

import type { ColumnDef } from "@tanstack/react-table";
import SaleVoidAction from "@/features/sales/components/SaleVoidAction";
import ServiceLogo from "@/features/streaming-services/components/ServiceLogo";
import {
  RATE_SOURCE_LABEL,
  SALE_KIND_LABEL,
  bs,
  saleDateTime,
  usdt,
} from "@/features/sales/lib/sales";
import type { SaleRow } from "@/features/sales/types/sale";

export type ServiceLogos = Map<string, string | null>;

// Displays the service logo alongside its name (using predefined fallback if
// the service was deleted or has no custom imageUrl)
export function SaleServiceName({
  name,
  logos,
}: {
  name: string;
  logos: ServiceLogos;
}) {
  const imageUrl = logos.get(name.toLowerCase()) ?? null;
  return (
    <div className="flex items-center gap-2">
      <ServiceLogo serviceName={name} imageUrl={imageUrl} size="xs" />
      <span className="truncate text-sm font-medium">{name}</span>
    </div>
  );
}

export function Amount({
  bsCents,
  usdtCents,
}: {
  bsCents: number;
  usdtCents?: number;
}) {
  return (
    <div className="text-right">
      <div>{bs(bsCents)}</div>
      {usdtCents !== undefined && (
        <div className="text-muted-foreground text-xs">{usdt(usdtCents)}</div>
      )}
    </div>
  );
}

export function salesColumns(logos: ServiceLogos): ColumnDef<SaleRow>[] {
  return [
    {
      id: "soldAt",
      header: "Fecha",
      meta: { className: "w-px" },
      cell: ({ row }) => saleDateTime(row.original.soldAt),
    },
    {
      id: "client",
      header: "Cliente",
      cell: ({ row }) => (
        <span className="font-medium">{row.original.clientName}</span>
      ),
    },
    {
      id: "service",
      header: "Servicio",
      cell: ({ row }) => (
        <SaleServiceName name={row.original.serviceName} logos={logos} />
      ),
    },
    {
      id: "kind",
      header: "Tipo",
      meta: { className: "w-px" },
      cell: ({ row }) => SALE_KIND_LABEL[row.original.kind],
    },
    {
      id: "gross",
      header: () => <div className="text-right">Monto</div>,
      meta: { className: "w-px" },
      cell: ({ row }) => (
        <div className="font-semibold">
          <Amount
            bsCents={row.original.grossBs}
            usdtCents={row.original.grossUsdt}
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
      cell: ({ row }) => <SaleVoidAction sale={row.original} />,
    },
  ];
}
