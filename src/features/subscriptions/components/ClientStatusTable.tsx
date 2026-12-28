"use client";

import * as React from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { getErrorMessage } from "@/shared/lib/errors";
import CreateClientStatusDialog from "./CreateClientStatusDialog";
import {
  fetchClientStatuses,
  updateClientStatus,
} from "@/features/subscriptions/services/subscriptions";
import {
  Card,
  CardHeader,
  CardTitle,
  CardContent,
} from "@/shared/components/ui/card";
import { DataTable } from "@/shared/components/ui/data-table";
import { Skeleton } from "@/shared/components/ui/skeleton";
import {
  columns,
  STATUS_LABEL,
} from "@/features/subscriptions/components/table/columns";
import { differenceInDays } from "date-fns";
import { formatDate, formatNumericDate } from "@/shared/lib/date";
import { getDerivedStatus } from "@/features/subscriptions/lib/status";
import { ClientStatus } from "@/features/subscriptions/types/clientStatus";
import { Input } from "@/shared/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/shared/components/ui/select";
import { ArrowUpDown, Search, X } from "lucide-react";
import { Button } from "@/shared/components/ui/button";
import ClientStatusList from "@/features/subscriptions/components/ClientStatusList";
import useIsMobile from "@/shared/hooks/useIsMobile";

type SearchField = {
  value: string;
  label: string;
  placeholder: string;
  getText: (row: ClientStatus) => string;
};

const SEARCH_FIELDS: SearchField[] = [
  {
    value: "clientName",
    label: "Cliente",
    placeholder: "Nombre del cliente",
    getText: (row) => row.client?.clientName ?? row.clientName ?? "",
  },
  {
    value: "phoneNumber",
    label: "Teléfono",
    placeholder: "Número de teléfono",
    getText: (row) => row.client?.phoneNumber ?? row.phoneNumber ?? "",
  },
  {
    value: "account",
    label: "Cuenta",
    placeholder: "Correo de la cuenta",
    getText: (row) => row.activeAccount?.email ?? "",
  },
  {
    value: "service",
    label: "Servicio",
    placeholder: "Nombre del servicio",
    getText: (row) => row.service?.serviceName ?? "",
  },
  {
    value: "profile",
    label: "Perfil",
    placeholder: "Nombre del perfil",
    getText: (row) => row.screen?.profileName ?? "",
  },
  {
    value: "status",
    label: "Estado de pago",
    placeholder: "Activo, expirado...",
    getText: (row) => STATUS_LABEL[getDerivedStatus(row)] ?? "",
  },
  {
    value: "purchaseDate",
    label: "Fecha de compra",
    placeholder: "dd/mm/aaaa o 10 de abril",
    getText: (row) =>
      `${formatNumericDate(row.purchaseDate)} ${formatDate(row.purchaseDate)}`,
  },
  {
    value: "expirationDate",
    label: "Fecha de vencimiento",
    placeholder: "dd/mm/aaaa o 10 de abril",
    getText: (row) =>
      `${formatNumericDate(row.expirationDate)} ${formatDate(row.expirationDate)}`,
  },
];

type DerivedStatus = ReturnType<typeof getDerivedStatus>;
type StatusFilter = "ALL" | "TO_COLLECT" | DerivedStatus;

const STATUS_FILTERS: { value: StatusFilter; label: string }[] = [
  { value: "ALL", label: "Todos" },
  { value: "TO_COLLECT", label: "Por cobrar" },
  { value: "NEAR_EXPIRATION", label: "Cerca de expirar" },
  { value: "ACTIVE", label: "Activos" },
  { value: "EXPIRED", label: "Expirados" },
];

function isToCollect(row: ClientStatus) {
  const status = getDerivedStatus(row);
  return status === "NEAR_EXPIRATION" || status === "EXPIRED";
}

type SortOrder = "UPCOMING" | "LATEST_EXPIRATION" | "NEWEST";

const SORT_OPTIONS: { value: SortOrder; label: string }[] = [
  { value: "UPCOMING", label: "Próximos a vencer" },
  { value: "LATEST_EXPIRATION", label: "Vencimiento más lejano" },
  { value: "NEWEST", label: "Más recientes" },
];

function expirationTime(row: ClientStatus) {
  return row.expirationDate ? new Date(row.expirationDate).getTime() : null;
}

// Rows without an expiration date always go last
function compareRows(a: ClientStatus, b: ClientStatus, order: SortOrder) {
  // The API already returns the newest first; a stable sort keeps that
  if (order === "NEWEST") return 0;

  const timeA = expirationTime(a);
  const timeB = expirationTime(b);
  if (timeA === null || timeB === null) {
    return timeA === timeB ? 0 : timeA === null ? 1 : -1;
  }

  if (order === "LATEST_EXPIRATION") return timeB - timeA;

  // "Who do I contact next": subscriptions still running, soonest first,
  // then expired ones, most recently expired first
  const expiredA = getDerivedStatus(a) === "EXPIRED";
  const expiredB = getDerivedStatus(b) === "EXPIRED";
  if (expiredA !== expiredB) return expiredA ? 1 : -1;
  return expiredA ? timeB - timeA : timeA - timeB;
}

export default function ClientStatusTable() {
  const queryClient = useQueryClient();
  const isMobile = useIsMobile();
  const {
    data: clientStatuses,
    isLoading,
    isError,
    error,
  } = useQuery<ClientStatus[]>({
    queryKey: ["clientStatuses"],
    queryFn: fetchClientStatuses,
  });

  React.useEffect(() => {
    if (!clientStatuses) return;

    const checkAndExpire = async () => {
      let hasUpdates = false;
      for (const client of clientStatuses) {
        if (client.status === "ACTIVE" && client.expirationDate) {
          const days = differenceInDays(
            new Date(client.expirationDate),
            new Date(),
          );
          if (days < 0) {
            try {
              await updateClientStatus(client.id, { status: "EXPIRED" });
              hasUpdates = true;
            } catch (e) {
              console.error("Failed to auto-expire client", client.id, e);
            }
          }
        }
      }
      if (hasUpdates) {
        queryClient.invalidateQueries({ queryKey: ["clientStatuses"] });
      }
    };

    checkAndExpire();
  }, [clientStatuses, queryClient]);

  const [searchField, setSearchField] = React.useState(SEARCH_FIELDS[0].value);
  const [searchTerm, setSearchTerm] = React.useState("");

  const activeField =
    SEARCH_FIELDS.find((field) => field.value === searchField) ??
    SEARCH_FIELDS[0];
  const normalizedTerm = searchTerm.trim().toLowerCase();

  const [statusFilter, setStatusFilter] = React.useState<StatusFilter>("ALL");
  const [sortOrder, setSortOrder] = React.useState<SortOrder>("UPCOMING");

  const searchedStatuses = React.useMemo(() => {
    if (!clientStatuses) return [];
    if (!normalizedTerm) return clientStatuses;

    return clientStatuses.filter((row) =>
      activeField.getText(row).toLowerCase().includes(normalizedTerm),
    );
  }, [clientStatuses, activeField, normalizedTerm]);

  // Counts follow the search, so each chip shows how many rows it would show
  const statusCounts = React.useMemo(() => {
    const counts: Record<StatusFilter, number> = {
      ALL: searchedStatuses.length,
      TO_COLLECT: 0,
      ACTIVE: 0,
      NEAR_EXPIRATION: 0,
      EXPIRED: 0,
    };
    for (const row of searchedStatuses) {
      const derived = getDerivedStatus(row);
      counts[derived] += 1;
      if (derived === "NEAR_EXPIRATION" || derived === "EXPIRED") {
        counts.TO_COLLECT += 1;
      }
    }
    return counts;
  }, [searchedStatuses]);

  const filteredStatuses = React.useMemo(() => {
    const rows =
      statusFilter === "ALL"
        ? searchedStatuses
        : statusFilter === "TO_COLLECT"
          ? searchedStatuses.filter(isToCollect)
          : searchedStatuses.filter(
              (row) => getDerivedStatus(row) === statusFilter,
            );

    return rows.toSorted((a, b) => {
      // In "Por cobrar", surface subscriptions that haven't been reminded yet first
      if (statusFilter === "TO_COLLECT") {
        const aReminded = !!a.reminderSentAt;
        const bReminded = !!b.reminderSentAt;
        if (aReminded !== bReminded) return aReminded ? 1 : -1;
      }
      return compareRows(a, b, sortOrder);
    });
  }, [searchedStatuses, statusFilter, sortOrder]);

  const emptyMessage =
    normalizedTerm || statusFilter !== "ALL"
      ? "No hay resultados para los filtros seleccionados"
      : undefined;

  async function handleCreated() {
    await queryClient.invalidateQueries({ queryKey: ["clientStatuses"] });
  }

  return (
    <Card className="col-span-4 gap-0 py-0 pb-0! max-sm:col-span-1">
      <CardHeader className="gap-0 py-4 shadow-md max-sm:gap-0 max-sm:px-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <CardTitle className="text-lg font-bold">Suscripciones</CardTitle>
          <CreateClientStatusDialog onCreated={handleCreated} />
        </div>
        <search aria-label="Filtrar suscripciones" className="mt-4">
          <div className="flex">
            <Select value={searchField} onValueChange={setSearchField}>
              <SelectTrigger
                aria-label="Campo de búsqueda"
                className="bg-muted border-input w-30 shrink-0 rounded-r-none"
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {SEARCH_FIELDS.map((field) => (
                  <SelectItem key={field.value} value={field.value}>
                    {field.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <div className="relative min-w-0 flex-1 sm:w-80 sm:flex-none">
              <Search
                aria-hidden="true"
                className="text-muted-foreground pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2"
              />
              <Input
                type="search"
                enterKeyHint="search"
                autoCorrect="off"
                spellCheck={false}
                aria-label={`Buscar por ${activeField.label.toLowerCase()}`}
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder={activeField.placeholder}
                className="rounded-l-none border-l-0 px-9"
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
          </div>
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
            <div
              role="group"
              aria-label="Filtrar por estado"
              className="flex flex-wrap gap-1.5"
            >
              {STATUS_FILTERS.map((filter) => {
                const selected = statusFilter === filter.value;
                const isToCollectChip = filter.value === "TO_COLLECT";
                return (
                  <Button
                    key={filter.value}
                    type="button"
                    size="sm"
                    variant={selected ? "default" : "outline"}
                    aria-pressed={selected}
                    onClick={() => setStatusFilter(filter.value)}
                    className={`h-7 shrink-0 rounded-full px-3 text-xs ${
                      !selected && isToCollectChip && statusCounts.TO_COLLECT > 0
                        ? "border-amber-500/35 bg-amber-500/12 text-amber-300 hover:bg-amber-500/20 hover:text-amber-200"
                        : ""
                    }`}
                  >
                    {filter.label}
                    <span className="opacity-70">
                      {statusCounts[filter.value]}
                    </span>
                  </Button>
                );
              })}
            </div>
            <Select
              value={sortOrder}
              onValueChange={(value) => setSortOrder(value as SortOrder)}
            >
              <SelectTrigger
                size="sm"
                aria-label="Ordenar suscripciones"
                className="shrink-0"
              >
                <ArrowUpDown
                  aria-hidden="true"
                  className="text-muted-foreground"
                />
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {SORT_OPTIONS.map((option) => (
                  <SelectItem key={option.value} value={option.value}>
                    {option.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </search>
      </CardHeader>
      <CardContent className="px-0">
        {isLoading && isMobile ? (
          <div className="divide-y border-t">
            {Array.from({ length: 6 }).map((_, index) => (
              <div
                key={`client-list-skeleton-${index}`}
                className="flex items-center justify-between gap-3 px-4 py-3"
              >
                <div className="space-y-1.5">
                  <Skeleton className="h-4 w-36" />
                  <Skeleton className="h-3 w-24" />
                </div>
                <Skeleton className="h-5 w-16" />
              </div>
            ))}
          </div>
        ) : isLoading ? (
          <div className="space-y-2 px-4 py-3">
            <div className="grid grid-cols-8 gap-2">
              {Array.from({ length: 8 }).map((_, index) => (
                <Skeleton
                  key={`client-header-skeleton-${index}`}
                  className="h-8 w-full"
                />
              ))}
            </div>
            {Array.from({ length: 8 }).map((_, rowIndex) => (
              <div
                key={`client-row-skeleton-${rowIndex}`}
                className="grid grid-cols-8 gap-2"
              >
                {Array.from({ length: 8 }).map((_, cellIndex) => (
                  <Skeleton
                    key={`client-cell-skeleton-${rowIndex}-${cellIndex}`}
                    className="h-8 w-full"
                  />
                ))}
              </div>
            ))}
          </div>
        ) : isError ? (
          <div className="text-destructive">
            {getErrorMessage(error, "No se pudieron cargar las suscripciones")}
          </div>
        ) : isMobile ? (
          <ClientStatusList
            data={filteredStatuses}
            emptyMessage={emptyMessage}
          />
        ) : (
          <DataTable
            columns={columns}
            data={filteredStatuses}
            emptyMessage={emptyMessage}
            ariaLabel="Suscripciones"
            // getRowClassName={(row) => {
            //   if (row.status === "ACTIVE")
            //     return "bg-green-100 dark:bg-green-900/30";
            //   if (row.status === "EXPIRED")
            //     return "bg-red-100 dark:bg-red-900/30";
            //   return "";
            // }}
          />
        )}
      </CardContent>
    </Card>
  );
}
