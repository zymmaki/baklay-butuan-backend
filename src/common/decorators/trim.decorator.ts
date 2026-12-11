import { Transform } from 'class-transformer';

/**
 * Trims a string field before validation (SKILL.md section 6.4). Non-strings
 * pass through untouched so the field's own validators reject them.
 * `lowercase: true` also lowercases it (emails).
 */
export function Trim(options: { lowercase?: boolean } = {}): PropertyDecorator {
  return Transform(({ value }: { value: unknown }) => {
    if (typeof value !== 'string') return value;
    const trimmed = value.trim();
    return options.lowercase ? trimmed.toLowerCase() : trimmed;
  });
}
