import { BadRequestException } from '@nestjs/common';
import { detectImageMime, verifyImage } from './image-upload.options';

const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=',
  'base64',
);
const PDF = Buffer.from('%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj\n');
const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46]);
const WEBP = Buffer.concat([
  Buffer.from('RIFF', 'latin1'),
  Buffer.from([0x24, 0x00, 0x00, 0x00]),
  Buffer.from('WEBPVP8 ', 'latin1'),
]);
/** ASF header GUID followed by a sub-object of size 0 (zeros). */
const ASF_ZERO_SIZE = Buffer.concat([
  Buffer.from([
    0x30, 0x26, 0xb2, 0x75, 0x8e, 0x66, 0xcf, 0x11, 0xa6, 0xd9, 0x00, 0xaa,
    0x00, 0x62, 0xce, 0x6c,
  ]),
  Buffer.alloc(4084),
]);

const upload = (buffer: Buffer, mimetype: string, originalname: string) =>
  ({
    buffer,
    mimetype,
    originalname,
    size: buffer.length,
  }) as Express.Multer.File;

describe('verifyImage (magic-byte check)', () => {
  it('accepts a real PNG declared as image/png', async () => {
    await expect(
      verifyImage(upload(PNG, 'image/png', 'a.png')),
    ).resolves.toEqual({ mime: 'image/png', ext: 'png' });
  });

  it('rejects a PDF renamed to .jpg (V33)', async () => {
    await expect(
      verifyImage(upload(PDF, 'image/jpeg', 'photo.jpg')),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('rejects an image whose real type differs from the declared type', async () => {
    await expect(
      verifyImage(upload(PNG, 'image/jpeg', 'a.jpg')),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('rejects an empty buffer', async () => {
    await expect(
      verifyImage(upload(Buffer.alloc(0), 'image/png', 'a.png')),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('accepts a JPEG and a WebP declared with their own types', async () => {
    await expect(
      verifyImage(upload(JPEG, 'image/jpeg', 'a.jpg')),
    ).resolves.toEqual({ mime: 'image/jpeg', ext: 'jpg' });
    await expect(
      verifyImage(upload(WEBP, 'image/webp', 'a.webp')),
    ).resolves.toEqual({ mime: 'image/webp', ext: 'webp' });
  });

  // GHSA-5v7r-6r5c-r473: file-type@16 looped forever on this input and froze
  // the whole API. It must now be rejected at once.
  it('rejects a crafted ASF file declared as image/jpeg without hanging', async () => {
    await expect(
      verifyImage(upload(ASF_ZERO_SIZE, 'image/jpeg', 'evil.jpg')),
    ).rejects.toBeInstanceOf(BadRequestException);
  });
});

describe('detectImageMime', () => {
  it('detects each allowed type from its signature', () => {
    expect(detectImageMime(JPEG)).toBe('image/jpeg');
    expect(detectImageMime(PNG)).toBe('image/png');
    expect(detectImageMime(WEBP)).toBe('image/webp');
  });

  it('returns null for other or truncated files', () => {
    expect(detectImageMime(PDF)).toBeNull();
    expect(detectImageMime(ASF_ZERO_SIZE)).toBeNull();
    expect(detectImageMime(Buffer.from([0xff, 0xd8]))).toBeNull(); // cut-off JPEG
    expect(detectImageMime(PNG.subarray(0, 7))).toBeNull(); // cut-off PNG
    expect(
      detectImageMime(Buffer.from('RIFF\0\0\0\0WAVE', 'latin1')),
    ).toBeNull(); // RIFF but not WebP
    expect(detectImageMime(Buffer.alloc(0))).toBeNull();
  });
});
