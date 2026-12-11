import type { INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { existsSync } from 'fs';
import { mkdir, rm, writeFile } from 'fs/promises';
import { join, resolve } from 'path';
import request from 'supertest';
import type { App } from 'supertest/types';
import { PrismaService } from '../src/modules/prisma/prisma.service';
import {
  authHeader,
  loginUser,
  registerUser,
  type TestUser,
  type UserJson,
} from './utils/auth';
import { createTestApp } from './utils/test-app';

// A real 1x1 PNG, and a PDF to rename as .png.
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=',
  'base64',
);
const PDF = Buffer.from('%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj\n');

// Step 12 "done when" (SKILL.md section 14). Runs with STORAGE_DRIVER=local:
// stored values are /uploads/<folder>/<file> under UPLOAD_DIR.
describe('Users/me (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let uploadRoot: string;
  let client: TestUser;
  let owner: TestUser;
  let establishment_id: number | null = null;
  let createdCategoryId: number | null = null;
  let password: string;
  const strayFiles: string[] = [];

  const http = () => request(app.getHttpServer());
  /** Disk path of a stored /uploads/... value. */
  const onDisk = (stored: string) =>
    join(uploadRoot, stored.replace(/^.*\/uploads\//, ''));

  beforeAll(async () => {
    app = await createTestApp();
    prisma = app.get(PrismaService);
    const config = app.get(ConfigService);
    if (config.get<string>('STORAGE_DRIVER') !== 'local') {
      throw new Error('users.e2e-spec needs STORAGE_DRIVER=local');
    }
    uploadRoot = resolve(config.getOrThrow<string>('UPLOAD_DIR'));

    client = await registerUser(app, { dev: 'b', role: 'client' });
    owner = await registerUser(app, { dev: 'b', role: 'establishment' });
    password = client.password;

    let category = await prisma.category.findFirst({
      select: { category_id: true },
    });
    if (!category) {
      category = await prisma.category.create({
        data: { category_name: 'B test category' },
        select: { category_id: true },
      });
      createdCategoryId = category.category_id;
    }
    const listing = await prisma.establishment.create({
      data: {
        category_id: category.category_id,
        owner_user_id: owner.user.user_id,
        establishment_name: `B test Users ${Date.now()}`,
        address: 'Sample address, Butuan City',
      },
      select: { establishment_id: true },
    });
    establishment_id = listing.establishment_id;
  });

  afterAll(async () => {
    if (establishment_id)
      await prisma.establishment.deleteMany({ where: { establishment_id } });
    await prisma.user.deleteMany({
      where: {
        email: { in: [client, owner].filter(Boolean).map((u) => u.email) },
      },
    });
    if (createdCategoryId)
      await prisma.category.deleteMany({
        where: { category_id: createdCategoryId },
      });
    await Promise.all(strayFiles.map((f) => rm(f, { force: true })));
    await app.close();
  });

  it('401 without a token', async () => {
    await http().get('/api/users/me').expect(401);
    await http().delete('/api/users/me').expect(401);
  });

  it('GET /users/me → UserResponse without password_hash', async () => {
    const res = await http()
      .get('/api/users/me')
      .set(authHeader(client.token))
      .expect(200);
    const body = res.body as UserJson;
    expect(body).toMatchObject({
      user_id: client.user.user_id,
      email: client.email,
      role: 'client',
      is_admin: false,
      profile_photo: null,
    });
    expect(body).not.toHaveProperty('password_hash');
  });

  it('PATCH /users/me updates full_name and ignores email', async () => {
    const res = await http()
      .patch('/api/users/me')
      .set(authHeader(client.token))
      .send({ full_name: '  B Renamed  ', email: 'b.hijack@example.com' })
      .expect(200);
    expect(res.body).toMatchObject({
      full_name: 'B Renamed',
      email: client.email,
    });
    await http()
      .patch('/api/users/me')
      .set(authHeader(client.token))
      .send({ full_name: '' })
      .expect(400);
  });

  describe('PATCH /users/me/password', () => {
    it('400 on a wrong current password (the token keeps working)', async () => {
      const res = await http()
        .patch('/api/users/me/password')
        .set(authHeader(client.token))
        .send({
          current_password: 'not-my-password',
          new_password: 'b-new-password-1',
        })
        .expect(400);
      expect(res.body).toMatchObject({
        status_code: 400,
        message: 'Current password is incorrect',
      });
      await http()
        .get('/api/users/me')
        .set(authHeader(client.token))
        .expect(200);
    });

    it('400 when the new password is too short', async () => {
      await http()
        .patch('/api/users/me/password')
        .set(authHeader(client.token))
        .send({ current_password: password, new_password: 'short' })
        .expect(400);
    });

    it('204 with the right password; the new password logs in', async () => {
      const next = 'b-new-password-1';
      const res = await http()
        .patch('/api/users/me/password')
        .set(authHeader(client.token))
        .send({ current_password: password, new_password: next })
        .expect(204);
      expect(res.body).toEqual({});
      password = next;
      const login = await loginUser(app, client.email, next);
      expect(login.user.user_id).toBe(client.user.user_id);
    });
  });

  describe('POST /users/me/profile-photo', () => {
    let firstPhoto: string;

    it('400 without a file', async () => {
      await http()
        .post('/api/users/me/profile-photo')
        .set(authHeader(client.token))
        .expect(400);
    });

    it('400 for a PDF renamed to .png (magic bytes)', async () => {
      await http()
        .post('/api/users/me/profile-photo')
        .set(authHeader(client.token))
        .attach('file', PDF, { filename: 'me.png', contentType: 'image/png' })
        .expect(400);
    });

    it('200 with an absolute profile_photo URL, and the file is stored', async () => {
      const res = await http()
        .post('/api/users/me/profile-photo')
        .set(authHeader(client.token))
        .attach('file', PNG, { filename: 'me.png', contentType: 'image/png' })
        .expect(200);
      const body = res.body as UserJson;
      expect(body.profile_photo).toMatch(
        /^https?:\/\/.+\/uploads\/profiles\/[0-9a-f-]{36}\.png$/,
      );
      firstPhoto = body.profile_photo!;
      expect(existsSync(onDisk(firstPhoto))).toBe(true);
    });

    it('replacing the photo removes the old file', async () => {
      const res = await http()
        .post('/api/users/me/profile-photo')
        .set(authHeader(client.token))
        .attach('file', PNG, { filename: 'me2.png', contentType: 'image/png' })
        .expect(200);
      const second = (res.body as UserJson).profile_photo!;
      expect(second).not.toBe(firstPhoto);
      expect(existsSync(onDisk(second))).toBe(true);
      expect(existsSync(onDisk(firstPhoto))).toBe(false);
    });
  });

  it('409 when an establishment account still owns listings', async () => {
    const res = await http()
      .delete('/api/users/me')
      .set(authHeader(owner.token))
      .expect(409);
    expect(res.body).toMatchObject({ status_code: 409 });
    expect(
      await prisma.user.count({ where: { user_id: owner.user.user_id } }),
    ).toBe(1);
  });

  it('deleting a client cascades its rows and removes its stored images', async () => {
    const user_id = client.user.user_id;
    const listing = establishment_id!;
    const me = await prisma.user.findUniqueOrThrow({
      where: { user_id },
      select: { profile_photo: true },
    });
    const profileFile = onDisk(me.profile_photo!);

    // Step 8 (review photos API) and step 11 (inquiries API) are not on main
    // yet: insert the rows directly, with a real file behind the review photo.
    await mkdir(join(uploadRoot, 'reviews'), { recursive: true });
    const reviewFileName = `b-e2e-${Date.now()}.png`;
    const reviewFile = join(uploadRoot, 'reviews', reviewFileName);
    await writeFile(reviewFile, PNG);
    strayFiles.push(reviewFile);

    await prisma.savedPlace.create({
      data: { user_id, establishment_id: listing, visited_at: new Date() },
    });
    const review = await prisma.review.create({
      data: {
        user_id,
        establishment_id: listing,
        rating: 4,
        review_title: 'B test review',
        review_text: 'B test review text for the users e2e spec.',
        photos: { create: { photo_url: `/uploads/reviews/${reviewFileName}` } },
      },
      select: { review_id: true },
    });
    const booking = await prisma.booking.create({
      data: {
        user_id,
        establishment_id: listing,
        booking_date: new Date('2026-12-31T00:00:00.000Z'),
        party_size: 2,
      },
      select: { booking_id: true },
    });
    const inquiry = await prisma.inquiry.create({
      data: {
        user_id,
        establishment_id: listing,
        subject: 'B test inquiry',
        messages: {
          create: { sender_id: user_id, message_text: 'B test message' },
        },
      },
      select: { inquiry_id: true },
    });

    await http()
      .delete('/api/users/me')
      .set(authHeader(client.token))
      .expect(204);

    expect(await prisma.user.count({ where: { user_id } })).toBe(0);
    expect(await prisma.savedPlace.count({ where: { user_id } })).toBe(0);
    expect(
      await prisma.review.count({ where: { review_id: review.review_id } }),
    ).toBe(0);
    expect(
      await prisma.reviewPhoto.count({
        where: { review_id: review.review_id },
      }),
    ).toBe(0);
    expect(
      await prisma.booking.count({ where: { booking_id: booking.booking_id } }),
    ).toBe(0);
    expect(
      await prisma.inquiry.count({ where: { inquiry_id: inquiry.inquiry_id } }),
    ).toBe(0);
    expect(
      await prisma.inquiryMessage.count({ where: { sender_id: user_id } }),
    ).toBe(0);
    expect(existsSync(profileFile)).toBe(false);
    expect(existsSync(reviewFile)).toBe(false);

    // The token of a deleted account stops working.
    await http().get('/api/users/me').set(authHeader(client.token)).expect(401);
    // The listing is unaffected.
    expect(
      await prisma.establishment.count({
        where: { establishment_id: listing },
      }),
    ).toBe(1);
  });

  it('an establishment account can delete itself once its listings are gone', async () => {
    await prisma.establishment.deleteMany({
      where: { establishment_id: establishment_id! },
    });
    establishment_id = null;
    await http()
      .delete('/api/users/me')
      .set(authHeader(owner.token))
      .expect(204);
    expect(
      await prisma.user.count({ where: { user_id: owner.user.user_id } }),
    ).toBe(0);
  });
});
