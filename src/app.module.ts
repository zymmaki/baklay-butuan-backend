import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { APP_GUARD } from '@nestjs/core';
import { ServeStaticModule } from '@nestjs/serve-static';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import {
  serveUploadsOptions,
  StorageModule,
} from './common/storage/storage.module';
import { JwtAuthGuard } from './common/guards/jwt-auth.guard';
import { RolesGuard } from './common/guards/roles.guard';
import { envValidationSchema } from './config/env.validation';
import { HealthModule } from './modules/health/health.module';
import { PrismaModule } from './modules/prisma/prisma.module';
import { AuthModule } from './modules/auth/auth.module';
import { UsersModule } from './modules/users/users.module';
import { CategoriesModule } from './modules/categories/categories.module';
import { EstablishmentsModule } from './modules/establishments/establishments.module';
import { SavedPlacesModule } from './modules/saved-places/saved-places.module';
import { BookingsModule } from './modules/bookings/bookings.module';
import { InquiriesModule } from './modules/inquiries/inquiries.module';
import { ReviewsModule } from './modules/reviews/reviews.module';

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
    AuthModule,
    UsersModule,
    CategoriesModule,
    EstablishmentsModule,
    SavedPlacesModule,
    BookingsModule,
    InquiriesModule,
    ReviewsModule,
  ],
  providers: [
    // Order matters (SKILL.md section 5): routes are private unless @Public().
    { provide: APP_GUARD, useClass: JwtAuthGuard },
    { provide: APP_GUARD, useClass: RolesGuard },
    { provide: APP_GUARD, useClass: ThrottlerGuard },
  ],
})
export class AppModule {}
