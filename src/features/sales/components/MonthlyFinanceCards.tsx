"use client";

import { Separator } from "@/shared/components/ui/separator";
import { Skeleton } from "@/shared/components/ui/skeleton";
import { currentMonth, monthLabel } from "@/features/sales/lib/month";
import { bs, usdt } from "@/features/sales/lib/sales";
import { useMonthlyFinances } from "@/features/sales/hooks/useMonthlyFinances";

export default function MonthlyFinanceCards() {
  const month = currentMonth();
  const label = monthLabel(month, false);
  const {
    isLoading,
    isError,
    salesBs,
    salesUsdt,
    salesCount,
    newSalesCount,
    renewalSalesCount,
    costsBs,
    costsUsdt,
    costsCount,
    profitBs,
    profitUsdt,
    marginPercent,
  } = useMonthlyFinances(month);

  const profitSubtext =
    profitUsdt < 0
      ? `${usdt(profitUsdt)} · Por cubrir en costos`
      : marginPercent !== null && costsUsdt > 0
        ? `${usdt(profitUsdt)} · Margen ${marginPercent}%`
        : usdt(profitUsdt);

  return (
    <>
      {/* Highlighted brand card: Net profit (with costs applied) + Costs */}
      <div
        className="text-foreground col-span-2 flex h-32 items-start justify-between gap-1 rounded-xl border border-white/10 p-4 shadow-[inset_0_1px_0_0_rgba(255,255,255,0.16)] max-sm:col-span-1 max-sm:h-fit max-sm:flex-col max-sm:gap-3"
        style={{
          backgroundImage: "linear-gradient(135deg, #6D28D9 0%, #BE185D 100%)",
        }}
      >
        <div className="flex h-full w-1/2 flex-col justify-between gap-3 max-sm:w-full">
          <h2 className="text-sm font-normal text-white/90">
            Ganancia de {label}
          </h2>
          {isLoading ? (
            <Skeleton className="h-8 w-32 bg-white/20" />
          ) : isError ? (
            <p className="text-sm text-white/80">No disponible</p>
          ) : (
            <div>
              <p className="text-xl font-bold text-white">{bs(profitBs)}</p>
              <p className="text-xs text-white/80">{profitSubtext}</p>
            </div>
          )}
        </div>

        <Separator
          orientation="vertical"
          className="mx-3 bg-white/20 max-sm:hidden"
        />
        <Separator className="bg-white/20 sm:hidden" />

        <div className="flex h-full w-1/2 flex-col justify-between gap-3 max-sm:w-full">
          <h2 className="text-sm font-normal text-white/90">
            Costos de {label}
          </h2>
          {isLoading ? (
            <Skeleton className="h-8 w-28 bg-white/20" />
          ) : isError ? (
            <p className="text-sm text-white/80">No disponible</p>
          ) : (
            <div>
              <p className="text-xl font-bold text-white">{bs(costsBs)}</p>
              <p className="text-xs text-white/80">
                {usdt(costsUsdt)} · {costsCount}{" "}
                {costsCount === 1 ? "costo" : "costos"}
              </p>
            </div>
          )}
        </div>
      </div>

      {/* Gross sales (without costs applied) + Number of sales */}
      <div className="bg-card text-card-foreground border-border col-span-2 flex h-32 items-start justify-between gap-1 rounded-xl border p-4 shadow-md max-sm:col-span-1 max-sm:h-fit max-sm:flex-col max-sm:gap-3">
        <div className="flex h-full w-1/2 flex-col justify-between gap-3 max-sm:w-full">
          <h2 className="text-sm font-normal">Ventas totales de {label}</h2>
          {isLoading ? (
            <Skeleton className="h-8 w-32" />
          ) : isError ? (
            <p className="text-muted-foreground text-sm">No disponible</p>
          ) : (
            <div>
              <p className="text-xl font-bold">{bs(salesBs)}</p>
              <p className="text-muted-foreground text-xs">{usdt(salesUsdt)}</p>
            </div>
          )}
        </div>

        <Separator orientation="vertical" className="mx-3 max-sm:hidden" />
        <Separator className="sm:hidden" />

        <div className="flex h-full w-1/2 flex-col justify-between gap-3 max-sm:w-full">
          <h2 className="text-sm font-normal">Número de ventas</h2>
          {isLoading ? (
            <Skeleton className="h-8 w-20" />
          ) : isError ? (
            <p className="text-muted-foreground text-sm">No disponible</p>
          ) : (
            <div>
              <p className="text-xl font-bold">{salesCount}</p>
              <p className="text-muted-foreground text-xs">
                {newSalesCount} {newSalesCount === 1 ? "nueva" : "nuevas"} ·{" "}
                {renewalSalesCount}{" "}
                {renewalSalesCount === 1 ? "renovación" : "renovaciones"}
              </p>
            </div>
          )}
        </div>
      </div>
    </>
  );
}
