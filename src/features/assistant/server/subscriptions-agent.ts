import {
  addDays,
  differenceInCalendarDays,
  isValid,
  parse,
  startOfDay,
} from "date-fns";
import prisma from "@/shared/lib/db";
import { fetchP2PPrice } from "@/shared/lib/binance";
import { buildSale, toUsdtCents } from "@/features/sales/server/sales";
import { formatDate } from "@/shared/lib/date";
import {
  formatBsCents,
  formatUsdtCents,
  isScreenOccupied,
  resolveActiveAccount,
  resolveClient,
  resolveService,
  resolveSubscription,
} from "@/features/assistant/server/resolvers";

export async function resolveExchangeRate(tasaManual?: number): Promise<
  | { ok: true; rate: number; rateSource: "BINANCE" | "CUSTOM" }
  | { ok: false; error: string }
> {
  if (typeof tasaManual === "number" && tasaManual > 0) {
    return { ok: true, rate: tasaManual, rateSource: "CUSTOM" };
  }

  try {
    const binanceRate = await fetchP2PPrice();
    if (binanceRate && binanceRate > 0) {
      return { ok: true, rate: binanceRate, rateSource: "BINANCE" };
    }
  } catch (error) {
    console.error("Assistant Binance rate lookup failed:", error);
  }

  return {
    ok: false,
    error:
      "No pude obtener la tasa actual de Binance. Indica una tasa manual en Bs/USDT (por ejemplo: 'a tasa 1200') para calcular el monto.",
  };
}

export function parseIsoDay(value: string): Date | null {
  const parsed = parse(value.trim(), "yyyy-MM-dd", new Date());
  if (!isValid(parsed)) return null;
  // Store at 12:00 UTC so timezone shifts never move the calendar day
  return new Date(
    Date.UTC(parsed.getFullYear(), parsed.getMonth(), parsed.getDate(), 12, 0, 0),
  );
}

export type CreateSubscriptionInput = {
  clienteId?: string;
  clienteNombre?: string;
  telefonoNuevoCliente?: string;
  servicioId?: string;
  servicioNombre?: string;
  cuentaId?: string;
  correoCuenta?: string;
  pantallaId?: string;
  nombrePerfil?: string;
  dias?: number;
  fechaVencimiento?: string;
  tasaUsdt?: number;
  montoBsManual?: number;
  registrarVenta?: boolean;
};

export async function planCreateSubscription(
  userId: string,
  input: CreateSubscriptionInput,
) {
  // 1. Resolve or prepare new client
  let existingClient: { id: string; clientName: string; phoneNumber: string } | null =
    null;
  let newClient: { clientName: string; phoneNumber: string } | null = null;

  if (input.telefonoNuevoCliente?.trim()) {
    const existingByPhone = await resolveClient(userId, {
      phoneNumber: input.telefonoNuevoCliente.trim(),
    });
    if (existingByPhone.ok) {
      existingClient = existingByPhone.record;
    } else if (input.clienteNombre?.trim()) {
      newClient = {
        clientName: input.clienteNombre.trim(),
        phoneNumber: input.telefonoNuevoCliente.trim(),
      };
    } else {
      return {
        ok: false as const,
        error: "Debes indicar el nombre del nuevo cliente.",
      };
    }
  } else {
    const resolvedClient = await resolveClient(userId, {
      clientId: input.clienteId,
      clientName: input.clienteNombre,
    });
    if (!resolvedClient.ok) {
      return {
        ok: false as const,
        error: resolvedClient.error,
        candidates: resolvedClient.candidates,
      };
    }
    existingClient = resolvedClient.record;
  }

  // 2. Resolve service
  const resolvedService = await resolveService(userId, {
    serviceId: input.servicioId,
    serviceName: input.servicioNombre,
  });
  if (!resolvedService.ok) {
    return {
      ok: false as const,
      error: resolvedService.error,
      candidates: resolvedService.candidates,
    };
  }
  const service = resolvedService.record;

  // 3. Resolve account & screen (explicit or automatic free slot)
  let accountId: string;
  let accountEmail: string;
  let screenId: string;
  let profileName: string;
  let screenWasOccupied = false;

  if (input.cuentaId || input.correoCuenta) {
    const resolvedAccount = await resolveActiveAccount(userId, {
      activeAccountId: input.cuentaId,
      accountEmail: input.correoCuenta,
    });
    if (!resolvedAccount.ok) {
      return {
        ok: false as const,
        error: resolvedAccount.error,
        candidates: resolvedAccount.candidates,
      };
    }
    const account = resolvedAccount.record;
    if (account.serviceId && account.serviceId !== service.id) {
      return {
        ok: false as const,
        error: `La cuenta seleccionada no pertenece a ${service.serviceName}.`,
      };
    }
    if (account.screens.length === 0) {
      return {
        ok: false as const,
        error: "La cuenta seleccionada no tiene pantallas creadas.",
      };
    }

    const chosenScreen = input.pantallaId
      ? account.screens.find((s) => s.id === input.pantallaId)
      : input.nombrePerfil
        ? account.screens.find(
            (s) =>
              s.profileName.toLowerCase() ===
              input.nombrePerfil!.trim().toLowerCase(),
          )
        : account.screens.find((s) => !isScreenOccupied(s));

    if (!chosenScreen && !input.pantallaId && !input.nombrePerfil) {
      return {
        ok: false as const,
        error: "La cuenta indicada no tiene pantallas libres.",
      };
    }
    if (!chosenScreen) {
      return {
        ok: false as const,
        error: "No encontré el perfil indicado dentro de esa cuenta.",
      };
    }

    accountId = account.id;
    accountEmail = account.email;
    screenId = chosenScreen.id;
    profileName = chosenScreen.profileName;
    screenWasOccupied = isScreenOccupied(chosenScreen);
  } else {
    // Auto-select an active account of this service with a free screen,
    // prioritizing the furthest master expiration date
    const candidateAccounts = await prisma.activeAccount.findMany({
      where: { userId, serviceId: service.id },
      orderBy: { expirationDate: "desc" },
      select: {
        id: true,
        email: true,
        expirationDate: true,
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

    let picked: {
      accountId: string;
      accountEmail: string;
      screenId: string;
      profileName: string;
    } | null = null;

    for (const acc of candidateAccounts) {
      const freeScreen = acc.screens.find((s) => !isScreenOccupied(s));
      if (freeScreen) {
        picked = {
          accountId: acc.id,
          accountEmail: acc.email,
          screenId: freeScreen.id,
          profileName: freeScreen.profileName,
        };
        break;
      }
    }

    if (!picked) {
      return {
        ok: false as const,
        error: `No hay cuentas de ${service.serviceName} con pantallas libres en este momento.`,
      };
    }

    accountId = picked.accountId;
    accountEmail = picked.accountEmail;
    screenId = picked.screenId;
    profileName = picked.profileName;
  }

  // 4. Expiration date & pricing
  const now = new Date();
  let expirationDate: Date;
  if (input.fechaVencimiento) {
    const parsed = parseIsoDay(input.fechaVencimiento);
    if (!parsed) {
      return {
        ok: false as const,
        error: "fechaVencimiento debe tener el formato AAAA-MM-DD.",
      };
    }
    expirationDate = parsed;
  } else {
    const days = input.dias ?? 30;
    const target = addDays(now, days);
    expirationDate = new Date(
      Date.UTC(target.getFullYear(), target.getMonth(), target.getDate(), 12, 0, 0),
    );
  }

  const effectiveDays = Math.max(
    1,
    differenceInCalendarDays(expirationDate, startOfDay(now)),
  );
  const shouldRecordSale = input.registrarVenta !== false;

  let saleData: {
    grossBs: number;
    grossUsdt: number;
    rate: number;
    rateSource: "BINANCE" | "CUSTOM";
  } | null = null;

  if (shouldRecordSale) {
    const rateRes = await resolveExchangeRate(input.tasaUsdt);
    if (!rateRes.ok) {
      return { ok: false as const, error: rateRes.error };
    }

    const grossBs =
      typeof input.montoBsManual === "number" && input.montoBsManual >= 0
        ? Math.round(input.montoBsManual * 100)
        : Math.round(((service.price / 30) * effectiveDays / 100) * rateRes.rate * 100);

    saleData = {
      grossBs,
      grossUsdt: toUsdtCents(grossBs, rateRes.rate),
      rate: rateRes.rate,
      rateSource: rateRes.rateSource,
    };
  }

  const clientDisplayName =
    existingClient?.clientName ?? newClient!.clientName;

  const previewLines = [
    `Cliente: ${clientDisplayName}${newClient ? " (nuevo cliente)" : ""}`,
    `Servicio: ${service.serviceName}`,
    `Cuenta asignada: ${accountEmail} · Perfil: ${profileName}${screenWasOccupied ? " (aviso: perfil ya ocupado)" : ""}`,
    `Vencimiento: ${formatDate(expirationDate.toISOString())} (${effectiveDays} días)`,
    saleData
      ? `Cobro y venta: ${formatBsCents(saleData.grossBs)} (${formatUsdtCents(saleData.grossUsdt)} a tasa ${saleData.rate.toFixed(2)} ${saleData.rateSource === "BINANCE" ? "Binance" : "manual"})`
      : "Sin registro de venta (0 Bs)",
  ];

  return {
    ok: true as const,
    existingClient,
    newClient,
    clientDisplayName,
    service,
    accountId,
    accountEmail,
    screenId,
    profileName,
    expirationDate,
    saleData,
    previewText: previewLines.join("\n"),
  };
}

export type RenewSubscriptionInput = {
  suscripcionId?: string;
  clienteNombre?: string;
  servicioNombre?: string;
  dias?: number;
  meses?: number;
  fechaVencimiento?: string;
  tasaUsdt?: number;
  montoBsManual?: number;
};

export async function planRenewSubscription(
  userId: string,
  input: RenewSubscriptionInput,
) {
  const resolved = await resolveSubscription(userId, {
    subscriptionId: input.suscripcionId,
    clientName: input.clienteNombre,
    serviceName: input.servicioNombre,
  });
  if (!resolved.ok) {
    return {
      ok: false as const,
      error: resolved.error,
      candidates: resolved.candidates,
    };
  }

  const sub = resolved.record;
  const now = new Date();
  const baseDate =
    sub.expirationDate && sub.expirationDate > now ? sub.expirationDate : now;

  let nextExpiration: Date;
  let billingDays: number;

  if (input.fechaVencimiento) {
    const parsed = parseIsoDay(input.fechaVencimiento);
    if (!parsed) {
      return {
        ok: false as const,
        error: "fechaVencimiento debe tener el formato AAAA-MM-DD.",
      };
    }
    nextExpiration = parsed;
    billingDays = Math.max(
      1,
      differenceInCalendarDays(nextExpiration, startOfDay(baseDate)),
    );
  } else {
    billingDays = input.dias ?? (input.meses ? input.meses * 30 : 30);
    const target = addDays(baseDate, billingDays);
    nextExpiration = new Date(
      Date.UTC(target.getFullYear(), target.getMonth(), target.getDate(), 12, 0, 0),
    );
  }

  const rateRes = await resolveExchangeRate(input.tasaUsdt);
  if (!rateRes.ok) {
    return { ok: false as const, error: rateRes.error };
  }

  const grossBs =
    typeof input.montoBsManual === "number" && input.montoBsManual >= 0
      ? Math.round(input.montoBsManual * 100)
      : Math.round(((sub.service.price / 30) * billingDays / 100) * rateRes.rate * 100);

  const grossUsdt = toUsdtCents(grossBs, rateRes.rate);
  const currentExpLabel = sub.expirationDate
    ? formatDate(sub.expirationDate.toISOString())
    : "Sin fecha";
  const nextExpLabel = formatDate(nextExpiration.toISOString());

  const previewLines = [
    `Cliente: ${sub.client.clientName} · ${sub.service.serviceName}`,
    `Cuenta: ${sub.activeAccount.email} · Perfil: ${sub.screen.profileName}`,
    `Vencimiento: ${currentExpLabel} → ${nextExpLabel} (+${billingDays} días)`,
    `Renovación y venta: ${formatBsCents(grossBs)} (${formatUsdtCents(grossUsdt)} a tasa ${rateRes.rate.toFixed(2)} ${rateRes.rateSource === "BINANCE" ? "Binance" : "manual"})`,
  ];

  return {
    ok: true as const,
    subscription: sub,
    nextExpiration,
    billingDays,
    saleData: {
      grossBs,
      grossUsdt,
      rate: rateRes.rate,
      rateSource: rateRes.rateSource,
    },
    previewText: previewLines.join("\n"),
  };
}

export async function executeCreateSubscription(
  userId: string,
  plan: Extract<Awaited<ReturnType<typeof planCreateSubscription>>, { ok: true }>,
) {
  return prisma.$transaction(async (tx) => {
    let clientId = plan.existingClient?.id;
    let clientName = plan.clientDisplayName;

    if (!clientId && plan.newClient) {
      const upserted = await tx.client.upsert({
        where: {
          userId_phoneNumber: {
            userId,
            phoneNumber: plan.newClient.phoneNumber,
          },
        },
        update: { clientName: plan.newClient.clientName },
        create: {
          userId,
          clientName: plan.newClient.clientName,
          phoneNumber: plan.newClient.phoneNumber,
        },
        select: { id: true, clientName: true },
      });
      clientId = upserted.id;
      clientName = upserted.clientName;
    }

    const subscription = await tx.subscription.create({
      data: {
        userId,
        clientId: clientId!,
        activeAccountId: plan.accountId,
        serviceId: plan.service.id,
        screenId: plan.screenId,
        expirationDate: plan.expirationDate,
        amount: plan.saleData?.grossBs ?? null,
        status: "ACTIVE",
      },
      select: { id: true },
    });

    if (plan.saleData && plan.saleData.grossBs > 0) {
      await tx.sale.create({
        data: buildSale(
          {
            grossBs: plan.saleData.grossBs,
            rate: plan.saleData.rate,
            rateSource: plan.saleData.rateSource,
          },
          {
            userId,
            subscriptionId: subscription.id,
            clientName,
            serviceName: plan.service.serviceName,
            kind: "NEW",
          },
        ),
      });
    }

    return subscription;
  });
}

export async function executeRenewSubscription(
  userId: string,
  plan: Extract<Awaited<ReturnType<typeof planRenewSubscription>>, { ok: true }>,
) {
  return prisma.$transaction(async (tx) => {
    const updated = await tx.subscription.update({
      where: { id: plan.subscription.id },
      data: {
        expirationDate: plan.nextExpiration,
        purchaseDate: new Date(),
        status: "ACTIVE",
        reminderSentAt: null,
        amount: plan.saleData.grossBs,
      },
      select: { id: true },
    });

    if (plan.saleData.grossBs > 0) {
      await tx.sale.create({
        data: buildSale(
          {
            grossBs: plan.saleData.grossBs,
            rate: plan.saleData.rate,
            rateSource: plan.saleData.rateSource,
          },
          {
            userId,
            subscriptionId: plan.subscription.id,
            clientName: plan.subscription.client.clientName,
            serviceName: plan.subscription.service.serviceName,
            kind: "RENEWAL",
          },
        ),
      });
    }

    return updated;
  });
}
