import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { APP_GUARD } from '@nestjs/core';
import { ServeStaticModule } from '@nestjs/serve-static';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import {
  serveUploadsOptions,
  StorageModule,
} from './common/storage/storage.module';
import { envValidationSchema } from './config/env.validation';
import { HealthModule } from './modules/health/health.module';
import { PrismaModule } from './modules/prisma/prisma.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      validationSchema: envValidationSchema,
    }),
    ThrottlerModule.forRoot([{ ttl: 60_000, limit: 100 }]), // global default: 100 requests per minute per IP
    PrismaModule,
    HealthModule,
    ServeStaticModule.forRootAsync({
      inject: [ConfigService],
      useFactory: serveUploadsOptions, // /uploads, only when STORAGE_DRIVER=local
    }),
    StorageModule,
  ],
  providers: [
    // Step 4 adds JwtAuthGuard and RolesGuard before this one (SKILL.md section 5).
    { provide: APP_GUARD, useClass: ThrottlerGuard },
  ],
})
export class AppModule {}
