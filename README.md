# Baklay Butuan Backend

NestJS REST API for **Baklay Butuan**, a travel directory, review, and booking platform for Butuan City (ITE 18, CSU CCIS). Clients browse categorized listings, save and visit places, book, send inquiries, and write reviews with photos. Establishment accounts manage their own listings, answer inquiries, and handle bookings.

The full specification is `.claude/skills/baklay-butuan-backend/SKILL.md`. This README covers running, testing, deploying, and restoring the API.

```
Nuxt ──HTTPS + JWT──▶ NestJS (Render) ──Prisma──▶ Supabase PostgreSQL
                               └──supabase-js──▶ Supabase Storage (images)
```

| Concern | Choice |
|---|---|
| Framework | NestJS 11, strict TypeScript (CommonJS) |
| ORM | Prisma ORM 7 (pinned `^7`), `@prisma/adapter-pg` |
| Database | PostgreSQL on Supabase (`baklay-dev` for development, `baklay-prod` for Render) |
| Auth | JWT access token (1 day), bcrypt cost 12; admin = email on `ADMIN_EMAILS` |
| Images | Local disk in development, Supabase Storage bucket `baklay-images` in production |
| Docs | Swagger UI at `/api/docs`, OpenAPI JSON at `/api/docs-json` |
| Runtime | Node.js 22 (≥ 22.12, < 23) |

## Local setup

1. Install Node 22: `nvm install 22` then `nvm use 22`.
2. Clone the repository and install:
   ```bash
   git clone https://github.com/zymmaki/baklay-butuan-backend.git
   cd baklay-butuan-backend
   npm ci
   npm run prisma:generate
   ```
3. Copy `.env.example` to `.env` and fill it in with **`baklay-dev`** values (see the table below). Never put `baklay-prod` values in `.env`.
4. Seed the database (idempotent; safe to re-run): `npm run db:seed`. It creates the four categories, the admin accounts, and in development the sample accounts `owner@example.com` and `client@example.com` with fake listings.
5. Start the API: `npm run start:dev`. Then check `http://localhost:3001/api/health` returns `{"status":"ok"}` and open Swagger at `http://localhost:3001/api/docs`.

## Environment variables

Validated at startup (`src/config/env.validation.ts`); the app refuses to start when a required one is missing. Keep real values only in `.env` (gitignored), in `.env.production.local` (gitignored, Dev A only), and in the Render dashboard.

| Variable | Required | Example | Secret |
|---|---|---|---|
| `NODE_ENV` | yes | `development` / `production` | no |
| `PORT` | no (Render injects it) | `3001` | no |
| `DATABASE_URL` | yes | Supabase transaction pooler, port 6543, `?pgbouncer=true` | **yes** |
| `DIRECT_URL` | for the Prisma CLI and seed | Supabase session pooler, port 5432 | **yes** |
| `JWT_SECRET` | yes | 64+ random characters | **yes** |
| `JWT_EXPIRES_IN` | yes | `1d` | no |
| `CORS_ORIGINS` | yes | `http://localhost:3000` (comma-separated) | no |
| `STORAGE_DRIVER` | yes | `local` (dev) / `supabase` (Render) | no |
| `PUBLIC_BASE_URL` | when `local` | `http://localhost:3001` | no |
| `UPLOAD_DIR` | when `local` | `uploads` | no |
| `SUPABASE_URL` | when `supabase` | `https://<ref>.supabase.co` | no |
| `SUPABASE_SERVICE_ROLE_KEY` | when `supabase` | service-role key (server only, never in Nuxt) | **yes** |
| `SUPABASE_BUCKET` | when `supabase` | `baklay-images` | no |
| `ADMIN_EMAILS` | yes | `admin@example.com` (comma-separated) | no |
| `SEED_ADMIN_PASSWORD` | seed only | set locally; change after first login | **yes** |

Generate a JWT secret with `node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"`.

## npm scripts

| Script | What it does |
|---|---|
| `npm run start:dev` | dev server with watch |
| `npm run build` / `npm run lint` | compile to `dist/` / ESLint with fixes |
| `npm test` | unit tests (services, validators, utils) |
| `npm run test:e2e` | end-to-end tests against `baklay-dev` (needs `npm run db:seed` first) |
| `npm run db:seed` | idempotent seed |
| `npm run prisma:generate` | regenerate the Prisma client (Prisma 7 does not do it automatically) |
| `npm run db:migrate -- --name <change>` | new migration on `baklay-dev` (**Dev A only**) |
| `npm run db:deploy` | apply committed migrations (runs on Render inside `npm run start:render`) |

After pulling a merge that changed dependencies or the schema: `npm ci`, then `npm run prisma:generate`.

Never run `prisma db push` or `prisma migrate reset`. The schema is final; any change goes through `prisma migrate`, run by Dev A.

## Testing

- **Unit:** `npm test`.
- **e2e:** `npm run test:e2e`. Specs live in `test/<module>.e2e-spec.ts`, create their own `a.`/`b.`-tagged users and data, and clean up after themselves. `/auth/*` is throttled at 10 requests per minute per IP, so keep each spec under that.
- **Postman:** two collections, one per developer, sharing the environment `postman/baklay-local.postman_environment.json`:
  - `postman/baklay-butuan.postman_collection.json` (Dev A): health, categories, establishments, reviews; Data Validation V07–V24, V33–V34.
  - `postman/dev-b.postman_collection.json` (Dev B): auth, users, saved places, bookings, inquiries; Data Validation V01–V06, V25–V32.
  - Together their `Data Validation` folders cover every V-row of SKILL.md section 7.7 (the final-presentation demo).
  - Dev A's collection has the folders `00 Setup`, one per module, `Authentication and authorization`, `Data Validation`, `Error cases`, and `99 Cleanup`, which deletes everything the run created.
  - Every response is also checked for the error shape `{ status_code, message, timestamp }` on 4xx/5xx and for the absence of `password_hash`.
  - Fill in `admin_email` and `admin_password` in your **local copy** of the environment (never commit them). In the Postman app, set **Settings → General → Working directory** to the `postman/` folder so the upload fixtures resolve.
  - Run it with the Collection Runner, or from the `postman/` folder with newman:
    ```bash
    npx newman run baklay-butuan.postman_collection.json -e baklay-local.postman_environment.json \
      --env-var admin_email=<admin email> --env-var admin_password=<seed admin password> --working-dir .
    ```
  - Run the other collection the same way, swapping the file name. `/auth/*` allows 10 requests per minute per IP, so wait a minute between runs.
  - To refresh request schemas, import `/api/docs-json` into Postman.

## Deployment (Render + `baklay-prod`, Dev A)

`main` auto-deploys to a Render free web service.

| Setting | Value |
|---|---|
| Build command | `npm ci --include=dev && npx prisma generate && npm run build` |
| Start command | `npm run start:render` (`prisma migrate deploy && node dist/main`) |
| Health check path | `/api/health` |
| Environment | every variable above with `baklay-prod` values, `NODE_ENV=production`, `STORAGE_DRIVER=supabase`, `NODE_VERSION=22` |

- Schema path to production: `migrate dev` on `baklay-dev` → commit `prisma/migrations/` → merge to `main` → Render runs `migrate deploy` on `baklay-prod`. Production never receives `migrate dev` or `db push`.
- Both Supabase projects: Data API **off** (Integrations → Data API), RLS on all nine tables (from the `init` migration), public-read bucket `baklay-images`.
- Production seed (once, and again only when `ADMIN_EMAILS` gains an address): `DOTENV_CONFIG_PATH=.env.production.local npm run db:seed`, with `NODE_ENV=production` in that file so no sample data is created.
- The free service sleeps after 15 idle minutes and takes about a minute to wake. Open `/api/health` before a demo, and resume both Supabase projects if they were paused after a week idle.

## Backups and restore

The Supabase free plan has **no automatic backups**. Schema and seed data are reproducible from Git (migrations + `prisma/seed.ts`); user data and images are not, so back them up before demos and major changes.

**Back up `baklay-prod`** (Dev A, from a machine with PostgreSQL client tools 17+). Use the `DIRECT_URL` from `.env.production.local`:

```bash
pg_dump "<baklay-prod DIRECT_URL>" --schema=public --format=custom --no-owner --no-privileges \
  -f baklay-prod-YYYYMMDD.dump
```

- Store the dump **outside Supabase and outside Git** (for example a private cloud drive); it contains personal data (Republic Act No. 10173).
- `--schema=public` keeps Supabase's own `auth`/`storage` schemas out. `_prisma_migrations` is in `public`, so migration history comes along.
- Images are not in the database dump: download the `baklay-images` bucket (Storage → bucket → download, or a script using the service-role key) and store it with the dump.

**Restore:**

1. If the project is gone, create a new Supabase project in Dev A's production organization. Turn the Data API off and create the public bucket `baklay-images`. Update `DATABASE_URL`, `DIRECT_URL`, `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` in `.env.production.local` and in Render.
2. Restore the data:
   ```bash
   pg_restore --clean --if-exists --no-owner --no-privileges --schema=public \
     -d "<baklay-prod DIRECT_URL>" baklay-prod-YYYYMMDD.dump
   ```
3. Check: `DOTENV_CONFIG_PATH=.env.production.local npx prisma migrate status` reports the database up to date, and `relrowsecurity` is true on all nine tables (`SELECT relname, relrowsecurity FROM pg_class WHERE relnamespace = 'public'::regnamespace AND relkind = 'r';`).
4. Upload the saved images back into `baklay-images` with the same paths (`profiles/`, `establishments/`, `reviews/`). If the project ref changed, the stored URLs point at the old host. Update them with one `UPDATE ... SET col = replace(col, '<old ref>', '<new ref>')` per image column (`users.profile_photo`, `establishments.cover_photo`, `review_photos.photo_url`).
5. Redeploy on Render and check `/api/health`.

If no dump exists, an empty but working database comes back from Git alone: Render's `migrate deploy` recreates the schema, and the production seed recreates the categories and admin accounts.

## Team workflow

Two developers, each with their own Claude Code account; the full rules are SKILL.md section 19 and `CLAUDE.md`.

| | Dev A (repo owner) | Dev B |
|---|---|---|
| GitHub | `zymmaki` | `jerlynmaki` |
| Branch prefix | `a/` | `b/` |
| Modules | prisma, health, categories, establishments, reviews; storage, filters, validators | auth, users, saved places, bookings, inquiries; decorators, guards, enums, shared DTOs |
| Platforms | GitHub settings, Render, both Supabase projects, migrations | none (asks Dev A) |

- One build step per branch (`a/07-establishments`, `b/10-bookings`) and one pull request per step, titled `Step N: ...`.
- Before opening a pull request: `git fetch origin && git merge origin/main` (merge, never rebase), then `npm run build`, `npm run lint`, `npm test`.
- `main` is protected: one approval from the other developer, squash merge, no direct pushes or force-pushes.
- Final phase (from 2026-12-13): all 13 steps are merged. Dev A makes every remaining fix, across all modules, on `a/fix-*` and `a/docs-*` branches; Dev B reviews and approves (SKILL.md section 19.10).
- During the build, edit only your own files. Shared files (`app.module.ts`, `prisma/seed.ts`, `package.json`) take one added line or function per step, and on a conflict you keep both sides. `package-lock.json` conflicts: `git checkout origin/main -- package-lock.json && npm install`.
- Test data on the shared `baklay-dev` database is tagged `a.*@example.com` / `b.*@example.com`, with listings named `A test ...` / `B test ...`.
- Never commit `.env*`, `uploads/`, `dist/`, `src/generated/`, or `graphify-out/`.

## Definition of done (SKILL.md section 16)

Status on 2026-12-13. ✅ = verified in code, tests, the databases, or the platform dashboards; ☐ = still open.

- ✅ Columns, types, nullability, constraints, and indexes match section 4 (three CHECKs and all ten indexes present on `baklay-dev`; both UNIQUE pairs enforced, as the e2e 409s show)
- ✅ No response contains `password_hash`, or another user's email, role, or admin status (global `omit`, mappers, e2e and Postman checks, no Swagger schema exposes it)
- ✅ Every non-public route is protected by default; role routes carry `@Roles(...)`; ownership is checked in the service
- ✅ Every id param uses `ParseIntPipe`; every body and query is a validated DTO
- ✅ Lists are paginated with `{ data, meta }`; `limit` is capped at 50
- ✅ Uploaded files are type/size limited (magic bytes checked), renamed with a UUID, and cleaned up on delete
- ✅ Swagger shows every endpoint with its DTOs and bearer auth (`test/health.e2e-spec.ts` checks every route of section 6.3)
- ✅ Schema changes exist only as Prisma migrations (`prisma migrate status`: up to date)
- ✅ Every error response is `{ status_code, message, timestamp }` and never leaks stack traces or SQL
- ✅ Uploaded images survive a Render redeploy (Render runs `STORAGE_DRIVER=supabase` with all three `SUPABASE_*` variables set; the public `baklay-images` bucket exists on `baklay-prod`)
- ✅ Supabase Data API is off in both projects (dashboard check), and RLS is on for all nine tables on `baklay-dev` and `baklay-prod`
- ✅ `baklay-prod` has only received `migrate deploy`; no developer `.env` points at it (checked 2026-12-13: only `init` in `_prisma_migrations`, `prisma migrate status` up to date, Dev A's `.env` is a different project)
- ☐ The Nuxt app holds no Supabase key or client; every request goes through the API (no Supabase key, client, or committed `.env` on any frontend branch; the frontend still calls a `json-server` mock, so the API half is open until it is wired to `/api`)
- ✅ Nothing from the out-of-scope list in section 1 has been built
