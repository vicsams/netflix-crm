import prisma from "@/shared/lib/db";
import { getDerivedStatus } from "@/features/subscriptions/lib/status";
import { formatMoney } from "@/shared/lib/money";

export type ResolveResult<T> =
  | { ok: true; record: T }
  | { ok: false; error: string; candidates?: string[] };

const contains = (value: string) => ({
  contains: value.trim(),
  mode: "insensitive" as const,
});

export function formatBsCents(cents: number) {
  return `${formatMoney(cents / 100)} Bs`;
}

export function formatUsdtCents(cents: number) {
  return `${formatMoney(cents / 100)} USDT`;
}

export function defaultServiceColors(serviceName: string): {
  backgroundColor: string;
  textColor: string;
} {
  const lower = serviceName.toLowerCase();
  if (lower.includes("netflix")) {
    return { backgroundColor: "#e50914", textColor: "#ffffff" };
  }
  if (lower.includes("disney")) {
    return { backgroundColor: "#113ccf", textColor: "#ffffff" };
  }
  if (lower.includes("max") || lower.includes("hbo")) {
    return { backgroundColor: "#5b21b6", textColor: "#ffffff" };
  }
  if (lower.includes("prime") || lower.includes("amazon")) {
    return { backgroundColor: "#00a8e1", textColor: "#0f172a" };
  }
  if (lower.includes("spotify")) {
    return { backgroundColor: "#1db954", textColor: "#052e16" };
  }
  if (lower.includes("crunchyroll")) {
    return { backgroundColor: "#f47521", textColor: "#ffffff" };
  }
  if (lower.includes("youtube")) {
    return { backgroundColor: "#dc2626", textColor: "#ffffff" };
  }
  if (lower.includes("paramount")) {
    return { backgroundColor: "#0064ff", textColor: "#ffffff" };
  }
  if (lower.includes("apple")) {
    return { backgroundColor: "#27272a", textColor: "#f4f4f5" };
  }
  return { backgroundColor: "#334155", textColor: "#f8fafc" };
}

export async function resolveClient(
  userId: string,
  query: { clientId?: string; clientName?: string; phoneNumber?: string },
): Promise<
  ResolveResult<{
    id: string;
    clientName: string;
    phoneNumber: string;
    _count: { subscriptions: number };
  }>
> {
  if (query.clientId?.trim()) {
    const found = await prisma.client.findFirst({
      where: { id: query.clientId.trim(), userId },
      select: {
        id: true,
        clientName: true,
        phoneNumber: true,
        _count: { select: { subscriptions: true } },
      },
    });
    if (!found) {
      return { ok: false, error: "No se encontró el cliente especificado." };
    }
    return { ok: true, record: found };
  }

  if (query.phoneNumber?.trim()) {
    const found = await prisma.client.findUnique({
      where: {
        userId_phoneNumber: {
          userId,
          phoneNumber: query.phoneNumber.trim(),
        },
      },
      select: {
        id: true,
        clientName: true,
        phoneNumber: true,
        _count: { select: { subscriptions: true } },
      },
    });
    if (found) return { ok: true, record: found };
  }

  const name = query.clientName?.trim();
  if (!name) {
    return {
      ok: false,
      error: "Debes indicar el nombre o ID del cliente.",
    };
  }

  const matches = await prisma.client.findMany({
    where: { userId, clientName: contains(name) },
    select: {
      id: true,
      clientName: true,
      phoneNumber: true,
      _count: { select: { subscriptions: true } },
    },
    orderBy: { clientName: "asc" },
    take: 10,
  });

  if (matches.length === 0) {
    return {
      ok: false,
      error: `No encontré ningún cliente llamado "${name}".`,
    };
  }

  const exact = matches.filter(
    (c) => c.clientName.trim().toLowerCase() === name.toLowerCase(),
  );
  if (exact.length === 1) return { ok: true, record: exact[0] };
  if (matches.length === 1) return { ok: true, record: matches[0] };

  return {
    ok: false,
    error: `Encontré varios clientes que coinciden con "${name}". Indica el nombre exacto o el ID.`,
    candidates: matches.map((c) => `${c.clientName} (ID: ${c.id})`),
  };
}

export async function resolveService(
  userId: string,
  query: { serviceId?: string; serviceName?: string },
): Promise<
  ResolveResult<{
    id: string;
    serviceName: string;
    price: number;
    currency: string;
    textColor: string;
    backgroundColor: string;
    _count: { activeAccounts: number; subscriptions: number };
  }>
> {
  if (query.serviceId?.trim()) {
    const found = await prisma.service.findFirst({
      where: { id: query.serviceId.trim(), createdById: userId },
      select: {
        id: true,
        serviceName: true,
        price: true,
        currency: true,
        textColor: true,
        backgroundColor: true,
        _count: { select: { activeAccounts: true, subscriptions: true } },
      },
    });
    if (!found) {
      return { ok: false, error: "No se encontró el servicio especificado." };
    }
    return { ok: true, record: found };
  }

  const name = query.serviceName?.trim();
  if (!name) {
    return { ok: false, error: "Debes indicar el nombre o ID del servicio." };
  }

  const matches = await prisma.service.findMany({
    where: { createdById: userId, serviceName: contains(name) },
    select: {
      id: true,
      serviceName: true,
      price: true,
      currency: true,
      textColor: true,
      backgroundColor: true,
      _count: { select: { activeAccounts: true, subscriptions: true } },
    },
    orderBy: { serviceName: "asc" },
    take: 10,
  });

  if (matches.length === 0) {
    const all = await prisma.service.findMany({
      where: { createdById: userId },
      select: { serviceName: true },
      orderBy: { serviceName: "asc" },
    });
    return {
      ok: false,
      error: `No encontré el servicio "${name}".`,
      candidates: all.map((s) => s.serviceName),
    };
  }

  const exact = matches.filter(
    (s) => s.serviceName.trim().toLowerCase() === name.toLowerCase(),
  );
  if (exact.length === 1) return { ok: true, record: exact[0] };
  if (matches.length === 1) return { ok: true, record: matches[0] };

  return {
    ok: false,
    error: `Hay varios servicios que coinciden con "${name}". Indica el nombre exacto.`,
    candidates: matches.map((s) => s.serviceName),
  };
}

export async function resolveActiveAccount(
  userId: string,
  query: {
    activeAccountId?: string;
    accountEmail?: string;
    serviceName?: string;
  },
): Promise<
  ResolveResult<{
    id: string;
    email: string;
    serviceId: string | null;
    expirationDate: Date;
    costAmount: number | null;
    costCurrency: string | null;
    service: { id: string; serviceName: string } | null;
    screens: {
      id: string;
      profileName: string;
      subscriptions: {
        id: string;
        status: string;
        expirationDate: Date | null;
      }[];
    }[];
  }>
> {
  const select = {
    id: true,
    email: true,
    serviceId: true,
    expirationDate: true,
    costAmount: true,
    costCurrency: true,
    service: { select: { id: true, serviceName: true } },
    screens: {
      orderBy: { profileName: "asc" as const },
      select: {
        id: true,
        profileName: true,
        subscriptions: {
          where: { userId },
          select: { id: true, status: true, expirationDate: true },
        },
      },
    },
  };

  if (query.activeAccountId?.trim()) {
    const found = await prisma.activeAccount.findFirst({
      where: { id: query.activeAccountId.trim(), userId },
      select,
    });
    if (!found) {
      return { ok: false, error: "No se encontró la cuenta especificada." };
    }
    return { ok: true, record: found };
  }

  const email = query.accountEmail?.trim();
  const serviceName = query.serviceName?.trim();
  if (!email && !serviceName) {
    return {
      ok: false,
      error: "Debes indicar el ID o correo de la cuenta.",
    };
  }

  const matches = await prisma.activeAccount.findMany({
    where: {
      userId,
      ...(email && { email: contains(email) }),
      ...(serviceName && { service: { serviceName: contains(serviceName) } }),
    },
    select,
    orderBy: { expirationDate: "asc" },
    take: 10,
  });

  if (matches.length === 0) {
    return {
      ok: false,
      error: "No se encontró ninguna cuenta que coincida con esos datos.",
    };
  }

  if (email) {
    const exact = matches.filter(
      (a) => a.email.trim().toLowerCase() === email.toLowerCase(),
    );
    if (exact.length === 1) return { ok: true, record: exact[0] };
  }
  if (matches.length === 1) return { ok: true, record: matches[0] };

  return {
    ok: false,
    error: `Encontré ${matches.length} cuentas posibles. Especifica el ID exacto de la cuenta (puedes consultarla primero con listar cuentas).`,
    candidates: matches.map(
      (a) =>
        `${a.service?.serviceName ?? "Sin servicio"} (ID: ${a.id}, vence ${a.expirationDate.toISOString().slice(0, 10)})`,
    ),
  };
}

export async function resolveSubscription(
  userId: string,
  query: {
    subscriptionId?: string;
    clientName?: string;
    serviceName?: string;
    accountEmail?: string;
  },
) {
  const select = {
    id: true,
    clientId: true,
    activeAccountId: true,
    serviceId: true,
    screenId: true,
    status: true,
    expirationDate: true,
    purchaseDate: true,
    reminderSentAt: true,
    amount: true,
    client: { select: { id: true, clientName: true, phoneNumber: true } },
    service: { select: { id: true, serviceName: true, price: true } },
    activeAccount: { select: { id: true, email: true } },
    screen: { select: { id: true, profileName: true } },
  };

  if (query.subscriptionId?.trim()) {
    const found = await prisma.subscription.findFirst({
      where: { id: query.subscriptionId.trim(), userId },
      select,
    });
    if (!found) {
      return {
        ok: false as const,
        error: "No se encontró la suscripción especificada.",
      };
    }
    return { ok: true as const, record: found };
  }

  if (!query.clientName?.trim() && !query.serviceName?.trim()) {
    return {
      ok: false as const,
      error: "Indica el ID de la suscripción o el nombre del cliente.",
    };
  }

  const matches = await prisma.subscription.findMany({
    where: {
      userId,
      ...(query.clientName?.trim() && {
        client: { clientName: contains(query.clientName) },
      }),
      ...(query.serviceName?.trim() && {
        service: { serviceName: contains(query.serviceName) },
      }),
      ...(query.accountEmail?.trim() && {
        activeAccount: { email: contains(query.accountEmail) },
      }),
    },
    select,
    orderBy: { expirationDate: { sort: "asc", nulls: "last" } },
    take: 10,
  });

  if (matches.length === 0) {
    return {
      ok: false as const,
      error: "No encontré ninguna suscripción que coincida con esos datos.",
    };
  }

  if (matches.length === 1) {
    return { ok: true as const, record: matches[0] };
  }

  return {
    ok: false as const,
    error: `Encontré ${matches.length} suscripciones posibles. Indica el servicio o el ID exacto de la suscripción.`,
    candidates: matches.map((s) => {
      const derived = getDerivedStatus(s);
      return `${s.client.clientName} · ${s.service.serviceName} (${s.screen.profileName}, ${derived}, ID: ${s.id})`;
    }),
  };
}

export function isScreenOccupied(
  screen: {
    subscriptions: { id: string; status: string; expirationDate: Date | null }[];
  },
  excludeSubscriptionId?: string,
) {
  return screen.subscriptions.some(
    (sub) =>
      sub.id !== excludeSubscriptionId && getDerivedStatus(sub) !== "EXPIRED",
  );
}
