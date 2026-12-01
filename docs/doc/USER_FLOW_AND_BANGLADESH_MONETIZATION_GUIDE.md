# Job Intelligence: Deep Architectural Flow, Operational Matrix & Bangladesh Monetization Blueprint

---

## 1. Executive Summary & Platform Reality Check

**Job Intelligence** is not a generic, noisy job board or a basic web scraper. It is a **curated, high-precision Job Intelligence & Candidate Pipeline Engine** designed specifically for tech talent.

Unlike traditional platforms (like BDJobs or LinkedIn) where listings are flooded with hundreds of unqualified applicants within hours, Job Intelligence focuses on the **"Hidden Job Market"**:
1. Direct monitoring of official company career pages and enterprise ATS endpoints (Greenhouse, Lever, Workday, BambooHR, SmartRecruiters, etc.).
2. Deterministic, multi-vector candidate matching (skills, expertise, work mode, location, hard exclusions, and company domain).
3. Personal candidate pipeline tracking (Planning, Applied, and Blacklisting).
4. Full administrative governance over company datasets, crawling cycles, job lifecycles (soft/hard deletion), candidate access approvals, and system AI/SMTP controls.

---

## 2. Deep-Level Actual User Flows

```
                                  ┌────────────────────────────────┐
                                  │       Curated Data Input       │
                                  │ (Companies, Career URLs, ATS)  │
                                  └───────────────┬────────────────┘
                                                  │
                                                  ▼
                                  ┌────────────────────────────────┐
                                  │   Daily Crawler Engine (06:15) │
                                  │  (Cheerio HTTP + Playwright)   │
                                  └───────────────┬────────────────┘
                                                  │
                                                  ▼
                                  ┌────────────────────────────────┐
                                  │       Job Intelligence DB      │
                                  │   (Neon PostgreSQL Database)   │
                                  └───────┬───────────────┬────────┘
                                          │               │
                     ┌────────────────────┴───┐       ┌───┴────────────────────┐
                     ▼                        ▼       ▼                        ▼
           ┌───────────────────┐    ┌───────────────────┐    ┌───────────────────┐
           │    Admin Portal   │    │  Matching Engine  │    │ Candidate Portal  │
           │  (/admin/*)       │    │  (Deterministic)  │    │  (/candidate/*)   │
           └───────────────────┘    └─────────┬─────────┘    └───────────────────┘
                                              │
                                              ▼
                                    ┌───────────────────┐
                                    │ Email & Digest    │
                                    │ (SMTP / Cron)     │
                                    └───────────────────┘
```

---

### A. What the Admin Can Do (Operations & Intelligence)

The Administrator operates via `/admin/*`, secured by HTTP Basic Authentication and persisted session tokens. The admin is responsible for platform curation, data hygiene, and system health.

```
+---------------------------------------------------------------------------------------+
|                                     ADMIN CONSOLE                                     |
+-------------------+--------------------+--------------------+---------------------+
| Company Intel     | Job Lifecycle      | Crawler Engine     | Candidate Ops       |
| - Curate dataset  | - Browse openings  | - Run daily cron   | - Approval workflow |
| - Tag Tech/Domain | - Filter 4 vectors | - ATS auto-detect  | - Manual onboarding |
| - NHPF handling   | - Soft delete/arch | - Playwright SPA   | - Email dispatch    |
| - LinkedIn review | - Hard delete/purg | - Stale cleanup    | - Quota control     |
+-------------------+--------------------+--------------------+---------------------+
```

#### 1. Operations Dashboard (`/admin`)
* **KPI Metrics**: Real-time view of monitored Companies, Monitor-Ready Companies, Total Jobs in Database, Active `OPEN` Jobs, Active Candidates, Notifications Dispatched, and 24-hour Crawler Failures.
* **Control Status**: Live toggles showing whether AI semantic matching is active (with daily token limits) and SMTP email dispatch status.
* **Crawler Telemetry Table**: Real-time inspection of recent crawler runs with timestamps, HTTP status codes, job counts, and error summaries.

#### 2. Company Intelligence Hub (`/admin/companies`)
* **Company Profiles**: Manage company records (legal name, official website, dedicated career page URL, corporate domain).
* **Multi-Category Tagging**: Categorize employers across three distinct dimensions:
  * **Technology**: Node.js, Python, React, Go, AWS, Docker, Kubernetes, etc.
  * **Domain**: Fintech, Healthtech, E-commerce, Edtech, SaaS, AI/ML, Logistics, etc.
  * **Sector**: Product Company, Software Outsourcing Agency, Banking & Financial Institution, Startup, Enterprise.
* **Workflow Status Management**:
  * `MONITOR_READY`: Verified career page ready for automatic daily crawling.
  * `NHPF` (*No Hiring Page Found*): Flags companies undergoing manual research; excluded from automated crawl sweeps to prevent wasted HTTP resources.
* **LinkedIn Enrichment**: Automated and batch scrapers to fetch employee count, headquarters, company description, and career URL validation via LinkedIn publicly accessible metadata.

#### 3. Job Inventory & Lifecycle Suite (`/admin/jobs` & Dashboard)
* **Catalog Exploration**: Filter discovered vacancies across title, company, skills, location, work mode, and category scopes.
* **Enterprise Job Lifecycle Suite**:
  * **Soft Delete (Archive)**: Transitions all active `OPEN` vacancies to `CLOSED`. Preserves historical records, job hashes, candidate bookmarks, and notification logs. Prepares the database for a fresh crawl where live career postings automatically flip back to `OPEN`, leaving dead postings closed.
  * **Hard Delete (Purge)**: Permanently eradicates all job records inside a database transaction with a 60-second timeout. Automatically cascades through linked category mappings and candidate notification records. Requires typing `DELETE ALL JOBS` as an explicit safety mechanism.
  * **Reopen / Restore**: Quick action to un-archive closed jobs back to `OPEN` in case an administrator triggered soft deletion by mistake before a crawl.

#### 4. Crawler Operations & Stale Job Hygiene (`/admin/crawl-logs`)
* **Automated Daily Crawls**: Runs on schedule (configured for 06:15 Asia/Dhaka) or manually via CLI (`pnpm crawl:daily`).
* **Crawler Adapters**:
  * Standard Cheerio HTTP extractor for server-rendered HTML.
  * Headless Playwright Chromium renderer for modern JavaScript SPAs.
  * ATS detectors for Greenhouse, Lever, Workday, BambooHR, SmartRecruiters, and Ashby.
* **Stale Job Sweep (`pnpm jobs:cleanup-stale`)**: Automated heuristic detection that closes jobs with expired application deadlines, disqualified conversational titles (e.g., *"Why join us"*, *"Our perks"*), or generic homepage links.

#### 5. Candidate Governance & Approval Pipeline (`/admin/candidates`)
* **Approval Workflow**: Candidates signing up via Google or email can be gated behind an approval workflow (`PENDING`, `APPROVED`, `REJECTED`, `INACTIVE`).
* **One-Click Actions**:
  * **Approve**: Activates candidate account and immediately triggers a welcoming SMTP notification.
  * **Reject**: Blocks access and notifies candidate of application denial.
* **Manual Provisioning**: Admin can manually create candidate accounts with pre-hashed default passwords (`asdfasdf`), forcing a password update upon first login.

#### 6. Settings & System Administration (`/admin/settings`)
* **AI Provider Tuning**: Configure OpenAI or Google Gemini LLM API keys, daily token limits, and minimum match confidence thresholds.
* **Candidate Quota Management**: Configure maximum daily on-demand Quick Searches (standard vs AI-assisted) to prevent system abuse.
* **SMTP Gateway**: Configure host, port, credentials, and from-address for digest emails.

---

### B. What the Candidate Can Do (Job Hunting & Pipeline)

Candidates access the platform through `/candidate/*`, designed with the Ferio grayscale aesthetic for zero-distraction productivity.

```
+---------------------------------------------------------------------------------------+
|                                   CANDIDATE PORTAL                                    |
+-------------------+--------------------+--------------------+---------------------+
| Authentication    | Profile Engine     | Jobs Explorer      | Application Pipeline|
| - Google OAuth    | - Skills & Stack   | - Infinite scroll  | - Track: Planning   |
| - Password login  | - Preferred Modes  | - Sticky dock bar  | - Track: Applied    |
| - Approval check  | - Hard Exclusions  | - 0-100% Match     | - Blacklist company |
| - Password update | - Threshold filter | - Direct ATS apply | - Interview notes   |
+-------------------+--------------------+--------------------+---------------------+
```

#### 1. Onboarding & Authentication
* **Sign In Options**: Password authentication or Google OAuth SSO.
* **Approval Gate**: If registration approval is active, newly registered candidates see a branded **"Account Pending Approval"** holding screen until an administrator grants access.
* **First-Login Security**: Accounts initialized with default passwords must immediately configure a new secure password.

#### 2. Candidate Profile & Preference Vectors (`/candidate/profile`)
Candidates configure their career parameters to power the matching engine:
* **Core Expertise & Skills**: Candidate inputs primary languages and frameworks (e.g. `Node.js`, `TypeScript`, `React`, `PostgreSQL`, `Docker`).
* **Location & Work Mode Preferences**:
  * Work modes: `Remote`, `Hybrid`, `Onsite`.
  * Preferred cities: Dhaka, Chittagong, Remote Worldwide, etc.
* **Hard Exclusion Masks (Non-Negotiables)**:
  * Excluded sectors (e.g., gambling, gaming, specific agencies).
  * Excluded technologies or locations.
  * Hard exclusions guarantee a matching score of 0% and prevent notifications regardless of AI recommendations.
* **Match Threshold**: Setting a minimum bar (e.g., 70%) to filter out irrelevant roles.

#### 3. High-Performance Jobs Explorer (`/candidate/jobs`)
* **Infinite Scroll & Dockable Bar**: Smooth scrolling with an always-accessible bottom pagination dock displaying loaded count, page jump controls, and a toggle button to pin/unpin the bar.
* **Deterministic Match Scoring (0–100%)**:
  * Instant percentage score indicating how closely each opening matches the candidate's exact profile.
  * Semantic breakdown tags: highlights overlapping skills, matched titles, and category contexts.
* **One-Click Actions on Openings**:
  * **Direct Apply**: Direct deep-link redirect to the official employer career portal/ATS application page (skips middlemen).
  * **Add to Pipeline**: Saves role directly into personal tracking.
  * **Blacklist Employer**: Flags company as `EXCLUDED`; immediately removes all current and future postings from that employer.

#### 4. Company Directory & Intelligence (`/candidate/companies`)
* **Verified BD & Global Employers**: Explore companies actively hiring in tech.
* **Company Status Tagging**: Set personal status to `Planning`, `Applied`, or `Blacklist`.
* **Private Notes**: Log recruiter contacts, interview stages, salary quotes, and re-apply cooldown counters.

#### 5. Personal Application Pipeline (`/candidate/pipeline`)
* **Kanban-Style Tracker**: Full visibility over applications in progress.
* **Deduplicated Records**: Eliminates disorganized Google Sheets/Notion tables by linking application records directly to live job hashes.

#### 6. Quick Search (On-Demand Intelligence)
* Perform real-time on-demand crawls of specific companies or keywords without waiting for the daily scheduled morning sweep.
* Enforced by daily quota limits to preserve server resources.

#### 7. Automated Email Digest Alerts
* Receives a curated morning email digest summarizing newly discovered jobs matching their profile score threshold.

---

### C. What is the Developer's Work? (Engineering & Maintenance)

The engineering team is responsible for system reliability, parser resilience, database performance, and algorithm refinement.

```
+---------------------------------------------------------------------------------------+
|                                    DEVELOPER SCOPE                                    |
+-------------------+--------------------+--------------------+---------------------+
| Architecture      | Crawler Engine     | Database & Neon    | Matching & AI       |
| - NestJS 11 Core  | - Cheerio parsers  | - Modular Prisma   | - Matcher algorithm |
| - Next.js 15 App  | - Playwright pool  | - Neon serverless  | - LLM prompt tuning |
| - Monorepo pnpm   | - ATS adaptors     | - DB-switching CLI | - Redis rate limits |
| - TypeScript 5.9  | - Anti-bot ethics  | - Keyset indexes   | - Zero-downtime CI  |
+-------------------+--------------------+--------------------+---------------------+
```

#### 1. Monorepo Architecture & Codebase Maintenance
* **Backend**: NestJS 11 with Fastify/Express, dependency injection, and modular domain architecture (`features/job-crawling`, `features/admin-operations`, `features/candidate-portal`, `features/matching`, `features/settings`).
* **Frontend**: Next.js 15 App Router (`app/admin/*`, `app/candidate/*`) with server/client boundaries, React 19, and Tailwind CSS adhering to the Ferio grayscale design system.
* **Type Safety**: End-to-end TypeScript compilation (`pnpm typecheck`), ESLint, and Prettier formatting across both packages.

#### 2. Database Engineering & Schema Consolidation
* **Prisma Schema Modularization**: Schemas are separated across domain modules in `backend/prisma/schema/*.prisma` and stitched together using build scripts (`node prisma/scripts/build-prisma-schemaV2.js`).
* **Dual Database Portability**:
  * Local Docker PostgreSQL for isolated offline development.
  * Neon Serverless Cloud PostgreSQL for production hosting with connection pooling.
  * Seamless database switching scripts (`pnpm switch-db`, `start-neon`, `start-local`).
* **Keyset Pagination & Index Optimization**: Optimizing queries on BigInt primary keys, status indexes, and unique `jobHash` lookups to handle 100,000+ vacancies without table scans.

#### 3. Crawler Engineering & ATS Adaptor Maintenance
* **Custom Parser Engineering**: Writing and updating Cheerio extraction selectors for unique, unconventional career pages across Bangladeshi tech agencies.
* **Headless Browser Resource Management**: Managing Playwright Chromium worker lifecycles, memory consumption, browser reuse, and SPA wait-for-selector timeouts.
* **Ethical Crawling Standards**: Maintaining robots.txt compliance, randomized polite request pacing, anti-bot detection mitigation without violating terms of service, and accurate crawl log recording.

#### 4. Matching Algorithm & Intelligence Optimization
* **Deterministic Rule Engine**: Maintaining and tuning `matcher.ts`:
  * Jaccard token similarity for skills.
  * Title semantic weighting.
  * Hard exclusion mask evaluations.
  * Context bonus calculations for company domain relevance.
* **Optional LLM Enhancements**: Integrating Gemini 2.5 Flash / OpenAI APIs for structured skill extraction and edge-case classification when heuristics are ambiguous.

#### 5. DevOps, Daemons & Infrastructure
* **Process Management**: Orchestrating background workers and schedulers (`crawl:daily`, `notify:daily`, `jobs:cleanup-stale`).
* **Rate Limiting & Caching**: Maintaining Redis-backed sliding window rate limiters (`@RateLimit`) to safeguard endpoints from DDoS and scraping attempts.
* **Deployment Automation**: Docker Compose configurations, environment parity, and Cloudflare Tunnel integration for secure ingress without public IP exposure.

---

## 3. Bangladesh Market Analysis & Monetization Blueprint

### A. The Bangladeshi Tech Landscape: The Core Problem

The recruitment ecosystem in Bangladesh is severely fragmented:

| Channel | Current Reality in Bangladesh |
| :--- | :--- |
| **BDJobs** | Designed 20 years ago for general administration, government, bank, and garment jobs. Tech job tagging is virtually non-existent, search is broken, and listings are cluttered with spam and expired posts. Experienced developers avoid BDJobs entirely. |
| **LinkedIn BD** | Severe applicant saturation. Any software role posted in Dhaka receives **600 to 1,200+ applicants within 48 hours**. 90% of applicants are unqualified, creating a massive resume filter barrier for recruiters while qualified engineers get lost in the noise. |
| **Direct Career Portals** | **The true tech hiring hub in BD.** Companies like bKash, Pathao, Chaldal, ShopUp, Brain Station 23, Enosis, Cefalo, Kaz Software, Therap, TigerIT, BJIT, Orbitax, and Kona SL post openings on their own career sites/ATS weeks before posting anywhere else—and often **never post on BDJobs**. |
| **Global Remote Market** | Bangladeshi software developers, DevOps engineers, and UI/UX designers have a massive demand for foreign remote roles paying in USD/EUR ($1,000 to $5,000/month). Finding verified international companies that hire in UTC+6 timezone without local agency cuts is extremely tedious. |

---

### B. Is This Project Feasible for Monetization in Bangladesh?

### **Honest Verdict: YES, Highly Feasible — With the Right Pricing & Payment Channels.**

Attempting to charge Bangladeshi software developers \$29/month via a US Stripe credit card form will fail, because:
1. Credit card penetration in BD is under 4%.
2. Most junior-to-mid engineers do not hold dual-currency passports/cards.
3. Pricing must align with local willingness to pay.

**However, when localized, developers WILL eagerly pay if:**
1. Payments are frictionless via **bKash, Nagad, Rocket, or local debit cards** (via SSLCommerz, Shurjopay, or Aamarpay).
2. The pricing offers a micro-subscription model (e.g., **299 BDT to 499 BDT / month**—the price of a single coffee or burger in Gulshan/Dhanmondi).
3. The platform delivers an **"Unfair Advantage"** (alerting them to high-paying or direct ATS openings 24–48 hours before they hit LinkedIn).

---

### C. Concrete Monetization Models (Actionable Plan)

```
                               ┌────────────────────────────────────────────────────────┐
                               │           MONETIZATION REVENUE STREAMS                 │
                               └──────────────────────────┬─────────────────────────────┘
                                                          │
                    ┌─────────────────────────────────────┴─────────────────────────────────────┐
                    ▼                                                                           ▼
      ┌───────────────────────────┐                                               ┌───────────────────────────┐
      │  B2C (Candidate Revenue)  │                                               │   B2B (Employer Revenue)  │
      └─────────────┬─────────────┘                                               └─────────────┬─────────────┘
                    │                                                                           │
        ┌───────────┴───────────┐                                                   ┌───────────┴───────────┐
        ▼                       ▼                                                   ▼                       ▼
┌───────────────┐       ┌───────────────┐                                   ┌───────────────┐       ┌───────────────┐
│ Pro Hunter    │       │ Remote Global │                                   │ Featured Post │       │ Direct Sourcing│
│ Subscription  │       │ Pass (USD)    │                                   │ (30 Days)     │       │ Bounty Fee    │
│ 349 BDT / mo  │       │ 999 BDT / mo  │                                   │ 4,999 BDT     │       │ 10% 1st Month │
└───────────────┘       └───────────────┘                                   └───────────────┘       └───────────────┘
```

#### 1. Model 1: Candidate "Unfair Advantage" Pro Pass (B2C Subscription)
* **Free Tier (Freemium Hook)**:
  * Browse jobs with a 48-hour delay.
  * Basic match score.
  * Track up to 5 companies in the pipeline.
  * Standard daily search.
* **Pro Tier (349 BDT / month or 2,999 BDT / year via bKash/Nagad)**:
  * **Zero-Delay Alerts**: Instant Telegram and WhatsApp bot notification within 5 minutes of a direct company career page posting a job.
  * **Direct ATS URL Access**: One-click bypass to internal application tracking links.
  * **Unlimited Company Pipeline**: Track unlimited employers, write private notes, and receive automated reminders when application deadlines approach.
  * **Verified Salary Bracket Estimates**: Community and historical salary data for BD tech roles.

* **Revenue Projection (Model 1)**:
  * 1,500 active subscribers × 349 BDT/month = **~523,500 BDT / month (~$4,350 USD/month)** with minimal server overhead.

#### 2. Model 2: Curated USD Remote Jobs Tier (B2C Premium)
* **Target Audience**: Mid-to-senior engineers, DevOps, and Tech Leads aiming for foreign remote contracts paying \$1,500–\$5,000/month.
* **Pricing**: **999 BDT / month** or **2,499 BDT / quarter**.
* **Value Provided**:
  * Crawls foreign remote-first tech hubs (US, UK, UAE, Singapore, Germany) specifically filtered for companies that legally hire contractors in Bangladesh / Asia timezones.
  * Pre-screened for real USD/EUR payouts (no equity-only or unpaid test projects).
  * Direct founder/hiring manager LinkedIn profiles attached to postings.

* **Revenue Projection (Model 2)**:
  * 300 senior remote hunters × 999 BDT/month = **~299,700 BDT / month (~$2,500 USD/month)**.

#### 3. Model 3: AI Resume & ATS Match Scoring (High-Margin Add-on)
* **Pricing**: **199 BDT per resume scan** or **1,499 BDT for an ATS Resume Overhaul Package**.
* **How It Works**:
  * Candidate uploads their resume in PDF format.
  * The system extracts resume skills using the existing Gemini/OpenAI integration and runs a side-by-side gap analysis against the target job posting.
  * Delivers an exact checklist: *"Your resume is missing: Docker, Redis, Microservices architecture. Add these to increase ATS score from 58% to 88%."*

#### 4. Model 4: B2B Featured Job Listings & Direct Sourcing (Employer Revenue)
* **Featured Job Postings**: **4,999 BDT per 30-day listing**.
  * Featured banner on the candidate dashboard.
  * Targeted email digest push to candidates with match scores > 80%.
* **Curated Talent Sourcing (Recruiter Bounty)**:
  * Local software houses struggle to hire mid-to-senior engineers and frequently pay recruitment agencies 1 to 2 months' salary.
  * Job Intelligence charges a flat **10% of the first month's salary** upon successful placement from the pre-vetted approved candidate pool.

---

### D. Technical & Strategic Implementation Roadmap

To transition this platform into a revenue-generating business in Bangladesh, execute the following technical phases:

```
┌────────────────────────────────────────────────────────────────────────────────────────┐
│                                   EXECUTION ROADMAP                                    │
├─────────────────────┬─────────────────────┬─────────────────────┬──────────────────────┤
│ Phase 1: Local Pay  │ Phase 2: Bot Comms  │ Phase 3: AI Scanner │ Phase 4: BD Launch   │
│ - SSLCommerz /      │ - Telegram bot API  │ - PDF resume upload │ - Campus ambassadors │
│   Aamarpay gateway  │ - WhatsApp alerts   │ - ATS keyword score │ - BD tech communities│
│ - bKash / Nagad IPN │ - Zero-delay push   │ - Skill gap report  │ - Founder webinars   │
└─────────────────────┴─────────────────────┴─────────────────────┴──────────────────────┘
```

#### Phase 1: Local Payment Gateway Integration
* Integrate **SSLCommerz**, **Aamarpay**, or direct **bKash Merchant API**.
* Implement an automated Instant Payment Notification (IPN) webhook in NestJS:
  ```
  POST /api/payments/bkash/callback
  ```
* Automatically toggle candidate `isPro: true` and set subscription renewal timestamps in PostgreSQL upon successful transaction.

#### Phase 2: Instant Alert Delivery via Telegram / WhatsApp
* In Bangladesh, developers check Telegram and WhatsApp significantly faster than personal email.
* Create a dedicated **Job Intelligence Telegram Bot**:
  * Candidate links their Telegram handle in `/candidate/profile`.
  * As soon as the daily crawler (or quick search) detects a match > 80%, the bot dispatches an immediate interactive message with one-click apply buttons.

#### Phase 3: ATS Resume Matcher Feature
* Add a `ResumeUpload` component in Next.js.
* In the backend, parse PDF text using `pdf-parse` and leverage Google Gemini 2.5 Flash to compute ATS keyword density and candidate-job alignment.

#### Phase 4: Go-To-Market (GTM) Strategy for Bangladesh
1. **Target Developer Communities**: Launch in groups like *Bangladesh Software Engineers*, *Devs of Bangladesh*, *Dhaka Java User Group*, *React Bangladesh*, and University CS alumni circles (BUET, DU, IUT, NSU, BRACU, AIUB).
2. **Freemium Viral Tool**: Offer a free tool: *"Free BD Tech ATS Resume Checker"* or *"Bangladesh Tech Hiring Index 2026"* to capture initial candidate signups.
3. **Curate the Top 250 BD Tech Employers**: Ensure crawler monitors every notable local software house and fintech startup (Brain Station 23, Enosis, bKash, Kaz, Therap, Pathao, Chaldal, Cefalo, Kona SL, TigerIT, Selise, etc.).

---

## 4. Architectural Summary

| Dimension | Implementation Details |
| :--- | :--- |
| **Backend** | NestJS 11, Node.js, Fastify/Express, Prisma ORM, Redis sliding window rate limits |
| **Frontend** | Next.js 15 (App Router), React 19, Tailwind CSS, Ferio grayscale UI system |
| **Database** | PostgreSQL on Neon Serverless (Cloud) + Docker PostgreSQL (Local offline) |
| **Crawler Engine** | Cheerio HTTP fetcher + Playwright Chromium headless worker + Stale heuristics |
| **Intelligence** | Deterministic matching engine (skills, title, experience, exclusions) + Optional Google Gemini LLM |
| **Target Market** | Bangladesh Tech Professionals, Global Remote Job Seekers & Local Tech Employers |
| **Primary Monetization** | bKash/Nagad Micro-subscriptions (349 BDT/mo Pro, 999 BDT/mo Remote) + B2B Sourcing |

