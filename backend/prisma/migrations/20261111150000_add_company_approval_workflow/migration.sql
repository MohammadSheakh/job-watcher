-- AlterTable
ALTER TABLE "companies" ADD COLUMN "approval_status" TEXT NOT NULL DEFAULT 'APPROVED';
ALTER TABLE "companies" ADD COLUMN "suggested_by_candidate_id" BIGINT;
ALTER TABLE "companies" ADD COLUMN "submission_notes" TEXT;
ALTER TABLE "companies" ADD COLUMN "approved_at" TIMESTAMPTZ(6);
ALTER TABLE "companies" ADD COLUMN "rejected_at" TIMESTAMPTZ(6);

-- Backfill approved_at for existing companies
UPDATE "companies" SET "approved_at" = "created_at" WHERE "approved_at" IS NULL;

-- CreateIndex
CREATE INDEX "companies_approval_status_idx" ON "companies"("approval_status");
CREATE INDEX "companies_suggested_by_candidate_idx" ON "companies"("suggested_by_candidate_id");

-- AddForeignKey
ALTER TABLE "companies" ADD CONSTRAINT "companies_suggested_by_candidate_id_fkey" FOREIGN KEY ("suggested_by_candidate_id") REFERENCES "candidates"("id") ON DELETE SET NULL ON UPDATE NO ACTION;

