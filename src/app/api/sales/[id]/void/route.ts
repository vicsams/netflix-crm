import { NextResponse } from "next/server";
import prisma from "@/shared/lib/db";
import { requireUser } from "@/shared/lib/session";

// Voids a sale: it stays in the history, leaves the totals. The subscription's
// dates are not changed
export async function PATCH(
  req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await params;
    const { userId, response } = await requireUser(req);
    if (response) return response;

    const existing = await prisma.sale.findFirst({
      where: { id, userId },
      select: { id: true },
    });
    if (!existing) {
      return NextResponse.json(
        { message: "Venta no encontrada" },
        { status: 404 },
      );
    }

    const { count } = await prisma.sale.updateMany({
      where: { id, userId, voidedAt: null },
      data: { voidedAt: new Date() },
    });

    if (count === 0) {
      return NextResponse.json(
        { message: "La venta ya está anulada" },
        { status: 409 },
      );
    }

    return NextResponse.json({ message: "Venta anulada" });
  } catch (error) {
    console.error("Error voiding sale:", error);
    return NextResponse.json(
      { message: "Error interno del servidor. Intenta de nuevo." },
      { status: 500 },
    );
  }
}
