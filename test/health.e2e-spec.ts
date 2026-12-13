import type { INestApplication } from '@nestjs/common';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import type { OpenAPIObject } from '@nestjs/swagger';
import request from 'supertest';
import type { App } from 'supertest/types';
import { createTestApp } from './utils/test-app';

// Step 13 (Dev A): health, the global error contract (main.ts + the
// exception filter) and the Swagger document. Uses no /auth/* requests.

/** Every route of SKILL.md section 6.3, as Swagger paths (Nest's :param → {param}). */
const ROUTES: [method: string, path: string, isPublic: boolean][] = [
  ['get', '/api/health', true],
  ['post', '/api/auth/register', true],
  ['post', '/api/auth/login', true],
  ['get', '/api/auth/me', false],
  ['get', '/api/users/me', false],
  ['patch', '/api/users/me', false],
  ['patch', '/api/users/me/password', false],
  ['post', '/api/users/me/profile-photo', false],
  ['delete', '/api/users/me', false],
  ['get', '/api/users/me/reviews', false],
  ['get', '/api/users/me/establishments', false],
  ['get', '/api/categories', true],
  ['get', '/api/categories/{category_id}', true],
  ['post', '/api/categories', false],
  ['patch', '/api/categories/{category_id}', false],
  ['delete', '/api/categories/{category_id}', false],
  ['get', '/api/establishments', true],
  ['get', '/api/establishments/{establishment_id}', true],
  ['post', '/api/establishments', false],
  ['patch', '/api/establishments/{establishment_id}', false],
  ['post', '/api/establishments/{establishment_id}/cover-photo', false],
  ['delete', '/api/establishments/{establishment_id}', false],
  ['get', '/api/establishments/{establishment_id}/reviews', true],
  ['post', '/api/establishments/{establishment_id}/reviews', false],
  ['get', '/api/reviews/{review_id}', true],
  ['patch', '/api/reviews/{review_id}', false],
  ['delete', '/api/reviews/{review_id}', false],
  ['post', '/api/reviews/{review_id}/photos', false],
  ['delete', '/api/reviews/{review_id}/photos/{photo_id}', false],
  ['get', '/api/saved-places', false],
  ['post', '/api/saved-places', false],
  ['patch', '/api/saved-places/{saved_place_id}', false],
  ['delete', '/api/saved-places/{saved_place_id}', false],
  ['post', '/api/bookings', false],
  ['get', '/api/bookings', false],
  ['get', '/api/bookings/{booking_id}', false],
  ['patch', '/api/bookings/{booking_id}/status', false],
  ['post', '/api/establishments/{establishment_id}/inquiries', false],
  ['get', '/api/inquiries', false],
  ['get', '/api/inquiries/{inquiry_id}', false],
  ['get', '/api/inquiries/{inquiry_id}/messages', false],
  ['post', '/api/inquiries/{inquiry_id}/messages', false],
  ['patch', '/api/inquiries/{inquiry_id}/status', false],
];

interface ErrorJson {
  status_code: number;
  message: string | string[];
  timestamp: string;
}

describe('Health, error contract and Swagger (e2e)', () => {
  let app: INestApplication<App>;
  let doc: OpenAPIObject;

  beforeAll(async () => {
    app = await createTestApp();
    // Same document config as src/main.ts.
    doc = SwaggerModule.createDocument(
      app,
      new DocumentBuilder()
        .setTitle('Baklay Butuan API')
        .setVersion('1.0')
        .addBearerAuth()
        .build(),
    );
  });

  afterAll(async () => {
    await app.close();
  });

  const http = () => request(app.getHttpServer());

  const expectErrorShape = (body: unknown, status: number) => {
    const err = body as ErrorJson;
    expect(Object.keys(err).sort()).toStrictEqual([
      'message',
      'status_code',
      'timestamp',
    ]);
    expect(err.status_code).toBe(status);
    expect(new Date(err.timestamp).toISOString()).toBe(err.timestamp);
    expect(JSON.stringify(err)).not.toMatch(/stack|prisma|SELECT|at \S+\.ts/i);
  };

  it('GET /api/health is public → 200 { status: "ok" }', async () => {
    const res = await http().get('/api/health').expect(200);
    expect(res.body).toStrictEqual({ status: 'ok' });
  });

  it('health is not throttled (more calls than the /auth limit all pass)', async () => {
    for (let i = 0; i < 15; i++) {
      await http().get('/api/health').expect(200);
    }
  });

  it('a private route without a token → 401 in the error shape', async () => {
    const res = await http().get('/api/auth/me').expect(401);
    expectErrorShape(res.body, 401);
  });

  it('V07 non-integer id → 400 in the error shape', async () => {
    const res = await http().get('/api/establishments/abc').expect(400);
    expectErrorShape(res.body, 400);
  });

  it('DTO validation failures carry message as a string[]', async () => {
    const res = await http().get('/api/establishments?limit=500').expect(400);
    expectErrorShape(res.body, 400);
    expect(Array.isArray((res.body as ErrorJson).message)).toBe(true);
  });

  it('an unknown route → 404 in the error shape', async () => {
    const res = await http().get('/api/no-such-route').expect(404);
    expectErrorShape(res.body, 404);
  });

  it('Swagger documents every section 6.3 route, with bearer auth on private ones', () => {
    const missing: string[] = [];
    const noBearer: string[] = [];
    for (const [method, path, isPublic] of ROUTES) {
      const op = (
        doc.paths[path] as Record<string, { security?: object[] }> | undefined
      )?.[method];
      if (!op) {
        missing.push(`${method.toUpperCase()} ${path}`);
        continue;
      }
      const hasBearer = (op.security ?? []).some((s) => 'bearer' in s);
      if (!isPublic && !hasBearer) {
        noBearer.push(`${method.toUpperCase()} ${path}`);
      }
    }
    expect(missing).toStrictEqual([]);
    expect(noBearer).toStrictEqual([]);
  });

  it('Swagger documents no route outside section 6.3', () => {
    const known = new Set(ROUTES.map(([m, p]) => `${m} ${p}`));
    const extra = Object.entries(doc.paths).flatMap(([path, item]) =>
      Object.keys(item)
        .filter((m) => ['get', 'post', 'patch', 'put', 'delete'].includes(m))
        .map((m) => `${m} ${path}`)
        .filter((key) => !known.has(key)),
    );
    expect(extra).toStrictEqual([]);
  });

  it('no Swagger schema exposes password_hash', () => {
    expect(JSON.stringify(doc.components ?? {})).not.toContain('password_hash');
  });
});
