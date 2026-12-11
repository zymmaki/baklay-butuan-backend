import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { App } from 'supertest/types';
import type { UserResponse } from '../../src/modules/users/users.mapper';

/** JSON shape of AuthResponse / UserResponse as the client receives it. */
export type UserJson = Omit<UserResponse, 'created_at'> & {
  created_at: string;
};
export interface AuthJson {
  access_token: string;
  user: UserJson;
}

export interface TestUser {
  token: string;
  user: UserJson;
  email: string;
  password: string;
}

export const TEST_PASSWORD = 'e2e-password-123';

/**
 * A unique, developer-tagged email (SKILL.md section 19.8), e.g.
 * b.e2e.client.1765432100000.k3j9@example.com. Never reuse fixed emails.
 */
export function uniqueEmail(dev: 'a' | 'b', label = 'user'): string {
  const rand = Math.random().toString(36).slice(2, 6);
  return `${dev}.e2e.${label}.${Date.now()}.${rand}@example.com`;
}

export const authHeader = (token: string) => ({
  Authorization: `Bearer ${token}`,
});

/** POST /api/auth/register, expecting 201. */
export async function registerUser(
  app: INestApplication<App>,
  options: {
    dev: 'a' | 'b';
    role?: 'client' | 'establishment';
    email?: string;
    full_name?: string;
    password?: string;
  },
): Promise<TestUser> {
  const role = options.role ?? 'client';
  const email = options.email ?? uniqueEmail(options.dev, role);
  const password = options.password ?? TEST_PASSWORD;
  const res = await request(app.getHttpServer())
    .post('/api/auth/register')
    .send({
      full_name: options.full_name ?? `E2E ${role}`,
      email,
      password,
      role,
    })
    .expect(201);
  const body = res.body as AuthJson;
  return { token: body.access_token, user: body.user, email, password };
}

/** POST /api/auth/login, expecting 200. */
export async function loginUser(
  app: INestApplication<App>,
  email: string,
  password: string,
): Promise<AuthJson> {
  const res = await request(app.getHttpServer())
    .post('/api/auth/login')
    .send({ email, password })
    .expect(200);
  return res.body as AuthJson;
}
