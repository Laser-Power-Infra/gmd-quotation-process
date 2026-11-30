-- AlterTable
ALTER TABLE "SaleBill" ADD COLUMN "qtyIssued" TEXT;

-- CreateTable
CREATE TABLE "SaleContract" (
    "id" TEXT NOT NULL,
    "vrNo" TEXT NOT NULL,
    "vrDate" TEXT,
    "partyRefNo" TEXT,
    "partyRefDate" TEXT,
    "mcNo" TEXT,
    "syncedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SaleContract_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "SaleContract_vrNo_idx" ON "SaleContract"("vrNo");

-- CreateIndex
CREATE INDEX "SaleContract_mcNo_idx" ON "SaleContract"("mcNo");
