import { NextResponse } from "next/server";
import prisma from "@/shared/lib/db";
import { requireUser } from "@/shared/lib/session";
import { sendDigestForUser } from "@/features/account/server/daily-digest";

export async function POST(req: Request) {
  try {
    const { userId, response } = await requireUser(req);
    if (response) return response;

    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, email: true, name: true },
    });

    if (!user) {
      return NextResponse.json(
        { message: "Usuario no encontrado" },
        { status: 404 },
      );
    }

    const result = await sendDigestForUser({
      userId: user.id,
      email: user.email,
      name: user.name,
      force: true,
    });

    return NextResponse.json({
      ...result,
      message: `Resumen enviado a ${user.email}`,
    });
  } catch (error) {
    console.error("POST /api/account/digest-preview error:", error);
    return NextResponse.json(
      { message: "No se pudo enviar el correo de prueba" },
      { status: 500 },
    );
  }
}
