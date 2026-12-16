-- CreateTable
CREATE TABLE "DrawingFollowUp" (
    "contractNo" TEXT NOT NULL,
    "approvalNeeded" TEXT NOT NULL DEFAULT 'Yes',
    "hold" TEXT NOT NULL DEFAULT 'No',
    "drawingNo" TEXT,
    "submittedOn" TEXT,
    "contactName" TEXT,
    "toEmail" TEXT,
    "ccEmail" TEXT,
    "remindersSent" INTEGER NOT NULL DEFAULT 0,
    "lastReminderOn" TEXT,
    "remarks" TEXT,
    "updatedBy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "DrawingFollowUp_pkey" PRIMARY KEY ("contractNo")
);

-- CreateTable
CREATE TABLE "DrawingFollowUpLog" (
    "id" TEXT NOT NULL,
    "at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "day" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "error" TEXT,
    "toEmail" TEXT NOT NULL,
    "contracts" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "subject" TEXT NOT NULL,
    "body" TEXT NOT NULL,

    CONSTRAINT "DrawingFollowUpLog_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DrawingFollowUpSetting" (
    "key" TEXT NOT NULL,
    "value" TEXT NOT NULL,
    "updatedBy" TEXT NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "DrawingFollowUpSetting_pkey" PRIMARY KEY ("key")
);

-- CreateIndex
CREATE INDEX "DrawingFollowUpLog_day_idx" ON "DrawingFollowUpLog"("day");
