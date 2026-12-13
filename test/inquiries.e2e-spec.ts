import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { App } from 'supertest/types';
import { PrismaService } from '../src/modules/prisma/prisma.service';
import { authHeader, registerUser, type TestUser } from './utils/auth';
import { createTestApp } from './utils/test-app';

interface MessageJson {
  message_id: number;
  inquiry_id: number;
  sender_id: number;
  message_text: string;
  created_at: string;
  read_at: string | null;
  is_mine: boolean;
}

interface InquiryJson {
  inquiry_id: number;
  user_id: number;
  establishment_id: number;
  subject: string;
  status: string;
  created_at: string;
  establishment: { establishment_id: number; establishment_name: string };
  client: Record<string, unknown>;
  last_message: MessageJson | null;
  unread_count: number;
}

interface PageJson<T> {
  data: T[];
  meta: { page: number; limit: number; total: number; total_pages: number };
}

interface MessagePageJson {
  data: MessageJson[];
  meta: { has_more: boolean };
}

// Step 11 "done when" (SKILL.md section 14): client opens an inquiry with its
// first message; owner replies; the client's inbox shows unread_count 1, then
// 0 after fetching messages; post after close → 409; non-participant → 403.
// Until step 7 is merged there is no listing API, so the spec inserts its own
// "B test" listings (section 19.8) and removes everything it created.
describe('Inquiries (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let client: TestUser;
  let otherClient: TestUser;
  let owner: TestUser;
  let otherOwner: TestUser;
  let establishment_id: number;
  let otherEstablishmentId: number;
  let createdCategoryId: number | null = null;
  let inquiry: InquiryJson;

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
          establishment_name: `B test Inquiries ${label} ${Date.now()}`,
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
    // Listings first (RESTRICT on owner); they cascade inquiries and messages.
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
  const open = (token: string, id: number, body: Record<string, unknown>) =>
    http()
      .post(`/api/establishments/${id}/inquiries`)
      .set(authHeader(token))
      .send(body);
  const inbox = (token: string, query = '') =>
    http().get(`/api/inquiries${query}`).set(authHeader(token));
  const messages = (token: string, id: number, query = '') =>
    http().get(`/api/inquiries/${id}/messages${query}`).set(authHeader(token));
  const post = (token: string, id: number, message_text: string) =>
    http()
      .post(`/api/inquiries/${id}/messages`)
      .set(authHeader(token))
      .send({ message_text });
  const setStatus = (token: string, id: number, status: string) =>
    http()
      .patch(`/api/inquiries/${id}/status`)
      .set(authHeader(token))
      .send({ status });

  it('401 without a token', async () => {
    await http()
      .post(`/api/establishments/${establishment_id}/inquiries`)
      .send({ subject: 'Hello there', message_text: 'Hi' })
      .expect(401);
  });

  it('400 on a non-integer id and on invalid bodies', async () => {
    await http()
      .post('/api/establishments/abc/inquiries')
      .set(authHeader(client.token))
      .send({ subject: 'Hello there', message_text: 'Hi' })
      .expect(400);
    await open(client.token, establishment_id, {
      subject: 'Hi',
      message_text: 'x',
    }).expect(400); // subject < 3
    await open(client.token, establishment_id, {
      subject: 'Hello there',
      message_text: '   ',
    }).expect(400); // trimmed to empty
  });

  it('403 when an establishment account opens an inquiry', async () => {
    await open(owner.token, otherEstablishmentId, {
      subject: 'Hello there',
      message_text: 'Hi',
    }).expect(403);
  });

  it('404 for a listing that does not exist', async () => {
    await open(client.token, 999999999, {
      subject: 'Hello there',
      message_text: 'Hi',
    }).expect(404);
  });

  it('client opens an inquiry → 201 with the first message', async () => {
    const res = await open(client.token, establishment_id, {
      subject: '  Do you accept walk-ins?  ',
      message_text: 'Can four of us walk in on Saturday evening?',
      user_id: otherClient.user.user_id, // stripped: identity comes from the token
    }).expect(201);
    inquiry = res.body as InquiryJson;
    expect(inquiry).toMatchObject({
      user_id: client.user.user_id,
      establishment_id,
      subject: 'Do you accept walk-ins?',
      status: 'open',
      unread_count: 0,
      client: {
        user_id: client.user.user_id,
        full_name: client.user.full_name,
        profile_photo: null,
      },
    });
    expect(Object.keys(inquiry.client).sort()).toEqual([
      'full_name',
      'profile_photo',
      'user_id',
    ]);
    expect(inquiry.establishment.establishment_id).toBe(establishment_id);
    expect(inquiry.last_message).toMatchObject({
      inquiry_id: inquiry.inquiry_id,
      sender_id: client.user.user_id,
      message_text: 'Can four of us walk in on Saturday evening?',
      read_at: null,
      is_mine: true,
    });
  });

  it('owner sees it in their inbox with unread_count 1', async () => {
    const res = await inbox(owner.token).expect(200);
    const body = res.body as PageJson<InquiryJson>;
    const row = body.data.find((i) => i.inquiry_id === inquiry.inquiry_id);
    expect(row).toMatchObject({ unread_count: 1 });
    expect(row?.last_message?.is_mine).toBe(false);
  });

  it('owner replies; client inbox shows unread_count 1, then 0 after fetching', async () => {
    // Owner reads the thread first, which marks the client's message read.
    const ownerView = await messages(owner.token, inquiry.inquiry_id).expect(
      200,
    );
    expect((ownerView.body as MessagePageJson).data).toHaveLength(1);

    const reply = await post(
      owner.token,
      inquiry.inquiry_id,
      'Yes, until 8 PM.',
    ).expect(201);
    expect(reply.body).toMatchObject({
      inquiry_id: inquiry.inquiry_id,
      sender_id: owner.user.user_id,
      message_text: 'Yes, until 8 PM.',
      read_at: null,
      is_mine: true,
    });

    let res = await inbox(client.token).expect(200);
    let body = res.body as PageJson<InquiryJson>;
    expect(body.meta).toMatchObject({ page: 1, limit: 10, total: 1 });
    expect(body.data[0]).toMatchObject({
      inquiry_id: inquiry.inquiry_id,
      unread_count: 1,
    });
    expect(body.data[0].last_message).toMatchObject({
      message_text: 'Yes, until 8 PM.',
      is_mine: false,
    });

    const thread = await messages(client.token, inquiry.inquiry_id).expect(200);
    const page = thread.body as MessagePageJson;
    expect(page.meta.has_more).toBe(false);
    expect(page.data.map((m) => m.sender_id)).toEqual([
      client.user.user_id,
      owner.user.user_id,
    ]);
    expect(page.data[0].read_at).not.toBeNull(); // the owner read it
    expect(page.data.map((m) => m.is_mine)).toEqual([true, false]);

    res = await inbox(client.token).expect(200);
    body = res.body as PageJson<InquiryJson>;
    expect(body.data[0].unread_count).toBe(0);
  });

  it('polls with after_message_id and reports has_more', async () => {
    const all = (
      (await messages(client.token, inquiry.inquiry_id).expect(200))
        .body as MessagePageJson
    ).data;
    const first = await messages(
      client.token,
      inquiry.inquiry_id,
      '?limit=1',
    ).expect(200);
    expect(first.body).toMatchObject({
      data: [{ message_id: all[0].message_id }],
      meta: { has_more: true },
    });
    const after = await messages(
      client.token,
      inquiry.inquiry_id,
      `?after_message_id=${all[all.length - 1].message_id}`,
    ).expect(200);
    expect(after.body).toEqual({ data: [], meta: { has_more: false } });
    await messages(client.token, inquiry.inquiry_id, '?limit=101').expect(400);
  });

  it('marks read only the messages it returned, not the rest of the page', async () => {
    const before = (
      (await messages(client.token, inquiry.inquiry_id).expect(200))
        .body as MessagePageJson
    ).data;
    const lastSeen = before[before.length - 1].message_id;
    await post(owner.token, inquiry.inquiry_id, 'We also open at 7 AM.').expect(
      201,
    );
    await post(owner.token, inquiry.inquiry_id, 'Parking is free.').expect(201);

    const firstPage = (
      await messages(
        client.token,
        inquiry.inquiry_id,
        `?after_message_id=${lastSeen}&limit=1`,
      ).expect(200)
    ).body as MessagePageJson;
    expect(firstPage.data.map((m) => m.message_text)).toEqual([
      'We also open at 7 AM.',
    ]);
    expect(firstPage.meta.has_more).toBe(true);

    // 'Parking is free.' was not returned, so it is still unread.
    let row = (
      (await inbox(client.token).expect(200)).body as PageJson<InquiryJson>
    ).data.find((i) => i.inquiry_id === inquiry.inquiry_id);
    expect(row?.unread_count).toBe(1);

    const rest = (
      await messages(
        client.token,
        inquiry.inquiry_id,
        `?after_message_id=${firstPage.data[0].message_id}`,
      ).expect(200)
    ).body as MessagePageJson;
    expect(rest.data.map((m) => m.message_text)).toEqual(['Parking is free.']);
    row = (
      (await inbox(client.token).expect(200)).body as PageJson<InquiryJson>
    ).data.find((i) => i.inquiry_id === inquiry.inquiry_id);
    expect(row?.unread_count).toBe(0);
  });

  it('403 for a non-participant on every thread route', async () => {
    const id = inquiry.inquiry_id;
    for (const token of [otherClient.token, otherOwner.token]) {
      await http()
        .get(`/api/inquiries/${id}`)
        .set(authHeader(token))
        .expect(403);
      await messages(token, id).expect(403);
      await post(token, id, 'Let me in').expect(403);
      await setStatus(token, id, 'closed').expect(403);
    }
    const res = await inbox(otherClient.token).expect(200);
    expect((res.body as PageJson<InquiryJson>).meta.total).toBe(0);
  });

  it("establishment_id filter: own listing ok, another's → 403", async () => {
    const res = await inbox(
      owner.token,
      `?establishment_id=${establishment_id}`,
    ).expect(200);
    expect((res.body as PageJson<InquiryJson>).data[0].inquiry_id).toBe(
      inquiry.inquiry_id,
    );
    await inbox(
      owner.token,
      `?establishment_id=${otherEstablishmentId}`,
    ).expect(403);
  });

  it('404 for an inquiry that does not exist', async () => {
    await http()
      .get('/api/inquiries/999999999')
      .set(authHeader(client.token))
      .expect(404);
  });

  it('V32: posting after close → 409; reopening allows it again', async () => {
    const closed = await setStatus(
      client.token,
      inquiry.inquiry_id,
      'closed',
    ).expect(200);
    expect(closed.body).toMatchObject({ status: 'closed' });

    for (const token of [client.token, owner.token]) {
      const res = await post(token, inquiry.inquiry_id, 'Hello?').expect(409);
      expect(res.body).toMatchObject({ status_code: 409 });
    }

    const res = await inbox(client.token, '?status=closed').expect(200);
    expect((res.body as PageJson<InquiryJson>).meta.total).toBe(1);

    await setStatus(owner.token, inquiry.inquiry_id, 'open').expect(200);
    await post(client.token, inquiry.inquiry_id, 'Thanks!').expect(201);
    await setStatus(owner.token, inquiry.inquiry_id, 'pending').expect(400);
  });
});
