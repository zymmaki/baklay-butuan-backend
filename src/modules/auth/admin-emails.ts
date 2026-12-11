/**
 * Parses ADMIN_EMAILS ("a@x.com, B@y.com") into trimmed, lowercased emails.
 * Admin is a privilege derived from this list, never a stored role.
 * Used by JwtStrategy, AuthService and prisma/seed.ts.
 */
export function parseAdminEmails(raw: string | undefined): string[] {
  return (raw ?? '')
    .split(',')
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
}
