import { BadRequestException } from '@nestjs/common';
import { verifyImage } from './image-upload.options';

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
});
