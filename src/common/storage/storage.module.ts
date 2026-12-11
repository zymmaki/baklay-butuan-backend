import { Global, Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ServeStaticModuleOptions } from '@nestjs/serve-static';
import { resolve } from 'path';
import { AssetUrlService } from './asset-url.service';
import {
  LOCAL_UPLOADS_ROUTE,
  LocalStorageService,
} from './local-storage.service';
import { StorageService } from './storage.service';
import { SupabaseStorageService } from './supabase-storage.service';

/**
 * ServeStaticModule options for app.module.ts: serves UPLOAD_DIR at /uploads
 * only when STORAGE_DRIVER=local. With the Supabase driver nothing is served
 * from disk; the browser loads images straight from the bucket.
 */
export const serveUploadsOptions = (
  config: ConfigService,
): ServeStaticModuleOptions[] =>
  config.get<string>('STORAGE_DRIVER') === 'local'
    ? [
        {
          rootPath: resolve(config.getOrThrow<string>('UPLOAD_DIR')),
          serveRoot: LOCAL_UPLOADS_ROUTE,
          serveStaticOptions: { index: false, dotfiles: 'deny' },
          // ServeStaticModule is built for SPAs and answers unknown paths with
          // index.html (a 404 that leaks the disk path). Excluding the route
          // sends missing files to Nest's own 404 and AllExceptionsFilter.
          exclude: [`${LOCAL_UPLOADS_ROUTE}/{*any}`],
        },
      ]
    : [];

/** Global: inject StorageService and AssetUrlService anywhere without importing this module. */
@Global()
@Module({
  providers: [
    AssetUrlService,
    {
      provide: StorageService,
      inject: [ConfigService],
      useFactory: (config: ConfigService): StorageService =>
        config.get<string>('STORAGE_DRIVER') === 'supabase'
          ? new SupabaseStorageService(config)
          : new LocalStorageService(config),
    },
  ],
  exports: [StorageService, AssetUrlService],
})
export class StorageModule {}
