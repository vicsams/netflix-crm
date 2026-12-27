import { addDays, differenceInCalendarDays, subDays } from "date-fns";
import prisma from "@/shared/lib/db";
import { sendMail } from "@/shared/lib/mailer";
import { formatDate } from "@/shared/lib/date";
import {
  DailyExpirationDigestEmail,
  type DigestAccountItem,
  type DigestSubscriptionItem,
} from "@/features/account/emails/DailyExpirationDigestEmail";

const CARACAS_TZ = "America/Caracas";
const LOOKAHEAD_DAYS = 3;
const LOOKBACK_DAYS = 3;

export function getCaracasDateKey(date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: CARACAS_TZ,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}

function getCaracasDateHeading(date = new Date()): string {
  return new Intl.DateTimeFormat("es-VE", {
    timeZone: CARACAS_TZ,
    day: "numeric",
    month: "long",
    year: "numeric",
  }).format(date);
}

function describeExpiration(expirationDate: Date, now: Date) {
  const days = differenceInCalendarDays(expirationDate, now);
  if (days < 0) {
    const ago = Math.abs(days);
    return {
      isExpired: true,
      statusLabel:
        ago === 1 ? "Venció ayer" : `Venció hace ${ago} días`,
    };
  }
  if (days === 0) {
    return { isExpired: false, statusLabel: "Vence hoy" };
  }
  return {
    isExpired: false,
    statusLabel: `Vence en ${days} ${days === 1 ? "día" : "días"}`,
  };
}

export async function collectUserExpirations(userId: string, now = new Date()) {
  const windowStart = subDays(now, LOOKBACK_DAYS);
  const windowEnd = addDays(now, LOOKAHEAD_DAYS);

  const [rawAccounts, rawSubscriptions] = await Promise.all([
    prisma.activeAccount.findMany({
      where: {
        userId,
        expirationDate: {
          gte: windowStart,
          lte: windowEnd,
        },
      },
      orderBy: { expirationDate: "asc" },
      select: {
        email: true,
        expirationDate: true,
        service: { select: { serviceName: true } },
      },
    }),
    prisma.subscription.findMany({
      where: {
        userId,
        expirationDate: {
          gte: windowStart,
          lte: windowEnd,
        },
      },
      orderBy: { expirationDate: "asc" },
      select: {
        expirationDate: true,
        reminderSentAt: true,
        client: { select: { clientName: true } },
        service: { select: { serviceName: true } },
        activeAccount: { select: { email: true } },
        screen: { select: { profileName: true } },
      },
    }),
  ]);

  const accounts: DigestAccountItem[] = rawAccounts.map((acc) => {
    const desc = describeExpiration(acc.expirationDate, now);
    return {
      email: acc.email,
      serviceName: acc.service?.serviceName ?? "Sin servicio",
      dateLabel: formatDate(acc.expirationDate.toISOString()),
      statusLabel: desc.statusLabel,
      isExpired: desc.isExpired,
    };
  });

  const subscriptions: DigestSubscriptionItem[] = rawSubscriptions
    .filter((sub): sub is typeof sub & { expirationDate: Date } =>
      Boolean(sub.expirationDate),
    )
    .map((sub) => {
      const desc = describeExpiration(sub.expirationDate, now);
      return {
        clientName: sub.client.clientName,
        serviceName: sub.service.serviceName,
        accountEmail: sub.activeAccount.email,
        profileName: sub.screen.profileName,
        dateLabel: formatDate(sub.expirationDate.toISOString()),
        statusLabel: desc.statusLabel,
        isExpired: desc.isExpired,
        reminded: Boolean(sub.reminderSentAt),
      };
    });

  return { accounts, subscriptions };
}

export async function sendDigestForUser(params: {
  userId: string;
  email: string;
  name: string;
  force?: boolean;
}) {
  const now = new Date();
  const todayKey = getCaracasDateKey(now);
  const { accounts, subscriptions } = await collectUserExpirations(
    params.userId,
    now,
  );

  const hasItems = accounts.length > 0 || subscriptions.length > 0;
  if (!hasItems && !params.force) {
    return {
      sent: false,
      accountsCount: 0,
      subscriptionsCount: 0,
    };
  }

  const baseUrl =
    process.env.NEXT_PUBLIC_APP_URL?.replace(/\/$/, "") ??
    "https://lumina-play.vercel.app";
  const dateHeading = getCaracasDateHeading(now);

  const subject = hasItems
    ? `Lumina Play · ${accounts.length + subscriptions.length} vencimiento(s) por atender (${dateHeading})`
    : `Lumina Play · Resumen de prueba (${dateHeading})`;

  await sendMail({
    to: params.email,
    subject,
    react: DailyExpirationDigestEmail({
      userName: params.name,
      dateHeading,
      dashboardUrl: `${baseUrl}/dashboard`,
      accounts,
      subscriptions,
    }),
  });

  if (!params.force) {
    await prisma.userPreference.upsert({
      where: { userId: params.userId },
      create: {
        userId: params.userId,
        dailyDigestEnabled: true,
        lastDigestSentDate: todayKey,
      },
      update: {
        lastDigestSentDate: todayKey,
      },
    });
  }

  return {
    sent: true,
    accountsCount: accounts.length,
    subscriptionsCount: subscriptions.length,
  };
}

export async function runDailyExpirationDigest() {
  const todayKey = getCaracasDateKey();

  const users = await prisma.user.findMany({
    where: {
      emailVerified: true,
      OR: [
        { preference: { is: null } },
        {
          preference: {
            is: {
              dailyDigestEnabled: true,
              OR: [
                { lastDigestSentDate: null },
                { lastDigestSentDate: { not: todayKey } },
              ],
            },
          },
        },
      ],
    },
    select: {
      id: true,
      email: true,
      name: true,
    },
  });

  let sent = 0;
  let skipped = 0;
  let errors = 0;

  for (const user of users) {
    try {
      const result = await sendDigestForUser({
        userId: user.id,
        email: user.email,
        name: user.name,
      });
      if (result.sent) sent += 1;
      else skipped += 1;
    } catch (error) {
      errors += 1;
      console.error(`Daily digest failed for user ${user.id}:`, error);
    }
  }

  return {
    date: todayKey,
    processed: users.length,
    sent,
    skipped,
    errors,
  };
}
