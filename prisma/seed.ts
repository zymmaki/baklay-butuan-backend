// Idempotent seed (SKILL.md section 12): safe to re-run. `npm run db:seed`
// uses .env (baklay-dev). Each step owns its own function; add one call per
// function in main() and edit only your own (section 19.3).
import 'dotenv/config';
import { PrismaPg } from '@prisma/adapter-pg';
import * as bcrypt from 'bcrypt';
import { PrismaClient, UserRole } from '../src/generated/prisma/client';
import { parseAdminEmails } from '../src/modules/auth/admin-emails';
import { BCRYPT_COST } from '../src/modules/auth/auth.constants';

const connectionString = process.env.DIRECT_URL;
if (!connectionString) throw new Error('DIRECT_URL is not set');

const prisma = new PrismaClient({
  adapter: new PrismaPg({
    connectionString,
    ssl: { rejectUnauthorized: false },
  }),
});

/**
 * Step 4 (Dev B). One account per ADMIN_EMAILS address that doesn't exist
 * yet, stored with role client (admin is derived from the list, not stored).
 * Existing accounts are left untouched, password included.
 */
async function seedAdmins(): Promise<void> {
  const emails = parseAdminEmails(process.env.ADMIN_EMAILS);
  if (!emails.length) {
    console.log('seedAdmins: ADMIN_EMAILS is empty, nothing to do');
    return;
  }
  const password = process.env.SEED_ADMIN_PASSWORD;
  if (!password) {
    throw new Error('SEED_ADMIN_PASSWORD is required to seed admin accounts');
  }
  const password_hash = await bcrypt.hash(password, BCRYPT_COST);
  for (const email of emails) {
    await prisma.user.upsert({
      where: { email },
      update: {},
      create: {
        full_name: 'Baklay Admin',
        email,
        password_hash,
        role: UserRole.client,
      },
      select: { user_id: true },
    });
  }
  console.log(`seedAdmins: ${emails.length} admin account(s) present`);
}

/**
 * Step 6 (Dev A). The four directory categories; matched case-insensitively
 * by name so an existing row (even renamed in case) is never duplicated.
 */
const CATEGORIES: { category_name: string; description: string }[] = [
  {
    category_name: 'Tourist Spots',
    description: 'Landmarks, parks, museums and other places to visit',
  },
  {
    category_name: 'Hotels',
    description: 'Hotels, inns and other places to stay',
  },
  { category_name: 'Cafes', description: 'Coffee shops and light meals' },
  { category_name: 'Restaurants', description: 'Places for full meals' },
];

async function seedCategories(): Promise<void> {
  let created = 0;
  for (const c of CATEGORIES) {
    const existing = await prisma.category.findFirst({
      where: {
        category_name: { equals: c.category_name, mode: 'insensitive' },
      },
      select: { category_id: true },
    });
    if (existing) continue;
    await prisma.category.create({ data: c, select: { category_id: true } });
    created++;
  }
  console.log(
    `seedCategories: ${CATEGORIES.length} categories present (${created} created)`,
  );
}

/**
 * Step 7 (Dev A). Development only: one establishment account with obviously
 * fake listings, and one client with "Sample Cafe" saved and visited, so the
 * review flow can be tried at once. Never real Butuan businesses or numbers.
 * Accounts use SEED_ADMIN_PASSWORD; existing rows are left as they are.
 */
const SAMPLE_OWNER_EMAIL = 'owner@example.com';
const SAMPLE_CLIENT_EMAIL = 'client@example.com';
const SAMPLE_LISTINGS: {
  establishment_name: string;
  category_name: string;
  description: string;
  opening_hours: string;
}[] = [
  {
    establishment_name: 'Sample Cafe',
    category_name: 'Cafes',
    description: 'A fictional cafe used for development and testing.',
    opening_hours: 'Daily, 8 AM to 8 PM',
  },
  {
    establishment_name: 'Sample Hotel',
    category_name: 'Hotels',
    description: 'A fictional hotel used for development and testing.',
    opening_hours: 'Open 24 hours',
  },
];

async function seedDevSamples(): Promise<void> {
  if (process.env.NODE_ENV === 'production') {
    console.log('seedDevSamples: skipped (NODE_ENV=production)');
    return;
  }
  const password = process.env.SEED_ADMIN_PASSWORD;
  if (!password) {
    throw new Error('SEED_ADMIN_PASSWORD is required to seed sample accounts');
  }
  const password_hash = await bcrypt.hash(password, BCRYPT_COST);
  const upsertUser = (email: string, full_name: string, role: UserRole) =>
    prisma.user.upsert({
      where: { email },
      update: {},
      create: { full_name, email, password_hash, role },
      select: { user_id: true },
    });
  const owner = await upsertUser(
    SAMPLE_OWNER_EMAIL,
    'Sample Owner',
    UserRole.establishment,
  );
  const client = await upsertUser(
    SAMPLE_CLIENT_EMAIL,
    'Sample Client',
    UserRole.client,
  );

  const listingIds: Record<string, number> = {};
  for (const l of SAMPLE_LISTINGS) {
    const category = await prisma.category.findFirst({
      where: {
        category_name: { equals: l.category_name, mode: 'insensitive' },
      },
      select: { category_id: true },
    });
    if (!category) {
      throw new Error(`seedDevSamples: category ${l.category_name} is missing`);
    }
    const existing = await prisma.establishment.findFirst({
      where: {
        owner_user_id: owner.user_id,
        establishment_name: l.establishment_name,
      },
      select: { establishment_id: true },
    });
    listingIds[l.establishment_name] =
      existing?.establishment_id ??
      (
        await prisma.establishment.create({
          data: {
            category_id: category.category_id,
            owner_user_id: owner.user_id,
            establishment_name: l.establishment_name,
            description: l.description,
            address: 'Sample address, Butuan City',
            opening_hours: l.opening_hours,
          },
          select: { establishment_id: true },
        })
      ).establishment_id;
  }

  // Sample Cafe saved and visited by the sample client.
  const key = {
    user_id: client.user_id,
    establishment_id: listingIds['Sample Cafe'],
  };
  await prisma.savedPlace.upsert({
    where: { user_id_establishment_id: key },
    update: {},
    create: { ...key, visited_at: new Date() },
    select: { saved_place_id: true },
  });
  await prisma.savedPlace.updateMany({
    where: { ...key, visited_at: null },
    data: { visited_at: new Date() },
  });
  console.log(
    `seedDevSamples: ${SAMPLE_OWNER_EMAIL} with ${SAMPLE_LISTINGS.length} listings, ${SAMPLE_CLIENT_EMAIL} has Sample Cafe visited`,
  );
}

async function main(): Promise<void> {
  await seedAdmins();
  await seedCategories();
  await seedDevSamples();
}

main()
  .catch((e: unknown) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
