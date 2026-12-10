# Neon production migration audit — `20261210000000_add_role_based_onboarding`

> **Status: PREPARED. Production execution STOPPED.** Nothing in this document
> has touched Neon. Run only after explicit authorization, on a backup, against
> a non-production Neon branch first. **No `prisma migrate reset`, no `db push`,
> no `migrate deploy` against production in this session.**

## Target migration

File: `backend/prisma/migrations/20261210000000_add_role_based_onboarding/migration.sql`
(also inspected `schema.prisma`, full migration history, local fresh-DB replay).

## SQL inventory (no destructive statements)

```sql
ALTER TABLE "User" ADD COLUMN "passwordIsTemporary" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "Company" ADD COLUMN "ice" TEXT;
ALTER TABLE "Company" ADD COLUMN "email" TEXT;
CREATE UNIQUE INDEX "Company_ice_key" ON "Company"("ice") WHERE "ice" IS NOT NULL;
CREATE UNIQUE INDEX "Company_email_key" ON "Company"("email") WHERE "email" IS NOT NULL;
CREATE TABLE "PasswordResetToken" (...);
CREATE INDEX "PasswordResetToken_userId_idx" ...;
CREATE UNIQUE INDEX "PasswordResetToken_tokenHash_key" ...;
ALTER TABLE "PasswordResetToken" ADD CONSTRAINT ... FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE;
```

(Actual shipped migration uses `WHERE "ice" IS NOT NULL` partial unique on the
two new columns — harmless because the columns are created empty in the same
migration; PostgreSQL unique indexes permit multiple NULLs anyway. Prisma
schema `@unique` + extra `@@index` drift items found are **non-blocking**;
no committed migration was rewritten.)

- **No `DROP`, `DELETE`, `TRUNCATE`, `UPDATE`, `INSERT`, `RENAME`.**
- **No** type changes on existing columns, no column removal, no table removal.
- `PasswordResetToken` `ON DELETE CASCADE` removes reset-token rows only when
  the owning user is deleted.
- `User.passwordIsTemporary` `NOT NULL DEFAULT false` → PostgreSQL backfills
  existing users as `false`, no data loss.
- `Company.ice` / `Company.email` add **NULL**; existing rows unaffected.
- Password reset token model additive. `PasswordResetToken.createdAt` column is
  created by this migration; Prisma schema maps it.

## Compatibility analysis (static + local fresh-DB replay verified)

- Fresh scratch PostgreSQL DB: **all 6 migrations apply in order**; Prisma
  schema diff afterwards shows no pending changes from THIS migration
  (only pre-existing `FileStore.key` `@@index` + `@unique` redundancy).
- `prisma validate` passes.
- `User`/`Company` existing rows: no required new values (`ice`/`email`
  nullable; `passwordIsTemporary` has server-side default).
- Uniqueness on `Company.ice` + `Company.email`: newly created empty columns;
  safe unless `20261210000000` was already applied with pre-populated
  duplicates (see checks below + checksum note).
- Foreign keys reference `User.id` (existing PK); no orphan inserts.
- Migration ordering: `20261210000000...` after `20261206000000_add_filestore`,
  before any later migrations; no later migration depends on it in-tree.
- **Checksum caution:** if any environment already applied a copy of
  `20261210000000`, do not edit it retroactively. Apply only `migrate deploy`
  of the committed version and verify `_prisma_migrations` checksum.

## Production schema comparison — NOT performed

Cannot compare against Neon production `information_schema`, `_prisma_migrations`,
or current `Company` data without connecting; **requires explicit authorization
+ a read-only Neon inspection / Neon restore-branch rehearsal.** Provide the
read-only checks below.

## Data integrity verification queries (read-only; run on Neon restore branch or read-only session)

```sql
-- 1) Basic counts
SELECT COUNT(*) AS company_count FROM "Company";
SELECT COUNT(*) AS user_count   FROM "User";
SELECT COUNT(*) AS recruiter_count FROM "RecruiterProfile";

-- 2) Migration history
SELECT migration_name, finished_at, rolled_back_at, checksum
FROM _prisma_migrations ORDER BY started_at;

-- 3) Is this migration already applied?
SELECT * FROM _prisma_migrations
WHERE migration_name = '20261210000000_add_role_based_onboarding';

-- 4) If columns exist (migration already applied), check duplicate ICE / email
SELECT "ice", COUNT(*) FROM "Company"
WHERE "ice" IS NOT NULL GROUP BY "ice" HAVING COUNT(*) > 1;
SELECT "email", COUNT(*) FROM "Company"
WHERE "email" IS NOT NULL GROUP BY "email" HAVING COUNT(*) > 1;

-- 5) Nullability / existing data after applying on a branch
SELECT COUNT(*) AS rows_with_ice FROM "Company" WHERE "ice" IS NOT NULL;
SELECT COUNT(*) AS rows_with_email FROM "Company" WHERE "email" IS NOT NULL;

-- 6) Orphan checks (after applying)
SELECT COUNT(*) FROM "PasswordResetToken" prt
LEFT JOIN "User" u ON u.id = prt."userId" WHERE u.id IS NULL;

-- 7) Foreign keys / indexes / constraints
SELECT conname, conrelid::regclass, pg_get_constraintdef(oid)
FROM pg_constraint WHERE conrelid = '"PasswordResetToken"'::regclass;
SELECT indexname, indexdef FROM pg_indexes WHERE tablename IN ('Company','User','PasswordResetToken');

-- 8) Existing recruiter relationships intact
SELECT COUNT(*) FROM "RecruiterProfile" rp
LEFT JOIN "Company" c ON c.id = rp."companyId" WHERE c.id IS NULL;   -- expect 0
SELECT COUNT(*) FROM "RecruiterProfile" rp
LEFT JOIN "User" u ON u.id = rp."userId" WHERE u.id IS NULL;       -- expect 0
```

## Backup instructions

1. **Neon Point-in-Time Recovery** enabled on production project.
2. Create a **Neon restore branch / child branch** at a recent restore point;
   rehearse `migrate deploy` + checks on the branch first.
3. **`pg_dump`** (or Neon export) snapshot of the production `public` schema
   before migrating; store encrypted; verify restore on a scratch DB.
4. Confirm no other deploy already auto-ran `migrate deploy` before authorized.

## Exact production command (only after authorization)

```powershell
cd backend
# Neon pooled + direct, sslmode=require, session only — never commit
$env:DATABASE_URL="<neon pooled url>"
$env:DIRECT_URL="<neon direct url>"

npx prisma migrate deploy      # ONLY this. No reset / no db push.
npx prisma migrate status
npx prisma generate            # local client regen (already in build)
```

Render `start` already runs `prisma migrate deploy` on boot; manual run is for
pre-verification. Verify `GET /health`, `/health/db`, run the read-only checks
above. Clean up session env vars.

## Rollback & recovery strategy

- **Preferred:** Neon **restore branch / PITR restore** to pre-migration point,
  or `pg_dump` restore; redeploy previous backend commit pinned to previous
  migration set; `npx prisma migrate resolve --rolled-back
  20261210000000_add_role_based_onboarding` only if needed after confirming
  what (if anything) applied.
- **Reverse SQL** (last resort, only with authorization + verified no data
  depends on new columns; NOT to be run blindly):

```sql
DROP TABLE IF EXISTS "PasswordResetToken";
ALTER TABLE "Company" DROP COLUMN IF EXISTS "email";
ALTER TABLE "Company" DROP COLUMN IF EXISTS "ice";
ALTER TABLE "User" DROP COLUMN IF EXISTS "passwordIsTemporary";
-- Remove the applied row from _prisma_migrations ONLY per Prisma recovery docs.
```

- Because migration is **additive**, application rollback alone (redeploy
  previous commit) would leave harmless extra columns; `passwordIsTemporary`
  would just remain `false`. Schema checksum: restore the **original**
  `migration.sql` content if any env had applied it before later edits; this
  session did not rewrite any committed migration.

## Findings

- No destructive SQL. No required backfill. No existing-record conflicts
  provable offline; run read-only checks + Neon-branch rehearsal before prod.
- Pre-existing non-blocking drift (not this migration): `FileStore.key`
  `@unique` + `@@index([key])`; original `Company` `@@index` + `@unique`
  pairs; `PasswordResetToken` `@@index([tokenHash])` + `@unique`; verified
  non-blocking for `migrate deploy`. Left unmodified.
- `PasswordResetToken.createdAt` schema mapping added; column already in SQL.
- Local `hireflow` + `hireflow_test` received the migration; **Neon
  untouched**.
