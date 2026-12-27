import { NextResponse } from "next/server";
import prisma from "@/shared/lib/db";
import { requireUser } from "@/shared/lib/session";

// Voids a cost: it stays in the history and leaves the totals
export async function PATCH(
  req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await params;
    const { userId, response } = await requireUser(req);
    if (response) return response;

    const existing = await prisma.cost.findFirst({
      where: { id, userId },
      select: { id: true },
    });
    if (!existing) {
      return NextResponse.json(
        { message: "Costo no encontrado" },
        { status: 404 },
      );
    }

    const { count } = await prisma.cost.updateMany({
      where: { id, userId, voidedAt: null },
      data: { voidedAt: new Date() },
    });

    if (count === 0) {
      return NextResponse.json(
        { message: "El costo ya está anulado" },
        { status: 409 },
      );
    }

    return NextResponse.json({ message: "Costo anulado" });
  } catch (error) {
    console.error("Error voiding cost:", error);
    return NextResponse.json(
      { message: "Error interno del servidor. Intenta de nuevo." },
      { status: 500 },
    );
  }
}
