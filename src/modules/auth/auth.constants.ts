/** bcrypt cost factor (SKILL.md section 5). Shared with prisma/seed.ts. */
export const BCRYPT_COST = 12;

/** Same message for a taken email and an ADMIN_EMAILS address, so admin status can't be probed. */
export const EMAIL_TAKEN_MESSAGE = 'Email is already registered';

/** One message for an unknown email and a wrong password. */
export const INVALID_LOGIN_MESSAGE = 'Invalid email or password';
