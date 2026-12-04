-- CreateTable
CREATE TABLE "CallSetting" (
    "key" TEXT NOT NULL,
    "value" TEXT NOT NULL,
    "updatedBy" TEXT NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CallSetting_pkey" PRIMARY KEY ("key")
);

-- CreateTable
CREATE TABLE "CallSettingLog" (
    "id" TEXT NOT NULL,
    "at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "by" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "oldValue" TEXT,
    "newValue" TEXT NOT NULL,

    CONSTRAINT "CallSettingLog_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CallPlan" (
    "id" TEXT NOT NULL,
    "contractNo" TEXT NOT NULL,
    "lotNo" TEXT NOT NULL,
    "qty" DOUBLE PRECISION NOT NULL,
    "windowStart" TEXT NOT NULL,
    "windowEnd" TEXT NOT NULL,
    "createdBy" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CallPlan_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CallTrigger" (
    "id" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "person" TEXT NOT NULL,
    "contractNo" TEXT NOT NULL,
    "itemCode" TEXT NOT NULL,
    "lot" TEXT NOT NULL DEFAULT '',
    "qty" DOUBLE PRECISION,
    "basis" TEXT,
    "openedOn" TEXT NOT NULL,
    "windowStart" TEXT,
    "windowEnd" TEXT,
    "firstSentOn" TEXT,
    "lastSentOn" TEXT,
    "escalatedOn" TEXT,
    "pausedUntil" TEXT,
    "notReadyReason" TEXT,
    "status" TEXT NOT NULL DEFAULT 'open',
    "closedReason" TEXT,
    "closedOn" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CallTrigger_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CallMessageLog" (
    "id" TEXT NOT NULL,
    "at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "day" TEXT NOT NULL,
    "person" TEXT NOT NULL,
    "phone" TEXT,
    "contractNo" TEXT NOT NULL,
    "itemCode" TEXT NOT NULL,
    "triggerType" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "error" TEXT,
    "body" TEXT NOT NULL,

    CONSTRAINT "CallMessageLog_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "CallSettingLog_at_idx" ON "CallSettingLog"("at");

-- CreateIndex
CREATE UNIQUE INDEX "CallPlan_contractNo_lotNo_key" ON "CallPlan"("contractNo", "lotNo");

-- CreateIndex
CREATE UNIQUE INDEX "CallTrigger_key_key" ON "CallTrigger"("key");

-- CreateIndex
CREATE INDEX "CallTrigger_status_person_idx" ON "CallTrigger"("status", "person");

-- CreateIndex
CREATE INDEX "CallTrigger_contractNo_idx" ON "CallTrigger"("contractNo");

-- CreateIndex
CREATE INDEX "CallMessageLog_day_idx" ON "CallMessageLog"("day");

-- CreateIndex
CREATE INDEX "CallMessageLog_person_day_idx" ON "CallMessageLog"("person", "day");
