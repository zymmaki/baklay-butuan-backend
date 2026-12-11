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

// Step 4 "done when" (SKILL.md section 14) and V02, V04. Uses 9 of the 10
// /auth/* requests per minute this app instance allows.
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

// Data Validation rows V01, V03, V05, V06 (SKILL.md section 7.7). A separate
// app instance gets its own /auth/* throttle budget (10 per minute).
describe('Auth data validation (e2e)', () => {
  let app: INestApplication<App>;
  const created: string[] = [];

  beforeAll(async () => {
    app = await createTestApp();
  });

  afterAll(async () => {
    await app
      .get(PrismaService)
      .user.deleteMany({ where: { email: { in: created } } });
    await app.close();
  });

  const register = (body: Record<string, unknown>) =>
    request(app.getHttpServer()).post('/api/auth/register').send(body);

  it('V01: 400 for a malformed email', async () => {
    const res = await register({
      full_name: 'Bad Email',
      email: 'not-an-email',
      password: TEST_PASSWORD,
    }).expect(400);
    expect(res.body).toMatchObject({
      status_code: 400,
      message: expect.any(Array) as unknown,
    });
  });

  it('V03: 400 for a password shorter than 8 characters', async () => {
    await register({
      full_name: 'Short Password',
      email: uniqueEmail('b', 'v03'),
      password: 'short',
    }).expect(400);
  });

  it('V05: 400 for role "admin"', async () => {
    await register({
      full_name: 'Wants Admin',
      email: uniqueEmail('b', 'v05'),
      password: TEST_PASSWORD,
      role: 'admin',
    }).expect(400);
  });

  it('V06: 201 with is_admin in the body ignored', async () => {
    const email = uniqueEmail('b', 'v06');
    created.push(email);
    const res = await register({
      full_name: 'Sneaky',
      email,
      password: TEST_PASSWORD,
      is_admin: true,
    }).expect(201);
    expect((res.body as { user: UserJson }).user).toMatchObject({
      email,
      role: 'client',
      is_admin: false,
    });
  });
});
