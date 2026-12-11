import { BadRequestException } from '@nestjs/common';
import { MulterOptions } from '@nestjs/platform-express/multer/interfaces/multer-options.interface';
import { fromBuffer } from 'file-type';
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

/**
 * Reads the file's magic bytes and rejects anything that is not a JPEG, PNG or
 * WebP, or whose real type differs from the type the client declared (for
 * example a PDF renamed to .jpg). StorageService.save() calls this itself;
 * services that store several files call it on every file first, so nothing
 * is stored when one file in the batch is bad.
 */
export async function verifyImage(
  file: Express.Multer.File,
): Promise<VerifiedImage> {
  const detected = file?.buffer ? await fromBuffer(file.buffer) : undefined;
  if (
    !detected ||
    !isImageMime(detected.mime) ||
    detected.mime !== file.mimetype
  ) {
    throw new BadRequestException(IMAGE_ERROR);
  }
  return { mime: detected.mime, ext: ALLOWED_IMAGE_TYPES[detected.mime] };
}
