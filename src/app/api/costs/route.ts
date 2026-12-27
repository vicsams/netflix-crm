import { NextResponse } from "next/server";
import * as z from "zod";
import prisma from "@/shared/lib/db";
import { requireUser } from "@/shared/lib/session";
import { currentMonth, isMonth, monthRange } from "@/features/sales/lib/month";
import { buildCost, costInputSchema } from "@/features/sales/server/costs";

const createCostRequestSchema = costInputSchema.extend({
  activeAccountId: z.string().optional().nullable(),
  serviceId: z.string().optional().nullable(),
  note: z.string().max(160).optional().nullable(),
});

// The user's costs for one month (?month=YYYY-MM, default: this month), in
// Venezuela time, with the month's totals. Voided costs are listed but not
// counted
export async function GET(req: Request) {
  try {
    const { userId, response } = await requireUser(req);
    if (response) return response;

    const param = new URL(req.url).searchParams.get("month");
    const month = param ?? currentMonth();
    if (!isMonth(month)) {
      return NextResponse.json(
        { message: "Mes inválido (usa AAAA-MM)" },
        { status: 400 },
      );
    }

    const { from, to } = monthRange(month);
    const costs = await prisma.cost.findMany({
      where: { userId, incurredAt: { gte: from, lt: to } },
      orderBy: { incurredAt: "desc" },
    });

    const totals = {
      count: 0,
      amountBs: 0,
      amountUsdt: 0,
    };
    for (const cost of costs) {
      if (cost.voidedAt) continue;
      totals.count += 1;
      totals.amountBs += cost.amountBs;
      totals.amountUsdt += cost.amountUsdt;
    }

    return NextResponse.json({
      month,
      totals,
      rows: costs.map((cost) => ({
        ...cost,
        rate: Number(cost.rate),
        incurredAt: cost.incurredAt.toISOString(),
        voidedAt: cost.voidedAt?.toISOString() ?? null,
      })),
    });
  } catch (error) {
    console.error("Error fetching costs:", error);
    return NextResponse.json(
      { message: "Error interno del servidor. Intenta de nuevo." },
      { status: 500 },
    );
  }
}

export async function POST(req: Request) {
  try {
    const { userId, response } = await requireUser(req);
    if (response) return response;

    const parsed = createCostRequestSchema.safeParse(
      await req.json().catch(() => null),
    );
    if (!parsed.success) {
      return NextResponse.json({ message: "Datos inválidos" }, { status: 400 });
    }

    const { activeAccountId, serviceId, note, ...costInput } = parsed.data;

    let resolvedAccountId: string | null = null;
    let accountEmail: string | null = null;
    let serviceName: string | null = null;

    if (activeAccountId) {
      const account = await prisma.activeAccount.findFirst({
        where: { id: activeAccountId, userId },
        select: {
          id: true,
          email: true,
          service: { select: { serviceName: true } },
        },
      });
      if (!account) {
        return NextResponse.json(
          { message: "Cuenta no encontrada" },
          { status: 404 },
        );
      }
      resolvedAccountId = account.id;
      accountEmail = account.email;
      serviceName = account.service?.serviceName ?? null;
    }

    if (serviceId && !serviceName) {
      const service = await prisma.service.findFirst({
        where: { id: serviceId, createdById: userId },
        select: { serviceName: true },
      });
      if (!service) {
        return NextResponse.json(
          { message: "Servicio no encontrado" },
          { status: 404 },
        );
      }
      serviceName = service.serviceName;
    }

    const created = await prisma.cost.create({
      data: buildCost(costInput, {
        userId,
        activeAccountId: resolvedAccountId,
        serviceName,
        accountEmail,
        note: note?.trim() || (resolvedAccountId ? "Costo de cuenta" : "Costo"),
      }),
    });

    return NextResponse.json(
      {
        ...created,
        rate: Number(created.rate),
        incurredAt: created.incurredAt.toISOString(),
        voidedAt: null,
      },
      { status: 201 },
    );
  } catch (error) {
    console.error("Error creating cost:", error);
    return NextResponse.json(
      { message: "Error interno del servidor. Intenta de nuevo." },
      { status: 500 },
    );
  }
}
