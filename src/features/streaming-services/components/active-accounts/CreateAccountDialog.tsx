"use client";

import { useId, useState } from "react";
import { useForm, useWatch } from "react-hook-form";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import useOnOpen from "@/shared/hooks/useOnOpen";
import { refreshAfterChange } from "@/shared/lib/refresh";
import { toast } from "sonner";
import { getErrorMessage } from "@/shared/lib/errors";
import { createActiveAccount } from "@/features/streaming-services/services/active-accounts/activeAccount";
import { fetchServices } from "@/features/streaming-services/services/service-management/services";
import { fetchBankEarnings } from "@/features/bank-funds/services/bankEarnings";
import { formatMoney } from "@/shared/lib/money";
import type { ServiceProps } from "@/features/streaming-services/types/service";
import type {
  AccountCostCurrency,
  CreateAccountFormValues,
} from "@/features/streaming-services/types/activeAccount";
import { CalendarIcon } from "lucide-react";
import { format } from "date-fns";
import { es } from "date-fns/locale";
import { cn } from "@/shared/lib/utils";
import { Button } from "@/shared/components/ui/button";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from "@/shared/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/shared/components/ui/dialog";
import { Input } from "@/shared/components/ui/input";
import {
  Popover,
  PopoverTrigger,
  PopoverContent,
} from "@/shared/components/ui/popover";
import { Calendar } from "@/shared/components/ui/calendar";
import { Label } from "@/shared/components/ui/label";
import { Spinner } from "@/shared/components/ui/spinner";

export default function CreateAccountDialog() {
  const idPrefix = useId();
  const [open, setOpen] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);
  const [date, setDate] = useState<Date | undefined>();
  const [includeCost, setIncludeCost] = useState(false);
  const [costAmount, setCostAmount] = useState<number | "">("");
  const [costCurrency, setCostCurrency] = useState<AccountCostCurrency>("USDT");
  const [deductFromBank, setDeductFromBank] = useState(true);
  const queryClient = useQueryClient();

  const {
    register,
    handleSubmit,
    setValue,
    control,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<CreateAccountFormValues>({
    defaultValues: { email: "", password: "", serviceId: "" },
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

  // Start from a blank form each time it opens, so a cancelled attempt
  // doesn't come back
  useOnOpen(open, () => {
    reset();
    setServerError(null);
    setDate(undefined);
    setIncludeCost(false);
    setCostAmount("");
    setCostCurrency("USDT");
    setDeductFromBank(true);
  });

  const mutation = useMutation({
    mutationFn: async (data: CreateAccountFormValues) => {
      let expirationDate = new Date().toISOString();
      if (date) {
        expirationDate = date.toISOString();
      }
      const hasCost =
        includeCost && typeof costAmount === "number" && costAmount > 0;

      return await createActiveAccount({
        email: data.email,
        password: data.password,
        serviceId: data.serviceId,
        expirationDate,
        ...(hasCost && {
          costAmount,
          costCurrency,
          deductFromBank,
        }),
      });
    },
    onSuccess: () => {
      const deducted =
        includeCost &&
        deductFromBank &&
        typeof costAmount === "number" &&
        costAmount > 0;
      toast.success(
        deducted ? "Cuenta creada y costo descontado del saldo" : "Cuenta creada",
      );
      if (deducted) {
        refreshAfterChange(queryClient, "account", "bank");
      } else {
        refreshAfterChange(queryClient, "account");
      }
      reset();
      setServerError(null);
      setDate(undefined);
      setIncludeCost(false);
      setCostAmount("");
      setCostCurrency("USDT");
      setDeductFromBank(true);
      setOpen(false);
    },
    onError: (err: unknown) => {
      setServerError(getErrorMessage(err, "No se pudo crear la cuenta"));
    },
  });

  const onSubmit = async (values: CreateAccountFormValues) => {
    if (!date) {
      setServerError("La fecha de expiración es obligatoria");
      return;
    }
    if (
      includeCost &&
      (typeof costAmount !== "number" || !Number.isFinite(costAmount) || costAmount <= 0)
    ) {
      setServerError("Ingresa un costo mayor que 0 o desactiva la opción de costo");
      return;
    }
    if (exceedsBalance) {
      setServerError(
        `El costo supera tu saldo disponible en ${costCurrency === "BS" ? "Bs" : "USDT"}. Desmarca "Descontar del saldo" si la pagaste por fuera.`,
      );
      return;
    }
    setServerError(null);
    await mutation.mutateAsync(values);
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline">Crear Cuenta</Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Crear Cuenta Activa</DialogTitle>
          <DialogDescription>
            Complete el formulario para crear una cuenta activa.
          </DialogDescription>
        </DialogHeader>

        <form className="space-y-4" onSubmit={handleSubmit(onSubmit)}>
          <input
            type="hidden"
            {...register("serviceId", {
              required: "El servicio es obligatorio",
            })}
          />

          <div>
            <Label htmlFor={`${idPrefix}-email`}>Correo Electrónico</Label>
            <Input
              id={`${idPrefix}-email`}
              type="email"
              spellCheck={false}
              autoCapitalize="none"
              autoCorrect="off"
              autoComplete="off"
              enterKeyHint="next"
              aria-invalid={!!errors.email}
              {...register("email", {
                required: "El correo electrónico es obligatorio",
              })}
              placeholder="Ej: cuentanetflix@gmail.com"
            />
            {errors.email && (
              <p className="text-destructive">{String(errors.email.message)}</p>
            )}
          </div>

          <div>
            <Label htmlFor={`${idPrefix}-password`}>Contraseña</Label>
            <Input
              id={`${idPrefix}-password`}
              type="text"
              spellCheck={false}
              autoCapitalize="none"
              autoCorrect="off"
              autoComplete="off"
              enterKeyHint="next"
              aria-invalid={!!errors.password}
              {...register("password", {
                required: "La contraseña es obligatoria",
              })}
              placeholder="Ingrese la contraseña para la cuenta activa"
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
                  {servicesQuery.data?.map((service: ServiceProps) => (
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

          <div className="flex flex-col">
            <Label>Fecha de Expiración</Label>
            <Popover>
              <PopoverTrigger asChild>
                <Button
                  type="button"
                  variant={"outline"}
                  className={cn(
                    "w-full justify-start text-left font-normal",
                    !date && "text-muted-foreground",
                  )}
                >
                  <CalendarIcon aria-hidden="true" className="mr-2 h-4 w-4" />
                  {date ? (
                    format(date, "PPP", { locale: es })
                  ) : (
                    <span>Elige una fecha</span>
                  )}
                </Button>
              </PopoverTrigger>
              <PopoverContent className="w-auto p-0" align="start">
                <Calendar
                  mode="single"
                  selected={date}
                  onSelect={setDate}
                  initialFocus
                />
              </PopoverContent>
            </Popover>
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
                    setServerError(null);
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
                      placeholder={costCurrency === "USDT" ? "Ej: 8.00" : "Ej: 3500.00"}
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
                    Descontar del saldo disponible{" "}
                    {availableBalance !== null && (
                      <strong className="text-foreground">
                        ({formatMoney(availableBalance)}{" "}
                        {costCurrency === "BS" ? "Bs" : "USDT"})
                      </strong>
                    )}{" "}
                    y registrarlo en Retiros
                  </span>
                </label>

                {exceedsBalance && (
                  <p className="text-destructive text-xs">
                    El monto supera tu saldo disponible en{" "}
                    {costCurrency === "BS" ? "Bs" : "USDT"}. Desmarca la opción
                    si pagaste con dinero externo.
                  </p>
                )}
              </div>
            )}
          </div>

          {serverError && (
            <p role="alert" className="text-destructive text-sm">
              {serverError}
            </p>
          )}

          <div className="mt-4 flex justify-end gap-2">
            <Button
              type="button"
              variant="ghost"
              onClick={() => {
                setOpen(false);
                reset();
                setDate(undefined);
                setServerError(null);
              }}
            >
              Cancelar
            </Button>
            <Button type="submit" disabled={isSubmitting || mutation.isPending}>
              {mutation.isPending ? (
                <>
                  <Spinner />
                  Creando
                </>
              ) : (
                "Crear"
              )}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
