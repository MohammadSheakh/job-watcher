Analyzed package.json:L1-74
Analyzed build-prisma-schemaV2.js:L1-50
Analyzed migrate-dev.mjs:L1-28
Analyzed check-migrations.mjs:L1-34

Here is the complete, production-grade guide for developing features, updating Prisma schemas, running migrations, and deploying changes in this project.

---

### The 5-Step Lifecycle (Quick Reference)

```
1. Edit Modular Schema ──> 2. Sync & Generate Client ──> 3. Migrate DB ──> 4. Test & Lint ──> 5. Deploy / Rebuild
   backend/prisma/schema/     pnpm prisma:sync               pnpm prisma:        pnpm test:unit       docker compose up -d
   *.module/*.prisma                                         migrate:deploy      pnpm typecheck       --build
```

---

### Step 1: Modifying Prisma Schemas (Modular Fragments)

In this project, Prisma schemas are **modular** and split into domain folders under `backend/prisma/schema/`:
- `backend/prisma/schema/company-intelligence.module/company.prisma`
- `backend/prisma/schema/candidate-portal.module/candidate.prisma`
- `backend/prisma/schema/job-crawling.module/job.prisma`
- etc.

> [!IMPORTANT]
> **Do not edit `backend/prisma/schema.prisma` directly.** It is an automatically compiled artifact. Always edit the individual `.prisma` files inside `backend/prisma/schema/`.

---

### Step 2: Compiling the Schema & Regenerating the Prisma Client

After modifying any `.prisma` file, compile the unified schema and regenerate TypeScript types for `@prisma/client`:

```bash
# From the backend directory:
cd backend
pnpm run prisma:sync
```
*(Or from the repository root: `pnpm prisma:sync`)*

**What `pnpm run prisma:sync` does under the hood:**
1. `prisma:schema:build`: Combines all `backend/prisma/schema/**/*.prisma` files into `backend/prisma/schema.prisma`.
2. `prisma:generate`: Generates updated TypeScript types in `@prisma/client` so NestJS and Next.js get instant autocompletion and type-safety.

---

### Step 3: Database Migrations (Dev vs Production/Neon)

#### A. In Local Development (Creating a new migration)
To create a new migration SQL file and apply it to your local database:

```bash
cd backend
pnpm run prisma:migrate:dev --name your_migration_name
```
**What this script (`migrate-dev.mjs`) automatically does:**
1. Compiles the modular schema.
2. Runs `prisma migrate dev` to generate `backend/prisma/migrations/<timestamp>_<name>/migration.sql`.
3. Automatically updates `migration-checksums.json` with the new file's SHA-256 hash.

#### B. In Production / Neon Database (Deploying pending migrations)
When running against a remote database (like Neon DB) or in CI/CD:

```bash
# 1. Check if the database is in sync:
cd backend
pnpm run prisma:migrate:status

# 2. Apply all pending migrations safely:
pnpm run prisma:migrate:deploy
```

> [!TIP]
> If a migration SQL file's whitespace is altered (e.g., by running Prettier or manual editing), update the SHA-256 checksum manifest with:
> ```bash
> node prisma/scripts/check-migrations.mjs --update
> ```

---

### Step 4: Quality Gates (Typecheck, Lint & Tests)

Before committing or deploying, run the project's quality checks:

```bash
cd backend

# 1. Typecheck TypeScript (zero errors)
pnpm run typecheck

# 2. Run ESLint (enforces formatting and architectural rules)
pnpm run lint

# 3. Auto-fix linting issues
pnpm run lint:fix

# 4. Run backend unit tests
pnpm run test:unit

# 5. Check migration integrity
pnpm run prisma:migrations:check
```

For the frontend:
```bash
cd frontend
pnpm run typecheck
pnpm run lint
pnpm run build
```

---

### Step 5: Building & Deploying Containers (Docker Compose)

Once database migrations and code changes are tested, deploy the containers with Docker Compose:

```bash
# From the repository root:
# 1. Rebuild and restart both backend and frontend with zero downtime:
docker compose -f compose.neon.yaml up -d --build backend frontend

# 2. Check container status:
docker ps

# 3. View live logs:
docker logs -f job-intelligence-backend-1
docker logs -f job-intelligence-frontend-1
```

---

### Command Cheat Sheet (`backend/package.json`)

| Command | Purpose | When to Use |
|---|---|---|
| `pnpm run prisma:sync` | Builds `schema.prisma` and runs `prisma generate` | Whenever you edit any `.prisma` file |
| `pnpm run prisma:migrate:dev` | Generates a new migration SQL and updates checksums | Adding new tables or columns in development |
| `pnpm run prisma:migrate:status` | Checks if the remote DB has pending migrations | Troubleshooting missing columns or DB drift |
| `pnpm run prisma:migrate:deploy` | Applies unapplied migrations to the production DB | Deploying to Neon or server release |
| `pnpm run prisma:migrations:check` | Validates migration files against `migration-checksums.json` | Pre-deployment gate to prevent schema tampering |
| `pnpm run typecheck` | Validates TypeScript types across the entire backend | Before committing code |
| `pnpm run test:unit` | Executes Jest unit test suites | Verifying business logic |
| `pnpm run dev` | Starts NestJS in hot-reload watch mode | Everyday local development |