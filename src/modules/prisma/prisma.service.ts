import { Injectable, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../../generated/prisma/client';

@Injectable()
export class PrismaService
  extends PrismaClient
  implements OnModuleInit, OnModuleDestroy
{
  constructor(config: ConfigService) {
    const connectionString = config.getOrThrow<string>('DATABASE_URL'); // Supavisor transaction pooler, 6543
    const isLocal = /@(localhost|127\.0\.0\.1)[:/]/.test(connectionString);
    const adapter = new PrismaPg({
      connectionString,
      ...(isLocal ? {} : { ssl: { rejectUnauthorized: false } }), // Supabase TLS shortcut
    });
    // Step 2 adds the global omit once the User model exists:
    // super({ adapter, omit: { user: { password_hash: true } } });
    super({ adapter });
  }

  async onModuleInit() {
    await this.$connect();
  }

  async onModuleDestroy() {
    await this.$disconnect();
  }
}
