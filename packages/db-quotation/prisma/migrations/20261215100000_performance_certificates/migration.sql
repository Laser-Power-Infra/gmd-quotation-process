-- Performance Certificates (B09). Additive only.
CREATE TABLE "PcOrder" (
    "id" TEXT NOT NULL,
    "sourceKey" TEXT NOT NULL,
    "slNo" INTEGER,
    "party" TEXT NOT NULL,
    "partyOrderNo" TEXT,
    "orderDateText" TEXT,
    "erpContractNo" TEXT,
    "invoiceNos" TEXT,
    "firstSupply" DATE,
    "lastSupply" DATE,
    "itemsSupplied" TEXT,
    "state" TEXT,
    "utility" TEXT,
    "consignee" TEXT,
    "deliveryDestination" TEXT,
    "project" TEXT,
    "warrantyText" TEXT,
    "termMonths" INTEGER,
    "termSource" TEXT NOT NULL DEFAULT 'default',
    "periodEnd" DATE,
    "skip" BOOLEAN NOT NULL DEFAULT false,
    "route" TEXT,
    "epcEmail" TEXT,
    "epcContact" TEXT,
    "deptContact" TEXT,
    "deptEmail" TEXT,
    "deptPhone" TEXT,
    "epcMailSentOn" DATE,
    "epcWhatsappSentOn" DATE,
    "deptMailSentOn" DATE,
    "deptWhatsappSentOn" DATE,
    "remindersSent" INTEGER NOT NULL DEFAULT 0,
    "nextReminder" DATE,
    "status" TEXT NOT NULL DEFAULT 'Pending',
    "letterRef" TEXT,
    "threadId" TEXT,
    "certificateLink" TEXT,
    "certificateFileName" TEXT,
    "certificateReceivedOn" DATE,
    "bgNo" TEXT,
    "publishOnWebsite" BOOLEAN NOT NULL DEFAULT false,
    "remarks" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "updatedBy" TEXT,

    CONSTRAINT "PcOrder_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "PcAnnexureItem" (
    "id" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "invoiceNos" TEXT,
    "supplyDate" DATE,
    "item" TEXT NOT NULL,
    "size" TEXT,
    "pressureRating" TEXT,
    "ratingSource" TEXT,
    "qty" DECIMAL(65,30),
    "uom" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "updatedBy" TEXT,

    CONSTRAINT "PcAnnexureItem_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "PcMessageLog" (
    "id" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "channel" TEXT NOT NULL,
    "mode" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "recipients" TEXT,
    "subject" TEXT,
    "textSent" TEXT,
    "messageId" TEXT,
    "threadId" TEXT,
    "error" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PcMessageLog_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "PcEditLog" (
    "id" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "field" TEXT NOT NULL,
    "oldValue" TEXT,
    "newValue" TEXT,
    "userId" TEXT,
    "userName" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PcEditLog_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "PcSetting" (
    "key" TEXT NOT NULL,
    "value" TEXT NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PcSetting_pkey" PRIMARY KEY ("key")
);

CREATE UNIQUE INDEX "PcOrder_sourceKey_key" ON "PcOrder"("sourceKey");
CREATE INDEX "PcOrder_status_idx" ON "PcOrder"("status");
CREATE INDEX "PcOrder_periodEnd_idx" ON "PcOrder"("periodEnd");
CREATE INDEX "PcOrder_nextReminder_idx" ON "PcOrder"("nextReminder");
CREATE INDEX "PcOrder_party_idx" ON "PcOrder"("party");
CREATE INDEX "PcAnnexureItem_orderId_idx" ON "PcAnnexureItem"("orderId");
CREATE INDEX "PcMessageLog_orderId_createdAt_idx" ON "PcMessageLog"("orderId", "createdAt");
CREATE INDEX "PcEditLog_orderId_createdAt_idx" ON "PcEditLog"("orderId", "createdAt");

ALTER TABLE "PcAnnexureItem" ADD CONSTRAINT "PcAnnexureItem_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "PcOrder"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "PcMessageLog" ADD CONSTRAINT "PcMessageLog_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "PcOrder"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "PcEditLog" ADD CONSTRAINT "PcEditLog_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "PcOrder"("id") ON DELETE CASCADE ON UPDATE CASCADE;

INSERT INTO "PcSetting" ("key", "value") VALUES
  ('mode', 'dry'),
  ('whatsapp', 'off'),
  ('skip_parties', '["G V P R ENGINEERS LIMITED","GVPR","LASER POWER & INFRA","DALUI VALVES & ENGINEERING","GM DALUI","G.M. DALUI"]');
