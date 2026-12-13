# Baklay Butuan Backend

NestJS REST API for Baklay Butuan, a travel directory, review, and booking platform for Butuan City (ITE 18, CSU CCIS). The full specification is the `baklay-butuan-backend` skill (`.claude/skills/baklay-butuan-backend/SKILL.md`); load it before any build step. Section numbers below refer to that file.

Two developers build this concurrently, each with their own Claude Code account, and both use this same file. The full team workflow is SKILL.md section 19.

## Team and ownership

| | Dev A (repo owner) | Dev B |
|---|---|---|
| GitHub | `zymmaki` | `jerlynmaki` |
| Branch prefix | `a/` | `b/` |
| Build steps | 1, 2, 3, 5, 6, 7, 8, 13 | 4, 9, 10, 11, 12, 13 |
| Modules | prisma, health, categories, establishments, reviews; `common/{filters,storage,validators}`, `rating`/`like` utils | auth, users, saved-places, bookings, inquiries; `common/{decorators,guards,enums,dto}`, `prisma-errors`, `date.util` |
| Also owns | GitHub repo and settings, Render, Supabase, `baklay-prod`, schema and migrations, `main.ts`, `config/`, `.env.example`, `README.md` | `test/utils/` |

Shared files (`app.module.ts`, `prisma/seed.ts`, `package.json`, `package-lock.json`) follow SKILL.md section 19.3. `CLAUDE.md` and `SKILL.md` change only through their own reviewed pull request (section 19.9).

**Final phase (from 2026-12-13).** All 13 build steps are merged. Dev A now does every remaining audit, check, and fix across the whole backend, Dev B's files included, on `a/` branches (`a/fix-<topic>`, `a/docs-<topic>`). Dev B only reviews and approves those pull requests. File ownership (rule 9, section 19.2) no longer limits Dev A; everything else in this file still applies. Details: SKILL.md section 19.10.

## Stack rules

- NestJS 11 in strict TypeScript (CommonJS), Controller → Service → PrismaService. NestJS add-ons stay on NestJS 11-compatible majors (the latest ones need NestJS 12).
- Prisma ORM 7, pinned: `prisma@^7` and `@prisma/client@^7`. Never install an unpinned `prisma` (latest is a Prisma 8 RC).
- PostgreSQL on Supabase: runtime via `DATABASE_URL` (pooler 6543), CLI via `DIRECT_URL` (5432) in `prisma.config.ts`.
- Two Supabase projects: `.env` points at `baklay-dev` only; `baklay-prod` values live only in Render and with Dev A.
- Nuxt → NestJS → Supabase. Nuxt never calls Supabase; nothing is synced between databases.
- JSON keys and Prisma fields are the ERD column names in snake_case, unchanged.

## Non-negotiables

1. The schema is locked to SKILL.md section 4. Add no tables, columns, enums, or indexes.
2. Identity comes only from the JWT (`@CurrentUser()`), never from a body or URL.
3. Routes are private by default; opt out with `@Public()`.
4. `ParseIntPipe` on every id param; a DTO on every body and query.
5. `password_hash` is never returned; build responses with mappers.
6. Schema changes go through `prisma migrate` only, run by Dev A: `migrate dev` on `baklay-dev`, `migrate deploy` on production. Never `prisma db push` or `prisma migrate reset`.
7. Build nothing from the out-of-scope list in SKILL.md section 1.
8. When the spec is silent or contradicts itself, ask before choosing.
9. Edit only files the current developer owns (section 19.2). Never build or change the other developer's step, module, or shared contract to unblock work: say what is needed from them instead. In the final phase (above), Dev A may edit any file.

## Session protocol

- **Know who you're working with.** The branch prefix says it (`a/` = Dev A, `b/` = Dev B). On `main` or any other branch, ask "Dev A or Dev B?" once.
- One build-order step (SKILL.md section 14) per `/clear` session, and only a step that developer owns.
- **Start** by naming the step number, its owner, and its "done when" check. Then `git fetch origin` and confirm every step in its "Needs merged" column is on `origin/main`. If one isn't, say so and stop. If on `main`, `git pull`, then create the step's branch (`a/07-establishments`).
- **Finish** by running that check, listing the files changed, and flagging any shared file or shared contract touched (section 19.2), so it goes in the pull request's notes for the other developer.
- Never start the next step unprompted.
- In the final phase there are no build steps left: each session takes one fix or docs topic on its own `a/fix-<topic>` or `a/docs-<topic>` branch, finishes with `npm run build`, `npm run lint`, `npm test` (and `npm run test:e2e` when behaviour changed), and lists the files changed. Pull request notes say only what the reviewer needs to approve it.

## Git rules for Claude

- Work only on the current developer's step branch, never on `main`.
- Commit and push that branch only when the developer asks. Offer to when the step's check passes. Messages start with the step: `Step 9: ...` (in the final phase, `Fix: ...` or `Docs: ...`).
- Before a pull request: `git fetch origin && git merge origin/main` (merge, never rebase), then `npm run build`, `npm run lint`, `npm test`.
- Before every commit, check `git status`. Never stage `.env*`, `uploads/`, `dist/`, `src/generated/`, `graphify-out/`, `reference/`, or `node_modules/`.
- Never push to `main`, force-push, rebase a pushed branch, merge or approve a pull request, change repository, Render, or Supabase settings, or resolve a conflict in a file the other developer owns (in the final phase, Dev A may). Conflict rules are in section 19.7.
- Never write secrets (database URLs, passwords, keys, `JWT_SECRET`) into tracked files, commit messages, pull requests, or chat output.

## Cross-referencing outside documents

Use this when comparing `CLAUDE.md` and `SKILL.md` with documents that live outside the repository, such as `specs.md` or the ITE 18 documentation paper.

**Setup (each developer, once).**
1. In the project root, create a folder named `reference/`. Git ignores it (`.gitignore`), so nothing in it is ever committed. The repository is public, and the paper may contain names and student details.
2. Copy the files in: `reference/specs.md`, and the paper as `reference/documentation.pdf`. Export a Word copy to PDF first: Claude reads PDFs directly, and the page numbers stay stable.
3. Start a new Claude session and ask it to cross-reference `reference/` against `CLAUDE.md` and `SKILL.md`.

**Where to start in SKILL.md.**
- **Section 17, Alignment with the ITE 18 documentation:** maps the spec to the paper. Start here when comparing with the paper.
- **Section 13, Nuxt.js integration contract:** the `/api` prefix and the route names the frontend must call. The current frontend still calls a `json-server` mock (`/destinations`, `/savedPlaces`), so differences there are expected until it is connected to `/api`.

**How Claude reports.**
- Claude lists each difference with the section or page on both sides, and says which side it thinks is right. It does not edit anything to resolve one.
- The schema (section 4) and the endpoints (section 6.3) are checked against the code by tests. When a document disagrees with them, the code and `SKILL.md` win unless both developers agree otherwise.
- Agreed changes go through a `docs-*` pull request (SKILL.md section 19.9). Nothing in `reference/` is ever quoted into a commit, issue, or pull request in a way that exposes personal details.

## npm scripts

- Dev server: `npm run start:dev`
- Build: `npm run build`; lint: `npm run lint`
- Migrate (dev, Dev A only): `npm run db:migrate -- --name <change>`, then `npm run prisma:generate` (Prisma 7 no longer auto-generates)
- Migration to hand-edit before applying (CHECKs and RLS in `init`, Dev A only): `npm run db:migrate:create -- --name <change>`
- Migrate (production): `npm run db:deploy`. On Render this runs inside `npm run start:render`
- After pulling a merge that changed dependencies or the schema: `npm ci`, then `npm run prisma:generate`
- Seed (either developer, idempotent): `npm run db:seed` (production seed, Dev A only, once: `DOTENV_CONFIG_PATH=.env.production.local npm run db:seed`)
- Test: `npm test` and `npm run test:e2e`
