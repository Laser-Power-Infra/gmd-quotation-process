-- CreateTable
CREATE TABLE "UtilityApproval" (
    "id" TEXT NOT NULL,
    "sl" INTEGER NOT NULL,
    "utilityCode" TEXT NOT NULL,
    "utilityName" TEXT NOT NULL,
    "state" TEXT,
    "approvalType" TEXT,
    "scope" TEXT,
    "firstApproval" TEXT,
    "validTill" TEXT,
    "applicationMode" TEXT,
    "portalContact" TEXT,
    "applicationStatus" TEXT NOT NULL DEFAULT 'Not started',
    "applicationNote" TEXT,
    "applicationDate" TEXT,
    "applicationRefNo" TEXT,
    "feePaid" DOUBLE PRECISION,
    "nextAction" TEXT,
    "remarks" TEXT,
    "letterLinks" TEXT,
    "schemeProjects" TEXT,
    "portalsVisible" TEXT,
    "portalCheck" TEXT,
    "renewalOnline" TEXT,
    "renewalRoute" TEXT,
    "agentCanDo" TEXT,
    "pujaIntervention" TEXT,
    "pujaAction" TEXT,
    "followUpOwner" TEXT,
    "nextFollowUpDate" TEXT,
    "updatedBy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "UtilityApproval_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "UtilityProjectApproval" (
    "id" TEXT NOT NULL,
    "sl" INTEGER NOT NULL,
    "utilityCode" TEXT,
    "utilityName" TEXT,
    "state" TEXT,
    "scheme" TEXT NOT NULL,
    "contractor" TEXT,
    "poRef" TEXT,
    "whatApproved" TEXT,
    "approvedOn" TEXT,
    "approvedBy" TEXT,
    "copyLink" TEXT,
    "source" TEXT,
    "status" TEXT,
    "nextAction" TEXT,
    "contractNo" TEXT,
    "drawingNo" TEXT,
    "updatedBy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "UtilityProjectApproval_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "UtilityFollowUp" (
    "id" TEXT NOT NULL,
    "ref" TEXT NOT NULL,
    "dateRaised" TEXT,
    "utilityCode" TEXT,
    "item" TEXT,
    "action" TEXT NOT NULL,
    "who" TEXT,
    "mode" TEXT,
    "dueDate" TEXT,
    "status" TEXT NOT NULL DEFAULT 'Open',
    "lastUpdate" TEXT,
    "nextFollowUp" TEXT,
    "remarks" TEXT,
    "updatedBy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "UtilityFollowUp_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "UtilityFollowUpLog" (
    "id" TEXT NOT NULL,
    "followUpId" TEXT NOT NULL,
    "ref" TEXT NOT NULL,
    "utilityCode" TEXT,
    "status" TEXT NOT NULL,
    "lastUpdate" TEXT,
    "nextFollowUp" TEXT,
    "remarks" TEXT,
    "by" TEXT NOT NULL,
    "at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "UtilityFollowUpLog_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "UtilityPujaAction" (
    "id" TEXT NOT NULL,
    "no" INTEGER NOT NULL,
    "what" TEXT NOT NULL,
    "why" TEXT,
    "dueBy" TEXT,
    "reply" TEXT,
    "status" TEXT NOT NULL DEFAULT 'Open',
    "updatedBy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "UtilityPujaAction_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "UtilityMessageLog" (
    "id" TEXT NOT NULL,
    "at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "day" TEXT NOT NULL,
    "person" TEXT NOT NULL,
    "channel" TEXT NOT NULL,
    "to" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "error" TEXT,
    "body" TEXT NOT NULL,

    CONSTRAINT "UtilityMessageLog_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "UtilitySetting" (
    "key" TEXT NOT NULL,
    "value" TEXT NOT NULL,
    "updatedBy" TEXT NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "UtilitySetting_pkey" PRIMARY KEY ("key")
);

-- CreateIndex
CREATE UNIQUE INDEX "UtilityApproval_sl_key" ON "UtilityApproval"("sl");

-- CreateIndex
CREATE INDEX "UtilityApproval_utilityCode_idx" ON "UtilityApproval"("utilityCode");

-- CreateIndex
CREATE INDEX "UtilityApproval_validTill_idx" ON "UtilityApproval"("validTill");

-- CreateIndex
CREATE UNIQUE INDEX "UtilityProjectApproval_sl_key" ON "UtilityProjectApproval"("sl");

-- CreateIndex
CREATE INDEX "UtilityProjectApproval_utilityCode_idx" ON "UtilityProjectApproval"("utilityCode");

-- CreateIndex
CREATE INDEX "UtilityProjectApproval_contractNo_idx" ON "UtilityProjectApproval"("contractNo");

-- CreateIndex
CREATE UNIQUE INDEX "UtilityFollowUp_ref_key" ON "UtilityFollowUp"("ref");

-- CreateIndex
CREATE INDEX "UtilityFollowUp_status_idx" ON "UtilityFollowUp"("status");

-- CreateIndex
CREATE INDEX "UtilityFollowUp_utilityCode_idx" ON "UtilityFollowUp"("utilityCode");

-- CreateIndex
CREATE INDEX "UtilityFollowUpLog_followUpId_at_idx" ON "UtilityFollowUpLog"("followUpId", "at");

-- CreateIndex
CREATE INDEX "UtilityFollowUpLog_utilityCode_at_idx" ON "UtilityFollowUpLog"("utilityCode", "at");

-- CreateIndex
CREATE UNIQUE INDEX "UtilityPujaAction_no_key" ON "UtilityPujaAction"("no");

-- CreateIndex
CREATE INDEX "UtilityMessageLog_day_person_idx" ON "UtilityMessageLog"("day", "person");

