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

async function main(): Promise<void> {
  await seedAdmins();
  await seedCategories();
}

main()
  .catch((e: unknown) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
