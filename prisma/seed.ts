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

async function main(): Promise<void> {
  await seedAdmins();
}

main()
  .catch((e: unknown) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
