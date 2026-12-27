-- DropForeignKey
ALTER TABLE "bank_earnings" DROP CONSTRAINT IF EXISTS "bank_earnings_userId_fkey";

-- DropForeignKey
ALTER TABLE "bank_withdrawals" DROP CONSTRAINT IF EXISTS "bank_withdrawals_userId_fkey";

-- DropTable
DROP TABLE "bank_withdrawals";

-- DropTable
DROP TABLE "bank_earnings";

-- AlterTable
ALTER TABLE "sales"
DROP COLUMN "supplierBs",
DROP COLUMN "supplierUsdt",
DROP COLUMN "netBs",
DROP COLUMN "netUsdt";

-- CreateTable
CREATE TABLE "costs" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "activeAccountId" TEXT,
    "serviceName" TEXT,
    "accountEmail" TEXT,
    "note" TEXT,
    "currency" TEXT NOT NULL,
    "amountBs" INTEGER NOT NULL,
    "amountUsdt" INTEGER NOT NULL,
    "rate" DECIMAL(14,4) NOT NULL,
    "rateSource" TEXT NOT NULL,
    "incurredAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "voidedAt" TIMESTAMP(3),

    CONSTRAINT "costs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "costs_userId_incurredAt_idx" ON "costs"("userId", "incurredAt");

-- CreateIndex
CREATE INDEX "costs_activeAccountId_idx" ON "costs"("activeAccountId");

-- AddForeignKey
ALTER TABLE "costs" ADD CONSTRAINT "costs_userId_fkey" FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "costs" ADD CONSTRAINT "costs_activeAccountId_fkey" FOREIGN KEY ("activeAccountId") REFERENCES "active_account"("id") ON DELETE SET NULL ON UPDATE CASCADE;
