import prisma from "@/shared/lib/db";
import { del } from "@vercel/blob";
import { NextResponse } from "next/server";
import { requireUser } from "@/shared/lib/session";
import { createServiceSchema } from "@/features/streaming-services/schemas";
import { isVercelBlobUrl } from "@/features/streaming-services/lib/predefined-services";

async function safeDeleteBlob(url?: string | null) {
  if (!isVercelBlobUrl(url) || !process.env.BLOB_READ_WRITE_TOKEN) return;
  try {
    await del(url!);
  } catch (error) {
    console.warn("Could not delete previous service logo blob:", error);
  }
}

export async function PATCH(
  req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await params;
    const body = await req.json();

    const parsed = createServiceSchema.partial().safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ message: "Datos inválidos" }, { status: 400 });
    }

    const { userId, response } = await requireUser(req);
    if (response) return response;

    const owned = await prisma.service.findFirst({
      where: { id, createdById: userId },
      select: { id: true, imageUrl: true },
    });

    if (!owned) {
      return NextResponse.json(
        { message: "Servicio no encontrado" },
        { status: 404 },
      );
    }

    const dataToUpdate: {
      serviceName?: string;
      price?: number;
      description?: string | null;
      currency?: string;
      imageUrl?: string | null;
    } = {};

    if (parsed.data.serviceName !== undefined) {
      dataToUpdate.serviceName = parsed.data.serviceName.trim();
    }
    if (parsed.data.price !== undefined) {
      dataToUpdate.price = Math.round(parsed.data.price * 100);
    }
    if (parsed.data.description !== undefined) {
      dataToUpdate.description = parsed.data.description ?? null;
    }
    if (parsed.data.currency !== undefined) {
      dataToUpdate.currency = parsed.data.currency;
    }
    if (parsed.data.imageUrl !== undefined) {
      dataToUpdate.imageUrl = parsed.data.imageUrl?.trim() || null;
    }

    const service = await prisma.service.update({
      where: { id },
      data: dataToUpdate,
    });

    if (
      parsed.data.imageUrl !== undefined &&
      owned.imageUrl &&
      owned.imageUrl !== service.imageUrl
    ) {
      void safeDeleteBlob(owned.imageUrl);
    }

    return NextResponse.json(service);
  } catch (error) {
    console.error("Error updating service:", error);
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

    const owned = await prisma.service.findFirst({
      where: { id, createdById: userId },
      select: { id: true, imageUrl: true },
    });

    if (!owned) {
      return NextResponse.json(
        { message: "Servicio no encontrado" },
        { status: 404 },
      );
    }

    await prisma.service.delete({ where: { id: owned.id } });
    void safeDeleteBlob(owned.imageUrl);

    return NextResponse.json({ message: "Servicio eliminado" });
  } catch (error) {
    console.error("Error deleting service:", error);
    return NextResponse.json(
      { message: "Error interno del servidor. Intenta de nuevo." },
      { status: 500 },
    );
  }
}
