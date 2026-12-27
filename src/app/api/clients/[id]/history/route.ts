import { NextResponse } from "next/server";
import prisma from "@/shared/lib/db";
import { requireUser } from "@/shared/lib/session";

export async function GET(
  req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await params;
    const { userId, response } = await requireUser(req);
    if (response) return response;

    const client = await prisma.client.findFirst({
      where: { id, userId },
      select: {
        id: true,
        clientName: true,
        phoneNumber: true,
        createdAt: true,
      },
    });

    if (!client) {
      return NextResponse.json(
        { message: "Cliente no encontrado" },
        { status: 404 },
      );
    }

    const [subscriptions, sales] = await Promise.all([
      prisma.subscription.findMany({
        where: { userId, clientId: client.id },
        orderBy: { createdAt: "desc" },
        include: {
          service: {
            select: {
              id: true,
              serviceName: true,
              textColor: true,
              backgroundColor: true,
            },
          },
          activeAccount: {
            select: { id: true, email: true },
          },
          screen: {
            select: { id: true, profileName: true, profilePIN: true },
          },
        },
      }),
      prisma.sale.findMany({
        where: {
          userId,
          OR: [
            { subscription: { clientId: client.id } },
            {
              subscriptionId: null,
              clientName: { equals: client.clientName, mode: "insensitive" },
            },
          ],
        },
        orderBy: { soldAt: "desc" },
        select: {
          id: true,
          subscriptionId: true,
          serviceName: true,
          kind: true,
          grossBs: true,
          grossUsdt: true,
          rate: true,
          rateSource: true,
          soldAt: true,
          voidedAt: true,
        },
      }),
    ]);

    let totalBs = 0;
    let totalUsdt = 0;
    let activeSalesCount = 0;
    for (const sale of sales) {
      if (sale.voidedAt) continue;
      totalBs += sale.grossBs;
      totalUsdt += sale.grossUsdt;
      activeSalesCount += 1;
    }

    return NextResponse.json({
      client,
      subscriptions,
      sales: sales.map((sale) => ({
        ...sale,
        rate: Number(sale.rate),
      })),
      totals: {
        totalBs,
        totalUsdt,
        activeSalesCount,
      },
    });
  } catch (error) {
    console.error("GET /api/clients/[id]/history error:", error);
    return NextResponse.json(
      { message: "No se pudo cargar el historial del cliente" },
      { status: 500 },
    );
  }
}
