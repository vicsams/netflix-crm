import { NextResponse } from "next/server";
import { put } from "@vercel/blob";
import { requireUser } from "@/shared/lib/session";

const MAX_FILE_BYTES = 2 * 1024 * 1024; // 2 MB
const ALLOWED_MIME_TYPES: Record<string, string> = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/webp": "webp",
  "image/svg+xml": "svg",
};

export async function POST(req: Request) {
  try {
    const { userId, response } = await requireUser(req);
    if (response) return response;

    if (!process.env.BLOB_READ_WRITE_TOKEN) {
      return NextResponse.json(
        {
          message:
            "El almacenamiento de logos (Vercel Blob) no está configurado en este entorno.",
        },
        { status: 503 },
      );
    }

    const formData = await req.formData();
    const file = formData.get("file");

    if (!(file instanceof File)) {
      return NextResponse.json(
        { message: "Selecciona una imagen para subir" },
        { status: 400 },
      );
    }

    const ext = ALLOWED_MIME_TYPES[file.type];
    if (!ext) {
      return NextResponse.json(
        { message: "Formato no permitido. Usa PNG, JPG, WebP o SVG." },
        { status: 400 },
      );
    }

    if (file.size > MAX_FILE_BYTES) {
      return NextResponse.json(
        { message: "La imagen no puede superar los 2 MB." },
        { status: 400 },
      );
    }

    const pathname = `service-logos/${userId}/${Date.now()}-${crypto.randomUUID().slice(0, 8)}.${ext}`;
    const blob = await put(pathname, file, {
      access: "public",
      contentType: file.type,
    });

    return NextResponse.json({ url: blob.url }, { status: 201 });
  } catch (error) {
    console.error("POST /api/services/upload-logo error:", error);
    return NextResponse.json(
      { message: "No se pudo subir el logo. Intenta de nuevo." },
      { status: 500 },
    );
  }
}
