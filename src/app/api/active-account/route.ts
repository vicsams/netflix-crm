import prisma from "@/shared/lib/db";
import { NextResponse } from "next/server";
import { requireUser } from "@/shared/lib/session";
import { decryptSecret, encryptSecret } from "@/shared/lib/crypto";
import { isUniqueViolation } from "@/shared/lib/db-errors";
import { buildCost, costInputSchema } from "@/features/sales/server/costs";
import { getDerivedStatus } from "@/features/subscriptions/lib/status";

export async function POST(req: Request) {
  try {
    const { userId, response } = await requireUser(req);
    if (response) return response;

    const body = await req.json();
    const {
      email,
      password,
      expirationDate,
      serviceId,
      costAmount,
      costCurrency,
      rate,
      rateSource,
    } = body ?? {};

    if (!email || typeof email !== "string") {
      return NextResponse.json(
        { message: "El correo es obligatorio" },
        { status: 400 },
      );
    }

    if (!password || typeof password !== "string") {
      return NextResponse.json(
        { message: "La contraseña es obligatoria" },
        { status: 400 },
      );
    }

    if (!expirationDate || typeof expirationDate !== "string") {
      return NextResponse.json(
        { message: "La fecha de expiración es obligatoria" },
        { status: 400 },
      );
    }

    if (!serviceId || typeof serviceId !== "string") {
      return NextResponse.json(
        { message: "Selecciona un servicio" },
        { status: 400 },
      );
    }

    const exp = new Date(expirationDate);
    if (isNaN(exp.getTime())) {
      return NextResponse.json(
        { message: "Fecha de expiración inválida" },
        { status: 400 },
      );
    }

    const serviceExists = await prisma.service.findFirst({
      where: { id: serviceId, createdById: userId },
      select: { id: true, serviceName: true },
    });

    if (!serviceExists) {
      return NextResponse.json(
        { message: "Servicio no encontrado" },
        { status: 404 },
      );
    }

    let costInCents: number | null = null;
    let resolvedCurrency: "BS" | "USDT" | null = null;
    let parsedCost: ReturnType<typeof costInputSchema.parse> | null = null;

    if (costAmount !== undefined && costAmount !== null && costAmount !== "") {
      const check = costInputSchema.safeParse({
        amount: costAmount,
        currency: costCurrency,
        rate,
        rateSource,
      });
      if (!check.success) {
        return NextResponse.json(
          { message: "Datos del costo o tasa inválidos" },
          { status: 400 },
        );
      }
      parsedCost = check.data;
      costInCents = Math.round(parsedCost.amount * 100);
      resolvedCurrency = parsedCost.currency;
    }

    const created = await prisma.$transaction(async (tx) => {
      const account = await tx.activeAccount.create({
        data: {
          email,
          password: encryptSecret(password),
          serviceId,
          expirationDate: exp,
          costAmount: costInCents,
          costCurrency: resolvedCurrency,
          userId,
        },
      });

      if (parsedCost) {
        await tx.cost.create({
          data: buildCost(parsedCost, {
            userId,
            activeAccountId: account.id,
            serviceName: serviceExists.serviceName,
            accountEmail: account.email,
            note: "Compra de cuenta",
          }),
        });
      }

      return account;
    });

    return NextResponse.json(
      {
        id: created.id,
        email: created.email,
        serviceId: created.serviceId,
        expirationDate: created.expirationDate,
        costAmount: created.costAmount,
        costCurrency: created.costCurrency,
      },
      { status: 201 },
    );
  } catch (error) {
    if (isUniqueViolation(error)) {
      return NextResponse.json(
        { message: "Ya existe una cuenta con ese correo" },
        { status: 409 },
      );
    }
    console.error("Error creating active account:", error);
    return NextResponse.json(
      { message: "Error interno del servidor. Intenta de nuevo." },
      { status: 500 },
    );
  }
}

export async function GET(req: Request) {
  try {
    const { userId, response } = await requireUser(req);
    if (response) return response;

    const accounts = await prisma.activeAccount.findMany({
      where: { userId },
      select: {
        id: true,
        email: true,
        password: true,
        serviceId: true,
        service: {
          select: {
            id: true,
            serviceName: true,
            textColor: true,
            backgroundColor: true,
          },
        },
        expirationDate: true,
        costAmount: true,
        costCurrency: true,
        screens: {
          orderBy: { profileName: "asc" },
          select: {
            id: true,
            profileName: true,
            profilePIN: true,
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
        },
      },
    });
    return NextResponse.json(
      accounts.map((account) => ({
        ...account,
        password: decryptSecret(account.password),
        screens: account.screens.map((screen) => ({
          id: screen.id,
          profileName: screen.profileName,
          profilePIN: screen.profilePIN,
          occupants: screen.subscriptions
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
        })),
      })),
      { status: 200 },
    );
  } catch (error) {
    console.error("GET Active Accounts error:", error);
    return NextResponse.json(
      { message: "Error interno del servidor. Intenta de nuevo." },
      { status: 500 },
    );
  }
}
