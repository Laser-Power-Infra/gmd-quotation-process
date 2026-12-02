-- BRS (bank reconciliation) and automated debtor reminders. Additive only; no backfill.

-- CreateTable
CREATE TABLE "BankStatementFile" (
    "id" TEXT NOT NULL,
    "driveFileId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "modifiedTime" TIMESTAMP(3) NOT NULL,
    "loadedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "rows" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "BankStatementFile_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BankStatementLine" (
    "id" TEXT NOT NULL,
    "fileId" TEXT NOT NULL,
    "txnDate" TIMESTAMP(3) NOT NULL,
    "valueDate" TIMESTAMP(3),
    "particulars" TEXT,
    "tranType" TEXT,
    "tranId" TEXT,
    "chequeDetails" TEXT,
    "withdrawal" DECIMAL(18,2) NOT NULL DEFAULT 0,
    "deposit" DECIMAL(18,2) NOT NULL DEFAULT 0,
    "balance" DECIMAL(18,2),
    "rowHash" TEXT NOT NULL,

    CONSTRAINT "BankStatementLine_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ErpBankLedgerLine" (
    "id" TEXT NOT NULL,
    "vrNo" TEXT NOT NULL,
    "vrDate" TIMESTAMP(3) NOT NULL,
    "type" TEXT,
    "nature" TEXT,
    "particular" TEXT,
    "narration" TEXT,
    "reverseAccount" TEXT,
    "drAmt" DECIMAL(18,2) NOT NULL DEFAULT 0,
    "crAmt" DECIMAL(18,2) NOT NULL DEFAULT 0,
    "balance" DECIMAL(18,2),
    "amtType" TEXT,
    "partyBillNo" TEXT,
    "partyBillDate" TIMESTAMP(3),
    "chqNo" TEXT,
    "chqDate" TIMESTAMP(3),
    "utr" TEXT,
    "fcAmount" DECIMAL(18,2),
    "currency" TEXT,
    "exchangeRate" DECIMAL(18,6),
    "bankDate" TIMESTAMP(3),
    "reference" TEXT,
    "syncedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ErpBankLedgerLine_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BankBookEntry" (
    "id" TEXT NOT NULL,
    "rowKey" TEXT NOT NULL,
    "entryDate" TIMESTAMP(3) NOT NULL,
    "particulars" TEXT,
    "tranType" TEXT,
    "deposit" DECIMAL(18,2) NOT NULL DEFAULT 0,
    "withdrawal" DECIMAL(18,2) NOT NULL DEFAULT 0,
    "balance" DECIMAL(18,2),
    "remarks" TEXT,
    "updatedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "BankBookEntry_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BankBookLog" (
    "id" TEXT NOT NULL,
    "rowKey" TEXT NOT NULL,
    "field" TEXT NOT NULL,
    "oldValue" TEXT,
    "newValue" TEXT,
    "source" TEXT NOT NULL DEFAULT 'app',
    "changedById" TEXT,
    "changedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BankBookLog_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BrsMatch" (
    "id" TEXT NOT NULL,
    "bankLineId" TEXT,
    "erpLineId" TEXT,
    "status" TEXT NOT NULL,
    "matchKey" TEXT,
    "difference" DECIMAL(18,2) NOT NULL DEFAULT 0,
    "groupId" TEXT,
    "runAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BrsMatch_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BrsException" (
    "id" TEXT NOT NULL,
    "exceptionKey" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "suggestedAction" TEXT,
    "comment" TEXT,
    "raisedTo" TEXT,
    "explained" BOOLEAN NOT NULL DEFAULT false,
    "resolvedById" TEXT,
    "resolvedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "BrsException_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BrsDayStatus" (
    "id" TEXT NOT NULL,
    "day" TIMESTAMP(3) NOT NULL,
    "status" TEXT NOT NULL,
    "difference" DECIMAL(18,2) NOT NULL DEFAULT 0,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "BrsDayStatus_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BrsOpening" (
    "id" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "itemDate" TIMESTAMP(3),
    "description" TEXT,
    "amount" DECIMAL(18,2) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BrsOpening_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BrsBaseData" (
    "id" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "value" TEXT,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "updatedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "BrsBaseData_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BrsBaseDataLog" (
    "id" TEXT NOT NULL,
    "baseDataId" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "oldValue" TEXT,
    "newValue" TEXT,
    "changedById" TEXT,
    "changedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BrsBaseDataLog_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PoPaymentTerm" (
    "id" TEXT NOT NULL,
    "poNo" TEXT NOT NULL,
    "accCode" TEXT,
    "poDate" TIMESTAMP(3),
    "terms" TEXT,
    "creditDays" INTEGER,
    "advancePct" DECIMAL(5,2),
    "milestones" JSONB,
    "currency" TEXT,
    "deliveryTerms" TEXT,
    "syncedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PoPaymentTerm_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ContractPaymentTerm" (
    "id" TEXT NOT NULL,
    "contractNo" TEXT NOT NULL,
    "terms" TEXT,
    "creditDays" INTEGER,
    "advancePct" DECIMAL(5,2),
    "milestones" JSONB,
    "retentionPct" DECIMAL(5,2),
    "bgLc" TEXT,
    "confirmedById" TEXT,
    "confirmedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ContractPaymentTerm_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DebtorReminder" (
    "id" TEXT NOT NULL,
    "accCode" TEXT NOT NULL,
    "accName" TEXT,
    "invoiceNo" TEXT NOT NULL,
    "contractNo" TEXT,
    "stage" INTEGER NOT NULL,
    "channel" TEXT NOT NULL DEFAULT 'email',
    "status" TEXT NOT NULL,
    "holdReason" TEXT,
    "mode" TEXT NOT NULL DEFAULT 'dry',
    "verifiedById" TEXT,
    "verifiedAt" TIMESTAMP(3),
    "threadId" TEXT,
    "messageId" TEXT,
    "mailbox" TEXT,
    "textSent" TEXT,
    "replyNote" TEXT,
    "amount" DECIMAL(18,2),
    "sentAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DebtorReminder_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "InvoiceMailThread" (
    "id" TEXT NOT NULL,
    "invoiceNo" TEXT NOT NULL,
    "threadId" TEXT NOT NULL,
    "messageId" TEXT,
    "mailbox" TEXT,
    "toAddrs" TEXT,
    "ccAddrs" TEXT,
    "subject" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "InvoiceMailThread_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "BankStatementFile_driveFileId_key" ON "BankStatementFile"("driveFileId");

-- CreateIndex
CREATE UNIQUE INDEX "BankStatementLine_rowHash_key" ON "BankStatementLine"("rowHash");

-- CreateIndex
CREATE INDEX "BankStatementLine_txnDate_idx" ON "BankStatementLine"("txnDate");

-- CreateIndex
CREATE INDEX "BankStatementLine_fileId_idx" ON "BankStatementLine"("fileId");

-- CreateIndex
CREATE INDEX "ErpBankLedgerLine_vrNo_idx" ON "ErpBankLedgerLine"("vrNo");

-- CreateIndex
CREATE INDEX "ErpBankLedgerLine_vrDate_idx" ON "ErpBankLedgerLine"("vrDate");

-- CreateIndex
CREATE INDEX "ErpBankLedgerLine_utr_idx" ON "ErpBankLedgerLine"("utr");

-- CreateIndex
CREATE UNIQUE INDEX "BankBookEntry_rowKey_key" ON "BankBookEntry"("rowKey");

-- CreateIndex
CREATE INDEX "BankBookEntry_entryDate_idx" ON "BankBookEntry"("entryDate");

-- CreateIndex
CREATE INDEX "BankBookLog_rowKey_idx" ON "BankBookLog"("rowKey");

-- CreateIndex
CREATE INDEX "BrsMatch_status_idx" ON "BrsMatch"("status");

-- CreateIndex
CREATE INDEX "BrsMatch_bankLineId_idx" ON "BrsMatch"("bankLineId");

-- CreateIndex
CREATE INDEX "BrsMatch_erpLineId_idx" ON "BrsMatch"("erpLineId");

-- CreateIndex
CREATE UNIQUE INDEX "BrsException_exceptionKey_key" ON "BrsException"("exceptionKey");

-- CreateIndex
CREATE UNIQUE INDEX "BrsDayStatus_day_key" ON "BrsDayStatus"("day");

-- CreateIndex
CREATE UNIQUE INDEX "BrsBaseData_kind_name_key" ON "BrsBaseData"("kind", "name");

-- CreateIndex
CREATE INDEX "BrsBaseDataLog_baseDataId_idx" ON "BrsBaseDataLog"("baseDataId");

-- CreateIndex
CREATE UNIQUE INDEX "PoPaymentTerm_poNo_key" ON "PoPaymentTerm"("poNo");

-- CreateIndex
CREATE INDEX "PoPaymentTerm_accCode_idx" ON "PoPaymentTerm"("accCode");

-- CreateIndex
CREATE UNIQUE INDEX "ContractPaymentTerm_contractNo_key" ON "ContractPaymentTerm"("contractNo");

-- CreateIndex
CREATE INDEX "DebtorReminder_status_createdAt_idx" ON "DebtorReminder"("status", "createdAt");

-- CreateIndex
CREATE INDEX "DebtorReminder_accCode_invoiceNo_stage_idx" ON "DebtorReminder"("accCode", "invoiceNo", "stage");

-- CreateIndex
CREATE UNIQUE INDEX "InvoiceMailThread_invoiceNo_key" ON "InvoiceMailThread"("invoiceNo");

-- AddForeignKey
ALTER TABLE "BankStatementLine" ADD CONSTRAINT "BankStatementLine_fileId_fkey" FOREIGN KEY ("fileId") REFERENCES "BankStatementFile"("id") ON DELETE CASCADE ON UPDATE CASCADE;
