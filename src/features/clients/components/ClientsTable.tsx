"use client";

import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Search, X } from "lucide-react";
import { getErrorMessage } from "@/shared/lib/errors";
import useIsMobile from "@/shared/hooks/useIsMobile";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/shared/components/ui/card";
import { DataTable } from "@/shared/components/ui/data-table";
import { Input } from "@/shared/components/ui/input";
import { Skeleton } from "@/shared/components/ui/skeleton";
import CreateClientDialog from "@/features/clients/components/CreateClientDialog";
import ClientHistorySheet from "@/features/clients/components/ClientHistorySheet";
import ClientsList from "@/features/clients/components/ClientsList";
import { clientColumns } from "@/features/clients/components/table/columns";
import { fetchClients } from "@/features/clients/services/clients";
import type { Client } from "@/features/clients/types/client";

export default function ClientsTable() {
  const isMobile = useIsMobile();
  const [searchTerm, setSearchTerm] = useState("");
  const [selectedClient, setSelectedClient] = useState<Client | null>(null);

  const { data, isLoading, isError, error } = useQuery<Client[]>({
    queryKey: ["clients"],
    queryFn: fetchClients,
  });

  const normalizedTerm = searchTerm.trim().toLowerCase();

  const filteredClients = useMemo(() => {
    const list = data ?? [];
    if (!normalizedTerm) return list;
    return list.filter(
      (client) =>
        client.clientName.toLowerCase().includes(normalizedTerm) ||
        client.phoneNumber.toLowerCase().includes(normalizedTerm),
    );
  }, [data, normalizedTerm]);

  const columns = useMemo(() => clientColumns(setSelectedClient), []);

  const emptyMessage = normalizedTerm
    ? "Ningún cliente coincide con la búsqueda"
    : "No se encontraron clientes";

  return (
    <>
      <Card className="gap-0 py-0 pb-0!">
        <CardHeader className="gap-0 py-4 shadow-md max-sm:gap-0 max-sm:px-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <CardTitle className="text-lg font-bold">
              Clientes
              {data ? (
                <span className="text-muted-foreground ml-2 text-sm font-normal">
                  ({filteredClients.length}
                  {normalizedTerm ? ` de ${data.length}` : ""})
                </span>
              ) : null}
            </CardTitle>
            <CreateClientDialog />
          </div>

          <search aria-label="Buscar clientes" className="mt-4">
            <div className="relative w-full sm:w-80">
              <Search
                aria-hidden="true"
                className="text-muted-foreground pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2"
              />
              <Input
                type="search"
                enterKeyHint="search"
                autoCorrect="off"
                spellCheck={false}
                aria-label="Buscar cliente por nombre o teléfono"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Buscar por nombre o teléfono..."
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
          </search>
        </CardHeader>

        <CardContent className="px-0">
          {isLoading ? (
            <div className="space-y-2 px-4 py-3">
              <div className="grid grid-cols-4 gap-2">
                {Array.from({ length: 4 }).map((_, index) => (
                  <Skeleton
                    key={`clients-header-${index}`}
                    className="h-8 w-full"
                  />
                ))}
              </div>
              {Array.from({ length: 8 }).map((_, rowIndex) => (
                <div
                  key={`clients-row-${rowIndex}`}
                  className="grid grid-cols-4 gap-2"
                >
                  {Array.from({ length: 4 }).map((_, cellIndex) => (
                    <Skeleton
                      key={`clients-cell-${rowIndex}-${cellIndex}`}
                      className="h-8 w-full"
                    />
                  ))}
                </div>
              ))}
            </div>
          ) : isError ? (
            <div className="text-destructive px-4 py-3">
              {getErrorMessage(error, "No se pudieron cargar los clientes")}
            </div>
          ) : isMobile ? (
            <ClientsList
              data={filteredClients}
              emptyMessage={emptyMessage}
              onSelectClient={setSelectedClient}
            />
          ) : (
            <DataTable
              columns={columns}
              data={filteredClients}
              emptyMessage={emptyMessage}
              ariaLabel="Clientes"
            />
          )}
        </CardContent>
      </Card>

      <ClientHistorySheet
        client={selectedClient}
        open={!!selectedClient}
        onOpenChange={(open) => {
          if (!open) setSelectedClient(null);
        }}
      />
    </>
  );
}
