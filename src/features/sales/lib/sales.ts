import { format } from "date-fns";
import { es } from "date-fns/locale";
import { formatMoney } from "@/shared/lib/money";
import type {
  CostRow,
  CostsTotals,
  SaleRow,
  SalesTotals,
} from "@/features/sales/types/sale";

export const SALE_KIND_LABEL: Record<SaleRow["kind"], string> = {
  NEW: "Nueva",
  RENEWAL: "Renovación",
};

export const RATE_SOURCE_LABEL: Record<SaleRow["rateSource"], string> = {
  BINANCE: "Binance",
  CUSTOM: "Manual",
};

// Cents -> "1.234,56 Bs" / "1,23 USDT"
export const bs = (cents: number) => `${formatMoney(cents / 100)} Bs`;
export const usdt = (cents: number) => `${formatMoney(cents / 100)} USDT`;

// "20 oct 2026, 14:35" in the viewer's timezone
export function saleDateTime(iso: string) {
  return format(new Date(iso), "d MMM yyyy, HH:mm", { locale: es });
}

// Totals of the given sales rows, leaving voided sales out
export function totalsOf(rows: SaleRow[]): SalesTotals {
  const totals: SalesTotals = {
    count: 0,
    newCount: 0,
    renewalCount: 0,
    grossBs: 0,
    grossUsdt: 0,
  };
  for (const row of rows) {
    if (row.voidedAt) continue;
    totals.count += 1;
    if (row.kind === "RENEWAL") {
      totals.renewalCount += 1;
    } else {
      totals.newCount += 1;
    }
    totals.grossBs += row.grossBs;
    totals.grossUsdt += row.grossUsdt;
  }
  return totals;
}

// Totals of the given cost rows, leaving voided costs out
export function costTotalsOf(rows: CostRow[]): CostsTotals {
  const totals: CostsTotals = {
    count: 0,
    amountBs: 0,
    amountUsdt: 0,
  };
  for (const row of rows) {
    if (row.voidedAt) continue;
    totals.count += 1;
    totals.amountBs += row.amountBs;
    totals.amountUsdt += row.amountUsdt;
  }
  return totals;
}

const csvDecimal = (cents: number) =>
  (cents / 100).toFixed(2).replace(".", ",");
const csvCell = (value: string) => `"${value.replace(/"/g, '""')}"`;

// A CSV that Spanish-locale Excel opens correctly: UTF-8 BOM (accents),
// ";" between columns and "," as the decimal separator
export function salesCsv(rows: SaleRow[]) {
  const header = [
    "Fecha",
    "Cliente",
    "Servicio",
    "Tipo",
    "Monto (Bs)",
    "Monto (USDT)",
    "Tasa (Bs/USDT)",
    "Origen de la tasa",
    "Estado",
  ];
  const lines = rows.map((row) =>
    [
      csvCell(format(new Date(row.soldAt), "yyyy-MM-dd HH:mm")),
      csvCell(row.clientName),
      csvCell(row.serviceName),
      csvCell(SALE_KIND_LABEL[row.kind]),
      csvDecimal(row.grossBs),
      csvDecimal(row.grossUsdt),
      row.rate.toFixed(2).replace(".", ","),
      csvCell(RATE_SOURCE_LABEL[row.rateSource]),
      csvCell(row.voidedAt ? "Anulada" : "Vigente"),
    ].join(";"),
  );
  return "\uFEFF" + [header.map(csvCell).join(";"), ...lines].join("\r\n");
}

export function costsCsv(rows: CostRow[]) {
  const header = [
    "Fecha",
    "Concepto",
    "Cuenta",
    "Servicio",
    "Moneda original",
    "Costo (Bs)",
    "Costo (USDT)",
    "Tasa (Bs/USDT)",
    "Origen de la tasa",
    "Estado",
  ];
  const lines = rows.map((row) =>
    [
      csvCell(format(new Date(row.incurredAt), "yyyy-MM-dd HH:mm")),
      csvCell(row.note ?? "Costo"),
      csvCell(row.accountEmail ?? "-"),
      csvCell(row.serviceName ?? "-"),
      csvCell(row.currency === "BS" ? "Bs" : "USDT"),
      csvDecimal(row.amountBs),
      csvDecimal(row.amountUsdt),
      row.rate.toFixed(2).replace(".", ","),
      csvCell(RATE_SOURCE_LABEL[row.rateSource]),
      csvCell(row.voidedAt ? "Anulado" : "Vigente"),
    ].join(";"),
  );
  return "\uFEFF" + [header.map(csvCell).join(";"), ...lines].join("\r\n");
}

export function downloadCsv(filename: string, content: string) {
  const url = URL.createObjectURL(
    new Blob([content], { type: "text/csv;charset=utf-8" }),
  );
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}
