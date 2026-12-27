"use client";

import { useState, type ReactNode } from "react";
import type { InferToolOutput } from "ai";
import { AlertTriangle, CheckCircle2 } from "lucide-react";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/shared/components/ui/table";
import { Button } from "@/shared/components/ui/button";
import { StatusBadge } from "@/features/subscriptions/components/table/columns";
import { formatShortDate } from "@/shared/lib/date";
import { formatMoney } from "@/shared/lib/money";
export { TOOL_LABELS } from "@/features/assistant/lib/tool-meta";
// Type-only: the tools run on the server
import type {
  AgentActionResult,
  AssistantTools,
} from "@/features/assistant/server/tools";

type Output<NAME extends keyof AssistantTools> = InferToolOutput<
  AssistantTools[NAME]
>;

// Rows shown before "Ver todos"
const COLLAPSED_ROWS = 10;

function shortDate(value: string | null) {
  return value ? formatShortDate(value) : "-";
}

// The frame around every result: count, the rows (collapsed past 10), and a
// note when the tool returned fewer rows than it matched
function ResultFrame<ROW>({
  title,
  total,
  rows,
  header,
  renderRow,
  empty,
}: {
  title: string;
  total: number;
  rows: ROW[];
  header: ReactNode;
  renderRow: (row: ROW) => ReactNode;
  empty?: ReactNode;
}) {
  const [expanded, setExpanded] = useState(false);
  const visible = expanded ? rows : rows.slice(0, COLLAPSED_ROWS);

  return (
    <div className="bg-muted w-full overflow-hidden rounded-lg">
      <div className="text-muted-foreground flex items-center justify-between gap-2 border-b px-3 py-2 text-xs">
        <span className="text-foreground font-medium">{title}</span>
        <span>
          {total === 1 ? "1 resultado" : `${total} resultados`}
          {rows.length < total && ` · mostrando ${rows.length}`}
        </span>
      </div>
      {rows.length === 0 ? (
        <div className="text-muted-foreground px-3 py-4 text-center text-sm">
          {empty ?? "Sin resultados"}
        </div>
      ) : (
        <>
          <Table className="text-xs">
            <TableHeader>
              <TableRow>{header}</TableRow>
            </TableHeader>
            <TableBody>{visible.map(renderRow)}</TableBody>
          </Table>
          {rows.length > COLLAPSED_ROWS && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="w-full rounded-none border-t text-xs"
              onClick={() => setExpanded((value) => !value)}
            >
              {expanded ? "Ver menos" : `Ver todos (${rows.length})`}
            </Button>
          )}
        </>
      )}
    </div>
  );
}

function ServicesHint({ names }: { names?: string[] }) {
  if (!names?.length) return null;
  return <>Servicios disponibles: {names.join(", ")}</>;
}

function SubscriptionsResult({
  output,
}: {
  output: Output<"buscarSuscripciones">;
}) {
  return (
    <ResultFrame
      title="Suscripciones"
      total={output.total}
      rows={output.rows}
      empty={<ServicesHint names={output.availableServices} />}
      header={
        <>
          <TableHead>Cliente</TableHead>
          <TableHead>Servicio</TableHead>
          <TableHead>Estado</TableHead>
          <TableHead>Vence</TableHead>
          <TableHead className="text-right">Monto</TableHead>
        </>
      }
      renderRow={(row) => (
        <TableRow key={row.id}>
          <TableCell>
            <div className="font-medium">{row.clientName}</div>
            <div className="text-muted-foreground">{row.phoneNumber}</div>
          </TableCell>
          <TableCell>
            <div>{row.serviceName}</div>
            <div className="text-muted-foreground">
              {row.profileName} · {row.accountEmail}
            </div>
          </TableCell>
          <TableCell>
            <StatusBadge row={row} compact />
          </TableCell>
          <TableCell>{shortDate(row.expirationDate)}</TableCell>
          <TableCell className="text-right">
            {row.amountBs === null ? "-" : `${formatMoney(row.amountBs)} Bs`}
          </TableCell>
        </TableRow>
      )}
    />
  );
}

function ClientsResult({ output }: { output: Output<"listarClientes"> }) {
  return (
    <ResultFrame
      title="Clientes"
      total={output.total}
      rows={output.rows}
      header={
        <>
          <TableHead>Cliente</TableHead>
          <TableHead>Suscripciones</TableHead>
          <TableHead>Servicios</TableHead>
        </>
      }
      renderRow={(row) => (
        <TableRow key={row.id}>
          <TableCell>
            <div className="font-medium">{row.clientName}</div>
            <div className="text-muted-foreground">{row.phoneNumber}</div>
          </TableCell>
          <TableCell>
            {row.activeCount} vigentes / {row.subscriptionCount}
          </TableCell>
          <TableCell className="whitespace-normal">
            {row.services.join(", ") || "-"}
          </TableCell>
        </TableRow>
      )}
    />
  );
}

function AccountsResult({ output }: { output: Output<"listarCuentas"> }) {
  return (
    <ResultFrame
      title="Cuentas"
      total={output.total}
      rows={output.rows}
      empty={<ServicesHint names={output.availableServices} />}
      header={
        <>
          <TableHead>Cuenta</TableHead>
          <TableHead>Vence</TableHead>
          <TableHead>Pantallas</TableHead>
        </>
      }
      renderRow={(row) => (
        <TableRow key={row.id}>
          <TableCell>
            <div className="font-medium">{row.email}</div>
            <div className="text-muted-foreground">
              {row.serviceName ?? "Sin servicio"}
            </div>
          </TableCell>
          <TableCell>{shortDate(row.expirationDate)}</TableCell>
          <TableCell className="whitespace-normal">
            <div>
              {row.screensFree} libres de {row.screensTotal}
            </div>
            {row.freeProfiles.length > 0 && (
              <div className="text-muted-foreground">
                {row.freeProfiles.join(", ")}
              </div>
            )}
          </TableCell>
        </TableRow>
      )}
    />
  );
}

function ServicesResult({ output }: { output: Output<"listarServicios"> }) {
  return (
    <ResultFrame
      title="Servicios"
      total={output.total}
      rows={output.rows}
      header={
        <>
          <TableHead>Servicio</TableHead>
          <TableHead>Precio</TableHead>
          <TableHead>Cuentas</TableHead>
          <TableHead>Vigentes</TableHead>
        </>
      }
      renderRow={(row) => (
        <TableRow key={row.id}>
          <TableCell className="font-medium">{row.serviceName}</TableCell>
          <TableCell>
            {formatMoney(row.price)} {row.currency}
          </TableCell>
          <TableCell>{row.accounts}</TableCell>
          <TableCell>{row.activeSubscriptions}</TableCell>
        </TableRow>
      )}
    />
  );
}

function Stat({
  label,
  value,
  detail,
}: {
  label: string;
  value: string;
  detail?: string;
}) {
  return (
    <div className="bg-muted rounded-md px-3 py-2">
      <div className="text-muted-foreground text-xs">{label}</div>
      <div className="font-semibold">{value}</div>
      {detail && <div className="text-muted-foreground text-xs">{detail}</div>}
    </div>
  );
}

// Answers saved before the sales history have no USDT or profit figures, so
// those are optional here
const usdtDetail = (value: number | undefined) =>
  value === undefined ? undefined : `${formatMoney(value)} USDT`;

function EarningsResult({ output }: { output: Output<"resumenGanancias"> }) {
  const costsBs = output.costsBs ?? 0;
  const costsUsdt = output.costsUsdt;
  const costsCount = output.costsCount ?? 0;
  const hasProfit = output.profitBs !== undefined;

  return (
    <div className="space-y-2">
      <div className="grid grid-cols-2 gap-2 max-sm:grid-cols-1">
        <Stat
          label={`Ventas ${shortDate(output.desde)} – ${shortDate(output.hasta)}`}
          value={`${formatMoney(output.salesBs)} Bs`}
          detail={usdtDetail(output.salesUsdt)}
        />
        <Stat
          label={`Costos (${costsCount})`}
          value={`${formatMoney(costsBs)} Bs`}
          detail={usdtDetail(costsUsdt)}
        />
        {hasProfit && (
          <Stat
            label="Ganancia neta"
            value={`${formatMoney(output.profitBs)} Bs`}
            detail={usdtDetail(output.profitUsdt)}
          />
        )}
        <Stat
          label="Número de ventas"
          value={String(output.salesCount)}
        />
      </div>
      <ResultFrame
        title="Finanzas por servicio"
        total={output.byService.length}
        rows={output.byService}
        header={
          <>
            <TableHead>Servicio</TableHead>
            <TableHead>Ventas</TableHead>
            <TableHead className="text-right">Ingresos</TableHead>
            <TableHead className="text-right">Costos</TableHead>
            {hasProfit && (
              <TableHead className="text-right">Ganancia</TableHead>
            )}
          </>
        }
        renderRow={(row) => (
          <TableRow key={row.serviceName}>
            <TableCell className="font-medium">{row.serviceName}</TableCell>
            <TableCell>{row.count}</TableCell>
            <TableCell className="text-right">
              <div>{formatMoney(row.totalBs)} Bs</div>
              <div className="text-muted-foreground text-xs">
                {usdtDetail(row.totalUsdt)}
              </div>
            </TableCell>
            <TableCell className="text-right">
              <div>{formatMoney(row.costBs ?? 0)} Bs</div>
              <div className="text-muted-foreground text-xs">
                {usdtDetail(row.costUsdt)}
              </div>
            </TableCell>
            {hasProfit && (
              <TableCell className="text-right">
                <div>{formatMoney(row.profitBs)} Bs</div>
                <div className="text-muted-foreground text-xs">
                  {usdtDetail(row.profitUsdt)}
                </div>
              </TableCell>
            )}
          </TableRow>
        )}
      />
    </div>
  );
}

function CostsResult({ output }: { output: Output<"listarCostos"> }) {
  return (
    <div className="space-y-2">
      <div className="grid grid-cols-2 gap-2">
        <Stat
          label={`Costos en Bs (${output.total})`}
          value={`${formatMoney(output.totalBs)} Bs`}
        />
        <Stat
          label="Equivalente en USDT"
          value={`${formatMoney(output.totalUsdt)} USDT`}
        />
      </div>
      <ResultFrame
        title={`Costos ${shortDate(output.desde)} – ${shortDate(output.hasta)}`}
        total={output.total}
        rows={output.rows}
        header={
          <>
            <TableHead>Fecha</TableHead>
            <TableHead>Concepto / Cuenta</TableHead>
            <TableHead className="text-right">Costo</TableHead>
          </>
        }
        renderRow={(row) => (
          <TableRow key={row.id}>
            <TableCell>{shortDate(row.incurredAt)}</TableCell>
            <TableCell className="whitespace-normal">
              <div className="font-medium">{row.note ?? "Costo"}</div>
              <div className="text-muted-foreground">
                {[row.serviceName, row.accountEmail].filter(Boolean).join(" · ") ||
                  "-"}
              </div>
            </TableCell>
            <TableCell className="text-right">
              <div>{formatMoney(row.amountBs)} Bs</div>
              <div className="text-muted-foreground">
                {formatMoney(row.amountUsdt)} USDT
              </div>
            </TableCell>
          </TableRow>
        )}
      />
    </div>
  );
}

function SalesListResult({ output }: { output: Output<"listarVentas"> }) {
  return (
    <div className="space-y-2">
      <div className="grid grid-cols-2 gap-2">
        <Stat
          label={`Ventas vigentes (${output.total})`}
          value={`${formatMoney(output.totalBs)} Bs`}
        />
        <Stat
          label="Equivalente en USDT"
          value={`${formatMoney(output.totalUsdt)} USDT`}
        />
      </div>
      <ResultFrame
        title={`Ventas ${shortDate(output.desde)} – ${shortDate(output.hasta)}`}
        total={output.rows.length}
        rows={output.rows}
        header={
          <>
            <TableHead>Fecha</TableHead>
            <TableHead>Cliente / Servicio</TableHead>
            <TableHead className="text-right">Monto</TableHead>
          </>
        }
        renderRow={(row) => (
          <TableRow
            key={row.id}
            className={row.voidedAt ? "text-muted-foreground line-through opacity-60" : ""}
          >
            <TableCell>{shortDate(row.soldAt)}</TableCell>
            <TableCell className="whitespace-normal">
              <div className="font-medium">{row.clientName}</div>
              <div className="text-muted-foreground">
                {row.serviceName} · {row.kind === "RENEWAL" ? "Renovación" : "Nueva"}
              </div>
            </TableCell>
            <TableCell className="text-right">
              <div>{formatMoney(row.grossBs)} Bs</div>
              <div className="text-muted-foreground">
                {formatMoney(row.grossUsdt)} USDT
              </div>
            </TableCell>
          </TableRow>
        )}
      />
    </div>
  );
}

function ActionReceiptCard({ output }: { output: AgentActionResult }) {
  return (
    <div
      className={`space-y-1.5 rounded-lg border px-3 py-2.5 text-xs ${
        output.ok
          ? "border-emerald-500/35 bg-emerald-500/10"
          : "border-amber-500/40 bg-amber-500/10"
      }`}
    >
      <div className="flex items-start gap-2">
        {output.ok ? (
          <CheckCircle2
            aria-hidden="true"
            className="mt-0.5 size-4 shrink-0 text-emerald-400"
          />
        ) : (
          <AlertTriangle
            aria-hidden="true"
            className="mt-0.5 size-4 shrink-0 text-amber-400"
          />
        )}
        <div className="min-w-0 flex-1 space-y-1">
          <p className="text-foreground font-semibold">{output.action}</p>
          <p className="text-foreground/90 whitespace-pre-wrap">
            {output.summary}
          </p>
          {output.details && output.details.length > 0 && (
            <ul className="text-muted-foreground space-y-0.5 pt-0.5">
              {output.details.map((line, i) => (
                <li key={i}>• {line}</li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}

// Renders a finished tool call as its table or action receipt
export function ToolResult({
  name,
  output,
}: {
  name: keyof AssistantTools;
  output: unknown;
}) {
  switch (name) {
    case "buscarSuscripciones":
      return (
        <SubscriptionsResult output={output as Output<"buscarSuscripciones">} />
      );
    case "listarClientes":
      return <ClientsResult output={output as Output<"listarClientes">} />;
    case "listarCuentas":
      return <AccountsResult output={output as Output<"listarCuentas">} />;
    case "listarServicios":
      return <ServicesResult output={output as Output<"listarServicios">} />;
    case "resumenGanancias":
      return <EarningsResult output={output as Output<"resumenGanancias">} />;
    case "listarCostos":
      return <CostsResult output={output as Output<"listarCostos">} />;
    case "listarVentas":
      return <SalesListResult output={output as Output<"listarVentas">} />;
    default: {
      if (
        output &&
        typeof output === "object" &&
        "ok" in output &&
        "summary" in output
      ) {
        return <ActionReceiptCard output={output as AgentActionResult} />;
      }
      return null;
    }
  }
}
