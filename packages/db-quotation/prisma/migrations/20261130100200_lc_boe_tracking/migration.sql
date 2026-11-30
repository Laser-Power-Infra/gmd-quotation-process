-- CreateTable
CREATE TABLE "ClientLcFlag" (
    "id" TEXT NOT NULL,
    "accCode" TEXT NOT NULL,
    "accName" TEXT,
    "lcApplicable" BOOLEAN NOT NULL,
    "confirmedById" TEXT,
    "confirmedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ClientLcFlag_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LcRegister" (
    "id" TEXT NOT NULL,
    "accCode" TEXT NOT NULL,
    "accName" TEXT,
    "lcNo" TEXT NOT NULL,
    "issuingBank" TEXT,
    "lcDate" TIMESTAMP(3),
    "lcAmount" DECIMAL(18,2) NOT NULL,
    "expiryDate" TIMESTAMP(3),
    "amendmentNo" TEXT,
    "amendmentDate" TIMESTAMP(3),
    "amendedAmount" DECIMAL(18,2),
    "contractNos" TEXT,
    "updatedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "LcRegister_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Boe" (
    "id" TEXT NOT NULL,
    "boeNo" TEXT NOT NULL,
    "boeDate" TIMESTAMP(3) NOT NULL,
    "lcId" TEXT NOT NULL,
    "boeAmount" DECIMAL(18,2) NOT NULL,
    "courierDocketNo" TEXT,
    "acceptanceDate" TIMESTAMP(3),
    "dueDate" TIMESTAMP(3),
    "realisationDate" TIMESTAMP(3),
    "amountRealised" DECIMAL(18,2),
    "interestDeducted" DECIMAL(18,2),
    "netCredited" DECIMAL(18,2),
    "remarks" TEXT,
    "updatedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Boe_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BoeInvoice" (
    "id" TEXT NOT NULL,
    "boeId" TEXT NOT NULL,
    "invoiceNo" TEXT NOT NULL,
    "amount" DECIMAL(18,2) NOT NULL,

    CONSTRAINT "BoeInvoice_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LcBoeLog" (
    "id" TEXT NOT NULL,
    "entity" TEXT NOT NULL,
    "recordId" TEXT NOT NULL,
    "field" TEXT NOT NULL,
    "oldValue" TEXT,
    "newValue" TEXT,
    "changedById" TEXT,
    "changedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "LcBoeLog_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ClientLcFlag_accCode_key" ON "ClientLcFlag"("accCode");
CREATE UNIQUE INDEX "LcRegister_lcNo_key" ON "LcRegister"("lcNo");
CREATE INDEX "LcRegister_accCode_idx" ON "LcRegister"("accCode");
CREATE UNIQUE INDEX "Boe_boeNo_key" ON "Boe"("boeNo");
CREATE INDEX "Boe_lcId_idx" ON "Boe"("lcId");
CREATE INDEX "BoeInvoice_invoiceNo_idx" ON "BoeInvoice"("invoiceNo");
CREATE UNIQUE INDEX "BoeInvoice_boeId_invoiceNo_key" ON "BoeInvoice"("boeId", "invoiceNo");
CREATE INDEX "LcBoeLog_entity_recordId_idx" ON "LcBoeLog"("entity", "recordId");

-- AddForeignKey
ALTER TABLE "Boe" ADD CONSTRAINT "Boe_lcId_fkey" FOREIGN KEY ("lcId") REFERENCES "LcRegister"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "BoeInvoice" ADD CONSTRAINT "BoeInvoice_boeId_fkey" FOREIGN KEY ("boeId") REFERENCES "Boe"("id") ON DELETE CASCADE ON UPDATE CASCADE;
