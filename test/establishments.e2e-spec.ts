import type { INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { existsSync } from 'fs';
import { join, resolve } from 'path';
import request from 'supertest';
import type { App } from 'supertest/types';
import { parseAdminEmails } from '../src/modules/auth/admin-emails';
import type { CategoryResponse } from '../src/modules/categories/categories.mapper';
import { PrismaService } from '../src/modules/prisma/prisma.service';
import {
  authHeader,
  loginUser,
  registerUser,
  type TestUser,
} from './utils/auth';
import { createTestApp } from './utils/test-app';

// Step 7 "done when" (SKILL.md section 14). Needs `npm run db:seed` first
// (categories + the admin account). Uses 4 /auth/* requests.

/** A real 1x1 PNG. */
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
  'base64',
);
/** A PDF renamed to .jpg (V33). */
const FAKE_JPG = Buffer.from(
  '%PDF-1.4\n1 0 obj << >> endobj\ntrailer\n%%EOF\n',
);

interface ListJson {
  data: Record<string, unknown>[];
  meta: { page: number; limit: number; total: number; total_pages: number };
}

// Four bcrypt (cost 12) auth calls plus a remote database exceed jest's 5 s default.
jest.setTimeout(60_000);

describe('Establishments (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let owner: TestUser;
  let otherOwner: TestUser;
  let client: TestUser;
  let adminToken: string;
  let cafesId: number;
  let hotelsId: number;
  let listingId: number;
  let uploadDir: string;
  const createdEmails: string[] = [];
  const tag = `A test Sample ${Date.now()}`;

  beforeAll(async () => {
    app = await createTestApp();
    prisma = app.get(PrismaService);
    const config = app.get(ConfigService);
    uploadDir = resolve(config.get<string>('UPLOAD_DIR') ?? 'uploads');
    const [adminEmail] = parseAdminEmails(
      config.getOrThrow<string>('ADMIN_EMAILS'),
    );
    adminToken = (
      await loginUser(
        app,
        adminEmail,
        config.getOrThrow<string>('SEED_ADMIN_PASSWORD'),
      )
    ).access_token;
    owner = await registerUser(app, { dev: 'a', role: 'establishment' });
    otherOwner = await registerUser(app, { dev: 'a', role: 'establishment' });
    client = await registerUser(app, { dev: 'a', role: 'client' });
    createdEmails.push(owner.email, otherOwner.email, client.email);

    const cats = (await request(app.getHttpServer()).get('/api/categories'))
      .body as CategoryResponse[];
    cafesId = cats.find((c) => c.category_name === 'Cafes')!.category_id;
    hotelsId = cats.find((c) => c.category_name === 'Hotels')!.category_id;
  });

  afterAll(async () => {
    const ids = [owner, otherOwner, client]
      .filter(Boolean)
      .map((u) => u.user.user_id);
    await prisma.establishment.deleteMany({
      where: { owner_user_id: { in: ids } },
    });
    await prisma.user.deleteMany({ where: { email: { in: createdEmails } } });
    await app.close();
  });

  const http = () => request(app.getHttpServer());

  it('establishment account creates a listing; owner comes from the token', async () => {
    const res = await http()
      .post('/api/establishments')
      .set(authHeader(owner.token))
      .send({
        category_id: cafesId,
        establishment_name: `  ${tag} Cafe  `,
        address: 'Sample address, Butuan City',
        contact_number: '+63 (900) 000-0000',
        owner_user_id: otherOwner.user.user_id, // stripped
        cover_photo: 'https://evil.example/x.jpg', // stripped
      })
      .expect(201);
    const body = res.body as Record<string, unknown>;
    listingId = body.establishment_id as number;
    expect(body).toMatchObject({
      establishment_name: `${tag} Cafe`,
      owner_user_id: owner.user.user_id,
      cover_photo: null,
      category: { category_id: cafesId, category_name: 'Cafes' },
      average_rating: null,
      review_count: 0,
      saved_place_id: null,
      visited_at: null,
      my_review_id: null,
    });
  });

  it('client POST → 403, no token → 401, validation → 400/404', async () => {
    const body = {
      category_id: cafesId,
      establishment_name: 'x',
      address: 'x',
    };
    await http()
      .post('/api/establishments')
      .set(authHeader(client.token))
      .send(body)
      .expect(403);
    await http().post('/api/establishments').send(body).expect(401);
    // V08 dangling category
    await http()
      .post('/api/establishments')
      .set(authHeader(owner.token))
      .send({ ...body, category_id: 999999 })
      .expect(404);
    // V11 contact number
    await http()
      .post('/api/establishments')
      .set(authHeader(owner.token))
      .send({ ...body, contact_number: 'call me' })
      .expect(400);
    // V07 id param
    await http().get('/api/establishments/abc').expect(400);
    await http().get('/api/establishments/999999999').expect(404);
  });

  it('other owner PATCH → 403; owner PATCH → 200', async () => {
    await http()
      .patch(`/api/establishments/${listingId}`)
      .set(authHeader(otherOwner.token))
      .send({ opening_hours: 'Never' })
      .expect(403);
    await http()
      .patch(`/api/establishments/${listingId}`)
      .set(authHeader(client.token))
      .send({ opening_hours: 'Never' })
      .expect(403);
    const res = await http()
      .patch(`/api/establishments/${listingId}`)
      .set(authHeader(owner.token))
      .send({
        category_id: hotelsId,
        opening_hours: 'Daily',
        contact_number: null,
        establishment_name: null, // null on a required column → unchanged
      })
      .expect(200);
    expect(res.body).toMatchObject({
      establishment_name: `${tag} Cafe`,
      opening_hours: 'Daily',
      contact_number: null,
      category: { category_id: hotelsId },
    });
  });

  it('?sort=rating&min_rating=4&search=sample returns { data, meta } with stats and saved_place_id', async () => {
    // A 5-star review and a visited save for the client, written directly
    // (the reviews and saved-places endpoints belong to other steps).
    const visited_at = new Date();
    const review = await prisma.review.create({
      data: {
        user_id: client.user.user_id,
        establishment_id: listingId,
        rating: 5,
        review_title: 'Lovely place',
        review_text: 'Everything about this visit was lovely and quick.',
      },
    });
    const saved = await prisma.savedPlace.create({
      data: {
        user_id: client.user.user_id,
        establishment_id: listingId,
        visited_at,
      },
    });

    const url =
      '/api/establishments?sort=rating&min_rating=4&search=sample&limit=50';
    const anon = (await http().get(url).expect(200)).body as ListJson;
    expect(Object.keys(anon).sort()).toStrictEqual(['data', 'meta']);
    expect(anon.meta).toMatchObject({ page: 1, limit: 50 });
    const mine = anon.data.find((e) => e.establishment_id === listingId);
    expect(mine).toMatchObject({
      average_rating: 5,
      review_count: 1,
      saved_place_id: null,
    });
    for (const e of anon.data) {
      expect(e.average_rating as number).toBeGreaterThanOrEqual(4);
      expect(e).not.toHaveProperty('owner_user_id');
    }
    const ratings = anon.data.map((e) => e.average_rating as number);
    expect(ratings).toStrictEqual([...ratings].sort((a, b) => b - a));

    const asClient = (
      await http().get(url).set(authHeader(client.token)).expect(200)
    ).body as ListJson;
    expect(
      asClient.data.find((e) => e.establishment_id === listingId),
    ).toMatchObject({ saved_place_id: saved.saved_place_id });

    // An invalid token on an Optional route is ignored, not a 401.
    await http().get(url).set(authHeader('not-a-token')).expect(200);

    const detail = await http()
      .get(`/api/establishments/${listingId}`)
      .set(authHeader(client.token))
      .expect(200);
    expect(detail.body).toMatchObject({
      saved_place_id: saved.saved_place_id,
      visited_at: visited_at.toISOString(),
      my_review_id: review.review_id,
    });

    // filters and whitelists
    const byCategory = (
      await http()
        .get(
          `/api/establishments?category_id=${cafesId}&search=${encodeURIComponent(tag)}`,
        )
        .expect(200)
    ).body as ListJson;
    expect(byCategory.data).toHaveLength(0); // moved to Hotels
    await http().get('/api/establishments?limit=500').expect(400); // V12
    await http().get('/api/establishments?sort=password_hash').expect(400); // V13
    await http().get('/api/establishments?min_rating=4.25').expect(400);
    // LIKE wildcards are literal
    const pct = (
      await http().get('/api/establishments?search=%25%25%25').expect(200)
    ).body as ListJson;
    expect(
      pct.data.find((e) => e.establishment_id === listingId),
    ).toBeUndefined();
  });

  it('GET /users/me/establishments: owner sees own listings, client → 403', async () => {
    const res = await http()
      .get('/api/users/me/establishments')
      .set(authHeader(owner.token))
      .expect(200);
    const body = res.body as ListJson;
    expect(body.meta.total).toBe(1);
    expect(body.data[0].establishment_id).toBe(listingId);
    await http()
      .get('/api/users/me/establishments')
      .set(authHeader(otherOwner.token))
      .expect(200)
      .expect((r) => expect((r.body as ListJson).meta.total).toBe(0));
    await http()
      .get('/api/users/me/establishments')
      .set(authHeader(client.token))
      .expect(403);
  });

  it('cover photo: absolute URL, replaced file removed, renamed PDF → 400', async () => {
    const url = `/api/establishments/${listingId}/cover-photo`;
    const first = await http()
      .post(url)
      .set(authHeader(owner.token))
      .attach('file', PNG, { filename: 'a.png', contentType: 'image/png' })
      .expect(200);
    const firstUrl = (first.body as { cover_photo: string }).cover_photo;
    expect(firstUrl).toMatch(
      /^https?:\/\/.+\/establishments\/[0-9a-f-]+\.png$/,
    );

    // V33
    await http()
      .post(url)
      .set(authHeader(owner.token))
      .attach('file', FAKE_JPG, {
        filename: 'b.jpg',
        contentType: 'image/jpeg',
      })
      .expect(400);
    await http().post(url).set(authHeader(owner.token)).expect(400); // no file
    await http()
      .post(url)
      .set(authHeader(otherOwner.token))
      .attach('file', PNG, { filename: 'a.png', contentType: 'image/png' })
      .expect(403);

    const second = await http()
      .post(url)
      .set(authHeader(owner.token))
      .attach('file', PNG, { filename: 'c.png', contentType: 'image/png' })
      .expect(200);
    const secondUrl = (second.body as { cover_photo: string }).cover_photo;
    expect(secondUrl).not.toBe(firstUrl);

    if (firstUrl.includes('/uploads/')) {
      const onDisk = (u: string) =>
        join(uploadDir, u.slice(u.indexOf('/uploads/') + '/uploads/'.length));
      expect(existsSync(onDisk(firstUrl))).toBe(false);
      expect(existsSync(onDisk(secondUrl))).toBe(true);
    }
  });

  it('DELETE: other owner → 403, admin → 204, owner → 204, then 404', async () => {
    const second = await http()
      .post('/api/establishments')
      .set(authHeader(owner.token))
      .send({
        category_id: cafesId,
        establishment_name: `${tag} Two`,
        address: 'x',
      })
      .expect(201);
    const secondId = (second.body as { establishment_id: number })
      .establishment_id;

    await http()
      .delete(`/api/establishments/${listingId}`)
      .set(authHeader(otherOwner.token))
      .expect(403);
    await http()
      .delete(`/api/establishments/${listingId}`)
      .set(authHeader(client.token))
      .expect(403);

    await http()
      .delete(`/api/establishments/${secondId}`)
      .set(authHeader(adminToken))
      .expect(204);

    const cover = (
      await prisma.establishment.findUnique({
        where: { establishment_id: listingId },
        select: { cover_photo: true },
      })
    )?.cover_photo;
    await http()
      .delete(`/api/establishments/${listingId}`)
      .set(authHeader(owner.token))
      .expect(204);
    // cascaded rows and the stored cover are gone
    expect(
      await prisma.review.count({ where: { establishment_id: listingId } }),
    ).toBe(0);
    if (cover?.startsWith('/uploads/')) {
      expect(existsSync(join(uploadDir, cover.slice('/uploads/'.length)))).toBe(
        false,
      );
    }
    await http().get(`/api/establishments/${listingId}`).expect(404);
  });
});
