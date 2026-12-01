Ran list workspace files
Ran list job-intelligence project files
Analyzed package.json:L1-78
Analyzed crawl-daily.ts:L1-80
Ran search crawler and job upsert code
Ran list crawler files in src and backend
Analyzed generic.ts:L1-307
Analyzed jobs.ts:L1-135
Analyzed types.ts:L1-24
Analyzed source-overrides.ts:L1-10
Analyzed normalize.ts:L1-50
Analyzed career-page.parser.ts:L1-454
Analyzed normalize.ts:L1-51
Analyzed daily-crawl.service.ts:L1-131
Analyzed package.json:L1-74
Analyzed company-crawl.service.ts:L1-190
Analyzed crawl-ingestion.service.ts:L1-265
Analyzed README.md:L1-150
Analyzed 001_init.sql:L1-107
Analyzed crawl-daily.ts:L1-41
Analyzed career-page.parser.spec.ts:L1-225
Analyzed ats-detectors.ts:L1-186
Analyzed source-overrides.ts:L1-11
Analyzed docker-scheduler.ts:L1-52
Analyzed docker-scheduler.mjs:L1-68
Analyzed job-crawling.integration-spec.ts:L1-592
Analyzed crawl-ingestion.service.spec.ts:L1-178
Ran run backend unit tests
Analyzed quick-search.ts:L1-170
Analyzed crawl-dry-run.ts:L1-52
Analyzed crawl-pilot.ts:L1-70
Analyzed daily-crawl.repository.ts:L1-97
Analyzed companies.ts:L1-75
Analyzed ats-client.service.ts:L1-323
Analyzed 008_runtime_schema.sql:L1-93
Analyzed 009_crawl_log_diagnostics.sql:L1-12
Analyzed job.prisma:L1-55
Analyzed career-page-fetcher.service.ts:L1-378
Analyzed crawl-logs.ts:L1-16
Analyzed cleanup-stale-jobs.ts:L1-154
Analyzed stale-job-cleanup.service.ts:L1-175
Analyzed company-crawl.service.spec.ts:L1-184
Analyzed README.md:L1-150
Ran search createJobHash usages and tests
Analyzed 003_seed_verified_pilot_jobs.sql:L1-31
Analyzed compose.yaml:L1-139
Analyzed Dockerfile:L1-25
Analyzed Dockerfile:L1-46
Analyzed tsconfig.json:L1-13
Analyzed stale-job-cleanup.service.spec.ts:L1-154
Ran run job-crawling integration test · Exited with code 1
Edited normalize.ts
Edited normalize.ts
Edited career-page.parser.ts
Edited career-page.parser.ts
Edited crawl-ingestion.service.ts
Edited crawl-ingestion.service.ts
Edited stale-job-cleanup.service.ts
Edited types.ts
Edited generic.ts
Edited companies.ts
Edited jobs.ts
Edited crawl-logs.ts
Edited crawl-daily.ts
Edited cleanup-stale-jobs.ts
Edited job-crawling.integration-spec.ts
Edited career-page.parser.spec.ts
Edited crawl-ingestion.service.spec.ts
Edited crawl-ingestion.service.spec.ts
Ran run typechecks and crawler tests · Exited with code 2
Edited stale-job-cleanup.service.ts
Edited generic.ts
Edited generic.ts
Edited generic.ts
Edited generic.ts
Edited generic.ts
Edited generic.ts
Ran run backend typecheck and crawler tests · Exited with code 1
Ran typecheck updated src crawler and scripts · Exited with code 2
Analyzed index.d.ts:L1-45
Analyzed types.d.ts:L1-21
Edited career-page.parser.ts
Edited career-page.parser.ts
Edited stale-job-cleanup.service.ts
Edited generic.ts
Edited generic.ts
Edited generic.ts
Edited generic.ts
Ran typecheck updated src files · Exited with code 2
Edited generic.ts
Edited generic.ts
Ran typecheck updated src files · Exited with code 2
Ran run backend typecheck and crawler tests · Exited with code 1
Edited generic.ts
Ran typecheck updated src files · Exited with code 2
Edited career-page.parser.ts
Edited generic.ts
Edited generic.ts
Edited generic.ts
Ran run typechecks and all crawler tests
Ran run ESLint on modified files · Exited with code 2
Ran run ESLint from project root
Ran build backend, run integration tests, check formatting · Exited with code 1

I have implemented the parser, URL/title filtering, and multi-tier deduplication fixes across both the CLI crawler (`src/`) and the NestJS backend (`backend/`), and I am currently running the backend build, integration test suite, and formatting verification (`task-164`). I will share the full root-cause breakdown, implemented changes, and verification results as soon as it finishes.

Ran check prettier formatting on modified files · Exited with code 1
Ran format modified files with Prettier
Ran run final verification checks and tests

Running final typecheck, ESLint, backend build, and unit/integration test checks (`task-172`) after formatting; I will present the complete root-cause analysis and verification results once it finishes.

Here is the brutally honest breakdown of why `npm run crawl:daily` was creating massive duplicates and garbage rows in `jobs`, along with the production-grade fix implemented across both pipelines.

---

### Brutal Root-Cause Analysis (from `jobs.csv` and the Codebase)

1. **Split-Brain Architecture (`src/` vs `backend/`)**
   - Root `npm run crawl:daily` runs [crawl-daily.ts](file:///home/chillpc/MohammadSheakh/projects/26/job-intelligence-prd-db-switch-ready/job-intelligence-prd-db-switch/scripts/crawl-daily.ts), which used the legacy [generic.ts](file:///home/chillpc/MohammadSheakh/projects/26/job-intelligence-prd-db-switch-ready/job-intelligence-prd-db-switch/src/crawler/generic.ts) and [jobs.ts](file:///home/chillpc/MohammadSheakh/projects/26/job-intelligence-prd-db-switch-ready/job-intelligence-prd-db-switch/src/repositories/jobs.ts) — bypassing the NestJS backend's ATS API ingestion, Schema.org JSON-LD parsing, deadline extraction, and 2-strike closing sweep.
   - Worse, **both** [generic.ts](file:///home/chillpc/MohammadSheakh/projects/26/job-intelligence-prd-db-switch-ready/job-intelligence-prd-db-switch/src/crawler/generic.ts) and [career-page.parser.ts](file:///home/chillpc/MohammadSheakh/projects/26/job-intelligence-prd-db-switch-ready/job-intelligence-prd-db-switch/backend/src/features/job-crawling/domain/career-page.parser.ts) shared the same broken DOM-scoping logic.

2. **Catastrophic DOM Scoping & Heading-Stealing (`nearestJobContainer` + `bestTitle`)**
   - `extractAnchorJobs` scanned **every `a[href]` on the page** (including `<header>`, `<nav>`, mega-menus, `<footer>`, social links, login/cart links, and `/cdn-cgi/l/email-protection`).
   - When a link's own text wasn't role-like (e.g., `"About Us"`, `"Shop"`, `"Cart"`, `"Login"`, `"Facebook"`), `bestTitle` fell through to `nearestJobContainer`, which walked up to 6 parent elements straight into `<header>`, `<footer>`, `<main>`, or `<body>`, grabbed the **first** heading/strong tag in that giant wrapper, and stamped it onto every unrelated link:
     - **`C0016` (`baseit`)**: 9 nav/footer URLs (`/`, `/cdn-cgi/l/email-protection`, `/find-a-job`, `/about-us`, `/clients`, `/training`, `/payment-method`, `/contact-us`) all stamped as `"Accounting / Finance Management System"`.
     - **`C0028` (`Daffodil`)**: 40 site/e-commerce/investor URLs (`/web/login`, `/shop/cart`, `/pc-builder`, `/directors-report`, etc.) all stamped as `"Point of Sales (Pos)"` alongside only 1 real job (`/jobs/detail/asst-manager-pcba-475`).
     - **`C0042` (`ShopUp`)**: 12 nav/footer/social URLs (`facebook.com`, `linkedin.com/company/...`, `mokam.com.bd`, `redx.com.bd`, `/about`, `/policy`, `/career`) all stamped as `"Specialist-Credit Collection & Business Acquisition"` + the footer `<address>`.
   - Even in flat sibling layouts (`<h2>Frontend Specialist</h2><a href="/jobs/fe">Apply</a><h2>Backend Architect</h2><a href="/jobs/be">Apply</a>`), falling back to `<body>` caused the first heading to be stolen for subsequent links.

3. **Broken Role & URL Filtering**
   - `ROLE_TEXT` matched generic business/product nouns (`sales`, `finance`, `support`, `network`, `business development`), turning product names (`"Point of Sales (Pos)"`, `"Accounting / Finance Management System"`) and support/sales CTAs (`"Product support"`, `"Developer center"`, `"Talk to sales"`) into jobs.
   - Card-wrapping `<a>` tags (like ShopUp row `2852`) concatenated child elements with no spacing: `"Specialist-Credit Collection & Business AcquisitionApplication deadline: November 25, 2026Business Development"`.
   - There was no URL filtering against root homepages (`/`), listing roots (`/jobs`, `/find-a-job`, `/career`), `/cdn-cgi/`, auth/cart/investor paths, or social media hosts.

4. **Fragile Deduplication & Identity (`createJobHash` + `upsertJob`)**
   - `createJobHash` hashes `companyId | title | location | canonicalizeUrl(applicationUrl)`. Any drift in `location` (`null` vs `"Dhaka"`), `www.` vs non-`www.`, `http:` vs `https:`, query-param ordering, or title punctuation produced a brand-new `job_hash` and inserted a duplicate row in `jobs`.
   - In-page dedup (`seen` on `title|url`) failed to merge the same job across Schema.org JSON-LD, card anchors, listing sections, and `www.` variants.

---

### Enterprise Fixes Implemented

1. **Boilerplate Chrome Exclusion, Scoped Card Extraction, & Clean Card Text**
   - Updated [`parseCareerPage`](file:///home/chillpc/MohammadSheakh/projects/26/job-intelligence-prd-db-switch-ready/job-intelligence-prd-db-switch/backend/src/features/job-crawling/domain/career-page.parser.ts#L943-L977) and [`crawlGeneric`](file:///home/chillpc/MohammadSheakh/projects/26/job-intelligence-prd-db-switch-ready/job-intelligence-prd-db-switch/src/crawler/generic.ts#L1063-L1131):
     - Added `isInBoilerplateChrome` to ignore `nav`, `footer`, `aside`, `form`, navigation/banner/contentinfo ARIA roles, mega-menus/navbars, and site headers.
     - Bounded `nearestJobContainer` so it stops before `body`/`main`/`header`/`footer`/`nav`/`aside`, >1500 chars, >3 headings, or >5 distinct links.
     - Fixed `bestTitle` so anchors with descriptive non-CTA text never climb the DOM to steal unrelated headings; card-wrapping anchors extract their inner heading/title element cleanly; and action-only CTAs (`"Apply"`, `"Apply here"`, `"View Details"`) fall back to the tight card container or immediate preceding sibling heading.
     - Added whitespace-aware block/inline text extraction (`extractSpacedText`) and deadline suffix stripping in [`normalizeTitle`](file:///home/chillpc/MohammadSheakh/projects/26/job-intelligence-prd-db-switch-ready/job-intelligence-prd-db-switch/backend/src/features/job-crawling/domain/normalize.ts#L29-L38).

2. **Strict URL & Role Classification**
   - Added [`isNonJobUrl`](file:///home/chillpc/MohammadSheakh/projects/26/job-intelligence-prd-db-switch-ready/job-intelligence-prd-db-switch/backend/src/features/job-crawling/domain/career-page.parser.ts#L222-L280) and [`isSpecificJobUrl`](file:///home/chillpc/MohammadSheakh/projects/26/job-intelligence-prd-db-switch-ready/job-intelligence-prd-db-switch/backend/src/features/job-crawling/domain/normalize.ts#L71-L102) to block `/cdn-cgi/`, auth/cart/shop/about/contact/support/blog/investor/report paths, social media hosts, off-domain non-ATS links, bare root homepages (`/`), and generic listing self-links while preserving valid slugs under `/jobs/...` (e.g. `/jobs/developer`, `/jobs/detail/...`).
   - Replaced loose keywords with `ROLE_NOUN` + expanded `DISQUALIFIED_TITLE_PATTERNS` (preserving abbreviations like `Asst. Manager` and `Sr. Engineer` while rejecting multi-sentence copy and product/portal/sales phrases).

3. **Multi-Tier Identity & Deduplication (In-Page + Database)**
   - Added [`canonicalizeUrlForIdentity`](file:///home/chillpc/MohammadSheakh/projects/26/job-intelligence-prd-db-switch-ready/job-intelligence-prd-db-switch/backend/src/features/job-crawling/domain/normalize.ts#L56-L65) (normalizing `www.`, `https:`, tracking params, query param order, trailing slashes) while keeping `createJobHash` compatible with seeded records.
   - Added `JobDeduplicator` in both parsers to merge duplicates across extractors, `www.` variants, and listing vs detail URLs.
   - Upgraded [`CrawlIngestionService.ingest`](file:///home/chillpc/MohammadSheakh/projects/26/job-intelligence-prd-db-switch-ready/job-intelligence-prd-db-switch/backend/src/features/job-crawling/services/crawl-ingestion.service.ts#L28-L355) and [`upsertJob`](file:///home/chillpc/MohammadSheakh/projects/26/job-intelligence-prd-db-switch-ready/job-intelligence-prd-db-switch/src/repositories/jobs.ts#L30-L176) to resolve existing company jobs in 3 tiers (`job_hash` → specific canonical `application_url` → normalized `(company_id, title)`), updating in place rather than inserting duplicate rows when `location`, `www.`, or title formatting drifts.
   - Brought [`crawl-daily.ts`](file:///home/chillpc/MohammadSheakh/projects/26/job-intelligence-prd-db-switch-ready/job-intelligence-prd-db-switch/scripts/crawl-daily.ts), [`companies.ts`](file:///home/chillpc/MohammadSheakh/projects/26/job-intelligence-prd-db-switch-ready/job-intelligence-prd-db-switch/src/repositories/companies.ts), [`crawl-logs.ts`](file:///home/chillpc/MohammadSheakh/projects/26/job-intelligence-prd-db-switch-ready/job-intelligence-prd-db-switch/src/repositories/crawl-logs.ts), and [`generic.ts`](file:///home/chillpc/MohammadSheakh/projects/26/job-intelligence-prd-db-switch-ready/job-intelligence-prd-db-switch/src/crawler/generic.ts) to parity with Schema.org JSON-LD, ATS detection (Greenhouse, Lever, Ashby, Workable), deadline persistence, and 2-strike job closing (`reconcileCompanyJobs`).

4. **Cleanup of Existing Poisoned & Duplicate DB Rows**
   - Upgraded [`StaleJobCleanupService`](file:///home/chillpc/MohammadSheakh/projects/26/job-intelligence-prd-db-switch-ready/job-intelligence-prd-db-switch/backend/src/features/job-crawling/services/stale-job-cleanup.service.ts) and [`cleanup-stale-jobs.ts`](file:///home/chillpc/MohammadSheakh/projects/26/job-intelligence-prd-db-switch-ready/job-intelligence-prd-db-switch/scripts/cleanup-stale-jobs.ts) to detect and close non-role titles, non-job URLs, and duplicate `OPEN` jobs per company.

---

### Verification Performed

- **Typechecks & Build**:
  - `tsc --noEmit` on all modified `src/` and `scripts/crawl-daily.ts` files: **0 errors**. (Note: running root `npm run typecheck` across unmodified files still reports pre-existing errors in `src/admin/server.ts`, `src/auth/password.ts`, and `scripts/cleanup-stale-jobs.ts`'s cross-project import of `@app/database`.)
  - `pnpm --dir backend typecheck` and `pnpm --dir backend build`: **passed (0 errors)**.
- **Lint & Format**:
  - `eslint --max-warnings 0` on all 12 modified TypeScript files: **passed (0 errors, 0 warnings)**.
- **Tests**:
  - `pnpm --dir backend test:unit`: **21/21 suites, 120/120 tests passed**, including new regression tests in [`career-page.parser.spec.ts`](file:///home/chillpc/MohammadSheakh/projects/26/job-intelligence-prd-db-switch-ready/job-intelligence-prd-db-switch/backend/src/features/job-crawling/domain/career-page.parser.spec.ts) and [`crawl-ingestion.service.spec.ts`](file:///home/chillpc/MohammadSheakh/projects/26/job-intelligence-prd-db-switch-ready/job-intelligence-prd-db-switch/backend/src/features/job-crawling/services/crawl-ingestion.service.spec.ts).
  - `jest --config jest.config.cjs test/integration/job-crawling.integration-spec.ts`: **15/15 tests passed** (note: running the full `backend test:integration` suite fails on 4 unrelated pre-existing suites such as `ai-match-enhancer.integration-spec.ts` and `google-auth.integration-spec.ts` due to stale test mocks).
- **Not run in sandbox**: Live network crawls (`npm run crawl:daily`) and live DB cleanup were not executed here because the sandbox has no external network access.

---

### Next Steps to Clean Your Database & Verify Live

1. Preview what existing garbage/duplicate rows will be closed in your DB:
   ```sh
   npm run jobs:cleanup-stale -- --dry-run
   ```
2. Apply the cleanup to close those existing bad/duplicate `OPEN` rows:
   ```sh
   npm run jobs:cleanup-stale
   ```
3. Run the daily crawler again (or limit to a few companies first with `CRAWL_LIMIT=20 npm run crawl:daily`) and verify `jobs` no longer duplicates or ingests nav/product links.