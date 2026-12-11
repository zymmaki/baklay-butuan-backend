import { Prisma } from '../../generated/prisma/client';

/**
 * Narrows a caught error to a known Prisma error code (SKILL.md section 4.6).
 * Services decide the HTTP meaning from context, e.g. P2002 on register →
 * 409 "Email is already registered". Don't inspect meta.target.
 */
export const isPrismaError = (
  e: unknown,
  code: 'P2002' | 'P2003' | 'P2025',
): e is Prisma.PrismaClientKnownRequestError =>
  e instanceof Prisma.PrismaClientKnownRequestError && e.code === code;
