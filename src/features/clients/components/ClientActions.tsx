"use client";

import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { refreshAfterChange } from "@/shared/lib/refresh";
import { toast } from "sonner";
import { getErrorMessage } from "@/shared/lib/errors";
import { deleteClient } from "@/features/clients/services/clients";
import UpdateClientDialog from "@/features/clients/components/UpdateClientDialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/shared/components/ui/dropdown-menu";
import { Button } from "@/shared/components/ui/button";
import { History, MoreHorizontal, Pencil, Trash } from "lucide-react";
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
import { Spinner } from "@/shared/components/ui/spinner";
import { ClientActionsProps } from "@/features/clients/types/client";

export default function ClientActions({
  client,
  onViewHistory,
}: ClientActionsProps) {
  const [showUpdateDialog, setShowUpdateDialog] = useState(false);
  const [showDeleteDialog, setShowDeleteDialog] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const queryClient = useQueryClient();

  const deleteMutation = useMutation({
    mutationFn: async () => deleteClient(client.id),
    onSuccess: () => {
      toast.success("Cliente eliminado");
      refreshAfterChange(queryClient, "client");
      setErrorMessage(null);
      setShowDeleteDialog(false);
    },
    onError: (error: unknown) => {
      setErrorMessage(getErrorMessage(error, "No se pudo eliminar el cliente"));
    },
  });

  return (
    <>
      <UpdateClientDialog
        client={client}
        open={showUpdateDialog}
        onOpenChange={setShowUpdateDialog}
      />

      <AlertDialog
        open={showDeleteDialog}
        onOpenChange={(open) => {
          if (deleteMutation.isPending) return;
          if (!open) setErrorMessage(null);
          setShowDeleteDialog(open);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>¿Estás seguro?</AlertDialogTitle>
            <AlertDialogDescription>
              Esta acción no se puede deshacer. Esto eliminará permanentemente
              al cliente &quot;{client.clientName}&quot;.
            </AlertDialogDescription>
            {errorMessage && (
              <p className="text-destructive text-sm">{errorMessage}</p>
            )}
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleteMutation.isPending}>
              Cancelar
            </AlertDialogCancel>
            <AlertDialogAction
              onClick={(event) => {
                // AlertDialogAction closes the dialog on click; keep it open
                // so the spinner and any error show, and close it on success
                event.preventDefault();
                deleteMutation.mutate();
              }}
              className="bg-destructive hover:bg-destructive/90"
              disabled={deleteMutation.isPending}
            >
              {deleteMutation.isPending ? (
                <>
                  <Spinner />
                  Eliminando
                </>
              ) : (
                "Eliminar"
              )}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" className="h-8 w-8 p-0 hover:bg-transparent">
            <span className="sr-only">Abrir menu</span>
            <MoreHorizontal className="h-4 w-4" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          {onViewHistory && (
            <DropdownMenuItem onClick={() => onViewHistory(client)}>
              <History className="h-4 w-4" />
              <span>Ver historial</span>
            </DropdownMenuItem>
          )}
          <DropdownMenuItem
            onClick={() => {
              setErrorMessage(null);
              setShowUpdateDialog(true);
            }}
          >
            <Pencil className="h-4 w-4" />
            <span>Editar</span>
          </DropdownMenuItem>
          <DropdownMenuItem
            onClick={() => {
              setErrorMessage(null);
              setShowDeleteDialog(true);
            }}
            className="text-destructive focus:bg-destructive/10 focus:text-destructive"
          >
            <Trash className="text-destructive h-4 w-4" />
            <span>Eliminar</span>
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </>
  );
}
