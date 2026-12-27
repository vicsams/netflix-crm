"use client";

import { useMemo } from "react";
import type { CostRow, SaleRow } from "@/features/sales/types/sale";
import type { ServiceColors } from "@/features/sales/components/table/columns";
import { bs, usdt } from "@/features/sales/lib/sales";
import { pickAccessibleAccentColor } from "@/shared/lib/color";
import { cn } from "@/shared/lib/utils";

type ServiceProfitRow = {
  serviceName: string;
  isUnassigned: boolean;
  salesBs: number;
  salesUsdt: number;
  salesCount: number;
  costsBs: number;
  costsUsdt: number;
  costsCount: number;
  profitBs: number;
  profitUsdt: number;
  marginPercent: number | null;
};

type ServiceProfitabilitySectionProps = {
  saleRows: SaleRow[];
  costRows: CostRow[];
  colors: ServiceColors;
  activeService: string;
  allServicesKey: string;
  onSelectService: (serviceName: string) => void;
};

const UNASSIGNED_LABEL = "Sin servicio asignado";

export default function ServiceProfitabilitySection({
  saleRows,
  costRows,
  colors,
  activeService,
  allServicesKey,
  onSelectService,
}: ServiceProfitabilitySectionProps) {
  const breakdown = useMemo<ServiceProfitRow[]>(() => {
    const map = new Map<string, ServiceProfitRow>();

    const ensure = (name: string | null | undefined) => {
      const trimmed = name?.trim();
      const key = trimmed || UNASSIGNED_LABEL;
      const existing = map.get(key);
      if (existing) return existing;
      const created: ServiceProfitRow = {
        serviceName: key,
        isUnassigned: !trimmed,
        salesBs: 0,
        salesUsdt: 0,
        salesCount: 0,
        costsBs: 0,
        costsUsdt: 0,
        costsCount: 0,
        profitBs: 0,
        profitUsdt: 0,
        marginPercent: null,
      };
      map.set(key, created);
      return created;
    };

    for (const row of saleRows) {
      if (row.voidedAt) continue;
      const entry = ensure(row.serviceName);
      entry.salesBs += row.grossBs;
      entry.salesUsdt += row.grossUsdt;
      entry.salesCount += 1;
    }

    for (const row of costRows) {
      if (row.voidedAt) continue;
      const entry = ensure(row.serviceName);
      entry.costsBs += row.amountBs;
      entry.costsUsdt += row.amountUsdt;
      entry.costsCount += 1;
    }

    return [...map.values()]
      .map((entry) => {
        const profitBs = entry.salesBs - entry.costsBs;
        const profitUsdt = entry.salesUsdt - entry.costsUsdt;
        const marginPercent =
          entry.salesUsdt > 0
            ? Math.round((profitUsdt / entry.salesUsdt) * 100)
            : null;
        return { ...entry, profitBs, profitUsdt, marginPercent };
      })
      .toSorted((a, b) => b.profitUsdt - a.profitUsdt);
  }, [saleRows, costRows]);

  const maxSalesUsdt = useMemo(
    () => Math.max(1, ...breakdown.map((row) => row.salesUsdt)),
    [breakdown],
  );

  if (breakdown.length === 0) return null;

  return (
    <div className="mt-4">
      <div className="mb-2 flex items-center justify-between gap-2">
        <h3 className="text-muted-foreground text-xs font-semibold tracking-wide uppercase">
          Rentabilidad por servicio
        </h3>
        {activeService !== allServicesKey && (
          <button
            type="button"
            onClick={() => onSelectService(allServicesKey)}
            className="text-muted-foreground hover:text-foreground text-xs underline underline-offset-2"
          >
            Ver todos
          </button>
        )}
      </div>

      <div className="grid grid-cols-3 gap-2.5 max-lg:grid-cols-2 max-sm:grid-cols-1">
        {breakdown.map((item) => {
          const palette = colors.get(item.serviceName.toLowerCase());
          const accent =
            (palette
              ? pickAccessibleAccentColor(
                  "#23242d",
                  palette.backgroundColor,
                  palette.textColor,
                )
              : null) ?? "#9ca3af";
          const isSelected =
            !item.isUnassigned && activeService === item.serviceName;
          const barWidth = Math.min(
            100,
            Math.round((item.salesUsdt / maxSalesUsdt) * 100),
          );

          return (
            <button
              key={item.serviceName}
              type="button"
              disabled={item.isUnassigned}
              onClick={() => {
                if (item.isUnassigned) return;
                onSelectService(
                  isSelected ? allServicesKey : item.serviceName,
                );
              }}
              aria-pressed={isSelected}
              className={cn(
                "bg-muted/80 hover:bg-muted border-border/60 focus-visible:outline-ring flex flex-col gap-2 rounded-lg border border-l-4 p-3 text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 disabled:cursor-default disabled:hover:bg-muted/80",
                isSelected && "ring-primary/70 bg-muted ring-1",
              )}
              style={{ borderLeftColor: accent }}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="truncate text-sm font-semibold">
                  {item.serviceName}
                </span>
                <span
                  className={cn(
                    "shrink-0 rounded-full px-2 py-0.5 text-[11px] font-medium",
                    item.profitUsdt < 0
                      ? "bg-destructive/15 text-destructive"
                      : "bg-emerald-500/15 text-emerald-400",
                  )}
                >
                  {item.marginPercent !== null
                    ? `${item.marginPercent}% margen`
                    : item.profitUsdt < 0
                      ? "Solo costos"
                      : "0%"}
                </span>
              </div>

              <div className="grid grid-cols-3 gap-2 text-xs">
                <div>
                  <span className="text-muted-foreground block text-[11px]">
                    Ventas ({item.salesCount})
                  </span>
                  <span className="font-medium">{usdt(item.salesUsdt)}</span>
                </div>
                <div>
                  <span className="text-muted-foreground block text-[11px]">
                    Costos ({item.costsCount})
                  </span>
                  <span className="font-medium">{usdt(item.costsUsdt)}</span>
                </div>
                <div>
                  <span className="text-muted-foreground block text-[11px]">
                    Ganancia
                  </span>
                  <span
                    className={cn(
                      "font-semibold",
                      item.profitUsdt < 0
                        ? "text-destructive"
                        : "text-emerald-400",
                    )}
                  >
                    {usdt(item.profitUsdt)}
                  </span>
                </div>
              </div>

              <div className="space-y-1">
                <div className="bg-background/60 h-1.5 w-full overflow-hidden rounded-full">
                  <div
                    className="h-full rounded-full transition-all"
                    style={{
                      width: `${barWidth}%`,
                      backgroundColor: accent,
                    }}
                  />
                </div>
                <span className="text-muted-foreground block text-[11px]">
                  Ganancia en Bs: {bs(item.profitBs)}
                </span>
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
}
