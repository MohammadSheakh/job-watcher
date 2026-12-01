
Here is the production-grade implementation of the candidate Google sign-up, admin approval workflow, and registration feature toggle, modeled directly after the enterprise patterns in [`ferio-nest-prisma`](file:///home/chillpc/MohammadSheakh/projects/26/job-intelligence-prd-db-switch-ready/ferio-nest-prisma).

---

### Architectural Review & Brutal Honest Assessment

1. **Previous Limitations**:
   * Previously, [`candidate-authentication.controller.ts`](file:///home/chillpc/MohammadSheakh/projects/26/job-intelligence-prd-db-switch-ready/job-intelligence-prd-db-switch/backend/src/features/authentication/controllers/candidate-authentication.controller.ts) only permitted Google OAuth if an administrator had already manually created the candidate account beforehand. New candidates attempting Google sign-in were flatly rejected.
   * There was no approval state machine: accounts only had an `active` boolean flag. This meant unapproved sign-ups could accidentally be included in automated crawls, AI matching sweeps, and daily email digests.
   * There was no runtime configuration switch for sign-ups.

2. **Enterprise Patterns Adopted from `ferio-nest-prisma`**:
   * **Atomic Transactional Ingestion**: User resolution, account creation, and OAuth identity binding execute in a unified database transaction (`$transaction`), eliminating race conditions and orphaned records.
   * **Strict Status Gatekeeping**: Candidate identity is decoupled into distinct approval states (`PENDING`, `APPROVED`, `REJECTED`) while keeping `active = false` for unapproved candidates. This automatically prevents crawler matching and daily notifications from touching pending accounts.
   * **Structured Rejection Logging & Domain Errors**: Emits audit logs for each stage (`PENDING_APPROVAL`, `REJECTED`, `INACTIVE`, `SIGNUP_DISABLED`, `SUB_MISMATCH`).
   * **Zero-Downtime Migration**: Database columns are backward-compatible with default values and automated backfills for existing records.

---

### System Architecture & Workflow

```
[ Candidate ] ────────> [ Google OAuth Consent ]
                             │
                             ▼
                 [ Google Callback Route ]
                             │
                  Account Exists in DB?
                  ├── YES ──> Is Approved & Active?
                  │             ├── YES ──> Issue Session Cookie & Redirect to Portal
                  │             └── NO  ──> Block with "Pending Admin Approval" Banner
                  │
                  └── NO ───> Is Candidate Sign-up Feature Enabled?
                                ├── OFF ──> Reject with "Sign-ups Closed by Administrator"
                                └── ON  ──> Transactional Creation:
                                            - Candidate (approval_status: 'PENDING', active: false)
                                            - CandidateAuth (google_sub, google_email)
                                            - Redirect to Login with "Registration Pending Approval"
                                            
                             │
                             ▼
[ Admin Dashboard ] ──> Sees Pending Candidates Alert
                             │
                    Admin Clicks "Approve"
                             │
                             ▼
               - Status -> 'APPROVED', active -> true, approved_at -> now()
               - Sends Transactional Approval Email with direct portal login button
```

---

### Key Changes Implemented

#### 1. Database Schema & Migration
* **Modular Prisma Model** in [`candidate.prisma`](file:///home/chillpc/MohammadSheakh/projects/26/job-intelligence-prd-db-switch-ready/job-intelligence-prd-db-switch/backend/prisma/schema/candidate-portal.module/candidate.prisma):
  * `approval_status String @default("APPROVED") @map("approval_status")`
  * `approved_at DateTime? @db.Timestamptz(6) @map("approved_at")`
  * `rejected_at DateTime? @db.Timestamptz(6) @map("rejected_at")`
  * Added index: `@@index([approval_status], map: "candidates_approval_status_idx")`
* **Migration SQL** in [`20261110230000_add_candidate_approval_workflow/migration.sql`](file:///home/chillpc/MohammadSheakh/projects/26/job-intelligence-prd-db-switch-ready/job-intelligence-prd-db-switch/backend/prisma/migrations/20261110230000_add_candidate_approval_workflow/migration.sql):
  * Adds columns, indexes, and automatically backfills `approved_at = created_at` for existing records.
  * Verified checksum integrity with [`check-migrations.mjs`](file:///home/chillpc/MohammadSheakh/projects/26/job-intelligence-prd-db-switch-ready/job-intelligence-prd-db-switch/backend/prisma/scripts/check-migrations.mjs).

#### 2. Runtime Setting & Toggle Flag
* **Settings Engine** in [`settings.service.ts`](file:///home/chillpc/MohammadSheakh/projects/26/job-intelligence-prd-db-switch-ready/job-intelligence-prd-db-switch/backend/src/features/settings/services/settings.service.ts):
  * Added `candidate_signup_enabled` (boolean, defaults to `true`).
  * Added fast check method `isCandidateSignupEnabled(): Promise<boolean>`.
  * Updated DTO in [`update-settings.dto.ts`](file:///home/chillpc/MohammadSheakh/projects/26/job-intelligence-prd-db-switch-ready/job-intelligence-prd-db-switch/backend/src/features/settings/dto/update-settings.dto.ts).
* **Admin Settings UI** in [`frontend/app/admin/settings/page.tsx`](file:///home/chillpc/MohammadSheakh/projects/26/job-intelligence-prd-db-switch-ready/job-intelligence-prd-db-switch/frontend/app/admin/settings/page.tsx):
  * Added an explicit toggle switch: **"Candidate Google sign-up"** with detailed administrative explanation.

#### 3. Google Sign-up & Authentication Engine
* **OAuth Handler** in [`candidate-authentication.service.ts`](file:///home/chillpc/MohammadSheakh/projects/26/job-intelligence-prd-db-switch-ready/job-intelligence-prd-db-switch/backend/src/features/authentication/services/candidate-authentication.service.ts):
  * Implemented `handleGoogleAuthentication(input: { email, sub, name? })`:
    * Resolves existing users by `google_sub` or normalized email (`email.trim().toLowerCase()`).
    * Enforces `approval_status` checks: returns `PENDING_APPROVAL`, `REJECTED`, or `INACTIVE`.
    * Checks `settings.isCandidateSignupEnabled()` before allowing new registrations. If disabled, returns `REGISTRATION_DISABLED`.
    * If enabled, executes atomic `$transaction` creating `Candidate` (`approval_status: 'PENDING', active: false`) and `CandidateAuth`.
* **OAuth Controller** in [`candidate-authentication.controller.ts`](file:///home/chillpc/MohammadSheakh/projects/26/job-intelligence-prd-db-switch-ready/job-intelligence-prd-db-switch/backend/src/features/authentication/controllers/candidate-authentication.controller.ts):
  * Updated `GET /candidate-auth/google/status` to return `{ enabled: boolean, signupEnabled: boolean }`.
  * In `GET /candidate-auth/google/callback`, routes each outcome to clear, user-friendly redirected query parameters (`?success=...`, `?info=...`, `?error=...`).
* **Candidate Login UI** in [`frontend/app/candidate/login/page.tsx`](file:///home/chillpc/MohammadSheakh/projects/26/job-intelligence-prd-db-switch-ready/job-intelligence-prd-db-switch/frontend/app/candidate/login/page.tsx):
  * Handles success, informational, and error banners cleanly.
  * Dynamically renders contextual helper text based on whether registration is enabled or paused by the admin.

#### 4. Admin Candidate Approval & Email Notification
* **Admin Candidate Operations** in [`admin-candidates.service.ts`](file:///home/chillpc/MohammadSheakh/projects/26/job-intelligence-prd-db-switch-ready/job-intelligence-prd-db-switch/backend/src/features/admin-operations/services/admin-candidates.service.ts):
  * `create(...)`: Admin-created candidates are automatically initialized as `approval_status: 'APPROVED'` and `approved_at: new Date()`.
  * `list(statusFilter?)`: Supports filtering by `pending`, `active`, and `inactive`.
  * `approve(id)`: Sets `approval_status = 'APPROVED'`, `active = true`, `approved_at = new Date()`, and dispatches a branded transactional approval email.
  * `reject(id)`: Sets `approval_status = 'REJECTED'`, `active = false`, `rejected_at = new Date()`, and revokes active server session tokens immediately.
  * `sendApprovalEmail(...)`: Generates high-quality HTML & plain text transactional email with a direct CTA button to the candidate portal login. Respects the global `emailEnabled` setting and handles SMTP errors gracefully without crashing the approval action.
* **Admin Controller** in [`admin-candidates.controller.ts`](file:///home/chillpc/MohammadSheakh/projects/26/job-intelligence-prd-db-switch-ready/job-intelligence-prd-db-switch/backend/src/features/admin-operations/controllers/admin-candidates.controller.ts):
  * Exposed `POST /admin/candidates/:id/approve` and `POST /admin/candidates/:id/reject`.
* **Admin Dashboard UI**:
  * **Dashboard Overview** ([`admin/page.tsx`](file:///home/chillpc/MohammadSheakh/projects/26/job-intelligence-prd-db-switch-ready/job-intelligence-prd-db-switch/frontend/app/admin/page.tsx)): Displays live pending approval alert banner with count and 1-click review link; displays Google Sign-up status card in the Controls section.
  * **Candidates List** ([`admin/candidates/page.tsx`](file:///home/chillpc/MohammadSheakh/projects/26/job-intelligence-prd-db-switch-ready/job-intelligence-prd-db-switch/frontend/app/admin/candidates/page.tsx)): Added "⚠️ Pending Approval" filter with count, glowing amber status badge, and immediate 1-click **"Approve"** and **"Reject"** buttons.
  * **Candidate Details** ([`admin/candidates/[id]/page.tsx`](file:///home/chillpc/MohammadSheakh/projects/26/job-intelligence-prd-db-switch-ready/job-intelligence-prd-db-switch/frontend/app/admin/candidates/[id]/page.tsx)): Added a dedicated pending registration action banner at the top of the profile with **"Approve & Send Email"** and **"Reject"** buttons.

---

### Verification & Test Results

1. **Unit Test Suite**:
   * Created [`candidate-authentication.service.spec.ts`](file:///home/chillpc/MohammadSheakh/projects/26/job-intelligence-prd-db-switch-ready/job-intelligence-prd-db-switch/backend/src/features/authentication/services/candidate-authentication.service.spec.ts) covering approved authentication, pending approval blocks, rejected blocks, inactive blocks, sign-up disabled blocks, atomic pending registration, and sub conflict checks.
   * Created [`admin-candidates.service.spec.ts`](file:///home/chillpc/MohammadSheakh/projects/26/job-intelligence-prd-db-switch-ready/job-intelligence-prd-db-switch/backend/src/features/admin-operations/services/admin-candidates.service.spec.ts) covering approval updates, email notifications, failure resilience, rejection session invalidation, and admin creation auto-approval.
   * **Result**: **18 passed test suites, 101/101 tests passed**.
2. **Linting & Code Quality**:
   * ESLint executed with strict rules (`--max-warnings 0`) across backend: **0 errors, 0 warnings**.
3. **Type Safety**:
   * TypeScript compiler check (`tsc --noEmit`): **0 errors**.
4. **Frontend Production Build**:
   * Next.js 15 production build (`next build`): **Compiled successfully (20/20 static and dynamic routes)**.