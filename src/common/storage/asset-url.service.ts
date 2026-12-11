import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

/**
 * Makes stored image values absolute for responses (SKILL.md section 9).
 * Supabase values are already full URLs and pass through unchanged; local
 * values (/uploads/...) are prefixed with PUBLIC_BASE_URL. Use it in every
 * mapper that returns profile_photo, cover_photo or photo_url.
 */
@Injectable()
export class AssetUrlService {
  private readonly baseUrl: string;

  constructor(config: ConfigService) {
    this.baseUrl = (config.get<string>('PUBLIC_BASE_URL') ?? '').replace(
      /\/+$/,
      '',
    );
  }

  toPublic(value: string | null | undefined): string | null {
    if (!value) return null;
    if (/^https?:\/\//i.test(value)) return value;
    return `${this.baseUrl}${value.startsWith('/') ? '' : '/'}${value}`;
  }
}
