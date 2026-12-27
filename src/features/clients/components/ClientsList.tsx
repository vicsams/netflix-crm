"use client";

import type { Client } from "@/features/clients/types/client";
import ClientActions from "@/features/clients/components/ClientActions";
import { Badge } from "@/shared/components/ui/badge";

type ClientsListProps = {
  data: Client[];
  emptyMessage?: string;
  onSelectClient: (client: Client) => void;
};

export default function ClientsList({
  data,
  emptyMessage = "No se encontraron clientes",
  onSelectClient,
}: ClientsListProps) {
  if (data.length === 0) {
    return (
      <div className="text-muted-foreground border-t px-4 py-8 text-center text-sm">
        {emptyMessage}
      </div>
    );
  }

  return (
    <ul className="divide-y border-t">
      {data.map((client) => (
        <li
          key={client.id}
          className="flex items-center justify-between gap-2 px-4 py-3"
        >
          <button
            type="button"
            onClick={() => onSelectClient(client)}
            className="focus-visible:outline-ring min-w-0 flex-1 rounded-md text-left focus-visible:outline-2 focus-visible:outline-offset-2"
          >
            <p className="truncate text-sm font-medium">{client.clientName}</p>
            <p className="text-muted-foreground truncate text-xs">
              {client.phoneNumber}
            </p>
          </button>
          <div className="flex shrink-0 items-center gap-1.5">
            <Badge variant="secondary" className="text-xs">
              {client.subscriptionCount}{" "}
              {client.subscriptionCount === 1 ? "suscr." : "suscr."}
            </Badge>
            <ClientActions client={client} onViewHistory={onSelectClient} />
          </div>
        </li>
      ))}
    </ul>
  );
}
