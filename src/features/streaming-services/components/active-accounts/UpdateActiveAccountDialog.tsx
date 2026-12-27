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
import { updateActiveAccount } from "@/features/streaming-services/services/active-accounts/activeAccount";
import { fetchServices } from "@/features/streaming-services/services/service-management/services";
import { fetchBankEarnings } from "@/features/bank-funds/services/bankEarnings";
import { formatMoney } from "@/shared/lib/money";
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

// The date input works in "YYYY-MM-DD"; read and write it in local time.
// toISOString() gives the UTC day, and the server reads a bare "YYYY-MM-DD" as
// UTC midnight, which in UTC- timezones is the previous day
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
    () => typeof activeAccount.costAmount === "number" && activeAccount.costAmount > 0,
  );
  const [costAmount, setCostAmount] = useState<number | "">(() =>
    typeof activeAccount.costAmount === "number" && activeAccount.costAmount > 0
      ? activeAccount.costAmount / 100
      : "",
  );
  const [costCurrency, setCostCurrency] = useState<AccountCostCurrency>(
    () => activeAccount.costCurrency ?? "USDT",
  );
  const [deductFromBank, setDeductFromBank] = useState(false);
  const [costError, setCostError] = useState<string | null>(null);
  const isControlled = controlledOpen !== undefined;
  const open = isControlled ? controlledOpen : uncontrolledOpen;
  const setOpen = isControlled ? setControlledOpen : setUncontrolledOpen;
  const queryClient = useQueryClient();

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

  // Load the account's current values each time it opens: a cancelled edit
  // doesn't come back, and a previous save is reflected
  useOnOpen(open, () => {
    reset(currentValues());
    const hasExistingCost =
      typeof activeAccount.costAmount === "number" &&
      activeAccount.costAmount > 0;
    setIncludeCost(hasExistingCost);
    setCostAmount(hasExistingCost ? activeAccount.costAmount! / 100 : "");
    setCostCurrency(activeAccount.costCurrency ?? "USDT");
    setDeductFromBank(false);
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

  const bankQuery = useQuery({
    queryKey: ["bankEarnings"],
    queryFn: fetchBankEarnings,
    enabled: open && includeCost,
  });

  const availableBalance = bankQuery.data
    ? (costCurrency === "BS"
        ? bankQuery.data.total
        : bankQuery.data.totalUsdt) / 100
    : null;

  const exceedsBalance =
    includeCost &&
    deductFromBank &&
    typeof costAmount === "number" &&
    availableBalance !== null &&
    Math.round(costAmount * 100) > Math.round(availableBalance * 100);

  const mutation = useMutation({
    mutationFn: async (data: Partial<CreateActiveAccountValues>) => {
      return await updateActiveAccount(activeAccount.id, data);
    },
    onSuccess: () => {
      toast.success(
        deductFromBank
          ? "Cuenta actualizada y costo descontado del saldo"
          : "Cuenta actualizada",
      );
      if (deductFromBank) {
        refreshAfterChange(queryClient, "account", "bank");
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
    if (exceedsBalance) {
      setCostError(
        `El costo supera tu saldo disponible en ${costCurrency === "BS" ? "Bs" : "USDT"}.`,
      );
      return;
    }
    setCostError(null);

    // Only send the date when it was changed, as a full local-midnight
    // timestamp, so editing other fields never moves it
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
            deductFromBank,
          }
        : {
            costAmount: null,
            costCurrency: null,
            deductFromBank: false,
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
                    setDeductFromBank(false);
                    setCostError(null);
                  }
                }}
                className="h-4 w-4 rounded"
              />
              <span>Registrar costo de la cuenta (opcional)</span>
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
                      aria-invalid={exceedsBalance}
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
                  htmlFor={`${idPrefix}-deduct-bank`}
                  className="flex cursor-pointer items-start gap-2 text-xs"
                >
                  <input
                    id={`${idPrefix}-deduct-bank`}
                    type="checkbox"
                    checked={deductFromBank}
                    onChange={(e) => setDeductFromBank(e.target.checked)}
                    className="mt-0.5 h-4 w-4 shrink-0 rounded"
                  />
                  <span className="text-muted-foreground">
                    Descontar este costo del saldo ahora (ej. al renovar la
                    cuenta){" "}
                    {availableBalance !== null && (
                      <strong className="text-foreground">
                        · Disponible: {formatMoney(availableBalance)}{" "}
                        {costCurrency === "BS" ? "Bs" : "USDT"}
                      </strong>
                    )}
                  </span>
                </label>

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
            <Button type="submit" disabled={mutation.isPending}>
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
