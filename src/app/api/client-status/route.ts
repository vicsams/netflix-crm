import prisma from "@/shared/lib/db";
import { NextResponse } from "next/server";
import { requireUser } from "@/shared/lib/session";
import { ClientStatusEnum } from "@/shared/lib/generated/prisma/enums";
import { createClientStatusRequestSchema } from "@/features/subscriptions/schemas";
import { buildSale, parseSaleInput } from "@/features/sales/server/sales";
import { decryptSecret } from "@/shared/lib/crypto";

function normalizePhoneNumber(phone: string) {
  return phone.trim();
}

export async function POST(req: Request) {
  try {
    const { userId, response } = await requireUser(req);
    if (response) return response;

    const body = await req.json();
    const parsed = createClientStatusRequestSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json({ message: "Datos inválidos" }, { status: 400 });
    }

    const {
      clientId,
      clientName,
      phoneNumber,
      activeAccountId,
      serviceId,
      screenId,
      status,
      amount,
    } = parsed.data;

    const validStatuses = Object.values(ClientStatusEnum);
    if (!validStatuses.includes(status as ClientStatusEnum)) {
      return NextResponse.json(
        {
          message: `El estado es obligatorio y debe ser uno de: ${validStatuses.join(", ")}`,
        },
        { status: 400 },
      );
    }

    // Optionally verify referenced records exist
    const accountExists = await prisma.activeAccount.findFirst({
      where: { id: activeAccountId, userId },
    });
    if (!accountExists) {
      return NextResponse.json(
        { message: "Cuenta no encontrada" },
        { status: 404 },
      );
    }

    const serviceExists = await prisma.service.findFirst({
      where: { id: serviceId, createdById: userId },
    });
    if (!serviceExists) {
      return NextResponse.json(
        { message: "Servicio no encontrado" },
        { status: 404 },
      );
    }

    // Same consistency rules as editing a subscription
    if (accountExists.serviceId && accountExists.serviceId !== serviceId) {
      return NextResponse.json(
        {
          message:
            "La cuenta seleccionada no pertenece al servicio seleccionado",
        },
        { status: 400 },
      );
    }

    const screenExists = await prisma.screen.findFirst({
      where: { id: screenId, activeAccountId },
    });
    if (!screenExists) {
      return NextResponse.json(
        {
          message:
            "El perfil seleccionado no pertenece a la cuenta seleccionada",
        },
        { status: 400 },
      );
    }

    // If the client provided an expirationDate use it, otherwise fall back to the
    // active account's expirationDate (or null).
    const providedExpiration =
      body.expirationDate && typeof body.expirationDate === "string"
        ? new Date(body.expirationDate)
        : null;

    const actualAmount = typeof amount === "number" ? amount : null;
    let resolvedClientId = clientId?.trim() || "";

    if (!resolvedClientId && phoneNumber?.trim() && clientName?.trim()) {
      const normalizedPhoneNumber = normalizePhoneNumber(phoneNumber);
      const normalizedClientName = clientName.trim();

      const client = await prisma.client.upsert({
        where: {
          userId_phoneNumber: { userId, phoneNumber: normalizedPhoneNumber },
        },
        update: {
          clientName: normalizedClientName,
        },
        create: {
          clientName: normalizedClientName,
          phoneNumber: normalizedPhoneNumber,
          userId,
        },
        select: {
          id: true,
        },
      });

      resolvedClientId = client.id;
    }

    if (!resolvedClientId) {
      return NextResponse.json(
        { message: "Selecciona un cliente" },
        { status: 400 },
      );
    }

    const clientExists = await prisma.client.findFirst({
      where: { id: resolvedClientId, userId },
      select: {
        id: true,
      },
    });

    if (!clientExists) {
      return NextResponse.json(
        { message: "Cliente no encontrado" },
        { status: 404 },
      );
    }

    // A sale is recorded when the dialog sent how it priced it
    const saleInput = parseSaleInput(body.sale);
    if (saleInput === "invalid") {
      return NextResponse.json(
        { message: "Datos de la venta inválidos" },
        { status: 400 },
      );
    }
    const recordsSale = saleInput !== null && saleInput.grossBs > 0;
    const grossAmount = recordsSale ? saleInput.grossBs : actualAmount;

    const created = await prisma.$transaction(async (tx) => {
      const subscription = await tx.subscription.create({
        data: {
          clientId: resolvedClientId,
          activeAccountId,
          serviceId,
          screenId,
          expirationDate:
            providedExpiration ?? accountExists.expirationDate ?? null,
          amount: grossAmount,
          status: status as ClientStatusEnum,
          userId,
        },
        include: {
          client: {
            select: {
              id: true,
              clientName: true,
              phoneNumber: true,
            },
          },
        },
      });

      if (recordsSale) {
        await tx.sale.create({
          data: buildSale(saleInput, {
            userId,
            subscriptionId: subscription.id,
            clientName: subscription.client.clientName,
            serviceName: serviceExists.serviceName,
            kind: "NEW",
          }),
        });
      }

      return subscription;
    });

    return NextResponse.json(
      {
        ...created,
        clientName: created.client.clientName,
        phoneNumber: created.client.phoneNumber,
      },
      { status: 201 },
    );
  } catch (err: unknown) {
    // Log error to server console for debugging
    console.error("/api/client-status POST error:", err);
    // In development return the error message to help debugging
    if (process.env.NODE_ENV !== "production") {
      return NextResponse.json(
        { message: (err as Error)?.message ?? String(err) },
        { status: 500 },
      );
    }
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

    // Auto-expire records
    await prisma.subscription.updateMany({
      where: {
        userId,
        expirationDate: { lt: new Date() },
        status: { not: "EXPIRED" },
      },
      data: {
        status: "EXPIRED",
      },
    });

    const items = await prisma.subscription.findMany({
      where: { userId },
      orderBy: { createdAt: "desc" },
      include: {
        client: {
          select: { id: true, clientName: true, phoneNumber: true },
        },
        activeAccount: {
          select: {
            id: true,
            email: true,
            password: true,
            expirationDate: true,
            costAmount: true,
            costCurrency: true,
          },
        },
        service: {
          select: {
            id: true,
            serviceName: true,
            price: true,
            textColor: true,
            backgroundColor: true,
          },
        },
        screen: { select: { id: true, profileName: true, profilePIN: true } },
      },
    });

    // Map enum values and decrypt owner account password for quick access copy
    const mapped = items.map((it) => ({
      ...it,
      activeAccount: it.activeAccount
        ? {
            ...it.activeAccount,
            password: decryptSecret(it.activeAccount.password),
          }
        : null,
      clientName: it.client.clientName,
      phoneNumber: it.client.phoneNumber,
      status: it.status,
    }));

    return NextResponse.json(mapped, { status: 200 });
  } catch (err: unknown) {
    console.error("/api/client-status GET error:", err);
    if (process.env.NODE_ENV !== "production") {
      return NextResponse.json(
        { message: (err as Error)?.message ?? String(err) },
        { status: 500 },
      );
    }
    return NextResponse.json(
      { message: "Error interno del servidor. Intenta de nuevo." },
      { status: 500 },
    );
  }
}
