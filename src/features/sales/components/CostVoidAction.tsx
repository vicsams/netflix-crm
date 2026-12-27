"use client";

import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Ban } from "lucide-react";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/shared/components/ui/alert-dialog";
import { Badge } from "@/shared/components/ui/badge";
import { Button } from "@/shared/components/ui/button";
import { Spinner } from "@/shared/components/ui/spinner";
import { getErrorMessage } from "@/shared/lib/errors";
import { refreshAfterChange } from "@/shared/lib/refresh";
import { voidCost } from "@/features/sales/services/costs";
import { bs, usdt } from "@/features/sales/lib/sales";
import type { CostRow } from "@/features/sales/types/sale";

export default function CostVoidAction({ cost }: { cost: CostRow }) {
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);

  const mutation = useMutation({
    mutationFn: () => voidCost(cost.id),
    onSuccess: () => {
      toast.success("Costo anulado");
      refreshAfterChange(queryClient, "cost");
      setOpen(false);
    },
    onError: (error) => {
      toast.error(getErrorMessage(error, "No se pudo anular el costo"));
    },
  });

  if (cost.voidedAt) {
    return (
      <Badge variant="outline" className="text-muted-foreground">
        Anulado
      </Badge>
    );
  }

  const label = [cost.note ?? "Costo", cost.accountEmail]
    .filter(Boolean)
    .join(" · ");

  return (
    <>
      <Button
        type="button"
        variant="ghost"
        size="sm"
        className="text-muted-foreground hover:text-destructive h-7 px-2 text-xs"
        onClick={() => setOpen(true)}
      >
        <Ban aria-hidden="true" className="size-3.5" />
        Anular
      </Button>

      <AlertDialog
        open={open}
        onOpenChange={(next) => {
          if (!mutation.isPending) setOpen(next);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>¿Anular este costo?</AlertDialogTitle>
            <AlertDialogDescription>
              El registro &quot;{label}&quot; por{" "}
              {cost.currency === "USDT"
                ? `${usdt(cost.amountUsdt)} (${bs(cost.amountBs)})`
                : `${bs(cost.amountBs)} (${usdt(cost.amountUsdt)})`}{" "}
              quedará marcado como anulado y dejará de restarse en las ganancias
              del mes.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={mutation.isPending}>
              Cancelar
            </AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive hover:bg-destructive/90"
              disabled={mutation.isPending}
              onClick={(event) => {
                event.preventDefault();
                mutation.mutate();
              }}
            >
              {mutation.isPending ? (
                <>
                  <Spinner />
                  Anulando
                </>
              ) : (
                "Anular costo"
              )}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
