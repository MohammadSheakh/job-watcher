-- AlterTable
ALTER TABLE "companies" ADD COLUMN "crawl_failed" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "companies" ADD COLUMN "crawl_failure_count" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "companies" ADD COLUMN "last_crawl_error" TEXT;
ALTER TABLE "companies" ADD COLUMN "last_crawl_failed_at" TIMESTAMPTZ(6);

-- CreateIndex
CREATE INDEX "companies_crawl_failed_idx" ON "companies"("crawl_failed");

