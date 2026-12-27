import { NextRequest, NextResponse } from "next/server";
import prisma from "@/shared/lib/db";
import { requireUser } from "@/shared/lib/session";
import { createScreenSchema } from "@/features/streaming-services/schemas";
import { getDerivedStatus } from "@/features/subscriptions/lib/status";

export async function POST(req: NextRequest) {
  try {
    const { userId, response } = await requireUser(req);
    if (response) return response;

    const body = await req.json();
    const parsed = createScreenSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { message: parsed.error.issues[0]?.message ?? "Datos inválidos" },
        { status: 400 },
      );
    }
    const data = parsed.data;

    const activeAccount = await prisma.activeAccount.findFirst({
      where: { id: data.activeAccountId, userId },
      include: { screens: true },
    });

    if (!activeAccount) {
      return NextResponse.json(
        { message: "Cuenta no encontrada" },
        { status: 404 },
      );
    }

    if (activeAccount.screens.length >= 5) {
      return NextResponse.json(
        { message: "Esta cuenta ya tiene el máximo de 5 pantallas" },
        { status: 400 },
      );
    }

    const screen = await prisma.screen.create({
      data: {
        profileName: data.profileName,
        profilePIN: data.profilePIN,
        activeAccountId: data.activeAccountId,
      },
    });

    return NextResponse.json(screen, { status: 201 });
  } catch (error) {
    console.error("Error creating screen:", error);
    return NextResponse.json(
      { message: "No se pudo crear la pantalla" },
      { status: 500 },
    );
  }
}

export async function GET(req: NextRequest) {
  try {
    const { userId, response } = await requireUser(req);
    if (response) return response;

    const { searchParams } = new URL(req.url);
    const activeAccountId = searchParams.get("activeAccountId");

    const where = {
      activeAccount: { userId },
      ...(activeAccountId ? { activeAccountId } : {}),
    };

    const screens = await prisma.screen.findMany({
      where,
      include: {
        activeAccount: {
          select: { email: true },
        },
        subscriptions: {
          where: { userId, status: { not: "EXPIRED" } },
          select: {
            id: true,
            clientId: true,
            status: true,
            expirationDate: true,
            purchaseDate: true,
            client: { select: { clientName: true } },
          },
        },
      },
      orderBy: { profileName: "asc" },
    });

    const mapped = screens.map(({ subscriptions, ...screen }) => ({
      ...screen,
      occupants: subscriptions
        .filter(
          (sub) =>
            getDerivedStatus({
              status: sub.status,
              expirationDate: sub.expirationDate?.toISOString() ?? null,
            }) !== "EXPIRED",
        )
        .map((sub) => ({
          subscriptionId: sub.id,
          clientId: sub.clientId,
          clientName: sub.client.clientName,
          expirationDate: sub.expirationDate?.toISOString() ?? null,
          status: sub.status,
        })),
    }));

    return NextResponse.json(mapped);
  } catch {
    return NextResponse.json(
      { message: "No se pudieron cargar las pantallas" },
      { status: 500 },
    );
  }
}
