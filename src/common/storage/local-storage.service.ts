import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { randomUUID } from 'crypto';
import { mkdir, unlink, writeFile } from 'fs/promises';
import { join, resolve, sep } from 'path';
import { verifyImage } from './image-upload.options';
import { StorageFolder, StorageService } from './storage.service';

/** URL path ServeStaticModule serves UPLOAD_DIR at (outside the /api prefix). */
export const LOCAL_UPLOADS_ROUTE = '/uploads';

/**
 * STORAGE_DRIVER=local, for development only: Render's disk is wiped on every
 * redeploy. Files go to UPLOAD_DIR/<folder>/<uuid>.<ext> and the database
 * stores the relative path /uploads/<folder>/<uuid>.<ext>.
 */
@Injectable()
export class LocalStorageService extends StorageService {
  private readonly logger = new Logger(LocalStorageService.name);
  private readonly root: string;

  constructor(config: ConfigService) {
    super();
    this.root = resolve(config.getOrThrow<string>('UPLOAD_DIR'));
  }

  async save(file: Express.Multer.File, folder: StorageFolder) {
    const { ext } = await verifyImage(file);
    const name = `${randomUUID()}.${ext}`;
    const dir = join(this.root, folder);
    await mkdir(dir, { recursive: true });
    await writeFile(join(dir, name), file.buffer);
    return `${LOCAL_UPLOADS_ROUTE}/${folder}/${name}`;
  }

  async remove(storedValue: string | null | undefined) {
    const prefix = `${LOCAL_UPLOADS_ROUTE}/`;
    if (!storedValue?.startsWith(prefix)) return; // null, or a Supabase URL
    const target = resolve(this.root, storedValue.slice(prefix.length));
    if (!target.startsWith(this.root + sep)) return; // never delete outside UPLOAD_DIR
    try {
      await unlink(target);
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== 'ENOENT') {
        this.logger.warn(`Could not delete ${storedValue}: ${String(e)}`);
      }
    }
  }
}
