import prisma from "@/shared/lib/db";
import { NextResponse } from "next/server";
import { requireUser } from "@/shared/lib/session";
import { decryptSecret, encryptSecret } from "@/shared/lib/crypto";
import { isUniqueViolation } from "@/shared/lib/db-errors";

class InsufficientFundsError extends Error {
  constructor(currency: "BS" | "USDT") {
    super(
      currency === "BS"
        ? "No tienes suficientes fondos en Bs"
        : "No tienes suficientes fondos en USDT",
    );
  }
}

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
      deductFromBank,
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

    if (costAmount !== undefined && costAmount !== null && costAmount !== "") {
      if (
        typeof costAmount !== "number" ||
        !Number.isFinite(costAmount) ||
        costAmount <= 0
      ) {
        return NextResponse.json(
          { message: "El costo debe ser mayor que 0" },
          { status: 400 },
        );
      }
      if (costCurrency !== "BS" && costCurrency !== "USDT") {
        return NextResponse.json(
          { message: "Selecciona una moneda válida (Bs o USDT)" },
          { status: 400 },
        );
      }
      costInCents = Math.round(costAmount * 100);
      if (costInCents <= 0) {
        return NextResponse.json(
          { message: "El costo debe ser mayor que 0" },
          { status: 400 },
        );
      }
      resolvedCurrency = costCurrency;
    }

    const shouldDeduct =
      Boolean(deductFromBank) && costInCents !== null && resolvedCurrency !== null;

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

      if (shouldDeduct && costInCents !== null && resolvedCurrency !== null) {
        const updated = await tx.bankEarnings.updateMany({
          where:
            resolvedCurrency === "BS"
              ? { userId, total: { gte: costInCents } }
              : { userId, totalUsdt: { gte: costInCents } },
          data:
            resolvedCurrency === "BS"
              ? { total: { decrement: costInCents } }
              : { totalUsdt: { decrement: costInCents } },
        });

        if (updated.count === 0) {
          throw new InsufficientFundsError(resolvedCurrency);
        }

        await tx.bankWithdrawal.create({
          data: {
            currency: resolvedCurrency,
            amount: costInCents,
            reason: `Compra de cuenta: ${serviceExists.serviceName} (${email})`,
            userId,
          },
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
    if (error instanceof InsufficientFundsError) {
      return NextResponse.json({ message: error.message }, { status: 400 });
    }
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
          select: { id: true, profileName: true, profilePIN: true },
        },
      },
    });
    return NextResponse.json(
      accounts.map((account) => ({
        ...account,
        password: decryptSecret(account.password),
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
