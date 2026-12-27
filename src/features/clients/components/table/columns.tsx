"use client";

import { ColumnDef } from "@tanstack/react-table";
import { Badge } from "@/shared/components/ui/badge";
import ClientActions from "@/features/clients/components/ClientActions";
import { Client } from "@/features/clients/types/client";

export function clientColumns(
  onViewHistory: (client: Client) => void,
): ColumnDef<Client>[] {
  return [
    {
      accessorKey: "clientName",
      header: () => <div className="w-60">Cliente</div>,
      cell: ({ row }) => (
        <button
          type="button"
          onClick={() => onViewHistory(row.original)}
          className="hover:text-lumina-crimson-light focus-visible:outline-ring cursor-pointer rounded-sm text-left font-medium transition-colors hover:underline focus-visible:outline-2 focus-visible:outline-offset-2"
        >
          {row.original.clientName}
        </button>
      ),
    },
    {
      accessorKey: "phoneNumber",
      header: () => <div className="w-50">Teléfono</div>,
    },
    {
      accessorKey: "subscriptionCount",
      header: () => <div className="w-40">Suscripciones</div>,
      cell: ({ getValue }) => {
        const count = getValue() as number;
        return <Badge variant="secondary">{count}</Badge>;
      },
    },
    {
      id: "actions",
      header: "Acciones",
      cell: ({ row }) => (
        <ClientActions client={row.original} onViewHistory={onViewHistory} />
      ),
    },
  ];
}
