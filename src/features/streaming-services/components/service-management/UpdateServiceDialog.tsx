"use client";

import { useId, useState } from "react";
import { useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { refreshAfterChange } from "@/shared/lib/refresh";
import useOnOpen from "@/shared/hooks/useOnOpen";
import { toast } from "sonner";
import { getErrorMessage } from "@/shared/lib/errors";
import { updateService } from "@/features/streaming-services/services/service-management/services";
import {
  createServiceSchema,
  CreateServiceValues,
} from "@/features/streaming-services/schemas";
import { resolveServiceLogo } from "@/features/streaming-services/lib/predefined-services";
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
import { Label } from "@/shared/components/ui/label";
import { Spinner } from "@/shared/components/ui/spinner";
import { Textarea } from "@/shared/components/ui/textarea";
import { UpdateServiceDialogProps } from "@/features/streaming-services/types/service";

export default function UpdateServiceDialog({
  service,
  open: controlledOpen,
  onOpenChange: setControlledOpen,
}: UpdateServiceDialogProps) {
  const idPrefix = useId();
  const [uncontrolledOpen, setUncontrolledOpen] = useState(false);
  const isControlled = controlledOpen !== undefined;
  const open = isControlled ? controlledOpen : uncontrolledOpen;
  const setOpen = isControlled ? setControlledOpen : setUncontrolledOpen;
  const queryClient = useQueryClient();

  const currentValues = (): CreateServiceValues => ({
    serviceName: service.serviceName,
    price: service.price / 100,
    description: service.description ?? "",
    currency: service.currency,
    imageUrl: resolveServiceLogo(service.serviceName, service.imageUrl),
  });

  const {
    register,
    handleSubmit,
    setValue,
    control,
    reset,
    formState: { errors },
  } = useForm<CreateServiceValues>({
    resolver: zodResolver(createServiceSchema),
    defaultValues: currentValues(),
  });

  useOnOpen(open, () => reset(currentValues()));

  const serviceName = useWatch({ control, name: "serviceName" });
  const imageUrl = useWatch({ control, name: "imageUrl" });

  const mutation = useMutation({
    mutationFn: async (data: CreateServiceValues) => {
      return await updateService(service.id, {
        serviceName: data.serviceName,
        description: data.description ?? "",
        price: data.price,
        currency: data.currency ?? "USD",
        imageUrl: data.imageUrl ?? null,
      });
    },
    onSuccess: () => {
      toast.success("Servicio actualizado");
      refreshAfterChange(queryClient, "service");
      setOpen?.(false);
    },
    onError: (error) => {
      toast.error(getErrorMessage(error, "No se pudo actualizar el servicio"));
    },
  });

  const onSubmit = async (values: CreateServiceValues) => {
    await mutation.mutateAsync(values);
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
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Actualizar servicio</DialogTitle>
          <DialogDescription>
            Modifica el nombre, precio o logo del servicio.
          </DialogDescription>
        </DialogHeader>

        <form className="space-y-4" onSubmit={handleSubmit(onSubmit)}>
          <ServiceLogoPicker
            serviceName={serviceName}
            imageUrl={imageUrl}
            onChangeLogo={(url) =>
              setValue("imageUrl", url, { shouldDirty: true })
            }
          />

          <div className="grid grid-cols-2 gap-3 max-sm:grid-cols-1">
            <div>
              <Label htmlFor={`${idPrefix}-name`}>Nombre del servicio</Label>
              <Input
                id={`${idPrefix}-name`}
                aria-invalid={!!errors.serviceName}
                {...register("serviceName")}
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
              rows={2}
            />
          </div>

          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="ghost"
              onClick={() => setOpen?.(false)}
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
