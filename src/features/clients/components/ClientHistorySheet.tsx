"use client";

import { useQuery } from "@tanstack/react-query";
import { MessageCircle } from "lucide-react";
import { fetchClientHistory } from "@/features/clients/services/clients";
import type { Client } from "@/features/clients/types/client";
import ServiceLogo from "@/features/streaming-services/components/ServiceLogo";
import { getDerivedStatus } from "@/features/subscriptions/lib/status";
import { STATUS_LABEL } from "@/features/subscriptions/components/table/columns";
import { bs, usdt } from "@/features/sales/lib/sales";
import { formatDate, formatShortDate } from "@/shared/lib/date";
import { formatPin } from "@/shared/lib/pin";
import { getErrorMessage } from "@/shared/lib/errors";
import { toWhatsAppNumber } from "@/shared/lib/phone";
import useIsMobile from "@/shared/hooks/useIsMobile";
import { Badge } from "@/shared/components/ui/badge";
import { Button } from "@/shared/components/ui/button";
import { Skeleton } from "@/shared/components/ui/skeleton";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/shared/components/ui/sheet";
import {
  Drawer,
  DrawerContent,
  DrawerDescription,
  DrawerHeader,
  DrawerTitle,
} from "@/shared/components/ui/drawer";

type ClientHistorySheetProps = {
  client: Client | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
};

function statusBadgeClass(status: string) {
  switch (status) {
    case "ACTIVE":
      return "border-emerald-500/40 bg-emerald-500/15 text-emerald-400";
    case "NEAR_EXPIRATION":
      return "border-amber-500/40 bg-amber-500/15 text-amber-400";
    default:
      return "border-destructive/40 bg-destructive/15 text-destructive";
  }
}

function HistoryBody({ client }: { client: Client }) {
  const { data, isLoading, isError, error } = useQuery({
    queryKey: ["clientHistory", client.id],
    queryFn: () => fetchClientHistory(client.id),
    enabled: !!client.id,
  });

  const whatsAppNumber = toWhatsAppNumber(client.phoneNumber);

  if (isLoading) {
    return (
      <div className="space-y-4 px-4 pb-6">
        <div className="grid grid-cols-2 gap-2.5">
          <Skeleton className="h-18 w-full rounded-lg" />
          <Skeleton className="h-18 w-full rounded-lg" />
        </div>
        <Skeleton className="h-24 w-full rounded-lg" />
        <Skeleton className="h-32 w-full rounded-lg" />
      </div>
    );
  }

  if (isError || !data) {
    return (
      <div role="alert" className="text-destructive px-4 pb-6 text-sm">
        {getErrorMessage(error, "No se pudo cargar el historial del cliente")}
      </div>
    );
  }

  return (
    <div className="space-y-5 overflow-y-auto px-4 pb-6">
      <div className="grid grid-cols-2 gap-2.5">
        <div className="bg-muted rounded-lg p-3">
          <span className="text-muted-foreground block text-xs">
            Total pagado
          </span>
          <span className="text-base font-bold">
            {bs(data.totals.totalBs)}
          </span>
          <span className="text-muted-foreground block text-xs">
            {usdt(data.totals.totalUsdt)}
          </span>
        </div>
        <div className="bg-muted rounded-lg p-3">
          <span className="text-muted-foreground block text-xs">
            Pagos / Suscripciones
          </span>
          <span className="text-base font-bold">
            {data.totals.activeSalesCount}{" "}
            {data.totals.activeSalesCount === 1 ? "pago" : "pagos"}
          </span>
          <span className="text-muted-foreground block text-xs">
            {data.subscriptions.length}{" "}
            {data.subscriptions.length === 1 ? "suscripción" : "suscripciones"}
          </span>
        </div>
      </div>

      {whatsAppNumber && (
        <Button
          type="button"
          size="sm"
          className="w-full bg-green-700 text-white hover:bg-green-800"
          onClick={() =>
            window.open(
              `https://wa.me/${whatsAppNumber}`,
              "_blank",
              "noopener,noreferrer",
            )
          }
        >
          <MessageCircle aria-hidden="true" className="size-4" />
          Abrir chat en WhatsApp
        </Button>
      )}

      <section className="space-y-2">
        <h3 className="text-muted-foreground text-xs font-semibold tracking-wide uppercase">
          Suscripciones ({data.subscriptions.length})
        </h3>
        {data.subscriptions.length === 0 ? (
          <p className="text-muted-foreground bg-muted/50 rounded-lg p-3 text-sm">
            Este cliente no tiene suscripciones registradas.
          </p>
        ) : (
          <div className="space-y-2">
            {data.subscriptions.map((sub) => {
              const derived = getDerivedStatus({
                status: sub.status,
                expirationDate: sub.expirationDate,
              });
              return (
                <div
                  key={sub.id}
                  className="bg-muted/70 border-border/60 rounded-lg border p-3 text-sm"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-2">
                      <ServiceLogo
                        serviceName={sub.service.serviceName}
                        imageUrl={sub.service.imageUrl}
                        size="xs"
                      />
                      <span className="truncate font-semibold">
                        {sub.service.serviceName}
                      </span>
                    </div>
                    <Badge
                      variant="outline"
                      className={`text-[11px] ${statusBadgeClass(derived)}`}
                    >
                      {STATUS_LABEL[derived] ?? derived}
                    </Badge>
                  </div>
                  <p className="text-muted-foreground mt-1 truncate text-xs">
                    {sub.activeAccount.email} · {sub.screen.profileName} (PIN:{" "}
                    {formatPin(sub.screen.profilePIN)})
                  </p>
                  <p className="text-muted-foreground mt-1 text-xs">
                    Vencimiento:{" "}
                    {sub.expirationDate ? formatDate(sub.expirationDate) : "-"}
                  </p>
                </div>
              );
            })}
          </div>
        )}
      </section>

      <section className="space-y-2">
        <h3 className="text-muted-foreground text-xs font-semibold tracking-wide uppercase">
          Historial de pagos ({data.sales.length})
        </h3>
        {data.sales.length === 0 ? (
          <p className="text-muted-foreground bg-muted/50 rounded-lg p-3 text-sm">
            Aún no hay pagos registrados para este cliente.
          </p>
        ) : (
          <div className="divide-border/60 bg-muted/40 divide-y rounded-lg border">
            {data.sales.map((sale) => (
              <div
                key={sale.id}
                className={`flex items-center justify-between gap-3 px-3 py-2.5 text-sm ${
                  sale.voidedAt ? "text-muted-foreground line-through opacity-60" : ""
                }`}
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span className="truncate font-medium">
                      {sale.serviceName}
                    </span>
                    <Badge variant="secondary" className="px-1.5 py-0 text-[10px]">
                      {sale.kind === "RENEWAL" ? "Renovación" : "Nueva"}
                    </Badge>
                    {sale.voidedAt && (
                      <Badge
                        variant="outline"
                        className="border-destructive/50 text-destructive px-1.5 py-0 text-[10px]"
                      >
                        Anulada
                      </Badge>
                    )}
                  </div>
                  <span className="text-muted-foreground block text-xs">
                    {formatShortDate(sale.soldAt)}
                  </span>
                </div>
                <div className="shrink-0 text-right">
                  <span className="block font-semibold">{bs(sale.grossBs)}</span>
                  <span className="text-muted-foreground block text-xs">
                    {usdt(sale.grossUsdt)}
                  </span>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

export default function ClientHistorySheet({
  client,
  open,
  onOpenChange,
}: ClientHistorySheetProps) {
  const isMobile = useIsMobile();

  if (isMobile) {
    return (
      <Drawer open={open} onOpenChange={onOpenChange}>
        <DrawerContent className="max-h-[85dvh]">
          {client && (
            <>
              <DrawerHeader className="text-left">
                <DrawerTitle>{client.clientName}</DrawerTitle>
                <DrawerDescription>{client.phoneNumber}</DrawerDescription>
              </DrawerHeader>
              <HistoryBody client={client} />
            </>
          )}
        </DrawerContent>
      </Drawer>
    );
  }

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="flex w-full flex-col sm:max-w-md">
        {client && (
          <>
            <SheetHeader>
              <SheetTitle>{client.clientName}</SheetTitle>
              <SheetDescription>{client.phoneNumber}</SheetDescription>
            </SheetHeader>
            <HistoryBody client={client} />
          </>
        )}
      </SheetContent>
    </Sheet>
  );
}
