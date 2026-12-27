import prisma from "@/shared/lib/db";
import { NextResponse } from "next/server";
import { requireUser } from "@/shared/lib/session";
import { decryptSecret, encryptSecret } from "@/shared/lib/crypto";
import { createActiveAccountSchema } from "@/features/streaming-services/schemas";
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

export async function PATCH(
  req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await params;
    const { userId, response } = await requireUser(req);
    if (response) return response;

    const body = await req.json();

    // Allow partial updates
    const parsed = createActiveAccountSchema.partial().safeParse(body);

    if (!parsed.success) {
      return NextResponse.json({ message: "Datos inválidos" }, { status: 400 });
    }

    const owned = await prisma.activeAccount.findFirst({
      where: { id, userId },
      select: {
        id: true,
        email: true,
        service: { select: { serviceName: true } },
      },
    });

    if (!owned) {
      return NextResponse.json(
        { message: "Cuenta no encontrada" },
        { status: 404 },
      );
    }

    let nextServiceName = owned.service?.serviceName ?? "Sin servicio";
    if (parsed.data.serviceId) {
      const serviceExists = await prisma.service.findFirst({
        where: { id: parsed.data.serviceId, createdById: userId },
        select: { id: true, serviceName: true },
      });

      if (!serviceExists) {
        return NextResponse.json(
          { message: "Servicio no encontrado" },
          { status: 404 },
        );
      }
      nextServiceName = serviceExists.serviceName;
    }

    const {
      costAmount,
      costCurrency,
      deductFromBank,
      expirationDate,
      password,
      ...restData
    } = parsed.data;

    let costUpdate: {
      costAmount?: number | null;
      costCurrency?: "BS" | "USDT" | null;
    } = {};
    let deductCents: number | null = null;
    let deductCurrency: "BS" | "USDT" | null = null;

    if (costAmount === null) {
      costUpdate = { costAmount: null, costCurrency: null };
    } else if (costAmount !== undefined) {
      if (costCurrency !== "BS" && costCurrency !== "USDT") {
        return NextResponse.json(
          { message: "Selecciona una moneda válida (Bs o USDT)" },
          { status: 400 },
        );
      }
      const costInCents = Math.round(costAmount * 100);
      if (costInCents <= 0) {
        return NextResponse.json(
          { message: "El costo debe ser mayor que 0" },
          { status: 400 },
        );
      }
      costUpdate = { costAmount: costInCents, costCurrency };
      if (deductFromBank) {
        deductCents = costInCents;
        deductCurrency = costCurrency;
      }
    }

    const dataToUpdate = {
      ...restData,
      ...costUpdate,
      ...(expirationDate && {
        expirationDate: new Date(expirationDate),
      }),
      ...(password && {
        password: encryptSecret(password),
      }),
    };

    const updatedAccount = await prisma.$transaction(async (tx) => {
      const account = await tx.activeAccount.update({
        where: { id },
        data: dataToUpdate,
      });

      if (deductCents !== null && deductCurrency !== null) {
        const updated = await tx.bankEarnings.updateMany({
          where:
            deductCurrency === "BS"
              ? { userId, total: { gte: deductCents } }
              : { userId, totalUsdt: { gte: deductCents } },
          data:
            deductCurrency === "BS"
              ? { total: { decrement: deductCents } }
              : { totalUsdt: { decrement: deductCents } },
        });

        if (updated.count === 0) {
          throw new InsufficientFundsError(deductCurrency);
        }

        await tx.bankWithdrawal.create({
          data: {
            currency: deductCurrency,
            amount: deductCents,
            reason: `Costo de cuenta: ${nextServiceName} (${account.email})`,
            userId,
          },
        });
      }

      return account;
    });

    return NextResponse.json({
      ...updatedAccount,
      password: decryptSecret(updatedAccount.password),
    });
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
    console.error("Error updating active account:", error);
    return NextResponse.json(
      { message: "Error interno del servidor. Intenta de nuevo." },
      { status: 500 },
    );
  }
}

export async function DELETE(
  req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await params;
    const { userId, response } = await requireUser(req);
    if (response) return response;

    const { count } = await prisma.activeAccount.deleteMany({
      where: { id, userId },
    });

    if (count === 0) {
      return NextResponse.json(
        { message: "Cuenta no encontrada" },
        { status: 404 },
      );
    }

    return NextResponse.json({ message: "Cuenta eliminada" });
  } catch (error) {
    console.error("Error deleting active account:", error);
    return NextResponse.json(
      { message: "Error interno del servidor. Intenta de nuevo." },
      { status: 500 },
    );
  }
}
