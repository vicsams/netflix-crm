"use client";

import { useId, useState } from "react";
import { useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import useOnOpen from "@/shared/hooks/useOnOpen";
import { refreshAfterChange } from "@/shared/lib/refresh";
import { toast } from "sonner";
import { getErrorMessage } from "@/shared/lib/errors";
import { createService } from "@/features/streaming-services/services/service-management/services";
import {
  createServiceSchema,
  CreateServiceValues,
} from "@/features/streaming-services/schemas";
import ServiceLogoPicker from "@/features/streaming-services/components/service-management/ServiceLogoPicker";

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
import { Textarea } from "@/shared/components/ui/textarea";
import { Label } from "@/shared/components/ui/label";
import { Spinner } from "@/shared/components/ui/spinner";

export default function CreateServiceDialog() {
  const idPrefix = useId();
  const [open, setOpen] = useState(false);
  const queryClient = useQueryClient();

  const {
    register,
    handleSubmit,
    setValue,
    control,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<CreateServiceValues>({
    resolver: zodResolver(createServiceSchema),
    defaultValues: {
      serviceName: "",
      price: 0,
      imageUrl: null,
      description: "",
      currency: "USD",
    },
  });

  const serviceName = useWatch({ control, name: "serviceName" });
  const imageUrl = useWatch({ control, name: "imageUrl" });

  useOnOpen(open, () => {
    reset();
  });

  const mutation = useMutation({
    mutationFn: async (data: CreateServiceValues) => {
      return await createService({
        serviceName: data.serviceName,
        description: data.description ?? "",
        price: data.price,
        currency: data.currency ?? "USD",
        imageUrl: data.imageUrl ?? null,
      });
    },
    onSuccess: () => {
      toast.success("Servicio creado");
      refreshAfterChange(queryClient, "service");
      reset();
      setOpen(false);
    },
    onError: (error) => {
      toast.error(getErrorMessage(error, "No se pudo crear el servicio"));
    },
  });

  const onSubmit = async (values: CreateServiceValues) => {
    await mutation.mutateAsync(values);
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button
          variant="outline"
          className="border-primary/60 bg-primary/18 text-foreground hover:bg-primary/28 hover:border-primary"
        >
          Crear Servicio
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Crear servicio</DialogTitle>
          <DialogDescription>
            Elige un servicio predefinido o crea uno personalizado con su logo.
          </DialogDescription>
        </DialogHeader>

        <form className="space-y-4" onSubmit={handleSubmit(onSubmit)}>
          <ServiceLogoPicker
            serviceName={serviceName}
            imageUrl={imageUrl}
            onChangeLogo={(url) =>
              setValue("imageUrl", url, { shouldDirty: true })
            }
            onSelectPredefined={(preset) => {
              setValue("serviceName", preset.name, { shouldValidate: true });
            }}
          />

          <div className="grid grid-cols-2 gap-3 max-sm:grid-cols-1">
            <div>
              <Label htmlFor={`${idPrefix}-name`}>Nombre del servicio</Label>
              <Input
                id={`${idPrefix}-name`}
                aria-invalid={!!errors.serviceName}
                {...register("serviceName")}
                placeholder="Ej: Netflix"
              />
              {errors.serviceName && (
                <p className="text-destructive mt-1 text-xs">
                  {String(errors.serviceName.message)}
                </p>
              )}
            </div>

            <div>
              <Label htmlFor={`${idPrefix}-price`}>Precio (USD)</Label>
              <Input
                id={`${idPrefix}-price`}
                type="number"
                step="0.01"
                inputMode="decimal"
                aria-invalid={!!errors.price}
                {...register("price", { valueAsNumber: true })}
                placeholder="Ej: 4.00"
              />
              {errors.price && (
                <p className="text-destructive mt-1 text-xs">
                  {String(errors.price.message)}
                </p>
              )}
            </div>
          </div>

          <div>
            <Label htmlFor={`${idPrefix}-description`}>Descripción</Label>
            <Textarea
              id={`${idPrefix}-description`}
              {...register("description")}
              placeholder="Descripción opcional del servicio"
              rows={2}
            />
          </div>

          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="ghost"
              onClick={() => setOpen(false)}
            >
              Cancelar
            </Button>
            <Button type="submit" disabled={isSubmitting}>
              {isSubmitting ? (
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
