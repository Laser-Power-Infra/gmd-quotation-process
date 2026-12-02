-- CreateTable
CREATE TABLE "MasterAuditLog" (
    "id" TEXT NOT NULL,
    "at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "master" TEXT NOT NULL,
    "recordKey" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "field" TEXT,
    "oldValue" TEXT,
    "newValue" TEXT,
    "by" TEXT NOT NULL,

    CONSTRAINT "MasterAuditLog_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "MasterAuditLog_master_recordKey_idx" ON "MasterAuditLog"("master", "recordKey");

-- CreateIndex
CREATE INDEX "MasterAuditLog_at_idx" ON "MasterAuditLog"("at");
