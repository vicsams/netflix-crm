import { handleSchedule } from "@vercel/schedules";
import { runDailyExpirationDigest } from "@/features/account/server/daily-digest";

export const POST = handleSchedule(async (metadata) => {
  const summary = await runDailyExpirationDigest();
  console.log(
    `[schedule:${metadata.name}] execution=${metadata.executionId} date=${summary.date} processed=${summary.processed} sent=${summary.sent} skipped=${summary.skipped} errors=${summary.errors}`,
  );
});
