import type { INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { existsSync } from 'fs';
import { join, resolve } from 'path';
import request from 'supertest';
import type { App } from 'supertest/types';
import { parseAdminEmails } from '../src/modules/auth/admin-emails';
import { PrismaService } from '../src/modules/prisma/prisma.service';
import {
  authHeader,
  loginUser,
  registerUser,
  type TestUser,
} from './utils/auth';
import { createTestApp } from './utils/test-app';

// Step 8 "done when" (SKILL.md section 14) and V14–V24 (section 7.7).
// Needs `npm run db:seed` first (admin, Sample Cafe, and client@example.com
// with Sample Cafe visited). Uses 4 /auth/* requests.

/** A real 1x1 PNG. */
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
  'base64',
);
/** A PDF renamed to .jpg (V33). */
const FAKE_JPG = Buffer.from(
  '%PDF-1.4\n1 0 obj << >> endobj\ntrailer\n%%EOF\n',
);

const SAMPLE_CLIENT_EMAIL = 'client@example.com';

interface ReviewJson {
  review_id: number;
  user_id: number;
  rating_label: string;
  rating_group: string;
  is_verified_visit: boolean;
  author: Record<string, unknown>;
  photos: { photo_id: number; photo_url: string }[];
}

describe('Reviews (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let uploadDir: string;
  let adminToken: string;
  let sampleClientToken: string;
  let sampleClientId: number;
  let sampleCafeId: number;
  let owner: TestUser;
  let client2: TestUser;
  let listingId: number;
  let reviewId: number;
  const stamp = Date.now();
  // Unique text per run so R7 (copy-paste) never trips on an earlier run.
  const text = `The iced latte was great but we waited twenty minutes, visit ${stamp}.`;

  beforeAll(async () => {
    app = await createTestApp();
    prisma = app.get(PrismaService);
    const config = app.get(ConfigService);
    uploadDir = resolve(config.get<string>('UPLOAD_DIR') ?? 'uploads');
    const password = config.getOrThrow<string>('SEED_ADMIN_PASSWORD');
    const [adminEmail] = parseAdminEmails(
      config.getOrThrow<string>('ADMIN_EMAILS'),
    );
    adminToken = (await loginUser(app, adminEmail, password)).access_token;
    const sample = await loginUser(app, SAMPLE_CLIENT_EMAIL, password);
    sampleClientToken = sample.access_token;
    sampleClientId = sample.user.user_id;
    owner = await registerUser(app, { dev: 'a', role: 'establishment' });
    client2 = await registerUser(app, { dev: 'a', role: 'client' });

    const cafe = await prisma.establishment.findFirst({
      where: {
        establishment_name: 'Sample Cafe',
        owner: { email: 'owner@example.com' },
      },
      select: { establishment_id: true },
    });
    sampleCafeId = cafe!.establishment_id;
    // Seed data (Dev A's): clear the sample client's earlier test review of
    // Sample Cafe so "posts a valid review → 201" can run every time.
    await prisma.review.deleteMany({
      where: { user_id: sampleClientId, establishment_id: sampleCafeId },
    });

    const category = await prisma.category.findFirst({
      select: { category_id: true },
    });
    listingId = (
      await prisma.establishment.create({
        data: {
          category_id: category!.category_id,
          owner_user_id: owner.user.user_id,
          establishment_name: `A test Reviews ${stamp}`,
          address: 'Sample address, Butuan City',
        },
        select: { establishment_id: true },
      })
    ).establishment_id;
  });

  afterAll(async () => {
    await prisma.review.deleteMany({
      where: { user_id: sampleClientId, establishment_id: sampleCafeId },
    });
    if (owner) {
      await prisma.establishment.deleteMany({
        where: { owner_user_id: owner.user.user_id },
      });
    }
    await prisma.user.deleteMany({
      where: {
        email: { in: [owner, client2].filter(Boolean).map((u) => u.email) },
      },
    });
    await app.close();
  });

  const http = () => request(app.getHttpServer());
  const postReview = (establishment_id: number, token: string, body: object) =>
    http()
      .post(`/api/establishments/${establishment_id}/reviews`)
      .set(authHeader(token))
      .send(body);
  const valid = { rating: 4, review_title: 'Good coffee', review_text: text };

  it('V14–V19: DTO rules → 400', async () => {
    const bad: object[] = [
      { ...valid, rating: 6 }, // V14
      { ...valid, rating: 4.5 }, // V15
      { ...valid, review_text: 'nice' }, // V16
      { ...valid, review_text: 'asdfghjkl qwrtyp zxcvbnm lkjhgf' }, // V17
      { ...valid, review_text: 'goooooooood place!!!!!!!' }, // V18
      {
        ...valid,
        review_text: 'Great deals for everyone at https://spam.example today',
      }, // V19
    ];
    for (const body of bad) {
      await postReview(sampleCafeId, sampleClientToken, body).expect(400);
    }
  });

  it('V23 establishment cannot review; V20 not visited → 403; 404; 401', async () => {
    await postReview(listingId, owner.token, valid).expect(403);
    await postReview(listingId, client2.token, valid).expect(403);
    await postReview(999999999, client2.token, valid).expect(404);
    await http()
      .post(`/api/establishments/${listingId}/reviews`)
      .send(valid)
      .expect(401);
  });

  it('seeded client posts a valid review → 201 with rating_label', async () => {
    const res = await postReview(sampleCafeId, sampleClientToken, {
      ...valid,
      user_id: client2.user.user_id, // stripped: author comes from the token
    }).expect(201);
    const body = res.body as ReviewJson;
    reviewId = body.review_id;
    expect(body).toMatchObject({
      user_id: sampleClientId,
      rating_label: 'Very good',
      rating_group: 'good',
      is_verified_visit: false,
      photos: [],
    });
    expect(Object.keys(body.author).sort()).toStrictEqual([
      'full_name',
      'profile_photo',
      'user_id',
    ]);
  });

  it('V21 one review per place; V22 copy-paste text → 409', async () => {
    await postReview(sampleCafeId, sampleClientToken, {
      ...valid,
      review_text: `A completely different text about this cafe, run ${stamp}.`,
    }).expect(409);
    await prisma.savedPlace.create({
      data: {
        user_id: sampleClientId,
        establishment_id: listingId,
        visited_at: new Date(),
      },
    });
    await postReview(listingId, sampleClientToken, {
      ...valid,
      review_text: text.toUpperCase(),
    }).expect(409);
  });

  it('V24 not the owner → 403; author PATCH → 200; empty → 400', async () => {
    await http()
      .patch(`/api/reviews/${reviewId}`)
      .set(authHeader(client2.token))
      .send({ rating: 1 })
      .expect(403);
    await http()
      .patch(`/api/reviews/${reviewId}`)
      .set(authHeader(sampleClientToken))
      .send({})
      .expect(400);
    const res = await http()
      .patch(`/api/reviews/${reviewId}`)
      .set(authHeader(sampleClientToken))
      .send({ rating: 2 })
      .expect(200);
    expect(res.body).toMatchObject({
      rating: 2,
      rating_label: 'Poor',
      rating_group: 'bad',
    });
  });

  it('photos: 5 allowed, 6th → 400, renamed PDF → 400, delete one → 204', async () => {
    const url = `/api/reviews/${reviewId}/photos`;
    await http()
      .post(url)
      .set(authHeader(sampleClientToken))
      .attach('files', FAKE_JPG, {
        filename: 'x.jpg',
        contentType: 'image/jpeg',
      })
      .expect(400);

    let req = http().post(url).set(authHeader(sampleClientToken));
    for (let i = 0; i < 5; i++) {
      req = req.attach('files', PNG, {
        filename: `${i}.png`,
        contentType: 'image/png',
      });
    }
    const added = (await req.expect(201)).body as ReviewJson['photos'];
    expect(added).toHaveLength(5);
    expect(added[0].photo_url).toMatch(
      /^https?:\/\/.+\/reviews\/[0-9a-f-]+\.png$/,
    );

    await http()
      .post(url)
      .set(authHeader(sampleClientToken))
      .attach('files', PNG, { filename: '6.png', contentType: 'image/png' })
      .expect(400);
    await http()
      .post(url)
      .set(authHeader(client2.token))
      .attach('files', PNG, { filename: 'a.png', contentType: 'image/png' })
      .expect(403);

    await http()
      .delete(`/api/reviews/${reviewId}/photos/${added[0].photo_id}`)
      .set(authHeader(sampleClientToken))
      .expect(204);
    await http()
      .delete(`/api/reviews/${reviewId}/photos/${added[0].photo_id}`)
      .set(authHeader(sampleClientToken))
      .expect(404);
  });

  it('public reads and GET /users/me/reviews', async () => {
    const list = await http()
      .get(`/api/establishments/${sampleCafeId}/reviews?sort=lowest`)
      .expect(200);
    const listBody = list.body as { data: ReviewJson[]; meta: object };
    expect(Object.keys(listBody).sort()).toStrictEqual(['data', 'meta']);
    expect(listBody.data.some((r) => r.review_id === reviewId)).toBe(true);
    await http()
      .get(`/api/establishments/${sampleCafeId}/reviews?sort=password_hash`)
      .expect(400);
    const one = await http().get(`/api/reviews/${reviewId}`).expect(200);
    expect((one.body as ReviewJson).photos).toHaveLength(4);
    await http().get('/api/reviews/abc').expect(400);

    const mine = await http()
      .get('/api/users/me/reviews')
      .set(authHeader(sampleClientToken))
      .expect(200);
    const mineBody = mine.body as {
      data: ReviewJson[];
      meta: { total: number };
    };
    expect(mineBody.data.every((r) => r.user_id === sampleClientId)).toBe(true);
    expect(mineBody.data.some((r) => r.review_id === reviewId)).toBe(true);
    await http()
      .get('/api/users/me/reviews')
      .set(authHeader(owner.token))
      .expect(403);
  });

  it('R8: a completed booking gives is_verified_visit', async () => {
    await prisma.booking.create({
      data: {
        user_id: client2.user.user_id,
        establishment_id: listingId,
        booking_date: new Date('2026-01-01T00:00:00.000Z'),
        party_size: 2,
        status: 'completed',
      },
    });
    await prisma.savedPlace.create({
      data: {
        user_id: client2.user.user_id,
        establishment_id: listingId,
        visited_at: new Date(),
      },
    });
    const res = await postReview(listingId, client2.token, {
      rating: 5,
      review_title: 'Lovely',
      review_text: `Friendly staff and a calm place to stay, run ${stamp}.`,
    }).expect(201);
    expect(res.body).toMatchObject({
      rating_label: 'Excellent',
      is_verified_visit: true,
    });
  });

  it('R9: other client → 403, admin DELETE → 204 and stored photos removed', async () => {
    const photos = await prisma.reviewPhoto.findMany({
      where: { review_id: reviewId },
      select: { photo_url: true },
    });
    await http()
      .delete(`/api/reviews/${reviewId}`)
      .set(authHeader(client2.token))
      .expect(403);
    await http()
      .delete(`/api/reviews/${reviewId}`)
      .set(authHeader(adminToken))
      .expect(204);
    await http().get(`/api/reviews/${reviewId}`).expect(404);
    for (const { photo_url } of photos) {
      if (photo_url.startsWith('/uploads/')) {
        expect(
          existsSync(join(uploadDir, photo_url.slice('/uploads/'.length))),
        ).toBe(false);
      }
    }
  });
});
