"use client";

import { useId, useState } from "react";
import { format, parse } from "date-fns";
import { useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { refreshAfterChange } from "@/shared/lib/refresh";
import useOnOpen from "@/shared/hooks/useOnOpen";
import { toast } from "sonner";
import { getErrorMessage } from "@/shared/lib/errors";
import { formatMoney } from "@/shared/lib/money";
import { useBinancePrice } from "@/shared/context/BinancePriceContext";
import { updateActiveAccount } from "@/features/streaming-services/services/active-accounts/activeAccount";
import { fetchServices } from "@/features/streaming-services/services/service-management/services";
import {
  createActiveAccountSchema,
  CreateActiveAccountValues,
} from "@/features/streaming-services/schemas";
import type { ServiceProps } from "@/features/streaming-services/types/service";
import type {
  AccountCostCurrency,
  UpdateActiveAccountDialogProps,
} from "@/features/streaming-services/types/activeAccount";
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
import { z } from "zod";

function toDateInputValue(value: Date | string) {
  return format(new Date(value), "yyyy-MM-dd");
}

export default function UpdateActiveAccountDialog({
  activeAccount,
  open: controlledOpen,
  onOpenChange: setControlledOpen,
}: UpdateActiveAccountDialogProps) {
  const idPrefix = useId();
  const [uncontrolledOpen, setUncontrolledOpen] = useState(false);
  const [includeCost, setIncludeCost] = useState(
    () =>
      typeof activeAccount.costAmount === "number" &&
      activeAccount.costAmount > 0,
  );
  const [costAmount, setCostAmount] = useState<number | "">(() =>
    typeof activeAccount.costAmount === "number" && activeAccount.costAmount > 0
      ? activeAccount.costAmount / 100
      : "",
  );
  const [costCurrency, setCostCurrency] = useState<AccountCostCurrency>(
    () => activeAccount.costCurrency ?? "USDT",
  );
  const [recordCost, setRecordCost] = useState(false);
  const [rateSource, setRateSource] = useState<"BINANCE" | "CUSTOM">("BINANCE");
  const [customRate, setCustomRate] = useState<number | "">("");
  const [costError, setCostError] = useState<string | null>(null);
  const isControlled = controlledOpen !== undefined;
  const open = isControlled ? controlledOpen : uncontrolledOpen;
  const setOpen = isControlled ? setControlledOpen : setUncontrolledOpen;
  const queryClient = useQueryClient();
  const { price: binancePrice, isError: binanceFailed } = useBinancePrice();

  const currentValues = () => ({
    email: activeAccount.email,
    password: activeAccount.password,
    serviceId: activeAccount.serviceId ?? "",
    expirationDate: toDateInputValue(activeAccount.expirationDate),
  });

  const {
    register,
    handleSubmit,
    control,
    setValue,
    reset,
    formState: { errors },
  } = useForm<z.infer<typeof createActiveAccountSchema>>({
    resolver: zodResolver(createActiveAccountSchema),
    defaultValues: currentValues(),
  });

  useOnOpen(open, () => {
    reset(currentValues());
    const hasExistingCost =
      typeof activeAccount.costAmount === "number" &&
      activeAccount.costAmount > 0;
    setIncludeCost(hasExistingCost);
    setCostAmount(hasExistingCost ? activeAccount.costAmount! / 100 : "");
    setCostCurrency(activeAccount.costCurrency ?? "USDT");
    setRecordCost(false);
    setRateSource(binanceFailed ? "CUSTOM" : "BINANCE");
    setCustomRate("");
    setCostError(null);
  });

  const selectedServiceId = useWatch({
    control,
    name: "serviceId",
  });

  const servicesQuery = useQuery<ServiceProps[]>({
    queryKey: ["services"],
    queryFn: fetchServices,
  });

  const effectiveRate =
    rateSource === "CUSTOM"
      ? typeof customRate === "number" && customRate > 0
        ? customRate
        : null
      : binancePrice;

  const waitingForRate = includeCost && recordCost && !effectiveRate;

  const equivalentPreview =
    includeCost &&
    recordCost &&
    typeof costAmount === "number" &&
    costAmount > 0 &&
    effectiveRate
      ? costCurrency === "USDT"
        ? `${formatMoney(costAmount * effectiveRate)} Bs`
        : `${formatMoney(costAmount / effectiveRate)} USDT`
      : null;

  const mutation = useMutation({
    mutationFn: async (data: Partial<CreateActiveAccountValues>) => {
      return await updateActiveAccount(activeAccount.id, data);
    },
    onSuccess: () => {
      toast.success(
        recordCost
          ? "Cuenta actualizada y costo registrado en el mes"
          : "Cuenta actualizada",
      );
      if (recordCost) {
        refreshAfterChange(queryClient, "account", "cost");
      } else {
        refreshAfterChange(queryClient, "account");
      }
      if (setOpen) setOpen(false);
    },
    onError: (error) => {
      toast.error(getErrorMessage(error, "No se pudo actualizar la cuenta"));
    },
  });

  const onSubmit = async ({
    expirationDate,
    ...values
  }: CreateActiveAccountValues) => {
    if (
      includeCost &&
      (typeof costAmount !== "number" ||
        !Number.isFinite(costAmount) ||
        costAmount <= 0)
    ) {
      setCostError(
        "Ingresa un costo mayor que 0 o desactiva la opción de costo",
      );
      return;
    }
    if (includeCost && recordCost && !effectiveRate) {
      setCostError("Ingresa una tasa de cambio válida para registrar el costo");
      return;
    }
    setCostError(null);

    const dateChanged =
      expirationDate !== toDateInputValue(activeAccount.expirationDate);

    await mutation.mutateAsync({
      ...values,
      ...(dateChanged && {
        expirationDate: parse(
          expirationDate,
          "yyyy-MM-dd",
          new Date(),
        ).toISOString(),
      }),
      ...(includeCost && typeof costAmount === "number"
        ? {
            costAmount,
            costCurrency,
            recordCost,
            ...(recordCost &&
              effectiveRate && {
                rate: effectiveRate,
                rateSource,
              }),
          }
        : {
            costAmount: null,
            costCurrency: null,
            recordCost: false,
          }),
    });
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      {!isControlled && (
        <DialogTrigger asChild>
          <Button variant="outline" size="sm">
            Editar
          </Button>
        </DialogTrigger>
      )}
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Actualizar Cuenta Activa</DialogTitle>
          <DialogDescription>
            Modifique los datos de la cuenta activa.
          </DialogDescription>
        </DialogHeader>

        <form className="space-y-4" onSubmit={handleSubmit(onSubmit)}>
          <input type="hidden" {...register("serviceId")} />

          <div>
            <Label htmlFor={`${idPrefix}-email`}>Correo electrónico</Label>
            <Input
              id={`${idPrefix}-email`}
              type="email"
              spellCheck={false}
              autoCapitalize="none"
              autoCorrect="off"
              autoComplete="off"
              aria-invalid={!!errors.email}
              {...register("email")}
            />
            {errors.email && (
              <p className="text-destructive">{String(errors.email.message)}</p>
            )}
          </div>

          <div>
            <Label htmlFor={`${idPrefix}-password`}>Contraseña</Label>
            <Input
              id={`${idPrefix}-password`}
              spellCheck={false}
              autoCapitalize="none"
              autoCorrect="off"
              autoComplete="off"
              aria-invalid={!!errors.password}
              {...register("password")}
            />
            {errors.password && (
              <p className="text-destructive">
                {String(errors.password.message)}
              </p>
            )}
          </div>

          <div>
            <Label>Servicio</Label>
            <Select
              value={selectedServiceId}
              onValueChange={(val) => setValue("serviceId", val)}
            >
              <SelectTrigger className="w-full">
                <SelectValue placeholder="Seleccione un servicio" />
              </SelectTrigger>
              <SelectContent>
                <SelectGroup>
                  <SelectLabel>Servicios</SelectLabel>
                  {servicesQuery.data?.map((service) => (
                    <SelectItem key={service.id} value={service.id}>
                      {service.serviceName}
                    </SelectItem>
                  ))}
                </SelectGroup>
              </SelectContent>
            </Select>
            {errors.serviceId && (
              <p className="text-destructive">
                {String(errors.serviceId.message)}
              </p>
            )}
          </div>

          <div>
            <Label htmlFor={`${idPrefix}-expiration`}>
              Fecha de Expiración
            </Label>
            <Input
              id={`${idPrefix}-expiration`}
              type="date"
              aria-invalid={!!errors.expirationDate}
              {...register("expirationDate")}
            />
            {errors.expirationDate && (
              <p className="text-destructive">
                {String(errors.expirationDate.message)}
              </p>
            )}
          </div>

          <div className="bg-muted/50 space-y-3 rounded-lg border p-3">
            <label
              htmlFor={`${idPrefix}-include-cost`}
              className="flex cursor-pointer items-center gap-2 text-sm font-medium"
            >
              <input
                id={`${idPrefix}-include-cost`}
                type="checkbox"
                checked={includeCost}
                onChange={(e) => {
                  setIncludeCost(e.target.checked);
                  if (!e.target.checked) {
                    setCostAmount("");
                    setRecordCost(false);
                    setCostError(null);
                  }
                }}
                className="h-4 w-4 rounded"
              />
              <span>Costo referencial de la cuenta (opcional)</span>
            </label>

            {includeCost && (
              <div className="space-y-3 pt-1">
                <div className="grid grid-cols-3 gap-2">
                  <div className="col-span-2">
                    <Label htmlFor={`${idPrefix}-cost-amount`}>Costo</Label>
                    <Input
                      id={`${idPrefix}-cost-amount`}
                      type="number"
                      step="0.01"
                      min="0"
                      inputMode="decimal"
                      value={costAmount}
                      onChange={(e) =>
                        setCostAmount(
                          e.target.value ? parseFloat(e.target.value) : "",
                        )
                      }
                      placeholder={
                        costCurrency === "USDT" ? "Ej: 8.00" : "Ej: 3500.00"
                      }
                    />
                  </div>
                  <div className="col-span-1">
                    <Label htmlFor={`${idPrefix}-cost-currency`}>Moneda</Label>
                    <Select
                      value={costCurrency}
                      onValueChange={(val) =>
                        setCostCurrency(val as AccountCostCurrency)
                      }
                    >
                      <SelectTrigger
                        id={`${idPrefix}-cost-currency`}
                        className="w-full"
                      >
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="USDT">USDT</SelectItem>
                        <SelectItem value="BS">Bs</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </div>

                <label
                  htmlFor={`${idPrefix}-record-cost`}
                  className="flex cursor-pointer items-start gap-2 text-xs"
                >
                  <input
                    id={`${idPrefix}-record-cost`}
                    type="checkbox"
                    checked={recordCost}
                    onChange={(e) => setRecordCost(e.target.checked)}
                    className="mt-0.5 h-4 w-4 shrink-0 rounded"
                  />
                  <span className="text-muted-foreground">
                    Registrar como nuevo costo de este mes (ej. al renovar la
                    cuenta)
                  </span>
                </label>

                {recordCost && (
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <Label htmlFor={`${idPrefix}-rate-source`}>
                        Modo de tasa
                      </Label>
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
                )}

                {equivalentPreview && (
                  <p className="text-muted-foreground text-xs">
                    Se registrará un costo equivalente a{" "}
                    <strong className="text-foreground">
                      {equivalentPreview}
                    </strong>{" "}
                    (tasa {formatMoney(effectiveRate!)} Bs/USDT)
                  </p>
                )}

                {costError && (
                  <p role="alert" className="text-destructive text-xs">
                    {costError}
                  </p>
                )}
              </div>
            )}
          </div>

          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="ghost"
              onClick={() => setOpen && setOpen(false)}
            >
              Cancelar
            </Button>
            <Button
              type="submit"
              disabled={mutation.isPending || waitingForRate}
            >
              {mutation.isPending ? (
                <>
                  <Spinner />
                  Guardar cambios
                </>
              ) : (
                "Guardar cambios"
              )}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
