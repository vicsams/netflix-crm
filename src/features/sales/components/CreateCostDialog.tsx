"use client";

import { useId, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Plus } from "lucide-react";
import { toast } from "sonner";
import useOnOpen from "@/shared/hooks/useOnOpen";
import { useBinancePrice } from "@/shared/context/BinancePriceContext";
import { getErrorMessage } from "@/shared/lib/errors";
import { formatMoney } from "@/shared/lib/money";
import { refreshAfterChange } from "@/shared/lib/refresh";
import { fetchActiveAccount } from "@/features/streaming-services/services/active-accounts/activeAccount";
import { fetchServices } from "@/features/streaming-services/services/service-management/services";
import type { ActiveAccountProps } from "@/features/streaming-services/types/activeAccount";
import type { ServiceProps } from "@/features/streaming-services/types/service";
import { createCost } from "@/features/sales/services/costs";
import { Button } from "@/shared/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/shared/components/ui/dialog";
import { Input } from "@/shared/components/ui/input";
import { Label } from "@/shared/components/ui/label";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from "@/shared/components/ui/select";
import { Spinner } from "@/shared/components/ui/spinner";

const NONE = "__NONE__";

export default function CreateCostDialog() {
  const idPrefix = useId();
  const queryClient = useQueryClient();
  const { price: binancePrice, isError: binanceFailed } = useBinancePrice();

  const [open, setOpen] = useState(false);
  const [accountId, setAccountId] = useState<string>(NONE);
  const [serviceId, setServiceId] = useState<string>(NONE);
  const [note, setNote] = useState("");
  const [amount, setAmount] = useState<number | "">("");
  const [currency, setCurrency] = useState<"BS" | "USDT">("USDT");
  const [rateSource, setRateSource] = useState<"BINANCE" | "CUSTOM">("BINANCE");
  const [customRate, setCustomRate] = useState<number | "">("");
  const [error, setError] = useState<string | null>(null);

  const accountsQuery = useQuery<ActiveAccountProps[]>({
    queryKey: ["activeAccounts"],
    queryFn: fetchActiveAccount,
    enabled: open,
  });

  const servicesQuery = useQuery<ServiceProps[]>({
    queryKey: ["services"],
    queryFn: fetchServices,
    enabled: open,
  });

  useOnOpen(open, () => {
    setAccountId(NONE);
    setServiceId(NONE);
    setNote("");
    setAmount("");
    setCurrency("USDT");
    setRateSource(binanceFailed ? "CUSTOM" : "BINANCE");
    setCustomRate("");
    setError(null);
  });

  const effectiveRate =
    rateSource === "CUSTOM"
      ? typeof customRate === "number" && customRate > 0
        ? customRate
        : null
      : binancePrice;

  const equivalentPreview =
    typeof amount === "number" && amount > 0 && effectiveRate
      ? currency === "USDT"
        ? `${formatMoney(amount * effectiveRate)} Bs`
        : `${formatMoney(amount / effectiveRate)} USDT`
      : null;

  const mutation = useMutation({
    mutationFn: () =>
      createCost({
        amount: Number(amount),
        currency,
        rate: effectiveRate!,
        rateSource,
        activeAccountId: accountId !== NONE ? accountId : null,
        serviceId: serviceId !== NONE ? serviceId : null,
        note: note.trim() || null,
      }),
    onSuccess: () => {
      toast.success("Costo registrado");
      refreshAfterChange(queryClient, "cost");
      setOpen(false);
    },
    onError: (err: unknown) => {
      setError(getErrorMessage(err, "No se pudo registrar el costo"));
    },
  });

  function handleAccountChange(nextAccountId: string) {
    setAccountId(nextAccountId);
    if (nextAccountId === NONE) return;

    const account = accountsQuery.data?.find((a) => a.id === nextAccountId);
    if (!account) return;

    if (account.serviceId) {
      setServiceId(account.serviceId);
    }
    if (
      amount === "" &&
      typeof account.costAmount === "number" &&
      account.costAmount > 0
    ) {
      setAmount(account.costAmount / 100);
      if (account.costCurrency) setCurrency(account.costCurrency);
    }
    if (!note.trim()) {
      setNote("Renovación de cuenta");
    }
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (typeof amount !== "number" || !Number.isFinite(amount) || amount <= 0) {
      setError("Ingresa un monto mayor que 0");
      return;
    }
    if (!effectiveRate) {
      setError("Ingresa una tasa de cambio válida");
      return;
    }
    setError(null);
    mutation.mutate();
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button type="button" variant="outline" size="sm">
          <Plus aria-hidden="true" />
          Nuevo costo
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Registrar costo</DialogTitle>
          <DialogDescription>
            Registra la compra o renovación de una cuenta u otro gasto del mes.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <Label htmlFor={`${idPrefix}-account`}>
              Cuenta asociada (opcional)
            </Label>
            <Select value={accountId} onValueChange={handleAccountChange}>
              <SelectTrigger id={`${idPrefix}-account`} className="w-full">
                <SelectValue placeholder="Sin cuenta específica" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={NONE}>Sin cuenta específica</SelectItem>
                <SelectGroup>
                  <SelectLabel>Cuentas activas</SelectLabel>
                  {(accountsQuery.data ?? []).map((account) => (
                    <SelectItem key={account.id} value={account.id}>
                      {account.email}
                      {account.service?.serviceName
                        ? ` (${account.service.serviceName})`
                        : ""}
                    </SelectItem>
                  ))}
                </SelectGroup>
              </SelectContent>
            </Select>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label htmlFor={`${idPrefix}-service`}>Servicio (opcional)</Label>
              <Select
                value={serviceId}
                onValueChange={setServiceId}
                disabled={
                  accountId !== NONE &&
                  Boolean(
                    accountsQuery.data?.find((a) => a.id === accountId)
                      ?.serviceId,
                  )
                }
              >
                <SelectTrigger id={`${idPrefix}-service`} className="w-full">
                  <SelectValue placeholder="Sin servicio" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={NONE}>Sin servicio</SelectItem>
                  {(servicesQuery.data ?? []).map((service) => (
                    <SelectItem key={service.id} value={service.id}>
                      {service.serviceName}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div>
              <Label htmlFor={`${idPrefix}-note`}>Concepto / Nota</Label>
              <Input
                id={`${idPrefix}-note`}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="Ej: Renovación de cuenta"
                maxLength={160}
              />
            </div>
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div className="col-span-2">
              <Label htmlFor={`${idPrefix}-amount`}>Monto</Label>
              <Input
                id={`${idPrefix}-amount`}
                type="number"
                step="0.01"
                min="0"
                inputMode="decimal"
                required
                value={amount}
                onChange={(e) =>
                  setAmount(e.target.value ? parseFloat(e.target.value) : "")
                }
                placeholder={currency === "USDT" ? "Ej: 8.00" : "Ej: 3500.00"}
              />
            </div>
            <div className="col-span-1">
              <Label htmlFor={`${idPrefix}-currency`}>Moneda</Label>
              <Select
                value={currency}
                onValueChange={(val) => setCurrency(val as "BS" | "USDT")}
              >
                <SelectTrigger id={`${idPrefix}-currency`} className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="USDT">USDT</SelectItem>
                  <SelectItem value="BS">Bs</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label htmlFor={`${idPrefix}-rate-source`}>Modo de tasa</Label>
              <Select
                value={rateSource}
                onValueChange={(val) =>
                  setRateSource(val as "BINANCE" | "CUSTOM")
                }
              >
                <SelectTrigger
                  id={`${idPrefix}-rate-source`}
                  className="w-full"
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="BINANCE">Usar Binance</SelectItem>
                  <SelectItem value="CUSTOM">Tasa manual</SelectItem>
                </SelectContent>
              </Select>
            </div>
            {rateSource === "CUSTOM" && (
              <div>
                <Label htmlFor={`${idPrefix}-custom-rate`}>
                  Tasa (Bs/USDT)
                </Label>
                <Input
                  id={`${idPrefix}-custom-rate`}
                  type="number"
                  step="0.01"
                  min="0"
                  inputMode="decimal"
                  required
                  value={customRate}
                  onChange={(e) =>
                    setCustomRate(
                      e.target.value ? parseFloat(e.target.value) : "",
                    )
                  }
                  placeholder="Ej: 400.00"
                />
              </div>
            )}
          </div>

          {equivalentPreview && (
            <p className="text-muted-foreground text-xs">
              Equivale a{" "}
              <strong className="text-foreground">{equivalentPreview}</strong>{" "}
              (tasa {formatMoney(effectiveRate!)} Bs/USDT)
            </p>
          )}

          {!effectiveRate && rateSource === "BINANCE" && (
            <p className="text-muted-foreground text-xs">
              {binanceFailed
                ? "No se pudo obtener la tasa de Binance. Cambia a Tasa manual."
                : "Cargando tasa de Binance…"}
            </p>
          )}

          {error && (
            <p role="alert" className="text-destructive text-sm">
              {error}
            </p>
          )}

          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="ghost"
              disabled={mutation.isPending}
              onClick={() => setOpen(false)}
            >
              Cancelar
            </Button>
            <Button
              type="submit"
              disabled={mutation.isPending || !effectiveRate}
            >
              {mutation.isPending ? (
                <>
                  <Spinner />
                  Guardando
                </>
              ) : (
                "Guardar costo"
              )}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
