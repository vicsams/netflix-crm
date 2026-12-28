"use client";

import { useId, useState } from "react";
import { useForm, useWatch } from "react-hook-form";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import useOnOpen from "@/shared/hooks/useOnOpen";
import { refreshAfterChange } from "@/shared/lib/refresh";
import { toast } from "sonner";
import { getErrorMessage } from "@/shared/lib/errors";
import { formatMoney } from "@/shared/lib/money";
import { useBinancePrice } from "@/shared/context/BinancePriceContext";
import { createActiveAccount } from "@/features/streaming-services/services/active-accounts/activeAccount";
import { fetchServices } from "@/features/streaming-services/services/service-management/services";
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
  const [rateSource, setRateSource] = useState<"BINANCE" | "CUSTOM">("BINANCE");
  const [customRate, setCustomRate] = useState<number | "">("");
  const queryClient = useQueryClient();
  const { price: binancePrice, isError: binanceFailed } = useBinancePrice();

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

  const effectiveRate =
    rateSource === "CUSTOM"
      ? typeof customRate === "number" && customRate > 0
        ? customRate
        : null
      : binancePrice;

  const waitingForRate = includeCost && !effectiveRate;

  const equivalentPreview =
    includeCost &&
    typeof costAmount === "number" &&
    costAmount > 0 &&
    effectiveRate
      ? costCurrency === "USDT"
        ? `${formatMoney(costAmount * effectiveRate)} Bs`
        : `${formatMoney(costAmount / effectiveRate)} USDT`
      : null;

  useOnOpen(open, () => {
    reset();
    setServerError(null);
    setDate(undefined);
    setIncludeCost(false);
    setCostAmount("");
    setCostCurrency("USDT");
    setRateSource(binanceFailed ? "CUSTOM" : "BINANCE");
    setCustomRate("");
  });

  const mutation = useMutation({
    mutationFn: async (data: CreateAccountFormValues) => {
      const expirationDate = date
        ? date.toISOString()
        : new Date().toISOString();
      const hasCost =
        includeCost &&
        typeof costAmount === "number" &&
        costAmount > 0 &&
        effectiveRate !== null;

      return await createActiveAccount({
        email: data.email,
        password: data.password,
        serviceId: data.serviceId,
        expirationDate,
        ...(hasCost && {
          costAmount,
          costCurrency,
          rate: effectiveRate,
          rateSource,
        }),
      });
    },
    onSuccess: () => {
      const recordedCost =
        includeCost && typeof costAmount === "number" && costAmount > 0;
      toast.success(
        recordedCost ? "Cuenta y costo registrados" : "Cuenta creada",
      );
      if (recordedCost) {
        refreshAfterChange(queryClient, "account", "cost");
      } else {
        refreshAfterChange(queryClient, "account");
      }
      reset();
      setServerError(null);
      setDate(undefined);
      setIncludeCost(false);
      setCostAmount("");
      setCostCurrency("USDT");
      setCustomRate("");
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
      (typeof costAmount !== "number" ||
        !Number.isFinite(costAmount) ||
        costAmount <= 0)
    ) {
      setServerError(
        "Ingresa un costo mayor que 0 o desactiva la opción de costo",
      );
      return;
    }
    if (includeCost && !effectiveRate) {
      setServerError("Ingresa una tasa de cambio válida para el costo");
      return;
    }
    setServerError(null);
    await mutation.mutateAsync(values);
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button
          variant="outline"
          className="border-primary/60 bg-primary/18 text-foreground hover:bg-primary/28 hover:border-primary"
        >
          Crear Cuenta
        </Button>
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

                {equivalentPreview && (
                  <p className="text-muted-foreground text-xs">
                    Equivale a{" "}
                    <strong className="text-foreground">
                      {equivalentPreview}
                    </strong>{" "}
                    (tasa {formatMoney(effectiveRate!)} Bs/USDT)
                  </p>
                )}

                {waitingForRate && rateSource === "BINANCE" && (
                  <p className="text-muted-foreground text-xs">
                    {binanceFailed
                      ? "No se pudo cargar la tasa de Binance. Elige Tasa manual."
                      : "Cargando tasa de Binance…"}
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
            <Button
              type="submit"
              disabled={isSubmitting || mutation.isPending || waitingForRate}
            >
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
