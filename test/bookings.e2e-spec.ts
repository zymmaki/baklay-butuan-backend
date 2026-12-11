import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { App } from 'supertest/types';
import { addDays, manilaToday } from '../src/common/utils/date.util';
import { PrismaService } from '../src/modules/prisma/prisma.service';
import { authHeader, registerUser, type TestUser } from './utils/auth';
import { createTestApp } from './utils/test-app';

interface BookingJson {
  booking_id: number;
  user_id: number;
  establishment_id: number;
  booking_date: string;
  booking_time: string | null;
  end_date: string | null;
  party_size: number;
  special_request: string | null;
  status: string;
  created_at: string;
  establishment: { establishment_id: number; establishment_name: string };
  client: { user_id: number; full_name: string; profile_photo: string | null };
}

interface PageJson<T> {
  data: T[];
  meta: { page: number; limit: number; total: number; total_pages: number };
}

// Step 10 "done when" (SKILL.md section 14): V26–V31 and completion marking
// the client's saved place visited. Until step 7 is merged there is no listing
// API, so the spec inserts its own "B test" listings (section 19.8) and
// removes everything it created afterwards.
describe('Bookings (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let client: TestUser;
  let otherClient: TestUser;
  let owner: TestUser;
  let otherOwner: TestUser;
  let establishment_id: number;
  let otherEstablishmentId: number;
  let createdCategoryId: number | null = null;
  let booking: BookingJson;

  const today = manilaToday();

  beforeAll(async () => {
    app = await createTestApp();
    prisma = app.get(PrismaService);

    client = await registerUser(app, { dev: 'b', role: 'client' });
    otherClient = await registerUser(app, { dev: 'b', role: 'client' });
    owner = await registerUser(app, { dev: 'b', role: 'establishment' });
    otherOwner = await registerUser(app, { dev: 'b', role: 'establishment' });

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
    const listing = (owner_user_id: number, label: string) =>
      prisma.establishment.create({
        data: {
          category_id: category.category_id,
          owner_user_id,
          establishment_name: `B test Bookings ${label} ${Date.now()}`,
          address: 'Sample address, Butuan City',
        },
        select: { establishment_id: true },
      });
    establishment_id = (await listing(owner.user.user_id, 'main'))
      .establishment_id;
    otherEstablishmentId = (await listing(otherOwner.user.user_id, 'other'))
      .establishment_id;
  });

  afterAll(async () => {
    // Listings first (RESTRICT on owner); they cascade bookings and saves.
    await prisma.establishment.deleteMany({
      where: {
        establishment_id: {
          in: [establishment_id, otherEstablishmentId].filter(Boolean),
        },
      },
    });
    await prisma.user.deleteMany({
      where: {
        email: {
          in: [client, otherClient, owner, otherOwner]
            .filter(Boolean)
            .map((u) => u.email),
        },
      },
    });
    if (createdCategoryId)
      await prisma.category.deleteMany({
        where: { category_id: createdCategoryId },
      });
    await app.close();
  });

  const http = () => request(app.getHttpServer());
  const book = (token: string, body: Record<string, unknown>) =>
    http().post('/api/bookings').set(authHeader(token)).send(body);
  const setStatus = (token: string, id: number, status: string) =>
    http()
      .patch(`/api/bookings/${id}/status`)
      .set(authHeader(token))
      .send({ status });

  it('401 without a token', async () => {
    await http()
      .post('/api/bookings')
      .send({ establishment_id, booking_date: today, party_size: 2 })
      .expect(401);
  });

  it('403 when an establishment account books', async () => {
    await book(owner.token, {
      establishment_id,
      booking_date: today,
      party_size: 2,
    }).expect(403);
  });

  it('400 for a booking_date in the past (V26)', async () => {
    await book(client.token, {
      establishment_id,
      booking_date: addDays(today, -1),
      party_size: 2,
    }).expect(400);
  });

  it('400 for a badly formatted booking_date (V27)', async () => {
    await book(client.token, {
      establishment_id,
      booking_date: '12/05/2026',
      party_size: 2,
    }).expect(400);
  });

  it('400 for party_size 0 (V28)', async () => {
    await book(client.token, {
      establishment_id,
      booking_date: today,
      party_size: 0,
    }).expect(400);
  });

  it('400 for end_date before booking_date (V29)', async () => {
    await book(client.token, {
      establishment_id,
      booking_date: addDays(today, 5),
      end_date: addDays(today, 4),
      party_size: 2,
    }).expect(400);
  });

  it('404 for an establishment that does not exist', async () => {
    await book(client.token, {
      establishment_id: 2_000_000_000,
      booking_date: today,
      party_size: 2,
    }).expect(404);
  });

  it('creates a pending booking for the token user → 201', async () => {
    const res = await book(client.token, {
      establishment_id,
      booking_date: today,
      booking_time: '18:30',
      party_size: 4,
      special_request: '  Window table if possible  ',
      user_id: otherClient.user.user_id, // stripped: identity comes from the token
      status: 'confirmed', // stripped
    }).expect(201);
    booking = res.body as BookingJson;
    expect(booking).toMatchObject({
      user_id: client.user.user_id,
      establishment_id,
      booking_date: today,
      booking_time: '18:30',
      end_date: null,
      party_size: 4,
      special_request: 'Window table if possible',
      status: 'pending',
      establishment: { establishment_id },
      client: { user_id: client.user.user_id },
    });
    expect(booking.client).not.toHaveProperty('email');
  });

  it('409 for a second active booking at the same place and date', async () => {
    await book(client.token, {
      establishment_id,
      booking_date: today,
      party_size: 2,
    }).expect(409);
  });

  it('lists by role: client sees own, owner sees own listings', async () => {
    const mine = await http()
      .get('/api/bookings')
      .set(authHeader(client.token))
      .expect(200);
    const page = mine.body as PageJson<BookingJson>;
    expect(page.meta).toEqual({ page: 1, limit: 10, total: 1, total_pages: 1 });
    expect(page.data[0].booking_id).toBe(booking.booking_id);

    const theirs = await http()
      .get(`/api/bookings?establishment_id=${establishment_id}&status=pending`)
      .set(authHeader(owner.token))
      .expect(200);
    expect(
      (theirs.body as PageJson<BookingJson>).data.map((b) => b.booking_id),
    ).toEqual([booking.booking_id]);

    const other = await http()
      .get('/api/bookings')
      .set(authHeader(otherOwner.token))
      .expect(200);
    expect((other.body as PageJson<BookingJson>).data).toEqual([]);
  });

  it("403 when an owner filters by another account's listing", async () => {
    await http()
      .get(`/api/bookings?establishment_id=${establishment_id}`)
      .set(authHeader(otherOwner.token))
      .expect(403);
  });

  it('detail: participants 200, others 403, bad id 400, missing 404', async () => {
    const path = `/api/bookings/${booking.booking_id}`;
    await http().get(path).set(authHeader(client.token)).expect(200);
    await http().get(path).set(authHeader(owner.token)).expect(200);
    await http().get(path).set(authHeader(otherClient.token)).expect(403);
    await http().get(path).set(authHeader(otherOwner.token)).expect(403);
    await http()
      .get('/api/bookings/abc')
      .set(authHeader(client.token))
      .expect(400);
    await http()
      .get('/api/bookings/2000000000')
      .set(authHeader(client.token))
      .expect(404);
  });

  it('403 when the client tries to confirm (V31)', async () => {
    await setStatus(client.token, booking.booking_id, 'confirmed').expect(403);
  });

  it('400 for a status outside the DTO whitelist', async () => {
    await setStatus(owner.token, booking.booking_id, 'pending').expect(400);
  });

  it('409 when completing a pending booking', async () => {
    const res = await setStatus(
      owner.token,
      booking.booking_id,
      'completed',
    ).expect(409);
    expect(res.body).toMatchObject({
      status_code: 409,
      message: 'Cannot change a pending booking to completed',
    });
  });

  it('owner confirms → 200 confirmed', async () => {
    const res = await setStatus(
      owner.token,
      booking.booking_id,
      'confirmed',
    ).expect(200);
    expect((res.body as BookingJson).status).toBe('confirmed');
  });

  it("owner completes → the client's saved place gets visited_at", async () => {
    const before = await prisma.savedPlace.findUnique({
      where: {
        user_id_establishment_id: {
          user_id: client.user.user_id,
          establishment_id,
        },
      },
    });
    expect(before).toBeNull();

    const res = await setStatus(
      owner.token,
      booking.booking_id,
      'completed',
    ).expect(200);
    expect((res.body as BookingJson).status).toBe('completed');

    const saved = await prisma.savedPlace.findUnique({
      where: {
        user_id_establishment_id: {
          user_id: client.user.user_id,
          establishment_id,
        },
      },
    });
    expect(saved?.visited_at).toBeInstanceOf(Date);
  });

  it('409 on a terminal booking (V30)', async () => {
    await setStatus(client.token, booking.booking_id, 'cancelled').expect(409);
  });

  it('confirm a cancelled booking → 409 (V30)', async () => {
    const res = await book(client.token, {
      establishment_id,
      booking_date: addDays(today, 3),
      end_date: addDays(today, 5),
      party_size: 2,
    }).expect(201);
    const second = res.body as BookingJson;
    expect(second.end_date).toBe(addDays(today, 5));

    await setStatus(client.token, second.booking_id, 'cancelled').expect(200);
    const conflict = await setStatus(
      owner.token,
      second.booking_id,
      'confirmed',
    ).expect(409);
    expect(conflict.body).toMatchObject({
      message: 'Cannot change a cancelled booking to confirmed',
    });
  });

  it('owner declines a pending booking; a non-participant gets 403', async () => {
    const res = await book(client.token, {
      establishment_id,
      booking_date: addDays(today, 10),
      party_size: 3,
    }).expect(201);
    const third = res.body as BookingJson;
    await setStatus(otherOwner.token, third.booking_id, 'declined').expect(403);
    const declined = await setStatus(
      owner.token,
      third.booking_id,
      'declined',
    ).expect(200);
    expect((declined.body as BookingJson).status).toBe('declined');
  });
});
