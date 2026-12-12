-- Product cost update: reviewed prices uploaded from a CSV (Puja 12-12-2026). Additive only.
CREATE TABLE IF NOT EXISTS "ProductCostReviewPrice" (
    "code" TEXT NOT NULL,
    "cost" DOUBLE PRECISION,
    "usd" DOUBLE PRECISION,
    "basis" TEXT,
    "note" TEXT,
    "reject" BOOLEAN NOT NULL DEFAULT false,
    "fileName" TEXT NOT NULL,
    "uploadedBy" TEXT NOT NULL,
    "uploadedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ProductCostReviewPrice_pkey" PRIMARY KEY ("code")
);
