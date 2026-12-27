"use client";

import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  ChevronLeft,
  ChevronRight,
  Download,
  Search,
  TrendingDown,
  TrendingUp,
  X,
} from "lucide-react";
import { Button } from "@/shared/components/ui/button";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/shared/components/ui/card";
import { DataTable } from "@/shared/components/ui/data-table";
import { Input } from "@/shared/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/shared/components/ui/select";
import { Skeleton } from "@/shared/components/ui/skeleton";
import useIsMobile from "@/shared/hooks/useIsMobile";
import { getErrorMessage } from "@/shared/lib/errors";
import { fetchServices } from "@/features/streaming-services/services/service-management/services";
import type { ServiceProps } from "@/features/streaming-services/types/service";
import SalesList from "@/features/sales/components/SalesList";
import CostsList from "@/features/sales/components/CostsList";
import CreateCostDialog from "@/features/sales/components/CreateCostDialog";
import ServiceProfitabilitySection from "@/features/sales/components/ServiceProfitabilitySection";
import {
  salesColumns,
  type ServiceColors,
} from "@/features/sales/components/table/columns";
import { costColumns } from "@/features/sales/components/table/costColumns";
import {
  currentMonth,
  monthLabel,
  shiftMonth,
} from "@/features/sales/lib/month";
import {
  bs,
  costTotalsOf,
  costsCsv,
  downloadCsv,
  salesCsv,
  totalsOf,
  usdt,
} from "@/features/sales/lib/sales";
import { useMonthlyFinances } from "@/features/sales/hooks/useMonthlyFinances";

const ALL_SERVICES = "ALL";
type FinanceView = "SALES" | "COSTS";

type DeltaTrend = {
  text: string;
  direction: "up" | "down" | "flat";
  positive: boolean;
};

function computeDelta(
  current: number,
  previous: number,
  prevLabel: string,
  higherIsBetter = true,
): DeltaTrend | null {
  if (previous === 0) {
    if (current === 0) return null;
    return {
      text: `Nuevo vs ${prevLabel}`,
      direction: current > 0 ? "up" : "down",
      positive: higherIsBetter ? current > 0 : current < 0,
    };
  }

  const pct = Math.round(((current - previous) / Math.abs(previous)) * 100);
  if (pct === 0) {
    return { text: `0% vs ${prevLabel}`, direction: "flat", positive: true };
  }
  const direction = pct > 0 ? "up" : "down";
  const sign = pct > 0 ? "+" : "";
  return {
    text: `${sign}${pct}% vs ${prevLabel}`,
    direction,
    positive: higherIsBetter ? pct > 0 : pct < 0,
  };
}

function Tile({
  label,
  value,
  detail,
  delta,
}: {
  label: string;
  value: string;
  detail?: string;
  delta?: DeltaTrend | null;
}) {
  return (
    <div className="bg-muted flex flex-col gap-0.5 rounded-lg px-4 py-3">
      <div className="flex items-center justify-between gap-2">
        <span className="text-muted-foreground text-xs">{label}</span>
        {delta && (
          <span
            className={`inline-flex items-center gap-0.5 rounded-full px-1.5 py-0.5 text-[11px] font-medium ${
              delta.direction === "flat"
                ? "bg-background/50 text-muted-foreground"
                : delta.positive
                  ? "bg-emerald-500/15 text-emerald-400"
                  : "bg-destructive/15 text-destructive"
            }`}
          >
            {delta.direction === "up" && (
              <TrendingUp aria-hidden="true" className="size-3" />
            )}
            {delta.direction === "down" && (
              <TrendingDown aria-hidden="true" className="size-3" />
            )}
            {delta.text}
          </span>
        )}
      </div>
      <span className="text-lg font-bold">{value}</span>
      {detail && (
        <span className="text-muted-foreground text-xs">{detail}</span>
      )}
    </div>
  );
}

export default function SalesSection() {
  const isMobile = useIsMobile();
  const thisMonth = currentMonth();
  const [month, setMonth] = useState(thisMonth);
  const [view, setView] = useState<FinanceView>("SALES");
  const [service, setService] = useState(ALL_SERVICES);
  const [searchTerm, setSearchTerm] = useState("");

  const prevMonth = shiftMonth(month, -1);
  const { salesQuery, costsQuery, isLoading } = useMonthlyFinances(month);
  const prevFinances = useMonthlyFinances(prevMonth);

  const services = useQuery<ServiceProps[]>({
    queryKey: ["services"],
    queryFn: fetchServices,
  });

  const colors = useMemo<ServiceColors>(
    () =>
      new Map(
        (services.data ?? []).map((s) => [
          s.serviceName.toLowerCase(),
          { textColor: s.textColor, backgroundColor: s.backgroundColor },
        ]),
      ),
    [services.data],
  );

  const saleTableColumns = useMemo(() => salesColumns(colors), [colors]);
  const costTableColumns = useMemo(() => costColumns(colors), [colors]);

  const saleRows = useMemo(
    () => salesQuery.data?.rows ?? [],
    [salesQuery.data],
  );
  const costRows = useMemo(
    () => costsQuery.data?.rows ?? [],
    [costsQuery.data],
  );

  const serviceNames = useMemo(() => {
    const names = new Set<string>();
    for (const row of saleRows) names.add(row.serviceName);
    for (const row of costRows) {
      if (row.serviceName) names.add(row.serviceName);
    }
    return [...names].sort((a, b) => a.localeCompare(b, "es"));
  }, [saleRows, costRows]);

  const activeService = serviceNames.includes(service) ? service : ALL_SERVICES;
  const normalizedTerm = searchTerm.trim().toLowerCase();

  const filteredSales = useMemo(
    () =>
      saleRows.filter(
        (row) =>
          (activeService === ALL_SERVICES ||
            row.serviceName === activeService) &&
          (!normalizedTerm ||
            row.clientName.toLowerCase().includes(normalizedTerm)),
      ),
    [saleRows, activeService, normalizedTerm],
  );

  const filteredCosts = useMemo(
    () =>
      costRows.filter((row) => {
        const matchesService =
          activeService === ALL_SERVICES || row.serviceName === activeService;
        if (!matchesService) return false;
        if (!normalizedTerm) return true;
        const haystack = [row.note, row.accountEmail, row.serviceName]
          .filter(Boolean)
          .join(" ")
          .toLowerCase();
        return haystack.includes(normalizedTerm);
      }),
    [costRows, activeService, normalizedTerm],
  );

  const salesTotals = useMemo(() => totalsOf(filteredSales), [filteredSales]);
  const costsTotals = useMemo(
    () => costTotalsOf(filteredCosts),
    [filteredCosts],
  );

  const prevSalesTotals = useMemo(() => {
    const rows = prevFinances.salesQuery.data?.rows ?? [];
    const matching = rows.filter(
      (row) =>
        (activeService === ALL_SERVICES || row.serviceName === activeService) &&
        (!normalizedTerm ||
          row.clientName.toLowerCase().includes(normalizedTerm)),
    );
    return totalsOf(matching);
  }, [prevFinances.salesQuery.data, activeService, normalizedTerm]);

  const prevCostsTotals = useMemo(() => {
    const rows = prevFinances.costsQuery.data?.rows ?? [];
    const matching = rows.filter((row) => {
      const matchesService =
        activeService === ALL_SERVICES || row.serviceName === activeService;
      if (!matchesService) return false;
      if (!normalizedTerm) return true;
      const haystack = [row.note, row.accountEmail, row.serviceName]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      return haystack.includes(normalizedTerm);
    });
    return costTotalsOf(matching);
  }, [prevFinances.costsQuery.data, activeService, normalizedTerm]);

  const profitBs = salesTotals.grossBs - costsTotals.amountBs;
  const profitUsdt = salesTotals.grossUsdt - costsTotals.amountUsdt;
  const prevProfitUsdt = prevSalesTotals.grossUsdt - prevCostsTotals.amountUsdt;
  const prevMonthShort = monthLabel(prevMonth, false).slice(0, 3);
  const showDeltas = !prevFinances.isLoading;

  const salesDelta = showDeltas
    ? computeDelta(
        salesTotals.grossUsdt,
        prevSalesTotals.grossUsdt,
        prevMonthShort,
        true,
      )
    : null;
  const costsDelta = showDeltas
    ? computeDelta(
        costsTotals.amountUsdt,
        prevCostsTotals.amountUsdt,
        prevMonthShort,
        false,
      )
    : null;
  const profitDelta = showDeltas
    ? computeDelta(profitUsdt, prevProfitUsdt, prevMonthShort, true)
    : null;
  const countDelta = showDeltas
    ? computeDelta(
        salesTotals.count,
        prevSalesTotals.count,
        prevMonthShort,
        true,
      )
    : null;
  const marginPercent =
    salesTotals.grossUsdt > 0
      ? Math.round((profitUsdt / salesTotals.grossUsdt) * 100)
      : null;

  const profitDetail =
    profitUsdt < 0
      ? `${usdt(profitUsdt)} · Por cubrir`
      : marginPercent !== null && costsTotals.amountUsdt > 0
        ? `${usdt(profitUsdt)} · Margen ${marginPercent}%`
        : usdt(profitUsdt);

  const filtered = activeService !== ALL_SERVICES || !!normalizedTerm;

  const activeRowsCount =
    view === "SALES" ? filteredSales.length : filteredCosts.length;
  const emptyMessage =
    view === "SALES"
      ? filtered
        ? "No hay ventas para los filtros seleccionados"
        : `Sin ventas en ${monthLabel(month, false)}`
      : filtered
        ? "No hay costos para los filtros seleccionados"
        : `Sin costos registrados en ${monthLabel(month, false)}`;

  function exportCsv() {
    if (view === "SALES") {
      downloadCsv(`ventas-${month}.csv`, salesCsv(filteredSales));
    } else {
      downloadCsv(`costos-${month}.csv`, costsCsv(filteredCosts));
    }
  }

  const activeQueryError =
    view === "SALES"
      ? salesQuery.isError
        ? getErrorMessage(salesQuery.error, "No se pudieron cargar las ventas")
        : null
      : costsQuery.isError
        ? getErrorMessage(costsQuery.error, "No se pudieron cargar los costos")
        : null;

  const activeViewLoading =
    view === "SALES" ? salesQuery.isLoading : costsQuery.isLoading;

  return (
    <Card className="col-span-4 gap-0 py-0 pb-0! max-sm:col-span-1">
      <CardHeader className="gap-0 py-4 shadow-md max-sm:px-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-3">
            <CardTitle className="text-lg font-bold">Finanzas</CardTitle>
            <CreateCostDialog />
          </div>
          <div className="flex items-center gap-1">
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              aria-label="Mes anterior"
              onClick={() => setMonth(shiftMonth(month, -1))}
            >
              <ChevronLeft aria-hidden="true" />
            </Button>
            <span className="w-32 text-center text-sm font-medium">
              {monthLabel(month)}
            </span>
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              aria-label="Mes siguiente"
              disabled={month >= thisMonth}
              onClick={() => setMonth(shiftMonth(month, 1))}
            >
              <ChevronRight aria-hidden="true" />
            </Button>
          </div>
        </div>

        <div className="mt-4 grid grid-cols-4 gap-3 max-lg:grid-cols-2">
          {isLoading ? (
            Array.from({ length: 4 }).map((_, index) => (
              <Skeleton
                key={`finance-tile-skeleton-${index}`}
                className="h-19 w-full rounded-lg"
              />
            ))
          ) : (
            <>
              <Tile
                label="Ventas totales"
                value={bs(salesTotals.grossBs)}
                detail={usdt(salesTotals.grossUsdt)}
                delta={salesDelta}
              />
              <Tile
                label="Costos"
                value={bs(costsTotals.amountBs)}
                detail={`${usdt(costsTotals.amountUsdt)} · ${costsTotals.count} ${
                  costsTotals.count === 1 ? "costo" : "costos"
                }`}
                delta={costsDelta}
              />
              <Tile
                label="Ganancia neta"
                value={bs(profitBs)}
                detail={profitDetail}
                delta={profitDelta}
              />
              <Tile
                label="Número de ventas"
                value={String(salesTotals.count)}
                detail={`${salesTotals.newCount} ${
                  salesTotals.newCount === 1 ? "nueva" : "nuevas"
                } · ${salesTotals.renewalCount} ${
                  salesTotals.renewalCount === 1
                    ? "renovación"
                    : "renovaciones"
                }`}
                delta={countDelta}
              />
            </>
          )}
        </div>

        {!isLoading && (
          <ServiceProfitabilitySection
            saleRows={saleRows}
            costRows={costRows}
            colors={colors}
            activeService={activeService}
            allServicesKey={ALL_SERVICES}
            onSelectService={setService}
          />
        )}

        <search
          aria-label="Filtrar finanzas"
          className="mt-4 flex flex-wrap items-center gap-2"
        >
          <div
            role="group"
            aria-label="Ver ventas o costos"
            className="bg-muted inline-flex rounded-lg p-1"
          >
            <Button
              type="button"
              size="sm"
              variant={view === "SALES" ? "default" : "ghost"}
              aria-pressed={view === "SALES"}
              onClick={() => setView("SALES")}
              className="h-7 px-3 text-xs"
            >
              Ventas ({salesTotals.count})
            </Button>
            <Button
              type="button"
              size="sm"
              variant={view === "COSTS" ? "default" : "ghost"}
              aria-pressed={view === "COSTS"}
              onClick={() => setView("COSTS")}
              className="h-7 px-3 text-xs"
            >
              Costos ({costsTotals.count})
            </Button>
          </div>

          <Select value={activeService} onValueChange={setService}>
            <SelectTrigger
              aria-label="Filtrar por servicio"
              className="w-44 max-sm:flex-1"
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL_SERVICES}>Todos los servicios</SelectItem>
              {serviceNames.map((name) => (
                <SelectItem key={name} value={name}>
                  {name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          <div className="relative w-full min-w-0 sm:w-72">
            <Search
              aria-hidden="true"
              className="text-muted-foreground pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2"
            />
            <Input
              type="search"
              enterKeyHint="search"
              autoCorrect="off"
              spellCheck={false}
              aria-label={
                view === "SALES" ? "Buscar cliente" : "Buscar concepto o cuenta"
              }
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder={
                view === "SALES"
                  ? "Buscar cliente"
                  : "Buscar concepto o cuenta"
              }
              className="px-9"
            />
            {searchTerm && (
              <button
                type="button"
                onClick={() => setSearchTerm("")}
                className="text-muted-foreground hover:text-foreground focus-visible:outline-ring absolute top-1/2 right-2 flex min-h-6 min-w-6 -translate-y-1/2 items-center justify-center rounded-md focus-visible:outline-2"
              >
                <span className="sr-only">Limpiar búsqueda</span>
                <X aria-hidden="true" className="h-4 w-4" />
              </button>
            )}
          </div>

          <Button
            type="button"
            variant="outline"
            className="ml-auto max-sm:ml-0"
            disabled={activeRowsCount === 0}
            onClick={exportCsv}
          >
            <Download aria-hidden="true" />
            Exportar CSV
          </Button>
        </search>
      </CardHeader>

      <CardContent className="px-0">
        {activeViewLoading ? (
          <div className="divide-y border-t">
            {Array.from({ length: 6 }).map((_, index) => (
              <div
                key={`finance-row-skeleton-${index}`}
                className="flex items-center justify-between gap-3 px-4 py-3"
              >
                <div className="space-y-1.5">
                  <Skeleton className="h-4 w-36" />
                  <Skeleton className="h-3 w-24" />
                </div>
                <Skeleton className="h-5 w-20" />
              </div>
            ))}
          </div>
        ) : activeQueryError ? (
          <div role="alert" className="text-destructive border-t px-6 py-4">
            {activeQueryError}
          </div>
        ) : view === "SALES" ? (
          isMobile ? (
            <SalesList
              data={filteredSales}
              colors={colors}
              emptyMessage={emptyMessage}
            />
          ) : (
            <DataTable
              columns={saleTableColumns}
              data={filteredSales}
              emptyMessage={emptyMessage}
              ariaLabel="Ventas"
              getRowClassName={(row) =>
                row.voidedAt
                  ? "text-muted-foreground [&>td:not(:last-child)]:line-through [&>td:not(:last-child)]:opacity-60"
                  : ""
              }
            />
          )
        ) : isMobile ? (
          <CostsList
            data={filteredCosts}
            colors={colors}
            emptyMessage={emptyMessage}
          />
        ) : (
          <DataTable
            columns={costTableColumns}
            data={filteredCosts}
            emptyMessage={emptyMessage}
            ariaLabel="Costos"
            getRowClassName={(row) =>
              row.voidedAt
                ? "text-muted-foreground [&>td:not(:last-child)]:line-through [&>td:not(:last-child)]:opacity-60"
                : ""
            }
          />
        )}
      </CardContent>
    </Card>
  );
}
