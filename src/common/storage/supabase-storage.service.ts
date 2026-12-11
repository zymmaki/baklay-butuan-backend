import {
  Injectable,
  InternalServerErrorException,
  Logger,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createClient } from '@supabase/supabase-js';
import { randomUUID } from 'crypto';
import { verifyImage } from './image-upload.options';
import { StorageFolder, StorageService } from './storage.service';

/**
 * Turns a stored public URL back into the object path inside the bucket:
 * https://<ref>.supabase.co/storage/v1/object/public/<bucket>/reviews/x.webp → reviews/x.webp
 * Returns null for anything that is not a public URL of this bucket.
 */
export function objectPathFromPublicUrl(
  url: string,
  bucket: string,
): string | null {
  const marker = `/storage/v1/object/public/${bucket}/`;
  const at = url.indexOf(marker);
  if (at === -1) return null;
  const path = decodeURIComponent(url.slice(at + marker.length).split('?')[0]);
  return path || null;
}

/**
 * STORAGE_DRIVER=supabase, used on Render: files go to the public-read bucket
 * SUPABASE_BUCKET with the service-role key (server only, never in Nuxt), and
 * the database stores the full public URL. Reads never call Storage.
 */
@Injectable()
export class SupabaseStorageService extends StorageService {
  private readonly logger = new Logger(SupabaseStorageService.name);
  private readonly bucket: string;
  private readonly client: ReturnType<typeof createClient>;

  constructor(config: ConfigService) {
    super();
    this.bucket = config.getOrThrow<string>('SUPABASE_BUCKET');
    this.client = createClient(
      config.getOrThrow<string>('SUPABASE_URL'),
      config.getOrThrow<string>('SUPABASE_SERVICE_ROLE_KEY'),
      { auth: { persistSession: false, autoRefreshToken: false } },
    );
  }

  async save(file: Express.Multer.File, folder: StorageFolder) {
    const { mime, ext } = await verifyImage(file);
    const path = `${folder}/${randomUUID()}.${ext}`;
    const bucket = this.client.storage.from(this.bucket);
    const { error } = await bucket.upload(path, file.buffer, {
      contentType: mime,
      upsert: false,
    });
    if (error) {
      this.logger.error(`Upload to ${path} failed: ${error.message}`);
      throw new InternalServerErrorException('Could not store the image');
    }
    return bucket.getPublicUrl(path).data.publicUrl;
  }

  async remove(storedValue: string | null | undefined) {
    const path = storedValue
      ? objectPathFromPublicUrl(storedValue, this.bucket)
      : null;
    if (!path) return; // null, or a local /uploads path
    try {
      const { error } = await this.client.storage
        .from(this.bucket)
        .remove([path]);
      if (error) this.logger.warn(`Could not delete ${path}: ${error.message}`);
    } catch (e) {
      this.logger.warn(`Could not delete ${path}: ${String(e)}`);
    }
  }
}
