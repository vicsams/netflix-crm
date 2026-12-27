import { NextResponse } from "next/server";
import prisma from "@/shared/lib/db";
import { requireUser } from "@/shared/lib/session";
import { Prisma } from "@/shared/lib/generated/prisma/client";
import { updateUserPreferencesSchema } from "@/shared/lib/schemas";
import { mergeWhatsAppTemplates } from "@/features/account/lib/whatsapp-templates";

function serializePreferences(
  pref: {
    dailyDigestEnabled: boolean;
    lastDigestSentDate: string | null;
    whatsappTemplates: unknown;
  } | null,
) {
  const rawTemplates =
    pref?.whatsappTemplates && typeof pref.whatsappTemplates === "object"
      ? (pref.whatsappTemplates as Record<string, unknown>)
      : null;

  return {
    dailyDigestEnabled: pref?.dailyDigestEnabled ?? true,
    lastDigestSentDate: pref?.lastDigestSentDate ?? null,
    whatsappTemplates: mergeWhatsAppTemplates(rawTemplates),
  };
}

export async function GET(req: Request) {
  try {
    const { userId, response } = await requireUser(req);
    if (response) return response;

    const pref = await prisma.userPreference.findUnique({
      where: { userId },
      select: {
        dailyDigestEnabled: true,
        lastDigestSentDate: true,
        whatsappTemplates: true,
      },
    });

    return NextResponse.json(serializePreferences(pref));
  } catch (error) {
    console.error("GET /api/account/preferences error:", error);
    return NextResponse.json(
      { message: "No se pudieron cargar las preferencias" },
      { status: 500 },
    );
  }
}

export async function PUT(req: Request) {
  try {
    const { userId, response } = await requireUser(req);
    if (response) return response;

    const body = await req.json();
    const parsed = updateUserPreferencesSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { message: parsed.error.issues[0]?.message ?? "Datos inválidos" },
        { status: 400 },
      );
    }

    const existing = await prisma.userPreference.findUnique({
      where: { userId },
      select: {
        dailyDigestEnabled: true,
        whatsappTemplates: true,
      },
    });

    const nextDailyDigest =
      parsed.data.dailyDigestEnabled ?? existing?.dailyDigestEnabled ?? true;

    let nextTemplates: Prisma.InputJsonValue | Prisma.NullableJsonNullValueInput;
    if (parsed.data.whatsappTemplates === null) {
      nextTemplates = Prisma.DbNull;
    } else if (parsed.data.whatsappTemplates !== undefined) {
      const merged = mergeWhatsAppTemplates({
        ...((existing?.whatsappTemplates as Record<string, unknown> | null) ??
          {}),
        ...parsed.data.whatsappTemplates,
      });
      nextTemplates = merged as Prisma.InputJsonValue;
    } else if (
      existing?.whatsappTemplates &&
      typeof existing.whatsappTemplates === "object"
    ) {
      nextTemplates = existing.whatsappTemplates as Prisma.InputJsonValue;
    } else {
      nextTemplates = Prisma.DbNull;
    }

    const updated = await prisma.userPreference.upsert({
      where: { userId },
      create: {
        userId,
        dailyDigestEnabled: nextDailyDigest,
        whatsappTemplates: nextTemplates,
      },
      update: {
        dailyDigestEnabled: nextDailyDigest,
        whatsappTemplates: nextTemplates,
      },
      select: {
        dailyDigestEnabled: true,
        lastDigestSentDate: true,
        whatsappTemplates: true,
      },
    });

    return NextResponse.json(serializePreferences(updated));
  } catch (error) {
    console.error("PUT /api/account/preferences error:", error);
    return NextResponse.json(
      { message: "No se pudieron guardar las preferencias" },
      { status: 500 },
    );
  }
}
