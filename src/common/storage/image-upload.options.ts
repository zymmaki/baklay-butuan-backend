import { BadRequestException } from '@nestjs/common';
import { MulterOptions } from '@nestjs/platform-express/multer/interfaces/multer-options.interface';
import { memoryStorage } from 'multer';

// SKILL.md section 9: JPEG, PNG or WebP, 5 MB per file, at most 5 files per request.
export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
export const MAX_REVIEW_PHOTOS = 5;

const IMAGE_ERROR = 'Only JPEG, PNG or WebP images are allowed';

// Verified MIME type → file extension used for the stored file name.
const ALLOWED_IMAGE_TYPES = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
} as const;

export type ImageMime = keyof typeof ALLOWED_IMAGE_TYPES;

export interface VerifiedImage {
  mime: ImageMime;
  ext: (typeof ALLOWED_IMAGE_TYPES)[ImageMime];
}

const isImageMime = (mime: string): mime is ImageMime =>
  Object.prototype.hasOwnProperty.call(ALLOWED_IMAGE_TYPES, mime);

/**
 * Multer options for every image route:
 *   @UseInterceptors(FileInterceptor('file', imageUploadOptions))
 *   @UseInterceptors(FilesInterceptor('files', MAX_REVIEW_PHOTOS, imageUploadOptions))
 * The fileFilter only sees the client-declared MIME type; the real check is verifyImage().
 */
export const imageUploadOptions: MulterOptions = {
  storage: memoryStorage(),
  fileFilter: (_req, file, cb) =>
    isImageMime(file.mimetype)
      ? cb(null, true)
      : cb(new BadRequestException(IMAGE_ERROR), false),
  limits: { fileSize: MAX_IMAGE_BYTES, files: MAX_REVIEW_PHOTOS },
};

const PNG_SIGNATURE = Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
]);

/**
 * The real type from the file's first bytes (magic bytes), or null when it is
 * not a JPEG, PNG or WebP. It only compares fixed byte positions and never
 * parses the file, so a crafted upload cannot make it loop or hang. (The
 * file-type package did loop forever on some inputs: GHSA-5v7r-6r5c-r473.)
 *   JPEG: FF D8 FF
 *   PNG:  89 50 4E 47 0D 0A 1A 0A
 *   WebP: "RIFF" <4-byte size> "WEBP"
 */
export function detectImageMime(buffer: Buffer): ImageMime | null {
  if (
    buffer.length >= 3 &&
    buffer[0] === 0xff &&
    buffer[1] === 0xd8 &&
    buffer[2] === 0xff
  ) {
    return 'image/jpeg';
  }
  if (
    buffer.length >= PNG_SIGNATURE.length &&
    buffer.subarray(0, PNG_SIGNATURE.length).equals(PNG_SIGNATURE)
  ) {
    return 'image/png';
  }
  if (
    buffer.length >= 12 &&
    buffer.toString('latin1', 0, 4) === 'RIFF' &&
    buffer.toString('latin1', 8, 12) === 'WEBP'
  ) {
    return 'image/webp';
  }
  return null;
}

/**
 * Reads the file's magic bytes and rejects anything that is not a JPEG, PNG or
 * WebP, or whose real type differs from the type the client declared (for
 * example a PDF renamed to .jpg). StorageService.save() calls this itself;
 * services that store several files call it on every file first, so nothing
 * is stored when one file in the batch is bad.
 */
export function verifyImage(file: Express.Multer.File): Promise<VerifiedImage> {
  const detected = file?.buffer ? detectImageMime(file.buffer) : null;
  if (!detected || detected !== file.mimetype) {
    return Promise.reject(new BadRequestException(IMAGE_ERROR));
  }
  return Promise.resolve({
    mime: detected,
    ext: ALLOWED_IMAGE_TYPES[detected],
  });
}
