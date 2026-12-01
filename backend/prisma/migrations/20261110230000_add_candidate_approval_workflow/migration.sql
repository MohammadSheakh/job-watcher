-- AlterTable
ALTER TABLE "candidates" ADD COLUMN "approval_status" TEXT NOT NULL DEFAULT 'APPROVED';
ALTER TABLE "candidates" ADD COLUMN "approved_at" TIMESTAMPTZ(6);
ALTER TABLE "candidates" ADD COLUMN "rejected_at" TIMESTAMPTZ(6);

-- Backfill approved_at for existing candidates
UPDATE "candidates" SET "approved_at" = "created_at" WHERE "approved_at" IS NULL;

-- CreateIndex
CREATE INDEX "candidates_approval_status_idx" ON "candidates"("approval_status");

