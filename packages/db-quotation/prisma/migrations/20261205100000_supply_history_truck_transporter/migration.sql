-- SupplyHistoryItem: truck number and transporter code from the SALE BILL sheet (TRUCKNO, TRPT_CODE). Additive only; no backfill.

-- AlterTable
ALTER TABLE "SupplyHistoryItem" ADD COLUMN "truckNo" TEXT;
ALTER TABLE "SupplyHistoryItem" ADD COLUMN "transporterCode" TEXT;
