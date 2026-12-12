-- Product cost update (Puja 12-12-2026): settings + dry-run / apply runs. Additive only.
CREATE TABLE IF NOT EXISTS "ProductCostSetting" (
    "key" TEXT NOT NULL,
    "value" TEXT NOT NULL,
    "note" TEXT,
    "updatedBy" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ProductCostSetting_pkey" PRIMARY KEY ("key")
);

CREATE TABLE IF NOT EXISTS "ProductCostRun" (
    "id" TEXT NOT NULL,
    "mode" TEXT NOT NULL,
    "trigger" TEXT NOT NULL,
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "finishedAt" TIMESTAMP(3),
    "by" TEXT NOT NULL,
    "dryRunId" TEXT,
    "usdInrRbi" DOUBLE PRECISION,
    "summary" JSONB,
    "rows" JSONB,
    "error" TEXT,
    "appliedAt" TIMESTAMP(3),
    "appliedBy" TEXT,

    CONSTRAINT "ProductCostRun_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "ProductCostRun_startedAt_idx" ON "ProductCostRun"("startedAt");
