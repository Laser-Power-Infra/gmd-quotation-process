-- AlterTable
ALTER TABLE "PartyLegalCase" ADD COLUMN "stage" TEXT;

-- AlterTable
ALTER TABLE "PartyLegalCaseLog" ADD COLUMN "entryType" TEXT,
ADD COLUMN "entryDate" TIMESTAMP(3),
ADD COLUMN "note" TEXT,
ADD COLUMN "link" TEXT;

-- CreateTable
CREATE TABLE "PartyLegalCaseInvoice" (
    "id" TEXT NOT NULL,
    "caseId" TEXT NOT NULL,
    "vrNo" TEXT NOT NULL,
    "principalClaimed" DECIMAL(18,2) NOT NULL,

    CONSTRAINT "PartyLegalCaseInvoice_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "PartyLegalCaseInvoice_caseId_vrNo_key" ON "PartyLegalCaseInvoice"("caseId", "vrNo");

-- CreateIndex
CREATE INDEX "PartyLegalCaseInvoice_vrNo_idx" ON "PartyLegalCaseInvoice"("vrNo");
