import type { INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import request from 'supertest';
import type { App } from 'supertest/types';
import { parseAdminEmails } from '../src/modules/auth/admin-emails';
import { PrismaService } from '../src/modules/prisma/prisma.service';
import {
  authHeader,
  loginUser,
  registerUser,
  TEST_PASSWORD,
  uniqueEmail,
  type UserJson,
} from './utils/auth';
import { createTestApp } from './utils/test-app';

// Step 4 "done when" (SKILL.md section 14). Uses 9 of the 10 /auth/* requests
// per minute this app instance allows.
describe('Auth (e2e)', () => {
  let app: INestApplication<App>;
  const created: string[] = [];

  beforeAll(async () => {
    app = await createTestApp();
  });

  afterAll(async () => {
    // Remove only the accounts this spec created (section 19.8).
    await app
      .get(PrismaService)
      .user.deleteMany({ where: { email: { in: created } } });
    await app.close();
  });

  const http = () => request(app.getHttpServer());

  it('GET /api/health is public', async () => {
    await http().get('/api/health').expect(200, { status: 'ok' });
  });

  it('registers a client and an establishment with their role', async () => {
    const client = await registerUser(app, { dev: 'b', role: 'client' });
    created.push(client.email);
    expect(client.token).toEqual(expect.any(String));
    expect(client.user).toMatchObject({
      email: client.email,
      role: 'client',
      is_admin: false,
      profile_photo: null,
    });
    expect(client.user).not.toHaveProperty('password_hash');

    const owner = await registerUser(app, { dev: 'b', role: 'establishment' });
    created.push(owner.email);
    expect(owner.user.role).toBe('establishment');
  });

  it('rejects a duplicate email, ignoring case (409)', async () => {
    const email = uniqueEmail('b', 'dup');
    created.push(email);
    await registerUser(app, { dev: 'b', email });
    const res = await http()
      .post('/api/auth/register')
      .send({
        full_name: 'Dup',
        email: email.toUpperCase(),
        password: TEST_PASSWORD,
      })
      .expect(409);
    expect(res.body).toMatchObject({
      status_code: 409,
      message: 'Email is already registered',
    });
  });

  it('rejects registering an ADMIN_EMAILS address (409)', async () => {
    const [adminEmail] = parseAdminEmails(
      app.get(ConfigService).getOrThrow<string>('ADMIN_EMAILS'),
    );
    const res = await http()
      .post('/api/auth/register')
      .send({
        full_name: 'Not Admin',
        email: adminEmail,
        password: TEST_PASSWORD,
      })
      .expect(409);
    expect((res.body as { message: string }).message).toBe(
      'Email is already registered',
    );
  });

  it('logs in, returns the user on /auth/me, and rejects a bad password', async () => {
    const email = created[0];
    const { access_token } = await loginUser(app, email, TEST_PASSWORD);

    const me = await http()
      .get('/api/auth/me')
      .set(authHeader(access_token))
      .expect(200);
    expect(me.body).toMatchObject({ email, role: 'client', is_admin: false });
    expect(me.body).not.toHaveProperty('password_hash');

    const bad = await http()
      .post('/api/auth/login')
      .send({ email, password: 'wrong-password' })
      .expect(401);
    expect((bad.body as { message: string }).message).toBe(
      'Invalid email or password',
    );
  });

  it('GET /api/auth/me without a token is 401', async () => {
    await http().get('/api/auth/me').expect(401);
  });

  it('the seeded admin has is_admin: true (run `npm run db:seed` first)', async () => {
    const config = app.get(ConfigService);
    const [adminEmail] = parseAdminEmails(
      config.getOrThrow<string>('ADMIN_EMAILS'),
    );
    const { access_token, user } = await loginUser(
      app,
      adminEmail,
      config.getOrThrow<string>('SEED_ADMIN_PASSWORD'),
    );
    expect(user.is_admin).toBe(true);
    const me = await http()
      .get('/api/auth/me')
      .set(authHeader(access_token))
      .expect(200);
    expect((me.body as UserJson).is_admin).toBe(true);
  });
});
