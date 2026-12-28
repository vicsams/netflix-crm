"use client";

import { useEffect, useId, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { getErrorMessage } from "@/shared/lib/errors";
import CreateAccountDialog from "./CreateAccountDialog";
import { fetchActiveAccount } from "@/features/streaming-services/services/active-accounts/activeAccount";
import type { ActiveAccountProps } from "@/features/streaming-services/types/activeAccount";
import { ChevronDown, Search, X } from "lucide-react";
import { Skeleton } from "@/shared/components/ui/skeleton";
import { Input } from "@/shared/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/shared/components/ui/select";
import useIsMobile from "@/shared/hooks/useIsMobile";
import ActiveAccountCard, {
  getAccountExpirationAlert,
  getAccountScreenStats,
} from "@/features/streaming-services/components/active-accounts/ActiveAccountCard";

const ALL_SERVICES = "ALL";
type AvailabilityFilter = "ALL" | "FREE" | "EXPIRING";

export default function ActiveAccountsSection() {
  const contentId = useId();
  const [accountIsOpen, setAccountIsOpen] = useState(false);
  const [cardsVisible, setCardsVisible] = useState(false);
  const [searchTerm, setSearchTerm] = useState("");
  const [serviceFilter, setServiceFilter] = useState(ALL_SERVICES);
  const [availabilityFilter, setAvailabilityFilter] =
    useState<AvailabilityFilter>("ALL");
  const isMobile = useIsMobile();

  const { data, isLoading, isError, error } = useQuery<ActiveAccountProps[]>({
    queryKey: ["activeAccounts"],
    queryFn: fetchActiveAccount,
  });

  const handleAccountClick = () => {
    setAccountIsOpen(!accountIsOpen);
  };

  useEffect(() => {
    if (isLoading || !data || data.length === 0) {
      return;
    }

    const frame = requestAnimationFrame(() => {
      setCardsVisible(true);
    });

    return () => cancelAnimationFrame(frame);
  }, [isLoading, data]);

  const serviceOptions = useMemo(() => {
    const names = new Set<string>();
    for (const account of data ?? []) {
      if (account.service?.serviceName) {
        names.add(account.service.serviceName);
      }
    }
    return [...names].toSorted((a, b) => a.localeCompare(b, "es"));
  }, [data]);

  const activeServiceFilter = serviceOptions.includes(serviceFilter)
    ? serviceFilter
    : ALL_SERVICES;
  const normalizedTerm = searchTerm.trim().toLowerCase();

  const filteredAccounts = useMemo(() => {
    return (data ?? []).filter((account) => {
      if (
        activeServiceFilter !== ALL_SERVICES &&
        account.service?.serviceName !== activeServiceFilter
      ) {
        return false;
      }

      if (availabilityFilter === "FREE") {
        if (getAccountScreenStats(account).free <= 0) return false;
      } else if (availabilityFilter === "EXPIRING") {
        if (!getAccountExpirationAlert(account.expirationDate)) return false;
      }

      if (!normalizedTerm) return true;

      const haystack = [
        account.email,
        account.service?.serviceName,
        ...(account.screens ?? []).flatMap((screen) => [
          screen.profileName,
          ...(screen.occupants ?? []).map((o) => o.clientName),
        ]),
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();

      return haystack.includes(normalizedTerm);
    });
  }, [data, activeServiceFilter, availabilityFilter, normalizedTerm]);

  const hasActiveFilters =
    !!normalizedTerm ||
    activeServiceFilter !== ALL_SERVICES ||
    availabilityFilter !== "ALL";

  return (
    <section
      className={`bg-card border-border col-span-2 flex max-h-91 flex-col overflow-y-scroll rounded-xl border shadow-md transition-all duration-300 ease-in-out motion-reduce:transition-none max-sm:col-span-1 ${accountIsOpen ? "max-sm:max-h-120" : "max-sm:max-h-17 max-sm:overflow-y-hidden"}`}
    >
      <div className="bg-card sticky top-0 z-10 flex flex-wrap items-center justify-between gap-2 p-4">
        {isMobile ? (
          <h2 className="text-lg font-bold">
            <button
              type="button"
              aria-expanded={accountIsOpen}
              aria-controls={contentId}
              onClick={handleAccountClick}
              className="focus-visible:outline-ring flex items-center gap-1 rounded-md focus-visible:outline-2 focus-visible:outline-offset-2"
            >
              <span>Correos Activos</span>
              <ChevronDown
                aria-hidden="true"
                className={`h-5 w-5 transition-transform duration-300 motion-reduce:transition-none ${
                  accountIsOpen ? "rotate-180" : ""
                }`}
              />
            </button>
          </h2>
        ) : (
          <h2 className="text-lg font-bold">Correos Activos</h2>
        )}
        <CreateAccountDialog />
      </div>

      <div id={contentId}>
        {!isLoading && !isError && data && data.length > 0 && (
          <search
            aria-label="Filtrar correos activos"
            className={`flex flex-wrap items-center gap-2 px-4 pb-3 ${
              accountIsOpen ? "" : "max-sm:hidden"
            }`}
          >
            <div className="relative min-w-0 flex-1 basis-36">
              <Search
                aria-hidden="true"
                className="text-muted-foreground pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2"
              />
              <Input
                type="search"
                enterKeyHint="search"
                autoCorrect="off"
                spellCheck={false}
                aria-label="Buscar correo, perfil o cliente"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Correo, perfil o cliente..."
                className="h-8 pr-8 pl-8 text-xs sm:text-xs"
              />
              {searchTerm && (
                <button
                  type="button"
                  onClick={() => setSearchTerm("")}
                  className="text-muted-foreground hover:text-foreground focus-visible:outline-ring absolute top-1/2 right-1.5 flex size-6 -translate-y-1/2 items-center justify-center rounded-md focus-visible:outline-2"
                >
                  <span className="sr-only">Limpiar búsqueda</span>
                  <X aria-hidden="true" className="h-3.5 w-3.5" />
                </button>
              )}
            </div>

            {serviceOptions.length > 1 && (
              <Select
                value={activeServiceFilter}
                onValueChange={setServiceFilter}
              >
                <SelectTrigger
                  size="sm"
                  aria-label="Filtrar cuentas por servicio"
                  className="h-8 w-36 text-xs"
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={ALL_SERVICES}>Todos los servicios</SelectItem>
                  {serviceOptions.map((name) => (
                    <SelectItem key={name} value={name}>
                      {name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}

            <Select
              value={availabilityFilter}
              onValueChange={(value) =>
                setAvailabilityFilter(value as AvailabilityFilter)
              }
            >
              <SelectTrigger
                size="sm"
                aria-label="Filtrar cuentas por disponibilidad"
                className="h-8 w-36 text-xs"
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="ALL">Todas las cuentas</SelectItem>
                <SelectItem value="FREE">Con cupos libres</SelectItem>
                <SelectItem value="EXPIRING">Por vencer / vencidas</SelectItem>
              </SelectContent>
            </Select>
          </search>
        )}

        {isLoading && (
          <div className="grid grid-cols-2 gap-4 px-4 pb-4 max-xl:grid-cols-1">
            {Array.from({ length: 4 }).map((_, index) => (
              <div
                key={`account-skeleton-${index}`}
                className="bg-muted rounded-lg p-4"
              >
                <Skeleton className="mb-3 h-6 w-1/2" />
                <Skeleton className="mb-2 h-4 w-3/4" />
                <Skeleton className="mb-2 h-4 w-2/3" />
                <Skeleton className="h-4 w-1/3" />
              </div>
            ))}
          </div>
        )}
        {isError && (
          <div className="text-destructive px-4 pb-4">
            {getErrorMessage(error, "No se pudieron cargar las cuentas")}
          </div>
        )}

        {!isLoading && !isError && (!data || data.length === 0) && (
          <div className="text-muted-foreground flex h-20 items-center justify-center text-sm">
            No se encontraron cuentas activas
          </div>
        )}

        {!isLoading &&
          !isError &&
          data &&
          data.length > 0 &&
          filteredAccounts.length === 0 && (
            <div
              className={`text-muted-foreground flex h-20 items-center justify-center px-4 text-center text-sm ${
                accountIsOpen ? "" : "max-sm:hidden"
              }`}
            >
              {hasActiveFilters
                ? "Ninguna cuenta coincide con los filtros"
                : "No se encontraron cuentas activas"}
            </div>
          )}

        {!isLoading && !isError && filteredAccounts.length > 0 && (
          <div
            className={`grid grid-cols-2 gap-4 px-4 pb-4 transition-all duration-300 ease-in-out max-xl:grid-cols-1 ${accountIsOpen ? "" : "transition-discrete max-sm:hidden max-sm:opacity-0"}`}
          >
            {filteredAccounts.map((activeAccount: ActiveAccountProps) => (
              <div
                key={activeAccount.id}
                className={`transition-all duration-500 ease-out motion-reduce:transition-none ${cardsVisible ? "translate-y-0 opacity-100" : "translate-y-3 opacity-0"}`}
              >
                <ActiveAccountCard activeAccount={activeAccount} />
              </div>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
