import { BadRequestException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { existsSync } from 'fs';
import { mkdtemp, readdir, rm, writeFile } from 'fs/promises';
import { tmpdir } from 'os';
import { join } from 'path';
import { LocalStorageService } from './local-storage.service';

// A real 1x1 PNG.
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=',
  'base64',
);
const PDF = Buffer.from('%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj\n');

const upload = (buffer: Buffer, mimetype: string, originalname: string) =>
  ({
    buffer,
    mimetype,
    originalname,
    size: buffer.length,
  }) as Express.Multer.File;

describe('LocalStorageService', () => {
  let root: string;
  let storage: LocalStorageService;

  beforeEach(async () => {
    root = await mkdtemp(join(tmpdir(), 'baklay-uploads-'));
    storage = new LocalStorageService(new ConfigService({ UPLOAD_DIR: root }));
  });

  afterEach(async () => {
    await rm(root, { recursive: true, force: true });
  });

  it('saves a file under a random name and removes it', async () => {
    const stored = await storage.save(
      upload(PNG, 'image/png', 'my photo.png'),
      'profiles',
    );

    expect(stored).toMatch(/^\/uploads\/profiles\/[0-9a-f-]{36}\.png$/);
    const onDisk = join(root, 'profiles', stored.split('/').pop()!);
    expect(existsSync(onDisk)).toBe(true);

    await storage.remove(stored);
    expect(existsSync(onDisk)).toBe(false);
  });

  it('rejects a PDF renamed to .jpg and stores nothing', async () => {
    await expect(
      storage.save(upload(PDF, 'image/jpeg', 'invoice.jpg'), 'reviews'),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(existsSync(join(root, 'reviews'))).toBe(false);
  });

  it('ignores missing files, null, and Supabase URLs', async () => {
    await expect(
      storage.remove('/uploads/reviews/missing.png'),
    ).resolves.toBeUndefined();
    await expect(storage.remove(null)).resolves.toBeUndefined();
    await expect(
      storage.remove(
        'https://abc.supabase.co/storage/v1/object/public/b/x.png',
      ),
    ).resolves.toBeUndefined();
  });

  it('never deletes outside UPLOAD_DIR', async () => {
    const outside = join(root, '..', `${root.split(/[\\/]/).pop()}-keep.txt`);
    await writeFile(outside, 'keep');
    try {
      await storage.remove(`/uploads/../${outside.split(/[\\/]/).pop()}`);
      expect(existsSync(outside)).toBe(true);
    } finally {
      await rm(outside, { force: true });
    }
    expect(await readdir(root)).toEqual([]);
  });
});
