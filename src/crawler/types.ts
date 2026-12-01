export interface CompanyForCrawl {
  id: string;
  name: string;
  careerUrl: string;
  websiteUrl?: string | null;
  lastCheckedAt?: Date | null;
}

export interface CrawledJob {
  companyId: string;
  title: string;
  location?: string;
  applicationUrl: string;
  description?: string;
  sourceUrl?: string;
  deadline?: Date | null;
}

export interface CrawlResult {
  companyId: string;
  requestedUrl: string;
  finalUrl: string;
  httpStatus: number;
  pageHash: string;
  noOpeningsSignal: boolean;
  crawlerType?: string;
  durationMs?: number;
  jobs: CrawledJob[];
}
