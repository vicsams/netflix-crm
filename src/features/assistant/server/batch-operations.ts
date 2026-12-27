import prisma from "@/shared/lib/db";
import { getDerivedStatus } from "@/features/subscriptions/lib/status";
import {
  isScreenOccupied,
  resolveActiveAccount,
} from "@/features/assistant/server/resolvers";

export type MigrateAccountInput = {
  cuentaOrigenId?: string;
  correoCuentaOrigen?: string;
  incluirExpiradas?: boolean;
};

export async function planAccountMigration(
  userId: string,
  input: MigrateAccountInput,
) {
  const sourceRes = await resolveActiveAccount(userId, {
    activeAccountId: input.cuentaOrigenId,
    accountEmail: input.correoCuentaOrigen,
  });
  if (!sourceRes.ok) {
    return {
      ok: false as const,
      error: sourceRes.error,
      candidates: sourceRes.candidates,
    };
  }

  const source = sourceRes.record;
  if (!source.serviceId || !source.service) {
    return {
      ok: false as const,
      error:
        "La cuenta origen no tiene un servicio asignado, por lo que no puedo buscar pantallas equivalentes.",
    };
  }

  const sourceSubscriptions = await prisma.subscription.findMany({
    where: { userId, activeAccountId: source.id },
    orderBy: { expirationDate: { sort: "desc", nulls: "last" } },
    select: {
      id: true,
      status: true,
      expirationDate: true,
      client: { select: { clientName: true } },
      screen: { select: { profileName: true } },
    },
  });

  const toMove = input.incluirExpiradas
    ? sourceSubscriptions
    : sourceSubscriptions.filter((sub) => getDerivedStatus(sub) !== "EXPIRED");

  if (toMove.length === 0) {
    return {
      ok: false as const,
      error:
        "No hay suscripciones vigentes para migrar en la cuenta indicada.",
    };
  }

  const targetAccounts = await prisma.activeAccount.findMany({
    where: {
      userId,
      serviceId: source.serviceId,
      id: { not: source.id },
    },
    orderBy: { expirationDate: "desc" },
    select: {
      id: true,
      email: true,
      screens: {
        orderBy: { profileName: "asc" },
        select: {
          id: true,
          profileName: true,
          subscriptions: {
            where: { userId },
            select: { id: true, status: true, expirationDate: true },
          },
        },
      },
    },
  });

  const freeSlots: {
    accountId: string;
    accountEmail: string;
    screenId: string;
    profileName: string;
  }[] = [];

  for (const acc of targetAccounts) {
    for (const screen of acc.screens) {
      if (!isScreenOccupied(screen)) {
        freeSlots.push({
          accountId: acc.id,
          accountEmail: acc.email,
          screenId: screen.id,
          profileName: screen.profileName,
        });
      }
    }
  }

  if (freeSlots.length === 0) {
    return {
      ok: false as const,
      error: `No hay pantallas libres en otras cuentas de ${source.service.serviceName} para reubicar los clientes.`,
    };
  }

  const moves = toMove.slice(0, freeSlots.length).map((sub, idx) => ({
    subscriptionId: sub.id,
    clientName: sub.client.clientName,
    fromProfile: sub.screen.profileName,
    toAccountId: freeSlots[idx].accountId,
    toAccountEmail: freeSlots[idx].accountEmail,
    toScreenId: freeSlots[idx].screenId,
    toProfileName: freeSlots[idx].profileName,
  }));

  const unplaced = toMove.slice(freeSlots.length).map((s) => s.client.clientName);

  const previewLines = [
    `Migrar ${moves.length} suscripción(es) de ${source.service.serviceName} desde ${source.email}:`,
    ...moves.map(
      (m) => `• ${m.clientName} → ${m.toAccountEmail} (${m.toProfileName})`,
    ),
    ...(unplaced.length > 0
      ? [
          `Aviso: ${unplaced.length} cliente(s) quedarían sin mover por falta de pantallas libres (${unplaced.join(", ")}).`,
        ]
      : []),
  ];

  return {
    ok: true as const,
    source,
    moves,
    unplaced,
    previewText: previewLines.join("\n"),
  };
}

export async function executeAccountMigration(
  plan: Extract<Awaited<ReturnType<typeof planAccountMigration>>, { ok: true }>,
) {
  await prisma.$transaction(
    plan.moves.map((move) =>
      prisma.subscription.update({
        where: { id: move.subscriptionId },
        data: {
          activeAccountId: move.toAccountId,
          screenId: move.toScreenId,
        },
      }),
    ),
  );
  return plan.moves.length;
}
