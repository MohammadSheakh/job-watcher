
### Feature Implementation Summary: Candidate Company Suggestions with Admin Verification & Pre-Approval Editing

We have designed, implemented, and verified an end-to-end, production-grade **Company Submission & Approval Lifecycle** across both the NestJS backend and Next.js frontend, strictly adhering to the **Ferio Design System** guidelines.

---

### 1. Architecture & Workflow Overview

```
[Candidate Portal]
      │
      ▼
Suggest Company Modal (+ Suggest Company)
      │  POST /candidate/companies/suggest
      ▼
Prisma DB (`approval_status: 'PENDING'`, `active: false`, `suggested_by_candidate_id: candidateId`)
      │
      ├──> Hidden from Public Catalog (`active: true, approval_status: 'APPROVED'`)
      └──> Visible to Candidate under "My Suggestions" tab with `⏳ Pending Review` status
               │
               ▼
      [Admin Operations Console]
               │
               ├──> 1. Counter & Badge in Header: "Pending Approval (N)"
               ├──> 2. Filter Tab & Dropdown: approvalStatus filter
               ├──> 3. Quick Table Actions: "Review & Edit" or instant "✓ Approve"
               │
               ▼
      [Admin Review & Edit Page] (/admin/companies/[id])
               │
               ├──> Candidate Submission Banner: shows submitter details & candidate notes
               ├──> Edit Before Approval: edit company name, career URL, website, categories, tech stack, location, notes
               ├──> Form Actions:
               │       ├── "Save company" (saves all edits while preserving/changing status)
               │       ├── "✓ Approve & Make Public" (activates, sets to MONITOR_READY, publishes)
               │       └── "Decline" (opens modal to record optional decline reason)
               │
               ▼
      [Approved & Live]
               │
               ├──> `approval_status: 'APPROVED'`, `active: true`, `approved_at: now()`
               ├──> Publicly searchable by all candidates in Verified Directory
               └──> Queued for automated crawler monitoring
```

---

### 2. Key Components & Implementation Details

#### **Backend (`NestJS` + `Prisma`)**
- **Schema Migration**:
  - `backend/prisma/schema/company-intelligence.module/company.prisma`: Added `approval_status` (`APPROVED` default, `PENDING`, `REJECTED`), `suggested_by_candidate_id`, `submission_notes`, `approved_at`, `rejected_at`, relation to `Candidate`, and database index on `[approval_status]`.
  - Migration: `20261111150000_add_company_approval_workflow` verified via `check-migrations.mjs` (5 migration artifacts intact).
- **Candidate Endpoints**:
  - `POST /candidate/companies/suggest`: Validates company name, checks case-insensitive name uniqueness, generates `c_${slug}`, creates company with `approval_status: 'PENDING'`, `active: false`, and links the candidate's personal pipeline tracking state to `PLANNING`.
  - `GET /candidate/companies/my-submissions`: Lists all companies suggested by the candidate with approval status, timestamps, and notes.
  - `GET /candidate/companies`: Enforces `where: { active: true, approval_status: 'APPROVED' }`, guaranteeing unapproved companies remain 100% invisible to the public.
- **Admin Endpoints**:
  - `GET /admin/companies/pending-approval/count`: Real-time count of pending suggestions.
  - `POST /admin/companies/:id/approve`: Activates company, sets `approval_status: 'APPROVED'`, `approved_at: new Date()`, calculates `recommended_action: MONITOR_READY` if career URL is present, and clears manual review flags.
  - `POST /admin/companies/:id/reject`: Sets `approval_status: 'REJECTED'`, `active: false`, and records decline reason.
  - `PUT /admin/companies/:id`: Allows editing all fields before or during approval.

#### **Frontend (`Next.js` + `Ferio Design System`)**
- [**SuggestCompanyModal**](file:///home/chillpc/MohammadSheakh/projects/26/job-intelligence-prd-db-switch-ready/job-intelligence-prd-db-switch/frontend/lib/suggest-company-modal.tsx):
  - Accessible modal dialog with managed keyboard focus, Escape listener, backdrop dismissal, category multi-select chips, submission validation, loading spinner, and success confirmation view.
- [**Candidate Companies Page**](file:///home/chillpc/MohammadSheakh/projects/26/job-intelligence-prd-db-switch-ready/job-intelligence-prd-db-switch/frontend/app/candidate/companies/page.tsx):
  - Added **"+ Suggest Company"** button in header.
  - Added **"Verified Directory"** vs **"My Suggestions"** tab switcher.
  - "My Suggestions" tab displays all submitted companies with real-time status badges (`⏳ Pending Review`, `✓ Approved & Public`, `✕ Declined`) and submission notes.
- [**Admin Companies List Page**](file:///home/chillpc/MohammadSheakh/projects/26/job-intelligence-prd-db-switch-ready/job-intelligence-prd-db-switch/frontend/app/admin/companies/page.tsx):
  - Added **"Pending Approval"** button in the header action bar with a count badge.
  - Added **Approval status filter dropdown** (`All`, `Approved`, `Pending approval`, `Rejected`).
  - Rows display `Pending` amber status badges and show candidate attribution (`Candidate: John Doe`).
  - Added inline **"Review & Edit"** and 1-click **"✓ Approve"** action buttons with optimistic table updates.
- [**Admin Company Detail Page**](file:///home/chillpc/MohammadSheakh/projects/26/job-intelligence-prd-db-switch-ready/job-intelligence-prd-db-switch/frontend/app/admin/companies/[id]/page.tsx):
  - Prominent **Candidate Submission Approval Banner**: displays candidate name, email, submission notes, and prompt informing admin they can edit before approving.
  - Admin can edit name, website, career URL, LinkedIn URL, location, tech stack, categories, research action, or notes.
  - Action buttons: **"Save company"**, **"✓ Approve & Make Public"**, and **"Decline"** (with optional rejection reason modal).

---

### 3. Verification & Quality Gates

| Check | Scope | Result |
|---|---|---|
| **Unit Tests** | Backend (`21 test suites`, `116 tests`) | **116 passed, 0 failed** |
| **Prisma Migrations** | `check-migrations.mjs` SHA-256 integrity | **Passed (5 artifacts)** |
| **Backend TypeScript** | `pnpm typecheck` (`tsc --noEmit`) | **0 errors** |
| **Backend Lint** | `pnpm lint` (ESLint strict) | **0 warnings, 0 errors** |
| **Frontend TypeScript** | `pnpm typecheck` (`tsc --noEmit`) | **0 errors** |
| **Frontend Lint** | `pnpm lint` (ESLint strict) | **0 warnings, 0 errors** |
| **Frontend Build** | `next build` (all 20 static & dynamic routes) | **100% compiled successfully** |
| **Code Formatting** | Prettier | **100% compliant** |