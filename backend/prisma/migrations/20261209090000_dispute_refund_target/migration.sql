-- CreateEnum
CREATE TYPE "DisputeRefundTarget" AS ENUM ('RENT', 'DEPOSIT');

-- AlterTable
ALTER TABLE "disputes" ADD COLUMN "refundTarget" "DisputeRefundTarget";

-- Backfill resolved refunds. A deposit charge is one whose capture event names
-- the dispute, or (admin close-outs, and rows from before that event existed)
-- one whose amount is the deposit charge recorded on a booking with a
-- captured deposit. Every other resolved refund was a rent refund.
UPDATE "disputes" d
SET "refundTarget" = 'DEPOSIT'
FROM "bookings" b
WHERE d."bookingId" = b."id"
  AND d."status" = 'RESOLVED_REFUND'
  AND (
    EXISTS (
      SELECT 1 FROM "booking_events" e
      WHERE e."bookingId" = d."bookingId"
        AND e."type" = 'DEPOSIT_CAPTURE_REQUESTED'
        AND e."metadata"->>'disputeId' = d."id"
    )
    OR (b."depositStatus" = 'CAPTURED' AND d."refundAmountCents" IS NOT NULL AND d."refundAmountCents" = b."depositCaptureCents")
  );

UPDATE "disputes"
SET "refundTarget" = 'RENT'
WHERE "status" = 'RESOLVED_REFUND' AND "refundTarget" IS NULL;
