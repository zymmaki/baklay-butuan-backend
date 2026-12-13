---
name: "baklay-butuan-backend"
description: Build and extend the NestJS REST API backend for Baklay Butuan, a travel directory, review, and booking platform for Butuan City, Philippines, consumed by a Nuxt.js frontend. Uses Prisma ORM 7 (pinned) on Supabase PostgreSQL. Covers JWT auth with client and establishment accounts (admin via an email allow-list), the categorized establishment directory, reviews with photo uploads and anti-spam review validation, saved places with visit tracking, bookings, and establishment inquiries with chat-style messages, deployed on Render per the team's ITE 18 documentation. Use this skill whenever the user mentions Baklay Butuan, a tourism or travel-directory backend, NestJS modules/DTOs/guards, Prisma schema or migrations, auth, reviews, saved places, bookings, inquiries, chat, image uploads, Render/Supabase deployment, wiring a Nuxt frontend to this API, or the two-developer GitHub workflow (who owns which step or file, branches, pull requests, merge conflicts), even if they never say "skill" or name the project.
---

# Baklay Butuan — NestJS Backend

## 1. Product context and scope

Baklay Butuan is a mobile-first travel directory, review, and booking platform for Butuan City, Philippines. Residents and visitors currently piece together information from Facebook groups, inconsistent Google reviews, and word of mouth. This system gives them one structured, community-driven reference: browse categorized listings of tourist spots, hotels, cafes, and restaurants; ask establishments questions; book a visit; track the places they saved and visited; and review places with photos.

This skill covers the **backend only**: a NestJS REST API consumed by a Nuxt.js frontend (separate repo; may ship as a PWA or be wrapped for mobile).

**Account types.** Every account has a stored `role`:
- **client**: travelers and residents. Save places, mark them visited, book, send inquiries, write reviews.
- **establishment**: business accounts. Create and manage their own listings, answer inquiries, and confirm, decline, or complete bookings.
- **admin** is not a role value. It is a privilege derived from the `ADMIN_EMAILS` allow-list (section 5): manage categories and take down abusive reviews or listings.

The midterm directory was display-only: listings were entered by the team and nothing was synced from elsewhere. Listings are now created and maintained by establishment accounts through the API. They are still never imported or synced from third-party platforms.

In scope:
1. Registration and login for client and establishment accounts
2. Establishment directory classified by category (search, filter, sort, paginate), with listings owned by establishment accounts
3. CRUD for every entity in the ERD (section 4)
4. Reviews with optional photos, rating labels, and layered review validation
5. Saved places with a visit lifecycle: to visit → visited → reviewed
6. Bookings: client requests, establishment responds, a status lifecycle
7. Inquiries: a client opens a thread with an establishment, and both sides exchange messages (chat over REST polling)

Out of scope: payments, online payment for bookings, availability/capacity calendars, importing or syncing listings from third-party platforms (e.g. Google Places), a second custom backend service, maps/geolocation, social login, email verification, password-reset email, refresh tokens, real-time push (WebSockets, Supabase Realtime), notifications, review flagging/approval queues, multi-city support.

## 2. Ground rules

1. **The schema in section 4 is final and the source of truth.** Keep table names, column names, types, nullability, and constraints exactly as specified, and add nothing (no `updated_at`, `deleted_at`, `slug`, `avg_rating`, or similar). Derive values such as average rating, admin status, rating labels, and verified-visit badges at request time. **JSON field names are the ERD column names verbatim** (`full_name`, `review_text`, `establishment_id`, ...).
2. **Controller → Service → PrismaService layering** (section 3.2). No repository classes on top of Prisma.
3. **Never trust identity from the client.** A review's author, a booking's client, a listing's owner, a message's sender, and a profile's subject always come from the JWT (`@CurrentUser()`), never from a `user_id` or `owner_user_id` in a body or URL.
4. **When the spec is silent or contradicts itself, ask** rather than silently choosing.
5. **Prefer explicit over clever.** This is a student project that its authors must read and defend; avoid unnecessary abstractions.
6. **One home per fact; nothing is synced.** Each environment has exactly one database (its Supabase project's PostgreSQL). Image files live once, in Storage, and the database holds only their URL. Never add a second database, cache table, or copy that must be kept in sync, and never copy tables between projects; schema reaches every environment through Prisma migrations, sample data through the seed.
7. **This SKILL.md, revised per the instructor's notes, is the implementation source of truth.** The team's ITE 18 documentation is revised to match it, and any future deviation updates both. Refer to documentation sections by title, never by page or number.

## 3. Architecture and folder layout

### 3.1 Stack

| Concern | Choice |
|---|---|
| Framework | NestJS 11, TypeScript (strict), CommonJS |
| ORM | **Prisma ORM 7, pinned** (`prisma@^7` dev, `@prisma/client@^7`), `prisma-client` generator, PostgreSQL driver adapter `@prisma/adapter-pg` |
| Database | PostgreSQL on Supabase (managed Postgres only; section 11.1) |
| Validation | `class-validator`, `class-transformer`, global `ValidationPipe` |
| Auth | `@nestjs/jwt`, `@nestjs/passport`, `passport-jwt`, `bcrypt` (cost 12); access token only |
| Config | `@nestjs/config` + `joi` (fail fast on missing env) |
| Docs and testing | `@nestjs/swagger` at `/api/docs`; Postman; Jest + supertest |
| Hardening | `helmet`, `@nestjs/throttler` |
| Uploads | `multer` memory storage → Supabase Storage (`@supabase/supabase-js`) in production; local disk + `@nestjs/serve-static` in development |
| Hosting | Render free web service (API) + Supabase free tier (PostgreSQL and Storage); section 11 |
| Runtime | Node.js 22 LTS (≥ 22.12; Prisma 7 requires ^20.19, ^22.12, or ^24) |

```bash
npm i @prisma/client@^7 @prisma/adapter-pg@^7 pg \
  @nestjs/config joi class-validator class-transformer \
  @nestjs/jwt @nestjs/passport passport passport-jwt bcrypt \
  @nestjs/swagger @nestjs/throttler helmet @nestjs/serve-static @supabase/supabase-js
npm i -D prisma@^7 dotenv tsx @types/passport-jwt @types/bcrypt @types/multer
```

**Never run an unpinned `npm i prisma`**: the registry's latest is a Prisma 8 release candidate that does not read `schema.prisma` and has no `migrate dev`. Do not use Prisma 6 patterns (`url`/`directUrl` in `schema.prisma`, `prisma-client-js`, `package.json#prisma.seed`) or Prisma 8 APIs (`db.orm.*`).

**`package.json` scripts and engines**

```json
"engines": { "node": ">=22.12 <23" },
"scripts": {
  "start:dev": "nest start --watch",
  "build": "nest build",
  "start:prod": "node dist/main",
  "start:render": "prisma migrate deploy && node dist/main",
  "prisma:generate": "prisma generate",
  "db:migrate": "prisma migrate dev",
  "db:migrate:create": "prisma migrate dev --create-only",
  "db:deploy": "prisma migrate deploy",
  "db:seed": "prisma db seed",
  "test": "jest",
  "test:e2e": "jest --config ./test/jest-e2e.json"
}
```

Prisma 7 pitfalls to respect:
- `prisma migrate dev` **no longer runs `prisma generate` or the seed**. After every schema change run `npm run prisma:generate`; seed with `npm run db:seed`.
- Prisma 7 **does not load `.env` by itself**; `prisma.config.ts` imports `dotenv/config`.
- `tsconfig.build.json` must exclude `prisma` and `prisma.config.ts`, otherwise `nest build` emits `dist/src/main.js` and `node dist/main` fails: `"exclude": ["node_modules", "test", "dist", "**/*spec.ts", "prisma", "prisma.config.ts"]`.
- The client is generated into `src/generated/prisma/` (gitignored, ESLint-ignored) and imported from `src/generated/prisma/client`.

### 3.2 Layering

| Layer | Owns | Never does |
|---|---|---|
| Controller (`*.controller.ts`) | Routes, `@Public`/`@Roles`/`@Throttle` decorators, `ParseIntPipe`, DTO binding, `@CurrentUser()`, Swagger decorators, status codes (`@HttpCode`) | Prisma calls, business rules |
| Service (`*.service.ts`) | Business rules, existence checks (404), ownership checks (403), booking transitions, review validation rules that need the DB, every Prisma call, transactions, translating Prisma errors into `HttpException`s | Reading `req` directly |
| Mapper (`*.mapper.ts`) | Pure functions turning Prisma rows into the response shapes of section 6.5 | Queries |
| PrismaService | The single `PrismaClient` (adapter, global `omit`) | Business logic |

This is the NestJS equivalent of MVC, with JSON responses in place of views; Nuxt.js is the separate presentation layer.

**Request flow (backend-to-backend).** NestJS is the only backend the frontend talks to; Supabase is "the other backend" behind it:

```
Nuxt ──HTTPS + JWT──▶ NestJS (Render) ──Prisma──▶ Supabase PostgreSQL   (rows, including image URLs)
  ▲                        │          ──supabase-js──▶ Supabase Storage (image files; upload/delete only)
  └──── JSON response ◀────┘
Browser ──GET public URL──▶ Supabase Storage   (the only direct Supabase access: reading an image)
```

- NestJS decides where each piece of data lives (section 11.1) and composes every response, so the frontend makes one request per screen.
- Nuxt never calls Supabase's APIs and never holds a Supabase key or URL other than the public image URLs it receives in responses.
- No second custom backend service is added; NestJS ↔ Supabase is the backend-to-backend design.

### 3.3 Project tree

```
prisma/
├── schema.prisma               # section 4.3
├── migrations/                 # generated by prisma migrate dev; committed
│   └── <timestamp>_init/migration.sql   # + appended raw SQL (section 4.4)
└── seed.ts                     # idempotent seed (section 12)
prisma.config.ts                # schema path, migrations path, seed command, CLI URL = DIRECT_URL
.env.example                    # committed; .env is gitignored
src/
├── main.ts                     # section 10
├── app.module.ts               # ConfigModule, ThrottlerModule, global guards, feature modules
├── generated/prisma/           # prisma generate output (gitignored)
├── config/
│   └── env.validation.ts       # Joi schema (section 11.2)
├── common/
│   ├── decorators/             # public.decorator.ts, roles.decorator.ts, current-user.decorator.ts
│   ├── guards/                 # jwt-auth.guard.ts, optional-jwt-auth.guard.ts, roles.guard.ts
│   ├── filters/                # all-exceptions.filter.ts
│   ├── dto/                    # pagination-query.dto.ts, paginated.ts
│   ├── enums/                  # role.enum.ts (Client | Establishment | Admin)
│   ├── storage/                # image-upload.options.ts, storage.service.ts (local | supabase), asset-url.service.ts
│   ├── validators/             # is-meaningful-text.validator.ts (section 7.3)
│   └── utils/                  # prisma-errors.ts, date.util.ts (Manila dates), rating.util.ts, like.util.ts
└── modules/
    ├── prisma/                 # prisma.module.ts (@Global), prisma.service.ts
    ├── health/                 # health.controller.ts
    ├── auth/                   # auth.module/controller/service, jwt.strategy.ts, dto/
    ├── users/                  # users.module/controller/service, users.mapper.ts, dto/
    ├── categories/
    ├── establishments/         # also GET /users/me/establishments
    ├── reviews/                # also review photos, POST /establishments/:id/reviews, GET /users/me/reviews
    ├── saved-places/
    ├── bookings/
    └── inquiries/              # inquiries + messages, and POST /establishments/:id/inquiries
```

Each feature module: `*.module.ts`, `*.controller.ts`, `*.service.ts`, `*.mapper.ts`, `dto/` (request DTOs and Swagger response classes). Nested create routes (`/establishments/:id/reviews`, `/establishments/:id/inquiries`) live in the child module's controller.

## 4. Finalized ERD and Prisma rules

Single source of truth for the database. Nine tables, third normal form: every non-key column depends only on its table's key, and derived data (average rating, counts, admin status, labels, badges) is never stored.

### 4.1 Relationships

| Parent (one) | Verb | Child | Cardinality | On parent delete |
|---|---|---|---|---|
| CATEGORY | contains | ESTABLISHMENT | 0..* | **RESTRICT** |
| USER (establishment role) | owns | ESTABLISHMENT | 0..* | **RESTRICT** (delete listings first) |
| USER | writes | REVIEW | 0..* | CASCADE |
| ESTABLISHMENT | receives | REVIEW | 0..* | CASCADE |
| REVIEW | has | REVIEW_PHOTO | 0..5 (app limit) | CASCADE |
| USER | saves | SAVED_PLACE | 0..* | CASCADE |
| ESTABLISHMENT | is saved by | SAVED_PLACE | 0..* | CASCADE |
| USER (client role) | makes | BOOKING | 0..* | CASCADE |
| ESTABLISHMENT | receives | BOOKING | 0..* | CASCADE |
| USER (client role) | opens | INQUIRY | 0..* | CASCADE |
| ESTABLISHMENT | is asked through | INQUIRY | 0..* | CASCADE |
| INQUIRY | contains | INQUIRY_MESSAGE | 1..* (first message created with the inquiry) | CASCADE |
| USER | sends | INQUIRY_MESSAGE | 0..* | CASCADE |

Consequences to document in the delete endpoints: deleting a client deletes their reviews, saved places, bookings, inquiries, and messages (no anonymizing, because the FKs are NOT NULL). An establishment account cannot be deleted while it owns listings (`409`); deleting a listing cascades its reviews, photos, saves, bookings, and inquiries.

**Rating scale** (`reviews.rating`, enforced by `CHECK (rating BETWEEN 1 AND 5)`). Labels are derived in code (`rating.util.ts`), never stored:

| rating | `rating_label` | `rating_group` |
|---|---|---|
| 1 | Very poor | bad |
| 2 | Poor | bad |
| 3 | Good | good |
| 4 | Very good | good |
| 5 | Excellent | good |

### 4.2 Constraint matrix

Types: `VC(n)` = `VARCHAR(n)` / `String @db.VarChar(n)`; `TS` = `TIMESTAMP` / `DateTime @db.Timestamp(6)`; PK columns are `SERIAL` / `Int @id @default(autoincrement())`. FK columns are `INT` / `Int`.

| Table.column | SQL type | Prisma | Null | Default | Keys / index | FK → ON DELETE |
|---|---|---|---|---|---|---|
| users.user_id | SERIAL | Int @id @default(autoincrement()) | NO | sequence | PK | |
| users.full_name | VC(150) | String @db.VarChar(150) | NO | | | |
| users.email | VC(255) | String @unique @db.VarChar(255) | NO | | UNIQUE `users_email_key` | |
| users.password_hash | VC(255) | String @db.VarChar(255) | NO | | | |
| users.role | user_role enum | UserRole @default(client) | NO | 'client' | | |
| users.profile_photo | VC(500) | String? @db.VarChar(500) | YES | | | |
| users.created_at | TS | DateTime @default(now()) @db.Timestamp(6) | NO | now() | | |
| categories.category_id | SERIAL | Int @id | NO | sequence | PK | |
| categories.category_name | VC(100) | String @db.VarChar(100) | NO | | (case-insensitive uniqueness in service) | |
| categories.description | TEXT | String? @db.Text | YES | | | |
| establishments.establishment_id | SERIAL | Int @id | NO | sequence | PK | |
| establishments.category_id | INT | Int | NO | | `idx_establishments_category` | categories → RESTRICT |
| establishments.owner_user_id | INT | Int | NO | | `idx_establishments_owner` | users → RESTRICT |
| establishments.establishment_name | VC(200) | String @db.VarChar(200) | NO | | | |
| establishments.description | TEXT | String? @db.Text | YES | | | |
| establishments.address | VC(255) | String @db.VarChar(255) | NO | | | |
| establishments.contact_number | VC(30) | String? @db.VarChar(30) | YES | | | |
| establishments.opening_hours | VC(255) | String? @db.VarChar(255) | YES | | | |
| establishments.cover_photo | VC(500) | String? @db.VarChar(500) | YES | | | |
| establishments.created_at | TS | DateTime @default(now()) @db.Timestamp(6) | NO | now() | | |
| reviews.review_id | SERIAL | Int @id | NO | sequence | PK | |
| reviews.user_id | INT | Int | NO | | UNIQUE (user_id, establishment_id) `reviews_user_id_establishment_id_key` | users → CASCADE |
| reviews.establishment_id | INT | Int | NO | | `idx_reviews_establishment` (establishment_id, created_at DESC) | establishments → CASCADE |
| reviews.rating | INT | Int | NO | | CHECK 1–5 `reviews_rating_check` (raw SQL) | |
| reviews.review_title | VC(150) | String @db.VarChar(150) | NO | | | |
| reviews.review_text | TEXT | String @db.Text | NO | | | |
| reviews.created_at | TS | DateTime @default(now()) @db.Timestamp(6) | NO | now() | | |
| review_photos.photo_id | SERIAL | Int @id | NO | sequence | PK | |
| review_photos.review_id | INT | Int | NO | | `idx_review_photos_review` | reviews → CASCADE |
| review_photos.photo_url | VC(500) | String @db.VarChar(500) | NO | | | |
| review_photos.uploaded_at | TS | DateTime @default(now()) @db.Timestamp(6) | NO | now() | | |
| saved_places.saved_place_id | SERIAL | Int @id | NO | sequence | PK | |
| saved_places.user_id | INT | Int | NO | | UNIQUE (user_id, establishment_id) `saved_places_user_id_establishment_id_key` | users → CASCADE |
| saved_places.establishment_id | INT | Int | NO | | | establishments → CASCADE |
| saved_places.saved_at | TS | DateTime @default(now()) @db.Timestamp(6) | NO | now() | | |
| saved_places.visited_at | TS | DateTime? @db.Timestamp(6) | YES | | | |
| bookings.booking_id | SERIAL | Int @id | NO | sequence | PK | |
| bookings.user_id | INT | Int | NO | | `idx_bookings_user` (user_id, booking_date DESC) | users → CASCADE |
| bookings.establishment_id | INT | Int | NO | | `idx_bookings_establishment` (establishment_id, booking_date) | establishments → CASCADE |
| bookings.booking_date | DATE | DateTime @db.Date | NO | | | |
| bookings.booking_time | TIME(0) | DateTime? @db.Time(0) | YES | | | |
| bookings.end_date | DATE | DateTime? @db.Date | YES | | CHECK `bookings_end_date_check` (raw SQL) | |
| bookings.party_size | INT | Int | NO | | CHECK 1–50 `bookings_party_size_check` (raw SQL) | |
| bookings.special_request | VC(500) | String? @db.VarChar(500) | YES | | | |
| bookings.status | booking_status enum | BookingStatus @default(pending) | NO | 'pending' | | |
| bookings.created_at | TS | DateTime @default(now()) @db.Timestamp(6) | NO | now() | | |
| inquiries.inquiry_id | SERIAL | Int @id | NO | sequence | PK | |
| inquiries.user_id | INT | Int | NO | | `idx_inquiries_user` | users → CASCADE |
| inquiries.establishment_id | INT | Int | NO | | `idx_inquiries_establishment` | establishments → CASCADE |
| inquiries.subject | VC(150) | String @db.VarChar(150) | NO | | | |
| inquiries.status | inquiry_status enum | InquiryStatus @default(open) | NO | 'open' | | |
| inquiries.created_at | TS | DateTime @default(now()) @db.Timestamp(6) | NO | now() | | |
| inquiry_messages.message_id | SERIAL | Int @id | NO | sequence | PK | |
| inquiry_messages.inquiry_id | INT | Int | NO | | `idx_inquiry_messages_inquiry` (inquiry_id, message_id) | inquiries → CASCADE |
| inquiry_messages.sender_id | INT | Int | NO | | `idx_inquiry_messages_sender` | users → CASCADE |
| inquiry_messages.message_text | TEXT | String @db.Text | NO | | | |
| inquiry_messages.read_at | TS | DateTime? @db.Timestamp(6) | YES | | | |
| inquiry_messages.created_at | TS | DateTime @default(now()) @db.Timestamp(6) | NO | now() | | |

Enums: `user_role ('client','establishment')`, `booking_status ('pending','confirmed','declined','cancelled','completed')`, `inquiry_status ('open','closed')`. Every FK is `ON UPDATE NO ACTION` (ids never change). RLS is enabled on all nine tables.

### 4.3 `prisma/schema.prisma`

```prisma
// Prisma ORM 7. Connection URLs live in prisma.config.ts, never in this file.
generator client {
  provider     = "prisma-client"
  output       = "../src/generated/prisma"
  moduleFormat = "cjs"
}

datasource db {
  provider = "postgresql"
}

enum UserRole {
  client
  establishment

  @@map("user_role")
}

enum BookingStatus {
  pending
  confirmed
  declined
  cancelled
  completed

  @@map("booking_status")
}

enum InquiryStatus {
  open
  closed

  @@map("inquiry_status")
}

model User {
  user_id       Int      @id @default(autoincrement())
  full_name     String   @db.VarChar(150)
  email         String   @unique @db.VarChar(255)
  password_hash String   @db.VarChar(255)
  role          UserRole @default(client)
  profile_photo String?  @db.VarChar(500)
  created_at    DateTime @default(now()) @db.Timestamp(6)

  establishments   Establishment[]
  reviews          Review[]
  saved_places     SavedPlace[]
  bookings         Booking[]
  inquiries        Inquiry[]
  inquiry_messages InquiryMessage[]

  @@map("users")
}

model Category {
  category_id   Int     @id @default(autoincrement())
  category_name String  @db.VarChar(100)
  description   String? @db.Text

  establishments Establishment[]

  @@map("categories")
}

model Establishment {
  establishment_id   Int      @id @default(autoincrement())
  category_id        Int
  owner_user_id      Int
  establishment_name String   @db.VarChar(200)
  description        String?  @db.Text
  address            String   @db.VarChar(255)
  contact_number     String?  @db.VarChar(30)
  opening_hours      String?  @db.VarChar(255)
  cover_photo        String?  @db.VarChar(500)
  created_at         DateTime @default(now()) @db.Timestamp(6)

  category     Category     @relation(fields: [category_id], references: [category_id], onDelete: Restrict, onUpdate: NoAction)
  owner        User         @relation(fields: [owner_user_id], references: [user_id], onDelete: Restrict, onUpdate: NoAction)
  reviews      Review[]
  saved_places SavedPlace[]
  bookings     Booking[]
  inquiries    Inquiry[]

  @@index([category_id], map: "idx_establishments_category")
  @@index([owner_user_id], map: "idx_establishments_owner")
  @@map("establishments")
}

model Review {
  review_id        Int      @id @default(autoincrement())
  user_id          Int
  establishment_id Int
  rating           Int
  review_title     String   @db.VarChar(150)
  review_text      String   @db.Text
  created_at       DateTime @default(now()) @db.Timestamp(6)

  user          User          @relation(fields: [user_id], references: [user_id], onDelete: Cascade, onUpdate: NoAction)
  establishment Establishment @relation(fields: [establishment_id], references: [establishment_id], onDelete: Cascade, onUpdate: NoAction)
  photos        ReviewPhoto[]

  @@unique([user_id, establishment_id])
  @@index([establishment_id, created_at(sort: Desc)], map: "idx_reviews_establishment")
  @@map("reviews")
}

model ReviewPhoto {
  photo_id    Int      @id @default(autoincrement())
  review_id   Int
  photo_url   String   @db.VarChar(500)
  uploaded_at DateTime @default(now()) @db.Timestamp(6)

  review Review @relation(fields: [review_id], references: [review_id], onDelete: Cascade, onUpdate: NoAction)

  @@index([review_id], map: "idx_review_photos_review")
  @@map("review_photos")
}

model SavedPlace {
  saved_place_id   Int       @id @default(autoincrement())
  user_id          Int
  establishment_id Int
  saved_at         DateTime  @default(now()) @db.Timestamp(6)
  visited_at       DateTime? @db.Timestamp(6)

  user          User          @relation(fields: [user_id], references: [user_id], onDelete: Cascade, onUpdate: NoAction)
  establishment Establishment @relation(fields: [establishment_id], references: [establishment_id], onDelete: Cascade, onUpdate: NoAction)

  @@unique([user_id, establishment_id])
  @@map("saved_places")
}

model Booking {
  booking_id       Int           @id @default(autoincrement())
  user_id          Int
  establishment_id Int
  booking_date     DateTime      @db.Date
  booking_time     DateTime?     @db.Time(0)
  end_date         DateTime?     @db.Date
  party_size       Int
  special_request  String?       @db.VarChar(500)
  status           BookingStatus @default(pending)
  created_at       DateTime      @default(now()) @db.Timestamp(6)

  user          User          @relation(fields: [user_id], references: [user_id], onDelete: Cascade, onUpdate: NoAction)
  establishment Establishment @relation(fields: [establishment_id], references: [establishment_id], onDelete: Cascade, onUpdate: NoAction)

  @@index([user_id, booking_date(sort: Desc)], map: "idx_bookings_user")
  @@index([establishment_id, booking_date], map: "idx_bookings_establishment")
  @@map("bookings")
}

model Inquiry {
  inquiry_id       Int           @id @default(autoincrement())
  user_id          Int
  establishment_id Int
  subject          String        @db.VarChar(150)
  status           InquiryStatus @default(open)
  created_at       DateTime      @default(now()) @db.Timestamp(6)

  user          User             @relation(fields: [user_id], references: [user_id], onDelete: Cascade, onUpdate: NoAction)
  establishment Establishment    @relation(fields: [establishment_id], references: [establishment_id], onDelete: Cascade, onUpdate: NoAction)
  messages      InquiryMessage[]

  @@index([user_id], map: "idx_inquiries_user")
  @@index([establishment_id], map: "idx_inquiries_establishment")
  @@map("inquiries")
}

model InquiryMessage {
  message_id   Int       @id @default(autoincrement())
  inquiry_id   Int
  sender_id    Int
  message_text String    @db.Text
  read_at      DateTime? @db.Timestamp(6)
  created_at   DateTime  @default(now()) @db.Timestamp(6)

  inquiry Inquiry @relation(fields: [inquiry_id], references: [inquiry_id], onDelete: Cascade, onUpdate: NoAction)
  sender  User    @relation(fields: [sender_id], references: [user_id], onDelete: Cascade, onUpdate: NoAction)

  @@index([inquiry_id, message_id], map: "idx_inquiry_messages_inquiry")
  @@index([sender_id], map: "idx_inquiry_messages_sender")
  @@map("inquiry_messages")
}
```

**`prisma.config.ts`** (repository root):

```ts
import 'dotenv/config';
import { defineConfig, env } from 'prisma/config';

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: {
    path: 'prisma/migrations',
    seed: 'tsx prisma/seed.ts',
  },
  datasource: {
    url: env('DIRECT_URL'), // CLI only (migrate, db seed); the app uses DATABASE_URL via the adapter
  },
});
```

### 4.4 Raw SQL Prisma cannot express

Prisma has no CHECK constraints and no RLS. Add them to the **first** migration, before it is applied:

1. `npm run db:migrate:create -- --name init` (creates `prisma/migrations/<timestamp>_init/migration.sql` without applying it)
2. Append this block to the end of that `migration.sql`:
   ```sql
   -- CHECK constraints (Prisma cannot express these)
   ALTER TABLE "reviews"  ADD CONSTRAINT "reviews_rating_check"      CHECK ("rating" BETWEEN 1 AND 5);
   ALTER TABLE "bookings" ADD CONSTRAINT "bookings_party_size_check" CHECK ("party_size" BETWEEN 1 AND 50);
   ALTER TABLE "bookings" ADD CONSTRAINT "bookings_end_date_check"   CHECK ("end_date" IS NULL OR "end_date" >= "booking_date");

   -- Close the Supabase Data API path (section 11.1). Tables are owned by the
   -- connecting role, which bypasses RLS, so NestJS is unaffected.
   ALTER TABLE "users"            ENABLE ROW LEVEL SECURITY;
   ALTER TABLE "categories"       ENABLE ROW LEVEL SECURITY;
   ALTER TABLE "establishments"   ENABLE ROW LEVEL SECURITY;
   ALTER TABLE "reviews"          ENABLE ROW LEVEL SECURITY;
   ALTER TABLE "review_photos"    ENABLE ROW LEVEL SECURITY;
   ALTER TABLE "saved_places"     ENABLE ROW LEVEL SECURITY;
   ALTER TABLE "bookings"         ENABLE ROW LEVEL SECURITY;
   ALTER TABLE "inquiries"        ENABLE ROW LEVEL SECURITY;
   ALTER TABLE "inquiry_messages" ENABLE ROW LEVEL SECURITY;
   ```
3. `npm run db:migrate` (applies it), then `npm run prisma:generate`.
4. Compare the database with section 4.5 (`\d+ <table>` in psql, or the Supabase table editor).

Prisma leaves CHECKs and RLS alone in later migrations. Do **not** add indexes in raw SQL (a later diff would drop them); every index is declared in `schema.prisma`. Never run `prisma db push` against Supabase; all schema changes go through `prisma migrate`.

### 4.5 Reference DDL (the target the generated migration is checked against)

```sql
CREATE TYPE user_role      AS ENUM ('client', 'establishment');
CREATE TYPE booking_status AS ENUM ('pending', 'confirmed', 'declined', 'cancelled', 'completed');
CREATE TYPE inquiry_status AS ENUM ('open', 'closed');

CREATE TABLE users (
  user_id        SERIAL PRIMARY KEY,
  full_name      VARCHAR(150) NOT NULL,
  email          VARCHAR(255) NOT NULL UNIQUE,                 -- ERD: AK
  password_hash  VARCHAR(255) NOT NULL,
  role           user_role    NOT NULL DEFAULT 'client',
  profile_photo  VARCHAR(500),
  created_at     TIMESTAMP    NOT NULL DEFAULT now()
);

CREATE TABLE categories (
  category_id    SERIAL PRIMARY KEY,
  category_name  VARCHAR(100) NOT NULL,
  description    TEXT
);

CREATE TABLE establishments (
  establishment_id    SERIAL PRIMARY KEY,
  category_id         INT NOT NULL REFERENCES categories(category_id) ON DELETE RESTRICT,
  owner_user_id       INT NOT NULL REFERENCES users(user_id) ON DELETE RESTRICT,
  establishment_name  VARCHAR(200) NOT NULL,
  description         TEXT,
  address             VARCHAR(255) NOT NULL,
  contact_number      VARCHAR(30),
  opening_hours       VARCHAR(255),
  cover_photo         VARCHAR(500),
  created_at          TIMESTAMP NOT NULL DEFAULT now()
);

CREATE TABLE reviews (
  review_id         SERIAL PRIMARY KEY,
  user_id           INT NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
  establishment_id  INT NOT NULL REFERENCES establishments(establishment_id) ON DELETE CASCADE,
  rating            INT NOT NULL CHECK (rating BETWEEN 1 AND 5),
  review_title      VARCHAR(150) NOT NULL,
  review_text       TEXT NOT NULL,
  created_at        TIMESTAMP NOT NULL DEFAULT now(),
  UNIQUE (user_id, establishment_id)                           -- one review per user per place
);

CREATE TABLE review_photos (
  photo_id     SERIAL PRIMARY KEY,
  review_id    INT NOT NULL REFERENCES reviews(review_id) ON DELETE CASCADE,
  photo_url    VARCHAR(500) NOT NULL,
  uploaded_at  TIMESTAMP NOT NULL DEFAULT now()
);

CREATE TABLE saved_places (
  saved_place_id    SERIAL PRIMARY KEY,
  user_id           INT NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
  establishment_id  INT NOT NULL REFERENCES establishments(establishment_id) ON DELETE CASCADE,
  saved_at          TIMESTAMP NOT NULL DEFAULT now(),
  visited_at        TIMESTAMP,                                  -- NULL = still "to visit"
  UNIQUE (user_id, establishment_id)                           -- ERD: AK
);

CREATE TABLE bookings (
  booking_id        SERIAL PRIMARY KEY,
  user_id           INT NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
  establishment_id  INT NOT NULL REFERENCES establishments(establishment_id) ON DELETE CASCADE,
  booking_date      DATE NOT NULL,                              -- Asia/Manila calendar date
  booking_time      TIME(0),                                    -- Asia/Manila wall-clock time
  end_date          DATE,                                       -- multi-day stays (e.g. hotel check-out)
  party_size        INT NOT NULL CONSTRAINT bookings_party_size_check CHECK (party_size BETWEEN 1 AND 50),
  special_request   VARCHAR(500),
  status            booking_status NOT NULL DEFAULT 'pending',
  created_at        TIMESTAMP NOT NULL DEFAULT now(),
  CONSTRAINT bookings_end_date_check CHECK (end_date IS NULL OR end_date >= booking_date)
);

CREATE TABLE inquiries (
  inquiry_id        SERIAL PRIMARY KEY,
  user_id           INT NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
  establishment_id  INT NOT NULL REFERENCES establishments(establishment_id) ON DELETE CASCADE,
  subject           VARCHAR(150) NOT NULL,
  status            inquiry_status NOT NULL DEFAULT 'open',
  created_at        TIMESTAMP NOT NULL DEFAULT now()
);

CREATE TABLE inquiry_messages (
  message_id    SERIAL PRIMARY KEY,
  inquiry_id    INT NOT NULL REFERENCES inquiries(inquiry_id) ON DELETE CASCADE,
  sender_id     INT NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
  message_text  TEXT NOT NULL,
  read_at       TIMESTAMP,                                      -- NULL = unread by the other participant
  created_at    TIMESTAMP NOT NULL DEFAULT now()
);

-- PostgreSQL does not index foreign keys automatically
CREATE INDEX idx_establishments_category   ON establishments(category_id);
CREATE INDEX idx_establishments_owner      ON establishments(owner_user_id);
CREATE INDEX idx_reviews_establishment     ON reviews(establishment_id, created_at DESC);
CREATE INDEX idx_review_photos_review      ON review_photos(review_id);
CREATE INDEX idx_bookings_user             ON bookings(user_id, booking_date DESC);
CREATE INDEX idx_bookings_establishment    ON bookings(establishment_id, booking_date);
CREATE INDEX idx_inquiries_user            ON inquiries(user_id);
CREATE INDEX idx_inquiries_establishment   ON inquiries(establishment_id);
CREATE INDEX idx_inquiry_messages_inquiry  ON inquiry_messages(inquiry_id, message_id);
CREATE INDEX idx_inquiry_messages_sender   ON inquiry_messages(sender_id);
-- reviews(user_id) and saved_places(user_id) are covered by their UNIQUE indexes
-- + ENABLE ROW LEVEL SECURITY on all nine tables (section 4.4)
```

Table names are plural snake_case (`user` is reserved in PostgreSQL); models are PascalCase singular with `@@map`.

### 4.6 Prisma rules

**PrismaService** (`src/modules/prisma/prisma.service.ts`; `PrismaModule` is `@Global()` and exports it):

```ts
import { Injectable, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../../generated/prisma/client';

@Injectable()
export class PrismaService extends PrismaClient implements OnModuleInit, OnModuleDestroy {
  constructor(config: ConfigService) {
    const connectionString = config.getOrThrow<string>('DATABASE_URL'); // Supavisor transaction pooler, 6543
    const isLocal = /@(localhost|127\.0\.0\.1)[:/]/.test(connectionString);
    const adapter = new PrismaPg({
      connectionString,
      ...(isLocal ? {} : { ssl: { rejectUnauthorized: false } }), // Supabase TLS shortcut
    });
    // Global omit: password_hash never leaves the DB unless a query opts back in.
    super({ adapter, omit: { user: { password_hash: true } } });
  }
  async onModuleInit() { await this.$connect(); }
  async onModuleDestroy() { await this.$disconnect(); }
}
```

- **`password_hash`**: omitted globally at runtime. Login is the only query that opts back in: `this.prisma.user.findUnique({ where: { email }, omit: { password_hash: false } })`. Because a subclass may not carry the omit in its TypeScript type, **never spread or return a Prisma `User` object**; always build responses with `toUserResponse()` / `toPublicAuthor()` mappers that pick fields explicitly.
- **Derived fields are never columns**: `average_rating`, `review_count`, `establishment_count`, `saved_place_id`, `visited_at` (on establishment responses), `my_review_id`, `review_id` (on saved places), `is_admin`, `rating_label`, `rating_group`, `is_verified_visit`, `unread_count`, `last_message`, `is_mine`.
- **Error mapping** (`src/common/utils/prisma-errors.ts`), done in services where the meaning is known:

  ```ts
  import { Prisma } from '../../generated/prisma/client';
  export const isPrismaError = (e: unknown, code: 'P2002' | 'P2003' | 'P2025'): e is Prisma.PrismaClientKnownRequestError =>
    e instanceof Prisma.PrismaClientKnownRequestError && e.code === code;
  ```

  | Prisma code | Meaning | HTTP |
  |---|---|---|
  | `P2002` | unique violation (email, saved place, one review per place) | `409` with a specific message |
  | `P2003` | FK violation: on insert a dangling reference (`404`; prefer an existence check first), on delete a RESTRICT parent still in use (`409`) | `404` or `409` |
  | `P2025` | record to update/delete not found | `404` |

  Decide by context, not by `meta.target` (its shape differs under driver adapters). The global filter maps the same codes generically as a safety net (section 10).
- **Dates**: `DATE`/`TIME` columns are `Date` objects in Prisma. Convert only in `date.util.ts`: `toDateOnly('2026-12-05') → new Date('2026-12-05T00:00:00.000Z')`, `toTimeOnly('18:30') → new Date('1970-01-01T18:30:00.000Z')`, and back with `d.toISOString().slice(0, 10)` / `.slice(11, 16)`. "Today" is the Asia/Manila calendar date: `new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Manila' }).format(new Date())`.
- **Raw SQL** only through tagged `$queryRaw` with `Prisma.sql` / `Prisma.join` / `Prisma.empty`; never `$queryRawUnsafe` or string concatenation of user input. Column and direction keywords come from whitelisted DTO values only.
- **Transactions**: multi-step writes use `this.prisma.$transaction(...)` (photo rows, inquiry + first message, booking completion + visit marking).

## 5. Authentication and ownership

**Endpoints:** `POST /auth/register`, `POST /auth/login`, `GET /auth/me`.

- **Register** takes `RegisterDto` (`full_name`, `email`, `password`, optional `role` = `client` | `establishment`, default `client`). Trim and lowercase the email before saving or comparing. Hash with `bcrypt` at cost 12. Respond `201` with `AuthResponse`. A duplicate email, or an email listed in `ADMIN_EMAILS`, → `409 Email is already registered` (same message), so admin status cannot be claimed by signing up. `admin` is not an accepted `role` value.
- **Login** loads the user with `omit: { password_hash: false }` and returns one generic `401 Invalid email or password` for an unknown email or a wrong password. An unknown email still runs one `bcrypt.compare` against a dummy hash, so response time doesn't reveal which emails have accounts.
- **JWT payload:** `{ sub: user_id, email }`, signed with `JWT_SECRET`, expiry `JWT_EXPIRES_IN` (1 day). No role or admin flag is stored in the token.
- **Never** return `password_hash`; responses use `UserResponse` (section 6.5).
- Throttle `/auth/*` at 10 requests per minute per IP (`@Throttle({ default: { limit: 10, ttl: 60_000 } })`); the global default is 100 per minute.

**Role derivation.** `JwtStrategy.validate` re-reads the user on every request, so a deleted account's token stops working, a stored role is always current, and admin status follows the env allow-list (removing an email revokes admin on the next call):

```ts
export interface AuthUser { user_id: number; email: string; role: UserRole; is_admin: boolean }

async validate(payload: { sub: number; email: string }): Promise<AuthUser> {
  const user = await this.prisma.user.findUnique({
    where: { user_id: payload.sub },
    select: { user_id: true, email: true, role: true },
  });
  if (!user) throw new UnauthorizedException();
  const admins = this.config.getOrThrow<string>('ADMIN_EMAILS')
    .split(',').map((e) => e.trim().toLowerCase()).filter(Boolean);
  return { ...user, is_admin: admins.includes(user.email.toLowerCase()) };
}
```

Code-only `Role` enum (`common/enums/role.enum.ts`): `Client = 'client'`, `Establishment = 'establishment'`, `Admin = 'admin'`. Admin accounts are created by the seed (section 12), stored with role `client`, never through registration.

**Guards** are global, in this order, so routes are private by default:

```ts
// app.module.ts
providers: [
  { provide: APP_GUARD, useClass: JwtAuthGuard },   // every route needs a token unless @Public()
  { provide: APP_GUARD, useClass: RolesGuard },     // enforces @Roles(...)
  { provide: APP_GUARD, useClass: ThrottlerGuard },
]

// common/guards/jwt-auth.guard.ts
@Injectable()
export class JwtAuthGuard extends AuthGuard('jwt') {
  constructor(private reflector: Reflector) { super(); }
  canActivate(ctx: ExecutionContext) {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [ctx.getHandler(), ctx.getClass()]);
    return isPublic ? true : super.canActivate(ctx);
  }
}

// common/guards/roles.guard.ts — @Roles(A, B) means "any of"
canActivate(ctx: ExecutionContext) {
  const required = this.reflector.getAllAndOverride<Role[]>(ROLES_KEY, [ctx.getHandler(), ctx.getClass()]);
  if (!required?.length) return true;
  const user = ctx.switchToHttp().getRequest().user as AuthUser | undefined;
  if (!user) return false;                                   // → 403
  return required.some((r) => (r === Role.Admin ? user.is_admin : user.role === r));
}

// Public routes that personalize when a valid token is sent. Use as @Public() @UseGuards(OptionalJwtAuthGuard).
@Injectable()
export class OptionalJwtAuthGuard extends AuthGuard('jwt') {
  handleRequest(_err: any, user: any) { return user || null; }   // never throws
}
```

**Ownership pattern.** Ownership is checked in services: `404` when the record doesn't exist, `403` when it exists but the actor may not act on it.

```ts
async update(review_id: number, actor: AuthUser, dto: UpdateReviewDto) {
  const review = await this.prisma.review.findUnique({ where: { review_id }, select: { user_id: true } });
  if (!review) throw new NotFoundException('Review not found');
  if (review.user_id !== actor.user_id) throw new ForbiddenException('You can only edit your own review');
  // ...content checks (section 7.3), then:
  const updated = await this.prisma.review.update({ where: { review_id }, data: dto, include: reviewInclude });
  return toReview(updated, /* verified-visit set */);
}
```

**Operations that require an ownership check**

| Operation | Allowed actor |
|---|---|
| `PATCH /establishments/:id`, `POST /establishments/:id/cover-photo` | listing owner (`owner_user_id`) |
| `DELETE /establishments/:id` | listing owner or admin |
| `PATCH /reviews/:id`, `POST /reviews/:id/photos`, `DELETE /reviews/:id/photos/:photo_id` | review author (photo must also belong to that review, else `404`) |
| `DELETE /reviews/:id` | review author or admin |
| `PATCH /saved-places/:id`, `DELETE /saved-places/:id` | saver |
| `GET /bookings/:id`, `PATCH /bookings/:id/status` | participant: the booking's client or the listing's owner; each transition also has its own actor (section 7.5) |
| `GET /bookings?establishment_id=`, `GET /inquiries?establishment_id=` | for establishment accounts, that listing's owner |
| `GET /inquiries/:id`, `GET`/`POST /inquiries/:id/messages`, `PATCH /inquiries/:id/status` | participant: the inquiry's client or the listing's owner (admins are not participants) |
| `/users/me/*` | the token's user (no id in the URL) |

## 6. Endpoint contract

### 6.1 Access levels

| Label | Meaning |
|---|---|
| Public | `@Public()`; no token needed |
| Optional | `@Public()` + `OptionalJwtAuthGuard`; personalized when a valid client token is sent |
| Any | any logged-in account |
| Client | `@Roles(Role.Client)` |
| Establishment | `@Roles(Role.Establishment)` |
| Owner | logged in with the stated role, and owns the record (service check, section 5) |
| Participant | the booking's or inquiry's client, or the owner of its establishment |
| Admin | `@Roles(Role.Admin)`: email on `ADMIN_EMAILS` |

### 6.2 Conventions

- Global prefix `/api`, no version segment. Every `:*_id` param uses `ParseIntPipe` (non-integer → `400`). Declare static routes (`/users/me`) before param routes.
- Every body and query is a DTO; `whitelist: true` strips undeclared fields.
- Implicit errors not repeated in the tables: `401` on every non-Public route without a valid token; `400` on every route with a DTO or id param; `429` when a throttle limit is hit.
- Lists return `Paginated<T>` and accept `page` (int ≥ 1, default 1) and `limit` (int 1–50, default 10). Single resources are returned bare. `204` responses have no body.

### 6.3 Endpoints

**Health and auth**

| Method | Path | Access | Request | Success | Errors |
|---|---|---|---|---|---|
| GET | `/api/health` | Public, `@SkipThrottle()` | — | 200 `Health` (runs `SELECT 1`) | 503 |
| POST | `/api/auth/register` | Public | body `RegisterDto` | 201 `AuthResponse` | 409 |
| POST | `/api/auth/login` | Public | body `LoginDto` | 200 `AuthResponse` | 401 |
| GET | `/api/auth/me` | Any | — | 200 `UserResponse` | — |

**Users (self)**

| Method | Path | Access | Request | Success | Errors |
|---|---|---|---|---|---|
| GET | `/api/users/me` | Any | — | 200 `UserResponse` | — |
| PATCH | `/api/users/me` | Any | body `UpdateProfileDto` | 200 `UserResponse` | — |
| PATCH | `/api/users/me/password` | Any | body `ChangePasswordDto` | 204 | 400 wrong current password (not 401, which would log the user out) |
| POST | `/api/users/me/profile-photo` | Any | multipart field `file` (1 image) | 200 `UserResponse` | 400 type/size |
| DELETE | `/api/users/me` | Any | — | 204 (cascades; removes stored images) | 409 establishment account still owns listings |
| GET | `/api/users/me/reviews` | Client | query `PaginationQueryDto` | 200 `Paginated<Review>` | 403 |
| GET | `/api/users/me/establishments` | Establishment | query `PaginationQueryDto` | 200 `Paginated<EstablishmentListItem>` | 403 |

**Categories**

| Method | Path | Access | Request | Success | Errors |
|---|---|---|---|---|---|
| GET | `/api/categories` | Public | — | 200 `Category[]` (unpaginated, by name) | — |
| GET | `/api/categories/:category_id` | Public | — | 200 `Category` | 404 |
| POST | `/api/categories` | Admin | body `CreateCategoryDto` | 201 `Category` | 403, 409 duplicate name |
| PATCH | `/api/categories/:category_id` | Admin | body `UpdateCategoryDto` | 200 `Category` | 403, 404, 409 |
| DELETE | `/api/categories/:category_id` | Admin | — | 204 | 403, 404, 409 still used by establishments |

**Establishments**

| Method | Path | Access | Request | Success | Errors |
|---|---|---|---|---|---|
| GET | `/api/establishments` | Optional | query `EstablishmentQueryDto` | 200 `Paginated<EstablishmentListItem>` | — |
| GET | `/api/establishments/:establishment_id` | Optional | — | 200 `EstablishmentDetail` | 404 |
| POST | `/api/establishments` | Establishment | body `CreateEstablishmentDto` (owner = token user) | 201 `EstablishmentDetail` | 403, 404 category |
| PATCH | `/api/establishments/:establishment_id` | Owner (establishment) | body `UpdateEstablishmentDto` | 200 `EstablishmentDetail` | 403, 404 |
| POST | `/api/establishments/:establishment_id/cover-photo` | Owner (establishment) | multipart field `file` | 200 `EstablishmentDetail` | 400, 403, 404 |
| DELETE | `/api/establishments/:establishment_id` | Owner (establishment) or Admin | — | 204 (cascades; removes stored images) | 403, 404 |

**Reviews and photos**

| Method | Path | Access | Request | Success | Errors |
|---|---|---|---|---|---|
| GET | `/api/establishments/:establishment_id/reviews` | Public | query `ReviewQueryDto` | 200 `Paginated<Review>` | 404 |
| POST | `/api/establishments/:establishment_id/reviews` | Client | body `CreateReviewDto` | 201 `Review` | 403 not visited, 404, 409 already reviewed / duplicate text, 429 daily cap |
| GET | `/api/reviews/:review_id` | Public | — | 200 `Review` | 404 |
| PATCH | `/api/reviews/:review_id` | Owner (author) | body `UpdateReviewDto` | 200 `Review` | 403, 404, 409 duplicate text |
| DELETE | `/api/reviews/:review_id` | Owner (author) or Admin | — | 204 (removes stored photos) | 403, 404 |
| POST | `/api/reviews/:review_id/photos` | Owner (author) | multipart field `files` (1–5) | 201 `ReviewPhoto[]` | 400 type/size/over 5 total, 403, 404 |
| DELETE | `/api/reviews/:review_id/photos/:photo_id` | Owner (author) | — | 204 (removes stored file) | 403, 404 |

**Saved places**

| Method | Path | Access | Request | Success | Errors |
|---|---|---|---|---|---|
| GET | `/api/saved-places` | Client | query `SavedPlaceQueryDto` | 200 `Paginated<SavedPlace>` | 403 |
| POST | `/api/saved-places` | Client | body `CreateSavedPlaceDto` | 201 `SavedPlace` | 403, 404, 409 already saved |
| PATCH | `/api/saved-places/:saved_place_id` | Owner (client) | body `UpdateSavedPlaceDto` | 200 `SavedPlace` | 403, 404 |
| DELETE | `/api/saved-places/:saved_place_id` | Owner (client) | — | 204 | 403, 404 |

**Bookings**

| Method | Path | Access | Request | Success | Errors |
|---|---|---|---|---|---|
| POST | `/api/bookings` | Client | body `CreateBookingDto` | 201 `Booking` (status `pending`) | 400 date rules, 403, 404, 409 active booking same place and date |
| GET | `/api/bookings` | Client, Establishment | query `BookingQueryDto` | 200 `Paginated<Booking>` (client: own bookings; establishment: bookings for own listings) | 403 |
| GET | `/api/bookings/:booking_id` | Participant | — | 200 `Booking` | 403, 404 |
| PATCH | `/api/bookings/:booking_id/status` | Participant | body `UpdateBookingStatusDto` | 200 `Booking` | 403 wrong actor for transition, 404, 409 invalid transition / date rule / changed concurrently |

**Inquiries and messages**

| Method | Path | Access | Request | Success | Errors |
|---|---|---|---|---|---|
| POST | `/api/establishments/:establishment_id/inquiries` | Client | body `CreateInquiryDto` | 201 `Inquiry` (with first message, one transaction) | 403, 404 |
| GET | `/api/inquiries` | Client, Establishment | query `InquiryQueryDto` | 200 `Paginated<Inquiry>` (newest first) | 403 |
| GET | `/api/inquiries/:inquiry_id` | Participant | — | 200 `Inquiry` | 403, 404 |
| GET | `/api/inquiries/:inquiry_id/messages` | Participant | query `MessageQueryDto` | 200 `MessagePage` (ascending); marks the other participant's unread messages up to the last one returned as read | 403, 404 |
| POST | `/api/inquiries/:inquiry_id/messages` | Participant | body `CreateMessageDto` | 201 `InquiryMessage` | 403, 404, 409 inquiry closed |
| PATCH | `/api/inquiries/:inquiry_id/status` | Participant | body `UpdateInquiryStatusDto` | 200 `Inquiry` | 403, 404 |

Throttle `POST` on inquiries and messages at 20 per minute per IP.

### 6.4 DTO catalogue

All string fields are trimmed (`@Transform`) before validation. "≤ n" means `@MaxLength(n)`.

| DTO | Field | Rules |
|---|---|---|
| `RegisterDto` | `full_name` | string, required, 1–150 |
| | `email` | `@IsEmail`, required, ≤ 255, lowercased |
| | `password` | string, required, 8–72 (bcrypt ignores bytes past 72) |
| | `role` | optional, `@IsIn(['client','establishment'])`, default `client` |
| `LoginDto` | `email`, `password` | required strings (no length hints in errors) |
| `UpdateProfileDto` | `full_name` | string, required, 1–150 (email change is out of scope) |
| `ChangePasswordDto` | `current_password` | string, required, 1–72 |
| | `new_password` | string, required, 8–72 |
| `PaginationQueryDto` | `page`, `limit` | `@Type(() => Number) @IsInt`; page ≥ 1 (default 1); limit 1–50 (default 10) |
| `CreateCategoryDto` | `category_name` | string, required, 1–100, case-insensitive unique (service) |
| | `description` | optional string, ≤ 1000 |
| `UpdateCategoryDto` | | `PartialType(CreateCategoryDto)` |
| `EstablishmentQueryDto` | `page`, `limit` | as `PaginationQueryDto` |
| | `search` | optional string, ≤ 100; case-insensitive match on name, address, description |
| | `category_id` | optional int ≥ 1 |
| | `min_rating` | optional number 1–5, ≤ 1 decimal place |
| | `sort` | optional `@IsIn(['newest','name','rating'])`, default `newest` |
| | `order` | optional `@IsIn(['asc','desc'])`; default `asc` for `name`, `desc` otherwise |
| `CreateEstablishmentDto` | `category_id` | int ≥ 1, must exist (`404`) |
| | `establishment_name` | string, required, 1–200 |
| | `description` | optional string, ≤ 2000 |
| | `address` | string, required, 1–255 |
| | `contact_number` | optional, `@Matches(/^[0-9+()\-\s]{7,30}$/)` |
| | `opening_hours` | optional string, ≤ 255 |
| `UpdateEstablishmentDto` | | `PartialType(CreateEstablishmentDto)`; `owner_user_id` and `cover_photo` are never accepted |
| `ReviewQueryDto` | `page`, `limit` | as `PaginationQueryDto` |
| | `sort` | optional `@IsIn(['newest','highest','lowest'])`, default `newest` |
| `CreateReviewDto` | `rating` | `@IsInt @Min(1) @Max(5)` |
| | `review_title` | string, required, 3–150, `@IsMeaningfulText({ minWords: 1 })` |
| | `review_text` | string, required, 20–5000, `@IsMeaningfulText({ minWords: 4 })` |
| `UpdateReviewDto` | | `PartialType(CreateReviewDto)`; at least one field (`400` otherwise) |
| `SavedPlaceQueryDto` | `page`, `limit` | as `PaginationQueryDto` |
| | `status` | optional `@IsIn(['all','to_visit','visited'])`, default `all` |
| `CreateSavedPlaceDto` | `establishment_id` | int ≥ 1, must exist (`404`) |
| | `visited` | optional boolean, default `false` (true records a past visit) |
| `UpdateSavedPlaceDto` | `visited` | `@IsBoolean`, required |
| `CreateBookingDto` | `establishment_id` | int ≥ 1, must exist (`404`) |
| | `booking_date` | `@Matches(/^\d{4}-\d{2}-\d{2}$/)`, real date; today (Manila) to today + 180 days (service, `400`) |
| | `booking_time` | optional, 24-hour `HH:mm` from `00:00` to `23:59` (`@Matches(TIME_HHMM)`, regex constant exported by `date.util.ts`) |
| | `end_date` | optional, same format, ≥ `booking_date` and ≤ `booking_date` + 30 days (service, `400`) |
| | `party_size` | `@IsInt @Min(1) @Max(50)` |
| | `special_request` | optional string, ≤ 500 |
| `BookingQueryDto` | `page`, `limit` | as `PaginationQueryDto` |
| | `status` | optional `@IsEnum(BookingStatus)` |
| | `establishment_id` | optional int ≥ 1; for establishment accounts it must be their own (`403`) |
| `UpdateBookingStatusDto` | `status` | `@IsIn(['confirmed','declined','cancelled','completed'])` |
| `CreateInquiryDto` | `subject` | string, required, 3–150 |
| | `message_text` | string, required, 1–2000 |
| `InquiryQueryDto` | `page`, `limit` | as `PaginationQueryDto` |
| | `status` | optional `@IsIn(['open','closed'])` |
| | `establishment_id` | optional int ≥ 1; as in `BookingQueryDto` |
| `MessageQueryDto` | `after_message_id` | optional int ≥ 0, default 0 |
| | `limit` | optional int 1–100, default 50 |
| `CreateMessageDto` | `message_text` | string, required, 1–2000 |
| `UpdateInquiryStatusDto` | `status` | `@IsIn(['open','closed'])` |
| Image files | `file` / `files` | JPEG/PNG/WebP, ≤ 5 MB each, magic bytes verified; stored URL generated by the server, never accepted from the client |

### 6.5 Response shapes

Timestamps are ISO-8601 UTC strings; `booking_date`/`end_date` are `YYYY-MM-DD` and `booking_time` is `HH:mm` (Asia/Manila local). Image fields are absolute URLs or `null`. Placeholder values below are illustrative.

**AuthResponse**
```json
{ "access_token": "eyJhbGciOi...", "user": { "...": "UserResponse" } }
```

**UserResponse** (the token's own user only)
```json
{ "user_id": 7, "full_name": "Sample Client", "email": "client@example.com", "role": "client",
  "profile_photo": null, "created_at": "2026-11-02T03:15:00.000Z", "is_admin": false }
```

**PublicAuthor** (the only user fields any other account can see)
```json
{ "user_id": 7, "full_name": "Sample Client", "profile_photo": null }
```

**Category** (`establishment_count` from `_count`)
```json
{ "category_id": 3, "category_name": "Cafes", "description": "Coffee shops and light meals", "establishment_count": 4 }
```

**CategoryRef**
```json
{ "category_id": 3, "category_name": "Cafes" }
```

**EstablishmentSummary** (embedded in SavedPlace, Booking, Inquiry)
```json
{ "establishment_id": 12, "establishment_name": "Sample Cafe", "address": "Sample address, Butuan City",
  "cover_photo": null, "category": { "category_id": 3, "category_name": "Cafes" } }
```

**EstablishmentListItem** (`saved_place_id` is `null` without a client token)
```json
{ "establishment_id": 12, "establishment_name": "Sample Cafe", "description": null,
  "address": "Sample address, Butuan City", "contact_number": null, "opening_hours": null,
  "cover_photo": "http://localhost:3001/uploads/establishments/3f1c.jpg", "created_at": "2026-10-20T08:00:00.000Z",
  "category": { "category_id": 3, "category_name": "Cafes" },
  "average_rating": 4.3, "review_count": 18, "saved_place_id": null }
```

**EstablishmentDetail** = EstablishmentListItem plus:
```json
{ "owner_user_id": 5, "visited_at": null, "my_review_id": null }
```
`average_rating` is rounded to 1 decimal, `null` with no reviews; `review_count` is `0` then. `visited_at` and `my_review_id` are the token client's own values, `null` otherwise.

**Review**
```json
{ "review_id": 31, "user_id": 7, "establishment_id": 12, "rating": 4, "rating_label": "Very good", "rating_group": "good",
  "review_title": "Good coffee, slow service", "review_text": "The iced latte was great but we waited twenty minutes for it.",
  "created_at": "2026-11-20T05:00:00.000Z", "is_verified_visit": true,
  "author": { "user_id": 7, "full_name": "Sample Client", "profile_photo": null },
  "photos": [ { "photo_id": 4, "review_id": 31, "photo_url": "https://<ref>.supabase.co/storage/v1/object/public/baklay-images/reviews/9a2e.webp", "uploaded_at": "2026-11-20T05:01:00.000Z" } ] }
```

**ReviewPhoto**
```json
{ "photo_id": 4, "review_id": 31, "photo_url": "https://...", "uploaded_at": "2026-11-20T05:01:00.000Z" }
```

**SavedPlace** (`review_id` = the client's review of this place, or `null`; Nuxt shows "How was it?" when `visited_at` is set and `review_id` is `null`)
```json
{ "saved_place_id": 9, "establishment_id": 12, "saved_at": "2026-11-01T02:00:00.000Z",
  "visited_at": "2026-11-18T09:30:00.000Z", "review_id": null,
  "establishment": { "...": "EstablishmentSummary" } }
```

**Booking**
```json
{ "booking_id": 15, "user_id": 7, "establishment_id": 12, "booking_date": "2026-12-05", "booking_time": "18:30",
  "end_date": null, "party_size": 4, "special_request": "Window table if possible", "status": "pending",
  "created_at": "2026-11-30T13:00:00.000Z",
  "establishment": { "...": "EstablishmentSummary" }, "client": { "...": "PublicAuthor" } }
```

**Inquiry** (`unread_count` = messages from the other participant with `read_at` null)
```json
{ "inquiry_id": 3, "user_id": 7, "establishment_id": 12, "subject": "Do you accept walk-ins?", "status": "open",
  "created_at": "2026-11-29T01:00:00.000Z",
  "establishment": { "...": "EstablishmentSummary" }, "client": { "...": "PublicAuthor" },
  "last_message": { "...": "InquiryMessage" }, "unread_count": 1 }
```

**InquiryMessage** (`is_mine` = `sender_id` equals the token user)
```json
{ "message_id": 41, "inquiry_id": 3, "sender_id": 5, "message_text": "Yes, until 8 PM.",
  "created_at": "2026-11-29T01:05:00.000Z", "read_at": null, "is_mine": false }
```

**MessagePage**
```json
{ "data": [ { "...": "InquiryMessage" } ], "meta": { "has_more": false } }
```

**Paginated\<T\>** (`total_pages` = `ceil(total / limit)`, `0` when empty; a page past the end returns `data: []`)
```json
{ "data": [], "meta": { "page": 1, "limit": 10, "total": 42, "total_pages": 5 } }
```

**Health**
```json
{ "status": "ok" }
```

**ErrorResponse** (an object; `message` is a `string[]` for DTO validation failures)
```json
{ "status_code": 400, "message": ["review_text must be at least 20 characters"], "timestamp": "2026-11-30T13:00:00.000Z" }
```

## 7. Business rules and validation

### 7.1 General rules

- **Rating** is an integer 1–5, enforced twice: DTO and the DB `CHECK`. Labels per section 4.1.
- **Authorship and ownership** always come from the token (ground rule 3).
- **Foreign-key references must exist.** A `category_id` or `establishment_id` that points at nothing returns `404`, never a raw FK error. Check existence in the service before inserting.
- **Category names** have no UNIQUE constraint in the schema, so reject case-insensitive duplicates in the service (`409`). Deleting a category that establishments use returns `409` (count first; also catch `P2003`).
- **Public author info:** other accounts see only `PublicAuthor`. Email, role, and admin status never appear in responses about someone else. Booking and inquiry participants see each other only as `PublicAuthor` + `EstablishmentSummary`; contact happens through inquiries.
- **Multi-step writes** run in a transaction.
- **Status codes:** `400` validation or date rule, `401` missing/invalid token or bad login, `403` not allowed (wrong role, not owner, not visited), `404` missing record or dangling reference, `409` conflict (duplicates, category in use, invalid booking transition, closed inquiry, account still owns listings), `429` throttle or daily review cap.

### 7.2 Saved places lifecycle (what comes after "saved")

| State | Condition | How it is reached |
|---|---|---|
| To visit | `visited_at` is null | `POST /saved-places` |
| Visited | `visited_at` set | `PATCH /saved-places/:id { "visited": true }`, `POST /saved-places { "visited": true }` for a past visit, or automatically when a booking is completed |
| Reviewed | `review_id` (derived) not null | client posts a review; prompted by "How was it?" |

- `visited: false` clears `visited_at` (a mistaken tap); an existing review is unaffected.
- Saving is unique per (user, establishment): insert and catch `P2002` → `409 Place already saved`, after checking the establishment exists (`404`). Don't check-then-insert.
- `GET /saved-places?status=to_visit|visited` filters on `visited_at`. Order: `saved_at` desc.

### 7.3 Review validation (handling nonsense and bluffing reviews)

Layered checks, in this order in `ReviewsService.create`:

| # | Threat | Check | Layer | Result |
|---|---|---|---|---|
| R1 | Establishment accounts reviewing (including their own listing) | `@Roles(Role.Client)` | guard | 403 |
| R2 | Out-of-range rating, missing or oversized fields | DTO rules | ValidationPipe + DB CHECK | 400 |
| R3 | Gibberish, keyboard mashing, emoji/symbol spam, links, copy-paste repetition | `@IsMeaningfulText` | DTO | 400 |
| R4 | Reviewing a place never visited | a saved place with `visited_at` set must exist for (user, establishment) | service | 403 `Mark this place as visited before reviewing it` |
| R5 | Repeated reviews of one place to sway its average | UNIQUE (user_id, establishment_id); edit the existing review instead | DB, `P2002` | 409 `You already reviewed this place` |
| R6 | Burst posting | at most 5 new reviews per user per rolling 24 hours | service | 429 |
| R7 | The same text pasted on many places | another review by this user with the same `review_text` (`equals`, `mode: 'insensitive'`) | service | 409 |
| R8 | Trust signal for readers | `is_verified_visit` = the author has a `completed` booking at this establishment | derived | badge |
| R9 | Abuse that passes every check | admin takedown `DELETE /reviews/:id` | Admin | 204 |

`PATCH /reviews/:id` re-runs R2, R3, and R7. Limitation to state honestly: heuristics cannot catch a fluent false review; R4 and R8 are the realistic defenses, and R9 is the backstop.

`@IsMeaningfulText` (`common/validators/is-meaningful-text.validator.ts`) is a custom class-validator decorator around this pure function (unit-tested); the error message is `` `${property} ${problem}` ``:

```ts
export function meaningfulTextProblem(value: string, minWords: number): string | null {
  const text = value.trim();
  const words = (text.toLowerCase().match(/[\p{L}\p{N}']+/gu) ?? []).filter((w) => /\p{L}/u.test(w));
  const nonSpace = text.replace(/\s/g, '');
  const letters = (nonSpace.match(/\p{L}/gu) ?? []).length;
  if (words.length < minWords) return `must contain at least ${minWords} word(s)`;
  if (nonSpace.length && letters / nonSpace.length < 0.6) return 'must be mostly words, not symbols, numbers or emoji';
  if (/(.)\1{5,}/u.test(text)) return 'must not repeat a character 6 or more times in a row';
  if (/(https?:\/\/|www\.)\S+/i.test(text) || /\S+@\S+\.\S+/.test(text)) return 'must not contain links or email addresses';
  if (words.some((w) => w.length >= 6 && !/[aeiouy]/.test(w))) return 'looks like random typing';
  if (words.length >= 8 && new Set(words).size / words.length < 0.4) return 'repeats the same words too often';
  return null;
}
```

It accepts English, Filipino, and Cebuano text (Unicode letters). Length limits are separate `@Length` rules.

### 7.4 Booking rules

- Only clients book; the establishment must exist (`404`).
- `booking_date` is between today and today + 180 days (Asia/Manila); `end_date`, when given, is between `booking_date` and `booking_date` + 30 days (`400`).
- A client may hold only one active (`pending` or `confirmed`) booking per establishment per `booking_date`: check in the service before inserting (`409`).
- There is no capacity model; the establishment confirms or declines each request manually.

### 7.5 Booking status transitions

| From | To | Actor | Extra condition (`409` if not met) |
|---|---|---|---|
| pending | confirmed | owner | `booking_date` ≥ today |
| pending | declined | owner | — |
| pending | cancelled | client | — |
| confirmed | cancelled | client or owner | `booking_date` ≥ today |
| confirmed | completed | owner | `booking_date` ≤ today |

`declined`, `cancelled`, and `completed` are terminal. A participant who is not the allowed actor gets `403`; a transition not in the table gets `409 Cannot change a <from> booking to <to>`. Apply the change with `updateMany({ where: { booking_id, status: from }, data: { status: to } })` and return `409` when `count` is 0 (someone changed it first). On `completed`, in the same interactive transaction, upsert the client's saved place for that establishment and set `visited_at = now()` if it is null; this feeds the "How was it?" prompt and makes the client eligible to review with a verified badge.

### 7.6 Inquiry and message rules

- Only clients open inquiries; the inquiry and its first message are created in one transaction.
- Both participants can post messages while the inquiry is `open`; posting to a `closed` inquiry → `409`. Either participant may close or reopen it.
- `GET /inquiries/:id/messages` returns messages with `message_id > after_message_id`, ascending, `limit + 1` fetched to compute `has_more`; then marks the other participant's unread messages in that inquiry as read, but only up to the last message returned (`updateMany` where `read_at` is null, `sender_id` ≠ actor and `message_id` ≤ the last returned id, or ≤ `after_message_id` when the page is empty). Messages past the page, or posted after the query, stay unread until a later poll returns them.
- Chat is REST polling, not real time (section 13). `GET /inquiries` returns `last_message` (one `findMany` with `distinct: ['inquiry_id']`, ordered by `message_id` desc) and `unread_count` (one `groupBy`).

### 7.7 Data validation matrix (presentation and Postman "Data Validation" folder)

Each row is one Postman request in the "Data Validation" folder and one line of the final-presentation demo. Expected responses use the ErrorResponse shape.

| ID | Rule | Layer | Bad input | Expected |
|---|---|---|---|---|
| V01 | Email format | DTO | `"email": "not-an-email"` | 400 |
| V02 | Duplicate email (case-insensitive) | service + UNIQUE | register `Client@Example.com` twice | 409 |
| V03 | Password length | DTO | `"password": "short"` | 400 |
| V04 | Admin email cannot self-register | service | register an `ADMIN_EMAILS` address | 409 |
| V05 | Role whitelist | DTO | `"role": "admin"` | 400 |
| V06 | Extra fields stripped | ValidationPipe | `"is_admin": true` on register | 201, field ignored |
| V07 | Id param type | `ParseIntPipe` | `GET /api/establishments/abc` | 400 |
| V08 | Dangling FK | service | `category_id: 9999` on create establishment | 404 |
| V09 | Duplicate category name | service | `"cafes"` when `Cafes` exists | 409 |
| V10 | Category in use | service + RESTRICT | delete a category with listings | 409 |
| V11 | Contact number format | DTO | `"contact_number": "call me"` | 400 |
| V12 | Pagination cap | DTO | `?limit=500` | 400 |
| V13 | Sort whitelist | DTO | `?sort=password_hash` | 400 |
| V14 | Rating range | DTO + CHECK | `"rating": 6` | 400 |
| V15 | Rating type | DTO | `"rating": 4.5` | 400 |
| V16 | Review too short | DTO | `"review_text": "nice"` | 400 |
| V17 | Keyboard mash | DTO | `"review_text": "asdfghjkl qwrtyp zxcvbnm lkjhgf"` | 400 |
| V18 | Character spam | DTO | `"review_text": "goooooooood place!!!!!!!"` | 400 |
| V19 | Links in reviews | DTO | text containing `https://spam.example` | 400 |
| V20 | Review without visit | service | client never marked the place visited | 403 |
| V21 | One review per place | UNIQUE | second review of the same place | 409 |
| V22 | Copy-paste review | service | same text on a second place | 409 |
| V23 | Establishment cannot review | guard | establishment token posts a review | 403 |
| V24 | Not the owner | service | user A edits user B's review | 403 |
| V25 | Duplicate save | UNIQUE | save the same place twice | 409 |
| V26 | Booking in the past | service | `booking_date` yesterday | 400 |
| V27 | Booking date format | DTO | `"booking_date": "12/05/2026"` | 400 |
| V28 | Party size | DTO + CHECK | `"party_size": 0` | 400 |
| V29 | End before start | service + CHECK | `end_date` < `booking_date` | 400 |
| V30 | Invalid transition | service | cancel a `completed` booking (or confirm a cancelled one); `pending` is not an accepted target, so sending it is a `400` from the DTO | 409 |
| V31 | Wrong actor | service | client tries to confirm | 403 |
| V32 | Closed inquiry | service | post a message after closing | 409 |
| V33 | Image type | multer + magic bytes | upload a `.pdf` renamed `.jpg` | 400 |
| V34 | Photo limit | service | 6th photo on one review | 400 |

## 8. Directory: listing, search, filter, classification

`GET /establishments` with `EstablishmentQueryDto` (section 6.4). The `category_id` filter is the classification feature.

**Query strategy (one code path for every sort):**
1. A tagged `$queryRaw` returns the page of ids, and a second one the total, with filters, rating aggregate, and sort applied in SQL.
2. `findMany({ where: { establishment_id: { in: ids } }, include: { category: { select: { category_id: true, category_name: true } } } })`, then re-order rows to match `ids`.
3. `review.groupBy({ by: ['establishment_id'], where: { establishment_id: { in: ids } }, _avg: { rating: true }, _count: { _all: true } })` and merge (`Math.round(avg * 10) / 10`; no reviews → `null` and `0`).
4. If a client token is present, `savedPlace.findMany({ where: { user_id, establishment_id: { in: ids } } })` and merge `saved_place_id`; otherwise `null`.

```ts
const conds: Prisma.Sql[] = [];
if (q.search) {
  const term = `%${escapeLike(q.search)}%`;            // escapeLike: s.replace(/[\\%_]/g, '\\$&')
  conds.push(Prisma.sql`(e.establishment_name ILIKE ${term} OR e.address ILIKE ${term} OR e.description ILIKE ${term})`);
}
if (q.category_id) conds.push(Prisma.sql`e.category_id = ${q.category_id}`);
const where = conds.length ? Prisma.sql`WHERE ${Prisma.join(conds, ' AND ')}` : Prisma.empty;
// Compare the 1-decimal average users see, so a place shown as 4.0 (e.g. 3.96) is in "4+". Sorting keeps the exact average.
const having = q.min_rating != null ? Prisma.sql`HAVING ROUND(COALESCE(AVG(r.rating), 0), 1) >= ${q.min_rating}` : Prisma.empty;
const sort = q.sort ?? 'newest';
const dir = (q.order ?? (sort === 'name' ? 'asc' : 'desc')) === 'asc' ? Prisma.sql`ASC` : Prisma.sql`DESC`;
const orderBy =
  sort === 'rating' ? Prisma.sql`ORDER BY COALESCE(AVG(r.rating), 0) ${dir}, e.establishment_id DESC`
  : sort === 'name' ? Prisma.sql`ORDER BY e.establishment_name ${dir}, e.establishment_id DESC`
  : Prisma.sql`ORDER BY e.created_at ${dir}, e.establishment_id DESC`;
const base = Prisma.sql`
  FROM establishments e LEFT JOIN reviews r ON r.establishment_id = e.establishment_id
  ${where} GROUP BY e.establishment_id ${having}`;

const rows = await this.prisma.$queryRaw<{ establishment_id: number }[]>`
  SELECT e.establishment_id ${base} ${orderBy} LIMIT ${limit} OFFSET ${(page - 1) * limit}`;
const [{ total }] = await this.prisma.$queryRaw<{ total: bigint }[]>`
  SELECT COUNT(*) AS total FROM (SELECT e.establishment_id ${base}) t`;
// COUNT is bigint: Number(total)
```

Only whitelisted `sort`/`order` values reach `ORDER BY`. `GET /users/me/establishments` uses a plain `findMany` filtered by `owner_user_id` plus steps 3–4. If the directory grows, add a `pg_trgm` index on `establishment_name` through a schema change.

## 9. File uploads (profile photos, cover photos, review photos)

The ERD stores image locations as `VARCHAR(500)` URLs, so files live outside the database and the API stores a location string.

**Render's free web services have an ephemeral filesystem**: anything written to local disk is lost on every redeploy, restart, or spin-down. Put file handling behind a `StorageService` with two drivers chosen by `STORAGE_DRIVER`:

| Driver | Where files go | Value stored in the DB column | Use for |
|---|---|---|---|
| `local` | `UPLOAD_DIR/profiles`, `/establishments`, `/reviews`, served by `ServeStaticModule` at `/uploads` | relative path, e.g. `/uploads/reviews/<uuid>.jpg` | local development only |
| `supabase` | Supabase Storage public-read bucket (`SUPABASE_BUCKET`) with the same three folders | full public URL from `getPublicUrl` | the Render deployment |

- Use Multer `memoryStorage()` for both drivers; the service writes the buffer to disk or to Supabase. Name files with `randomUUID()` plus an extension derived from the verified type, never the client's filename.
- Supabase uploads use the **service-role key**, which lives only in server env vars (never in Git or Nuxt).
- `AssetUrlService.toPublic(value)` passes `http(s)` values through unchanged and prefixes relative paths with `PUBLIC_BASE_URL`, so responses always carry absolute URLs.
- **Reads never call Storage.** The row already holds the public URL, so returning a profile, listing, or review is one database query; the browser fetches the image itself. Storage is called only to upload or delete.
- Allow JPEG, PNG, WebP; 5 MB per file; max 5 photos per review (count existing + incoming in the service).
- The MIME type is client-declared. Verify magic bytes on the buffer before storing and reject mismatches, with a small hand-written check of fixed byte positions (`detectImageMime` in `image-upload.options.ts`): JPEG `FF D8 FF`, PNG `89 50 4E 47 0D 0A 1A 0A`, WebP `RIFF` + 4 bytes + `WEBP`. Don't use the `file-type` package: v16 loops forever on a crafted file (GHSA-5v7r-6r5c-r473), which freezes the whole API, and v17+ is ESM-only and does not load in this CommonJS project.
- Photo rows for one upload call are inserted in one transaction after all files are stored; if the insert fails, remove the stored files.
- On delete (photo, review, establishment, replaced cover/profile photo, deleted account) collect the stored values first, delete the rows, then remove the objects best-effort; a missing file must never fail the request.

```ts
export const imageUploadOptions: MulterOptions = {
  storage: memoryStorage(),
  fileFilter: (_req, file, cb) =>
    /^image\/(jpeg|png|webp)$/.test(file.mimetype)
      ? cb(null, true)
      : cb(new BadRequestException('Only JPEG, PNG or WebP images are allowed'), false),
  limits: { fileSize: 5 * 1024 * 1024, files: 5 },
};
// @UseInterceptors(FilesInterceptor('files', 5, imageUploadOptions)) / FileInterceptor('file', imageUploadOptions)

export interface StorageService {
  save(file: Express.Multer.File, folder: 'profiles' | 'establishments' | 'reviews'): Promise<string>; // value to store in the DB
  remove(storedValue: string): Promise<void>;
}
// supabase driver:
//   await supabase.storage.from(bucket).upload(path, file.buffer, { contentType: file.mimetype });
//   return supabase.storage.from(bucket).getPublicUrl(path).data.publicUrl;
// remove(): derive the object path from the stored URL, then supabase.storage.from(bucket).remove([path]).
```

## 10. Bootstrap and global exception filter (`main.ts`)

```ts
const app = await NestFactory.create<NestExpressApplication>(AppModule);
const config = app.get(ConfigService);

app.setGlobalPrefix('api');
app.set('trust proxy', 1);   // Render sits behind a proxy; keeps rate limiting keyed to real client IPs
// helmet's default Cross-Origin-Resource-Policy blocks Nuxt (another origin) from loading /uploads images
app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }));
app.enableCors({
  origin: config.getOrThrow<string>('CORS_ORIGINS').split(',').map((o) => o.trim()),
  methods: ['GET', 'POST', 'PATCH', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization'],
});
app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));
app.useGlobalFilters(new AllExceptionsFilter());
app.useGlobalInterceptors(new ClassSerializerInterceptor(app.get(Reflector)));

const doc = SwaggerModule.createDocument(app, new DocumentBuilder()
  .setTitle('Baklay Butuan API').setVersion('1.0').addBearerAuth().build());
SwaggerModule.setup('api/docs', app, doc);

await app.listen(config.get('PORT') ?? 3001, '0.0.0.0');   // Render injects PORT
```

`whitelist: true` strips any property a DTO doesn't declare, which also blocks mass-assignment attempts such as `is_admin` or `owner_user_id` in a body. `RegisterDto` declares `role` but only accepts `client` or `establishment`.

**Global exception filter.** One consistent error shape, `{ status_code, message, timestamp }`; stack traces and database errors never reach the client. Services translate expected Prisma errors (section 4.6); the filter maps any that slip through generically and answers everything else with a logged, generic `500`. Two additions keep client mistakes out of the `500` path: a `413` is answered as `400` (an image over 5 MB from Multer: `Each image must be 5 MB or smaller`; a JSON body over the parser limit: `Request body is too large`), and the body parser's own errors (http-errors with a 4xx `status` and `expose: true`, such as malformed JSON) keep their status and message.

```ts
import { Prisma } from '../../generated/prisma/client';

const PRISMA_HTTP: Record<string, [number, string]> = {
  P2002: [HttpStatus.CONFLICT, 'Conflict with existing data'],
  P2003: [HttpStatus.CONFLICT, 'Related record conflict'],
  P2025: [HttpStatus.NOT_FOUND, 'Record not found'],
};

@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger(AllExceptionsFilter.name);

  catch(exception: unknown, host: ArgumentsHost) {
    const http = host.switchToHttp();
    const res = http.getResponse<Response>();
    const req = http.getRequest<Request>();

    let status_code = HttpStatus.INTERNAL_SERVER_ERROR;
    let message: string | string[] = 'Internal server error';   // generic on purpose

    if (exception instanceof HttpException) {
      status_code = exception.getStatus();
      const body = exception.getResponse();
      message = typeof body === 'string' ? body : ((body as any).message ?? exception.message);
    } else if (exception instanceof Prisma.PrismaClientKnownRequestError && PRISMA_HTTP[exception.code]) {
      [status_code, message] = PRISMA_HTTP[exception.code];
      this.logger.warn(`${req.method} ${req.url} ${exception.code}`);
    } else {
      // raw DB/runtime errors: log the detail here, never send it
      this.logger.error(`${req.method} ${req.url}`, exception instanceof Error ? exception.stack : String(exception));
    }
    res.status(status_code).json({ status_code, message, timestamp: new Date().toISOString() });
  }
}
```

## 11. Supabase and environment configuration

### 11.1 What Supabase is used for

Supabase is a Backend-as-a-Service, but the course requires a coded backend (Laravel, NestJS, or Django), and the team chose NestJS. Supabase is therefore "the other backend" behind NestJS (section 3.2), and only two of its parts are used: **managed PostgreSQL** and **Storage**. Supabase Auth, the auto-generated Data API, Realtime, and Edge Functions are not used. The business rules (ownership, booking transitions, review validation, admin derivation) live in NestJS, where they are typed, tested, and documented in one place, and a single API surface is easier to secure.

**Where each piece of data lives** (decided by NestJS; ground rule 6):

| Data | Lives in | What the database stores |
|---|---|---|
| Accounts, categories, listings, reviews, review photo records, saved places, bookings, inquiries, messages | Supabase PostgreSQL | the rows |
| Image files (profile, cover, review photos) | Supabase Storage, bucket `baklay-images` | the public URL, in the `VARCHAR(500)` column |
| Secrets (database URLs, JWT secret, service-role key) | `.env` locally, Render environment in production | nothing |

**Two Supabase projects, never synced:**

| Project | Used by | Schema arrives through | Data |
|---|---|---|---|
| `baklay-dev` | every developer's `.env` (local API, `migrate dev`, Prisma Studio) | `npm run db:migrate` (`prisma migrate dev`) | dev seed, including the sample accounts and listings; safe to reset |
| `baklay-prod` | Render only | `prisma migrate deploy` in the Render start command | production seed (categories, admin accounts) + real users; never reset |

- A developer's `.env` never holds production URLs or keys. Production values live only in the Render dashboard and in a gitignored `.env.production.local` used for the one-time production seed and backups.
- `migrate dev` (which can reset a database after drift) never runs against `baklay-prod`; production only receives migrations committed to Git.
- Both projects get the same setup: Data API off, RLS on (from the migrations), a public-read `baklay-images` bucket.
- The free plan allows two active projects. Each pauses after a week without activity, so resume both before demos.

- **Data API off, RLS on.** Tables in `public` can be reachable over Supabase's REST API with the public anon key unless RLS is on, and `users.password_hash` lives there. Turn the Data API off (Dashboard → Integrations → Data API) and enable RLS on every table in the first migration with no policies (section 4.4). The NestJS connection owns the tables and bypasses RLS. Storage uses its own API and is unaffected.
- **Connections** (Dashboard → Connect):

  | URL | Endpoint | Used by |
  |---|---|---|
  | `DATABASE_URL` | Supavisor **transaction pooler, port 6543**, with `?pgbouncer=true` | Prisma Client at runtime through `@prisma/adapter-pg` |
  | `DIRECT_URL` | **port 5432**: the direct host (`db.<ref>.supabase.co`, IPv6-only unless the paid IPv4 add-on is on) or, on IPv4-only networks, the **session pooler** string (also 5432) | Prisma CLI (`migrate`, `db seed`) through `prisma.config.ts`; `pg_dump` |

  Most home and school networks are IPv4-only, so the session pooler string is the safe default for `DIRECT_URL` locally and on Render.
- **Free-plan limits (per project):** 500 MB database, 1 GB file storage, 50 MB per upload.
- **No automatic backups on the free plan.** Keep schema and seed data reproducible in Git (migrations + seed script) and take periodic `pg_dump` exports of `baklay-prod` through its `DIRECT_URL`, stored outside Supabase, before demos and major changes. Write the restore steps in the README.

### 11.2 Environment variables

Validated at startup with Joi in `src/config/env.validation.ts` (`ConfigModule.forRoot({ isGlobal: true, validationSchema })`). Commit `.env.example` with placeholders; never commit `.env` or `.env.production.local`. "Dev" values point at `baklay-dev`; "prod" values (Render) point at `baklay-prod`, including `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY`.

| Variable | Required | Placeholder example | Used by | Secret? |
|---|---|---|---|---|
| `NODE_ENV` | dev + prod | `development` \| `production` | app | no |
| `PORT` | optional (Render injects it) | `3001` | `main.ts` | no |
| `DATABASE_URL` | dev + prod | `postgresql://postgres.<ref>:<password>@aws-0-<region>.pooler.supabase.com:6543/postgres?pgbouncer=true` | PrismaService | yes |
| `DIRECT_URL` | dev + prod (CLI) | `postgresql://postgres.<ref>:<password>@aws-0-<region>.pooler.supabase.com:5432/postgres` | `prisma.config.ts`, `prisma/seed.ts` (optional in the app's Joi schema) | yes |
| `JWT_SECRET` | dev + prod | 64+ random characters (startup rejects fewer than 32) | JwtModule, JwtStrategy | yes |
| `JWT_EXPIRES_IN` | dev + prod | `1d` | JwtModule | no |
| `CORS_ORIGINS` | dev + prod | `http://localhost:3000` (comma-separated; `https://` origins in production) | `main.ts` | no |
| `PUBLIC_BASE_URL` | when `STORAGE_DRIVER=local` | `http://localhost:3001` | AssetUrlService | no |
| `STORAGE_DRIVER` | dev + prod | `local` (dev) \| `supabase` (Render) | StorageService | no |
| `UPLOAD_DIR` | when `local` | `uploads` | StorageService, ServeStaticModule | no |
| `SUPABASE_URL` | when `supabase` | `https://<ref>.supabase.co` | StorageService | no |
| `SUPABASE_SERVICE_ROLE_KEY` | when `supabase` | `<service-role key>` | StorageService (server only, never in Nuxt) | yes |
| `SUPABASE_BUCKET` | when `supabase` | `baklay-images` | StorageService | no |
| `ADMIN_EMAILS` | dev + prod | `admin@example.com` (comma-separated) | JwtStrategy, AuthService, seed | no |
| `SEED_ADMIN_PASSWORD` | seed only | `<set locally>` | `prisma/seed.ts` (admin and dev sample accounts) | yes |

Use `Joi.when('STORAGE_DRIVER', { is: 'supabase', then: Joi.required() })` for the conditional rows.

### 11.3 Storage bucket

- Bucket `baklay-images`, **public read**, created once in the dashboard of each project. Folders: `profiles/`, `establishments/`, `reviews/`. Local development normally uses `STORAGE_DRIVER=local`; point it at the `baklay-dev` bucket only to test the Supabase driver.
- Writes only through the API with the service-role key; there are no client-side uploads and no Storage policies for anon writes.
- Limits enforced by the API: JPEG/PNG/WebP, 5 MB per file, 5 photos per review.
- Deletion: best-effort object removal when the row is removed or replaced (section 9).

### 11.4 Render

- **Repository and workflow:** one **public** GitHub repository, `zymmaki/baklay-butuan-backend`, created by Dev A (section 19.4). `main` auto-deploys; work happens on one branch per build step (`a/07-establishments`, `b/10-bookings`) merged by reviewed pull request (section 19.6). `.gitignore` covers `.env`, `.env.*.local`, `uploads/`, `dist/`, `node_modules/`, `src/generated/`, `graphify-out/`.
- **Render and `baklay-prod` belong to Dev A only.** Dev B never holds production credentials; merging to `main` is how B's work reaches production.
- **Schema path to production:** `migrate dev` on `baklay-dev` → commit `prisma/migrations/` → merge to `main` → Render's start command runs `migrate deploy` on `baklay-prod`.
- **Node:** set `NODE_VERSION=22` in the Render environment (and keep `engines` in `package.json`).
- **Build command:** `npm ci --include=dev && npx prisma generate && npm run build` (`--include=dev` keeps the Nest CLI and Prisma CLI available even when `NODE_ENV=production`).
- **Start command:** `npm run start:render` (`prisma migrate deploy && node dist/main`). The free tier has no pre-deploy command, so pending migrations are applied at start; `migrate deploy` is idempotent. Never run `migrate dev` or `db push` against the production database.
- Set every env var from section 11.2 in the dashboard with `baklay-prod` values (`STORAGE_DRIVER=supabase`, `NODE_ENV=production`).
- Listen on `process.env.PORT` at `0.0.0.0`. Health check path `/api/health`.
- Render terminates TLS, so the service is served over HTTPS with no extra code; `helmet` adds HSTS. Set `trust proxy` (section 10).
- Free web services spin down after 15 idle minutes and take about a minute to wake. Warm the service with `/api/health` before demos.

## 12. Migrations and seeds

- The first migration (`init`) creates the full schema of section 4.5, with the CHECKs and RLS appended by the steps in section 4.4. Later schema changes: edit `schema.prisma` → `npm run db:migrate -- --name <change>` → `npm run prisma:generate`. The schema is final, so a migration that adds or renames a column needs a documented decision first.
- `prisma/seed.ts` builds its own client: `new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DIRECT_URL, ssl: { rejectUnauthorized: false } }) })`, importing from `../src/generated/prisma/client` and `dotenv/config`. Run with `npm run db:seed` (uses `.env`, so `baklay-dev`).
- **Production seed** (once, after the first deploy, and again only if `ADMIN_EMAILS` gains an address): from a dev machine, `DOTENV_CONFIG_PATH=.env.production.local npm run db:seed`, where that gitignored file holds `baklay-prod`'s `DIRECT_URL`, `ADMIN_EMAILS`, `SEED_ADMIN_PASSWORD`, and `NODE_ENV=production` (so no sample data is created). `dotenv/config` reads `DOTENV_CONFIG_PATH` in both `prisma.config.ts` and the seed script.
- **Seed (idempotent, safe to re-run):**
  - Categories: Tourist Spots, Hotels, Cafes, Restaurants, each with a one-line description (`findFirst` by name, case-insensitive, then create).
  - One account per email in `ADMIN_EMAILS` that doesn't exist yet (`upsert` by email, `update: {}`), role `client`, password `SEED_ADMIN_PASSWORD` (bcrypt-hashed); change it after first login.
  - **Development only** (`NODE_ENV !== 'production'`): `owner@example.com` (role `establishment`) owning obviously fake listings ("Sample Cafe", "Sample Hotel"), and `client@example.com` (role `client`) with "Sample Cafe" saved and marked visited, so the review flow can be tested right away. Never invent real Butuan City businesses, addresses, or phone numbers.

## 13. Nuxt.js integration contract

Treat this as the API's promise to the frontend; keep it stable. The backend team owns implementation decisions; the frontend consumes this contract and nothing else. A change the frontend needs is made in the contract (SKILL.md and Swagger) and in both repos, never worked around with a direct database or Supabase call.

- **Supabase:** Nuxt never imports `@supabase/supabase-js`, never calls Supabase's APIs, and holds no Supabase URL or key. It only renders the public image URLs that API responses carry.

- **Base URL:** `${NUXT_PUBLIC_API_BASE}` = `http://localhost:3001/api` in dev and `https://<service>.onrender.com/api` in production.
- **Auth:** `Authorization: Bearer <access_token>`. A `401` means the token is missing/expired: the frontend clears the session and redirects to login. Use `user.role` and `user.is_admin` from `AuthResponse` / `GET /auth/me` to choose the client or establishment UI.
- **CORS:** list every Nuxt origin in `CORS_ORIGINS`, including the deployed site's `https://` origin. If the app is wrapped with Capacitor, also add `capacitor://localhost` and `http://localhost`.
- **JSON:** snake_case keys that match the ERD column names exactly; derived and envelope keys use the same casing (`average_rating`, `is_admin`, `access_token`, `total_pages`, `status_code`). Timestamps ISO-8601 UTC; booking dates/times are Manila-local strings (section 6.5).
- **Errors:** `{ status_code, message, timestamp }`. `message` is a `string[]` for validation failures (`400`), so handle both string and array.
- **Chat:** while an inquiry thread is open, poll `GET /inquiries/:id/messages?after_message_id=<last id>` every 5–10 seconds and append the results; stop polling when the page is hidden. Refresh the inbox (`GET /inquiries`) on focus to update `unread_count`.
- **"How was it?":** on saved places and establishment detail, show the review prompt when `visited_at` is set and `review_id` / `my_review_id` is `null`.
- **Cold starts:** on Render's free tier the first request after 15 idle minutes can take about a minute. Show a loading state; warm `GET /api/health` before a demo.
- **Lists:** `{ data, meta }`.
- **Types:** Swagger JSON at `/api/docs-json`; generate typed clients with `openapi-typescript` instead of hand-copying interfaces.
- **Dev proxy (optional):** a Nuxt `routeRules` / Nitro `devProxy` entry for `/api` avoids CORS in development.

Illustrative Nuxt composable (for the frontend teammate; keep it out of the backend repo):

```ts
// composables/useApi.ts
export const useApi = () => {
  const { public: { apiBase } } = useRuntimeConfig();
  const token = useCookie<string | null>('baklay_token', { maxAge: 60 * 60 * 24, sameSite: 'lax' });
  return $fetch.create({
    baseURL: apiBase,
    onRequest({ options }) {
      if (token.value) {
        const headers = new Headers(options.headers);
        headers.set('Authorization', `Bearer ${token.value}`);
        options.headers = headers;
      }
    },
    onResponseError({ response }) {
      if (response.status === 401) token.value = null;
    },
  });
};
```

A JS-readable cookie works with SSR but is exposed to XSS. If the team wants httpOnly cookies later, route calls through Nuxt server routes (a BFF) that attach the token server-side.

## 14. Build order and owners

Two developers build this backend concurrently (section 19): **Dev A** (repo owner) and **Dev B**. Each step has one owner and one branch, and becomes one pull request. A step starts only when every step in its "Needs merged" column is merged into `main`.

One step per `/clear` session. Start each session by naming the step, its owner and its "done when" check, and confirm its dependencies are merged (`git fetch origin && git log --oneline origin/main`). Finish by running that check and listing the files changed. Never start the next step unprompted, and never start a step owned by the other developer.

**Phases (what runs at the same time):**

| Phase | Dev A | Dev B |
|---|---|---|
| 1. Foundation | 1 Scaffold → creates the GitHub repo and does the initial push (section 19.4) → 2 Schema and migration | Onboarding (section 19.5): accept invites, clone, `.env`, local health check, read this file |
| 2. Core | 3 Deploy skeleton → 5 Storage core | 4 Auth and shared contracts |
| 3. Features | 6 Categories → 7 Establishments → 8 Reviews and photos | 9 Saved places → 10 Bookings → 11 Inquiries → 12 Users/me |
| 4. Verification | 13 (own modules, plus README, the final checklist and the Postman export) | 13 (own modules) |

| # | Step | Owner | Needs merged | Goal | Files / modules | Key commands | Done when |
|---|---|---|---|---|---|---|---|
| 1 | Scaffold | A | — | Nest app with config, global pipes/filter/CORS/helmet/Swagger, throttler, health | `main.ts`, `app.module.ts`, `config/`, `common/filters`, `modules/health`, `modules/prisma`, `prisma.config.ts`, `tsconfig.build.json`, `.env.example`, `.gitignore` | `nest new`, installs from section 3.1; create the `baklay-dev` project | `npm run build` passes and `dist/main.js` exists; `GET /api/health` → 200 `{"status":"ok"}` against `baklay-dev`; repo created and `main` pushed (section 19.4) |
| 2 | Schema and migration | A | 1 | Full schema, CHECKs, RLS, generated client; `password_hash` global omit in PrismaService | `prisma/schema.prisma`, `prisma/migrations/*_init`, `modules/prisma/prisma.service.ts` | `npm run db:migrate:create -- --name init`, append SQL, `npm run db:migrate`, `npm run prisma:generate` | (all against `baklay-dev`) `\d+` on every table matches section 4.5; `INSERT ... rating = 6` fails with `reviews_rating_check`; `relrowsecurity` is true on all nine tables |
| 3 | Deploy skeleton | A | 2 | Render + `baklay-prod` wired early | `baklay-prod` project, Render settings, Data API off in both projects, buckets created, `.env.production.local` | merge to `main` | `https://<service>.onrender.com/api/health` → 200; `migrate deploy` ran in the deploy log against `baklay-prod`; no developer `.env` contains `baklay-prod` values |
| 4 | Auth and shared contracts | B | 2 | Register/login/me, JwtStrategy, guards, decorators, `Role`, admin seed; plus the shared pieces every later module imports | `modules/auth`; `modules/users/users.module.ts` + `users.mapper.ts` (`toUserResponse`, `toPublicAuthor`, `PublicAuthor` Swagger class); `common/{decorators,guards,enums,dto}` (`PaginationQueryDto`, `Paginated<T>` + `paginate()` helper); `common/utils/prisma-errors.ts`; `prisma/seed.ts` (skeleton + `seedAdmins`); `test/utils/` (app bootstrap, register/login helpers); `@Public()` on the health route; guards in `app.module.ts` | `npm run db:seed` | register client and establishment → 201 with `role`; login → token; `GET /api/auth/me` → 200; without token → 401; register with an `ADMIN_EMAILS` address → 409; seeded admin's `is_admin` is true; `GET /api/health` still 200 without a token |
| 5 | Storage core | A | 2 | StorageService (both drivers), AssetUrlService, upload options with magic-byte check, `/uploads` static serving; the `EstablishmentSummary` mapper that every B module embeds | `common/storage`, `modules/establishments/establishments.mapper.ts` (`toEstablishmentSummary`, `establishmentSummarySelect`, Swagger class), `ServeStaticModule` in `app.module.ts` | `npm test` | unit tests: AssetUrlService passes `http(s)` values through and prefixes relative paths; the local driver saves and removes a file; a renamed PDF fails the magic-byte check; `toEstablishmentSummary` returns the section 6.5 shape with an absolute `cover_photo` |
| 6 | Categories | A | 4 | Public reads, admin writes, seed | `modules/categories`, `seedCategories` in seed | `npm run db:seed` | `GET /api/categories` lists four with `establishment_count`; non-admin `POST` → 403; duplicate name → 409 |
| 7 | Establishments and cover photo | A | 4, 5, 6 | Owner CRUD, list query (search/filter/sort/paginate, rating stats, `saved_place_id`), `GET /users/me/establishments`, cover-photo upload, dev sample data | `modules/establishments`, `common/utils/like.util.ts`, `seedDevSamples` in seed | `npm run db:seed` | establishment account creates a listing (201, `owner_user_id` = token user); client `POST` → 403; other owner `PATCH` → 403; `?sort=rating&min_rating=4&search=sample` returns `{ data, meta }`; cover upload returns an absolute URL; a renamed PDF → 400; with `STORAGE_DRIVER=supabase` the URL is in the bucket and survives a Render redeploy |
| 8 | Reviews and photos | A | 7 | Review CRUD, rating labels, verified badge, review validation R1–R9, photos, `GET /users/me/reviews` | `modules/reviews`, `common/validators`, `common/utils/rating.util.ts` | `npm test` (validator unit tests) | V14–V24 behave as in section 7.7; seeded client posts a valid review → 201 with `rating_label`; 6th photo → 400; admin `DELETE` → 204; `GET /users/me/reviews` returns `Paginated<Review>` |
| 9 | Saved places | B | 4, 5 | Save, list with status filter, mark visited, derived `review_id` | `modules/saved-places` | — | save → 201; duplicate → 409; `PATCH {visited:true}` sets `visited_at`; `?status=visited` filters; a reviewed place shows `review_id` (needs 8 merged; until then check that `review_id` is `null`) |
| 10 | Bookings | B | 9 | Create, list by role, detail, status transitions, completion marks visited | `modules/bookings`, `common/utils/date.util.ts` | `npm test` (transition-table unit tests) | V26–V31 behave as specified; owner completes a booking → client's saved place has `visited_at`; once 8 is merged, the client's later review has `is_verified_visit: true` |
| 11 | Inquiries and messages | B | 4, 5 | Open inquiry, inbox, messages with polling and read marks, close/reopen | `modules/inquiries` | — | client opens an inquiry → 201 with first message; owner replies; client's inbox shows `unread_count: 1`, then 0 after fetching messages; post after close → 409; non-participant → 403 |
| 12 | Users/me | B | 4, 5 | Profile, password, profile photo, delete account (`/users/me/reviews` is step 8 and `/users/me/establishments` is step 7) | `modules/users` | — | wrong current password → 400; profile photo upload returns an absolute URL; deleting a client cascades and removes stored images; deleting an establishment account with listings → 409 |
| 13 | Verification | A and B | 1–12 | Swagger decorators, throttles, e2e specs and Postman requests for **each developer's own modules**; Dev A also writes the README (setup, env table, restore steps, team workflow summary) and ticks the section 16 checklist | own modules, `test/<module>.e2e-spec.ts`, README (A) | `npm run test:e2e`, Postman runner | e2e suite and Postman runner pass on `main`; the checklist in section 16 is fully ticked |

**Waiting on a dependency.** Before step 7 is merged, Dev B has no listings to test against: create a throwaway establishment account through `POST /api/auth/register` and insert a listing for it in Prisma Studio (`npx prisma studio`, `baklay-dev` only), named `B test ...`. Never build another developer's step to unblock yourself; ask them, or move to your next unblocked step.

## 15. Settled decisions (don't re-ask)

If the user later wants to change one, update the documentation as well so design and code stay in step.

- **The schema in section 4 is final**: nine tables, three enums, the CHECKs, and RLS.
- **Two stored roles, client and establishment**, chosen at registration and not changeable through the API. **Admin is an allow-list privilege** (`ADMIN_EMAILS`), not a role value.
- **Establishment accounts own and manage their listings.** Admins manage categories and may take down abusive listings and reviews; they do not create or edit listings and have no other moderation tools.
- **One review per user per establishment**, written only after the place is marked visited. Edit instead of re-reviewing.
- **Bookings are requests, not reservations against capacity**, confirmed manually by the establishment; no payments.
- **Inquiries are the chat feature**: threaded messages over REST polling. No WebSockets, no Supabase Realtime.
- **API field names equal the ERD column names** (snake_case), including nested objects and derived fields.
- **Supabase provides only PostgreSQL and Storage**; NestJS is the only API. NestJS ↔ Supabase is the backend-to-backend design; no second custom backend is added.
- **One home per fact, nothing synced**; two Supabase projects (`baklay-dev`, `baklay-prod`) share schema only through migrations.
- **Listings are maintained by establishment accounts**, never imported or synced from third-party platforms.
- **Stack and hosting:** NestJS, Prisma ORM 7, PostgreSQL on Supabase, API on Render, images in Supabase Storage, JWT access token only (1-day lifetime, no refresh tokens), Swagger + Postman.
- **Two developers, fixed ownership** (section 19): Dev A owns the repo, schema, deployment, storage, categories, establishments, and reviews; Dev B owns auth, users, saved places, bookings, and inquiries. Work reaches `main` only through reviewed pull requests.

## 16. Testing and definition of done

Write tests where mistakes are costly:

- **Unit (services and utils):** `meaningfulTextProblem` (each rule, plus valid English, Filipino, and Cebuano samples), booking transition table (every from/to/actor/date case), ownership rules on review update/delete, duplicate-save conflict, category delete with dependents, rating-stat merging with zero reviews, rating labels.
- **e2e (supertest):** register → login → `me` for both roles; non-admin gets `403` on category writes; client gets `403` on establishment writes; user A cannot edit user B's review; review without a visit → 403; second review → 409; saved-place duplicate → 409; booking lifecycle pending → confirmed → completed marks visited; inquiry thread with read marks; public `GET /establishments` works without a token; unauthenticated `POST /bookings` → 401.
- **Postman (named in the documentation's testing plan):** import the Swagger JSON (`/api/docs-json`) and organize folders by module, plus four cross-cutting folders: CRUD for every entity, authentication/authorization, **Data Validation (V01–V34 from section 7.7, used as the final-presentation demo)**, and error cases (404 dangling reference, 409 duplicates, 403 not-owner).

Before calling a feature done, confirm:

- [ ] Columns, types, nullability, constraints, and indexes match section 4 (including the three CHECKs and both UNIQUE pairs)
- [ ] No response ever contains `password_hash`, or another user's email, role, or admin status
- [ ] Every non-public route is protected by default; role routes carry `@Roles(...)`; ownership is checked in the service
- [ ] Every id param uses `ParseIntPipe`; every body/query is a validated DTO
- [ ] Lists are paginated with `{ data, meta }`; `limit` is capped
- [ ] Uploaded files are type/size limited, renamed, and cleaned up on delete
- [ ] Swagger shows the endpoint with its DTOs and bearer auth
- [ ] Schema changes exist only as Prisma migrations (no `db push` against Supabase)
- [ ] Every error response is `{ status_code, message, timestamp }` and never leaks stack traces or SQL
- [ ] Uploaded images survive a Render redeploy (Supabase driver is active in production)
- [ ] Supabase Data API is off and RLS is enabled on all nine tables, in both projects
- [ ] `baklay-prod` has only received `migrate deploy`; no developer `.env` points at it
- [ ] The Nuxt app holds no Supabase key or client; every request goes through the API
- [ ] Nothing from the out-of-scope list in section 1 has been built

## 17. Alignment with the ITE 18 documentation

The team's design documentation (Caraga State University, CCIS, ITE 18 Backend Track) is revised to match this file (ground rule 7). Cite its sections by title only.

| Documentation section (by title) | Implementation rule |
|---|---|
| Project description; Objectives; Scope & limitations | Section 1 (bookings, inquiries/chat, establishment accounts, and visit tracking are now in scope; the display-only directory limitation is replaced; no third-party listing sync) |
| Backend architecture; Planned Folder Structure | Section 3 (Controller → Service → PrismaService; root `prisma/`; `src/modules/prisma/`) |
| Database schema overview (ERD); Tables, relationships, and normalization; SQL or NoSQL design details | Section 4 (nine tables; rating scale labels; relationship verbs) |
| API routes, endpoints, and HTTP methods; Sample API request and response | Section 6 (access labels and JSON shapes) |
| Authentication and authorization strategy; Protected Routes | Section 5 |
| Data Validation Rules | Sections 6.4 and 7 (validation matrix) |
| Error Handling | Section 10 (error body is an object; `message` may be an array) |
| Password Hashing; HTTPS; Encryption | Section 5 (bcrypt cost 12), section 11.4 |
| Environment Variables | Section 11.2 (authoritative list) |
| Architecture Diagram | Section 3.2 request flow (Nuxt → NestJS → Supabase, backend-to-backend) |
| Planned hosting | Section 11 (Supabase is a BaaS behind a required coded backend; only Postgres and Storage; separate dev and prod projects) |
| Version control and backup | Sections 11.1, 11.4, and 19 (two-developer GitHub workflow) |
| How you will test the API | Section 16 |
| Ethical coding and data protection | Section 18 |

## 18. Privacy, legal, and ethical practice

The documentation rubric grades security, legal, and ethical content, and the Final implements it. This is engineering guidance, not legal advice; confirm specifics with the instructor.

- **Data Privacy Act of 2012 (Republic Act No. 10173)** governs personal data in the Philippines and is administered by the National Privacy Commission. Treat name, email, profile photo, bookings (dates, party size, special requests), and inquiry messages as personal data.
- **Data minimization:** collect only what the schema defines. Don't add phone numbers, birthdates, government IDs, payment details, or location tracking. Establishments and clients communicate through inquiries instead of exchanging contact details.
- **Transparency:** the Nuxt registration screen links a short privacy notice (what is collected, why, who can see it, including that an establishment sees a client's name and booking/inquiry content).
- **Visibility:** other accounts see only `PublicAuthor`. Messages and bookings are visible only to their two participants; admins do not read them.
- **Erasure:** `DELETE /users/me` removes the account, its reviews, saved places, bookings, inquiries, messages, and stored images. Establishment accounts delete their listings first.
- **Protection:** bcrypt hashes, HTTPS, secrets only in env vars, Data API closed and RLS on, least-privilege admin.
- **Logging:** never log passwords, tokens, auth request bodies, or message text; log errors server-side only.
- **Library licensing:** record dependency licenses in the documentation (most of this stack is MIT or Apache-2.0; verify with `npx license-checker --summary`).
- **User-generated content:** the terms say users may upload only photos they have the right to share and must review only places they visited. Review validation (section 7.3) and admin takedown are the only moderation tools; there is no flagging queue.

## 19. Two-developer workflow

Two developers build this backend at the same time, each with their own Claude Code account, and each pushes and merges to GitHub on their own. Both have the same `CLAUDE.md` and this same file, so each can see the other's workload. Ownership below is what keeps them from colliding.

### 19.1 Team

| | Dev A (repo owner) | Dev B |
|---|---|---|
| GitHub account | `zymmaki` | `jerlynmaki` |
| Branch prefix | `a/` | `b/` |
| Build steps (section 14) | 1, 2, 3, 5, 6, 7, 8, 13 (own modules, README, final checklist) | 4, 9, 10, 11, 12, 13 (own modules) |
| Owns outside the code | GitHub repo and its settings, Render, both Supabase organizations, `baklay-prod`, running migrations | nothing; asks Dev A for repo or platform changes |
| Postman "Data Validation" rows (section 7.7) | V07–V24, V33–V34 | V01–V06, V25–V32 |

Fill in both GitHub usernames before the initial push. Claude identifies the developer it is working with from the branch prefix (`a/` or `b/`); on `main` or any other branch it asks once at the start of the session.

### 19.2 File ownership

During the build (steps 1–13) a developer edits only files they own; the final phase (19.10) lifts this for Dev A. To change another developer's file, ask them; if it's small and blocking, make it as its own small pull request that the owner reviews.

| Owner | Files |
|---|---|
| **Dev A** | `prisma/schema.prisma`, `prisma/migrations/**`, `prisma.config.ts`, `src/main.ts`, `src/config/**`, `.env.example`, `tsconfig*.json`, `nest-cli.json`, `eslint.config.mjs`, `.gitignore`, `README.md`, `src/common/filters/**`, `src/common/storage/**`, `src/common/validators/**`, `src/common/utils/{rating,like}.util.ts`, `src/modules/{prisma,health,categories,establishments,reviews}/**`, `postman/**` |
| **Dev B** | `src/common/{decorators,guards,enums,dto}/**`, `src/common/utils/prisma-errors.ts`, `src/common/utils/date.util.ts`, `src/modules/{auth,users,saved-places,bookings,inquiries}/**`, `test/utils/**` |
| **Shared** (rules in 19.3) | `src/app.module.ts`, `prisma/seed.ts`, `package.json`, `package-lock.json`, `test/jest-e2e.json` |
| **Both, by pull request only** | `CLAUDE.md`, `.claude/skills/baklay-butuan-backend/SKILL.md` |

Each developer writes e2e specs only for their own modules, named `test/<module>.e2e-spec.ts`.

Cross-owner edits the build order already plans (no extra pull request needed): Dev B adds `@Public()` to `health.controller.ts` and the global guards to `app.module.ts` in step 4.

**Shared contracts.** These are imported by the other developer's modules, so their exported names and signatures stay stable once merged. Changing one means telling the other developer first.

| Export | Owner | Created in | Used by |
|---|---|---|---|
| `@Public()`, `@Roles()`, `@CurrentUser()`, `JwtAuthGuard`, `OptionalJwtAuthGuard`, `RolesGuard`, `Role`, `AuthUser` | B | 4 | every controller |
| `PaginationQueryDto`, `Paginated<T>`, `paginate()` | B | 4 | every list endpoint |
| `toUserResponse`, `toPublicAuthor`, `PublicAuthor` | B | 4 | reviews (A), bookings, inquiries |
| `isPrismaError` | B | 4 | every service |
| `StorageService`, `AssetUrlService`, `imageUploadOptions` | A | 5 | establishments, reviews, users (B) |
| `toEstablishmentSummary`, `establishmentSummarySelect`, `EstablishmentSummary` | A | 5 | saved places, bookings, inquiries (B) |
| `toReview`, `reviewInclude` | A | 8 | `GET /users/me/reviews` (A) |

### 19.3 Shared files

- **`src/app.module.ts`**: each step adds one import line and one entry in `imports`. Never reorder or reformat the existing entries. On a conflict, keep both sides.
- **`prisma/seed.ts`**: Dev B creates it in step 4 with `main()` calling `seedAdmins()`. Dev A adds `seedCategories()` (step 6) and `seedDevSamples()` (step 7) as separate functions and one call each in `main()`. Each developer edits only their own functions.
- **`package.json` / `package-lock.json`**: every dependency in section 3.1 is already installed. Add a new one only after agreeing with the other developer, pinned to a NestJS 11-compatible major (the latest add-ons target NestJS 12). Lockfile conflicts: section 19.7.
- **Nobody edits the schema after step 2.** It is final (ground rule 1); a change needs both developers, the documentation, and Dev A running the migration.

### 19.4 Creating the repository (Dev A only, once)

Only Dev A does this, after step 1's checks pass. Dev B never creates a repository, never pushes before being invited, and never pushes to `main`.

1. **GitHub account and visibility.** Use the project accounts (`zymmaki`, `jerlynmaki`), not personal ones. The repository is **public**: free accounts get branch protection only on public repositories, and that protection is what enforces the pull-request rule. Public is safe only because secrets never enter Git (`.env` is ignored; section 19.6 "Never").
2. **Create the repository** on github.com (signed in as `zymmaki`) → **New repository**: name `baklay-butuan-backend`, **Public**, and **no** README, `.gitignore`, or license (the project already has them).
3. **Local repository and identity** (in the project folder; no `--global`, so other projects keep their identity):
   ```powershell
   git init -b main
   git config user.name "<your name>"
   git config user.email "<email>"
   ```
   For `<email>`, a public repository publishes every commit's email. Either use the account's email, or keep it private with the account's no-reply address (GitHub → **Settings → Emails** → tick **Keep my email addresses private**, then copy the `...@users.noreply.github.com` address shown there).
   If the project sits inside another Git repository (for example one at your home folder), `git init` here still gives the project its own repository.
4. **Check nothing secret is staged**, then commit:
   ```powershell
   git add .
   git status        # .env, node_modules/, dist/, src/generated/ must NOT be listed
   git commit -m "Step 1: scaffold"
   ```
5. **Push:**
   ```powershell
   git remote add origin https://zymmaki@github.com/zymmaki/baklay-butuan-backend.git
   git push -u origin main
   ```
   The `zymmaki@` in the URL makes Git Credential Manager use (and remember) the project account for this repository only, even when another GitHub account is saved on the same computer. The first push opens a browser sign-in: make sure the browser is signed in to github.com as **`zymmaki`** before approving. Dev B does the same with `jerlynmaki@` (section 19.5).
6. **Repository settings:**
   - **Settings → Collaborators → Add people**: invite `jerlynmaki` (write access).
   - **Settings → General → Pull Requests**: allow **squash merging** only; tick **Automatically delete head branches**.
   - **Settings → Branches → Add branch protection rule** for `main`: **Require a pull request before merging** with **1 approval**, and **Do not allow bypassing the above settings** (so Dev A follows the same rules after the initial push). Leave force pushes and deletions blocked.
7. **Supabase access:** keep `baklay-dev` in its own organization and invite Dev B to it (**Organization → Team → Invite**, role Developer). Create `baklay-prod` (step 3) in a **separate** organization that only Dev A belongs to, so Dev B's dashboard access never reaches production.
8. **Send Dev B, privately** (direct message, never Git, an issue, or a pull request): the `baklay-dev` database password, and the `ADMIN_EMAILS` and `SEED_ADMIN_PASSWORD` values, so both machines seed the same admin accounts.

### 19.5 Onboarding Dev B

1. Node 22 (≥ 22.12, < 23): `nvm install 22` then `nvm use 22`.
2. Accept the GitHub invitation (email, or `github.com/zymmaki/baklay-butuan-backend/invitations`) and the Supabase organization invitation.
3. Clone and set this repository's identity:
   ```powershell
   git clone https://jerlynmaki@github.com/zymmaki/baklay-butuan-backend.git
   cd baklay-butuan-backend
   git config user.name "<your name>"
   git config user.email "<your email or GitHub no-reply address>"
   ```
   The `jerlynmaki@` in the URL keeps Git on the project account if another GitHub account is saved on the computer. The repository is public, so the commit email is public too (see 19.4 step 3 for the no-reply option).
4. `Copy-Item .env.example .env`, then fill it in: both connection strings from `baklay-dev` → **Connect** (transaction pooler 6543 + `?pgbouncer=true` for `DATABASE_URL`, session pooler 5432 for `DIRECT_URL`) with the password from Dev A; a `JWT_SECRET` of your own (`node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"`); `ADMIN_EMAILS` and `SEED_ADMIN_PASSWORD` from Dev A.
5. `npm ci`, `npm run prisma:generate`, `npm run start:dev`; `http://localhost:3001/api/health` → `{"status":"ok"}`.
6. Open the folder in Claude Code. `CLAUDE.md` and this skill come with the repository, so both accounts follow the same rules.

### 19.6 Daily Git workflow (both developers)

**Start a step:**
```powershell
git switch main
git pull
git switch -c b/09-saved-places      # a/ or b/, two-digit step number, short name
```

**While working:** commit small, working changes on the branch and push it (`git push -u origin <branch>` the first time, `git push` after). Commit messages start with the step: `Step 9: add saved places list filter`.

**Before opening the pull request:** bring in what the other developer merged, then re-check:
```powershell
git fetch origin
git merge origin/main                # merge, not rebase: no force-push is ever needed
npm run build; npm run lint; npm test
git push
```

**Open the pull request** on GitHub (base `main`) titled `Step 9: Saved places`, with:
- the step's "done when" check and its result;
- the files changed;
- **Notes for the other developer**: any shared file touched, any shared contract added or changed, anything they need to do after pulling (for example `npm ci` or `npm run prisma:generate`).

Request review from the other developer.

**Review** (the other developer): read the diff, check that it stays within the author's files (section 19.2) and matches this spec, and optionally run it (`git fetch origin; git switch <branch>; npm ci; npm run start:dev`). Approve, or request changes.

**Merge** (the author, after approval and with the build passing): **Squash and merge**, then tell the other developer. Both then run `git switch main; git pull` before their next step. After step 3, every merge to `main` deploys to Render; if the deploy fails, the author tells Dev A and fixes it on a new branch.

**Never:** push to `main` directly (Dev A's initial push is the only exception); force-push; rebase a pushed branch; merge without approval or with a failing build; commit `.env`, `.env.*.local`, `uploads/`, `dist/`, `src/generated/`, or `graphify-out/`.

### 19.7 Resolving merge conflicts

| File | Resolution |
|---|---|
| `src/app.module.ts`, `prisma/seed.ts` | keep both sides' lines |
| `package.json` | keep both sides' dependencies |
| `package-lock.json` | don't edit by hand: `git checkout origin/main -- package-lock.json`, then `npm install`, then commit the result |
| a file the other developer owns | stop and ask them; don't choose for them |
| `CLAUDE.md`, `SKILL.md` | stop; both developers agree on the text |

After resolving: `npm run build; npm test`, then commit the merge.

### 19.8 The shared `baklay-dev` database

Both developers use the same `baklay-dev` project at the same time, which works because the schema is final.

- Only Dev A runs `db:migrate`, `db:migrate:create`, or any `prisma migrate` command. **Nobody** runs `prisma migrate reset` or `prisma db push`.
- Either developer may run `npm run db:seed` at any time (it is idempotent).
- Manual test accounts and data are tagged with the developer: `a.<anything>@example.com` / `b.<anything>@example.com`, listings named `A test ...` / `B test ...`. Never edit or delete the other developer's rows.
- e2e specs create their own users with unique emails (for example with a timestamp) and never truncate or bulk-delete tables.
- Only Dev A changes Supabase project settings.

### 19.9 Changing the spec

`CLAUDE.md` and this file are the contract both Claude Code accounts follow, so they change only through their own pull request (`a/docs-<topic>` or `b/docs-<topic>`) that the other developer approves. Both developers pull `main` afterwards and start a new Claude session so it reads the new rules. When the spec is silent or contradicts itself, the developer asks the other developer, and the decision is written into this file in that pull request.

### 19.10 Final phase (from 2026-12-13)

All 13 build steps (section 14) are merged. From 2026-12-13 until the backend is handed in:

- **Dev A** does every remaining audit, check, and fix across the whole backend, Dev B's files included. The ownership limits in 19.2 and the conflict rule "a file the other developer owns" in 19.7 no longer bind Dev A.
- **Dev B** only reviews and approves Dev A's pull requests. Branch protection (one approval) is unchanged.
- Work goes on `a/` branches named by topic, not step: `a/fix-<topic>` (commit and PR titles `Fix: ...`) and `a/docs-<topic>` (`Docs: ...`). One topic per branch and per pull request.
- Before each pull request: `git fetch origin; git merge origin/main`, then `npm run build`, `npm run lint`, `npm test`, and `npm run test:e2e` when behaviour changed.
- Pull request notes say what changed and how it was checked, enough for Dev B to approve. They don't hand work to Dev B.
- Everything else still holds: the locked schema (ground rule 1), Dev A alone running migrations, the secrets rules, and spec changes only through `a/docs-*` pull requests (19.9).
