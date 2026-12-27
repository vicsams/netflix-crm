import { addDays } from "date-fns";
import prisma from "@/shared/lib/db";
import { buildCost } from "@/features/sales/server/costs";
import { formatDate } from "@/shared/lib/date";
import {
  formatBsCents,
  formatUsdtCents,
  resolveActiveAccount,
  resolveService,
} from "@/features/assistant/server/resolvers";
import {
  parseIsoDay,
  resolveExchangeRate,
} from "@/features/assistant/server/subscriptions-agent";

export type RecordCostInput = {
  monto: number;
  moneda: "BS" | "USDT";
  concepto?: string;
  servicioNombre?: string;
  cuentaId?: string;
  correoCuenta?: string;
  tasaUsdt?: number;
};

export async function planRecordCost(userId: string, input: RecordCostInput) {
  if (!(input.monto > 0)) {
    return { ok: false as const, error: "El monto debe ser mayor que 0." };
  }

  let activeAccountId: string | null = null;
  let accountEmail: string | null = null;
  let serviceName: string | null = input.servicioNombre?.trim() || null;

  if (input.cuentaId || input.correoCuenta) {
    const accRes = await resolveActiveAccount(userId, {
      activeAccountId: input.cuentaId,
      accountEmail: input.correoCuenta,
    });
    if (!accRes.ok) {
      return {
        ok: false as const,
        error: accRes.error,
        candidates: accRes.candidates,
      };
    }
    activeAccountId = accRes.record.id;
    accountEmail = accRes.record.email;
    if (!serviceName && accRes.record.service?.serviceName) {
      serviceName = accRes.record.service.serviceName;
    }
  } else if (serviceName) {
    const srvRes = await resolveService(userId, { serviceName });
    if (srvRes.ok) {
      serviceName = srvRes.record.serviceName;
    }
  }

  const rateRes = await resolveExchangeRate(input.tasaUsdt);
  if (!rateRes.ok) {
    return { ok: false as const, error: rateRes.error };
  }

  const costPayload = buildCost(
    {
      amount: input.monto,
      currency: input.moneda,
      rate: rateRes.rate,
      rateSource: rateRes.rateSource,
    },
    {
      userId,
      activeAccountId,
      serviceName,
      accountEmail,
      note: input.concepto?.trim() || "Gasto operativo",
    },
  );

  const previewLines = [
    `Concepto: ${costPayload.note ?? "Costo"}`,
    ...(serviceName ? [`Servicio: ${serviceName}`] : []),
    ...(accountEmail ? [`Cuenta: ${accountEmail}`] : []),
    `Monto: ${formatBsCents(costPayload.amountBs)} (${formatUsdtCents(costPayload.amountUsdt)} a tasa ${rateRes.rate.toFixed(2)} ${rateRes.rateSource === "BINANCE" ? "Binance" : "manual"})`,
  ];

  return {
    ok: true as const,
    costPayload,
    previewText: previewLines.join("\n"),
  };
}

export type RenewAccountInput = {
  cuentaId?: string;
  correoCuenta?: string;
  servicioNombre?: string;
  dias?: number;
  meses?: number;
  fechaVencimiento?: string;
  registrarCosto?: boolean;
  montoCosto?: number;
  monedaCosto?: "BS" | "USDT";
  tasaUsdt?: number;
};

export async function planRenewAccount(
  userId: string,
  input: RenewAccountInput,
) {
  const resolved = await resolveActiveAccount(userId, {
    activeAccountId: input.cuentaId,
    accountEmail: input.correoCuenta,
    serviceName: input.servicioNombre,
  });
  if (!resolved.ok) {
    return {
      ok: false as const,
      error: resolved.error,
      candidates: resolved.candidates,
    };
  }

  const account = resolved.record;
  const now = new Date();
  const baseDate = account.expirationDate > now ? account.expirationDate : now;

  let nextExpiration: Date;
  if (input.fechaVencimiento) {
    const parsed = parseIsoDay(input.fechaVencimiento);
    if (!parsed) {
      return {
        ok: false as const,
        error: "fechaVencimiento debe tener el formato AAAA-MM-DD.",
      };
    }
    nextExpiration = parsed;
  } else {
    const days = input.dias ?? (input.meses ? input.meses * 30 : 30);
    const target = addDays(baseDate, days);
    nextExpiration = new Date(
      Date.UTC(target.getFullYear(), target.getMonth(), target.getDate(), 12, 0, 0),
    );
  }

  const wantsCost =
    input.registrarCosto === true ||
    (typeof input.montoCosto === "number" && input.montoCosto > 0);

  let costPayload: ReturnType<typeof buildCost> | null = null;
  let updatedCostAmount: number | undefined;
  let updatedCostCurrency: "BS" | "USDT" | undefined;

  if (wantsCost) {
    const amountMajor =
      typeof input.montoCosto === "number" && input.montoCosto > 0
        ? input.montoCosto
        : account.costAmount && account.costAmount > 0
          ? account.costAmount / 100
          : null;

    const currency: "BS" | "USDT" =
      input.monedaCosto ??
      (account.costCurrency === "BS" ? "BS" : "USDT");

    if (!amountMajor) {
      return {
        ok: false as const,
        error:
          "Indica el monto del costo (montoCosto y monedaCosto) porque esta cuenta no tiene un costo referencial guardado.",
      };
    }

    const rateRes = await resolveExchangeRate(input.tasaUsdt);
    if (!rateRes.ok) {
      return { ok: false as const, error: rateRes.error };
    }

    costPayload = buildCost(
      {
        amount: amountMajor,
        currency,
        rate: rateRes.rate,
        rateSource: rateRes.rateSource,
      },
      {
        userId,
        activeAccountId: account.id,
        serviceName: account.service?.serviceName ?? null,
        accountEmail: account.email,
        note: "Renovación de cuenta",
      },
    );
    updatedCostAmount = Math.round(amountMajor * 100);
    updatedCostCurrency = currency;
  }

  const previewLines = [
    `Cuenta: ${account.email} (${account.service?.serviceName ?? "Sin servicio"})`,
    `Vencimiento: ${formatDate(account.expirationDate.toISOString())} → ${formatDate(nextExpiration.toISOString())}`,
    costPayload
      ? `Costo a registrar: ${formatBsCents(costPayload.amountBs)} (${formatUsdtCents(costPayload.amountUsdt)})`
      : "Solo actualizar fecha (sin registrar costo)",
  ];

  return {
    ok: true as const,
    account,
    nextExpiration,
    costPayload,
    updatedCostAmount,
    updatedCostCurrency,
    previewText: previewLines.join("\n"),
  };
}

export async function executeRenewAccount(
  plan: Extract<Awaited<ReturnType<typeof planRenewAccount>>, { ok: true }>,
) {
  return prisma.$transaction(async (tx) => {
    const updated = await tx.activeAccount.update({
      where: { id: plan.account.id },
      data: {
        expirationDate: plan.nextExpiration,
        ...(plan.updatedCostAmount !== undefined && {
          costAmount: plan.updatedCostAmount,
          costCurrency: plan.updatedCostCurrency,
        }),
      },
      select: { id: true, email: true, expirationDate: true },
    });

    if (plan.costPayload) {
      await tx.cost.create({ data: plan.costPayload });
    }

    return updated;
  });
}

export function generateRandomPin(): number {
  return Math.floor(1000 + Math.random() * 9000);
}
