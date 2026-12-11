import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { App } from 'supertest/types';
import { PrismaService } from '../src/modules/prisma/prisma.service';
import { authHeader, registerUser, type TestUser } from './utils/auth';
import { createTestApp } from './utils/test-app';

interface SavedPlaceJson {
  saved_place_id: number;
  establishment_id: number;
  saved_at: string;
  visited_at: string | null;
  review_id: number | null;
  establishment: {
    establishment_id: number;
    establishment_name: string;
    address: string;
    cover_photo: string | null;
    category: { category_id: number; category_name: string };
  };
}

interface PageJson<T> {
  data: T[];
  meta: { page: number; limit: number; total: number; total_pages: number };
}

// Step 9 "done when" (SKILL.md section 14). Until step 7 is merged there is no
// listing API, so the spec inserts its own "B test" listing (section 19.8)
// and removes everything it created afterwards.
describe('Saved places (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let client: TestUser;
  let otherClient: TestUser;
  let owner: TestUser;
  let establishment_id: number;
  let createdCategoryId: number | null = null;
  let saved: SavedPlaceJson;

  beforeAll(async () => {
    app = await createTestApp();
    prisma = app.get(PrismaService);

    client = await registerUser(app, { dev: 'b', role: 'client' });
    otherClient = await registerUser(app, { dev: 'b', role: 'client' });
    owner = await registerUser(app, { dev: 'b', role: 'establishment' });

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
        establishment_name: `B test Saved Places ${Date.now()}`,
        address: 'Sample address, Butuan City',
      },
      select: { establishment_id: true },
    });
    establishment_id = listing.establishment_id;
  });

  afterAll(async () => {
    // Listing first (RESTRICT on owner); it cascades saves and reviews.
    if (establishment_id)
      await prisma.establishment.deleteMany({ where: { establishment_id } });
    await prisma.user.deleteMany({
      where: {
        email: {
          in: [client, otherClient, owner].filter(Boolean).map((u) => u.email),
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

  it('401 without a token', async () => {
    await http().get('/api/saved-places').expect(401);
  });

  it('403 for an establishment account', async () => {
    await http()
      .post('/api/saved-places')
      .set(authHeader(owner.token))
      .send({ establishment_id })
      .expect(403);
  });

  it('404 for an establishment that does not exist', async () => {
    await http()
      .post('/api/saved-places')
      .set(authHeader(client.token))
      .send({ establishment_id: 2_000_000_000 })
      .expect(404);
  });

  it('saves a place → 201 "to visit" with an EstablishmentSummary', async () => {
    const res = await http()
      .post('/api/saved-places')
      .set(authHeader(client.token))
      .send({ establishment_id, user_id: otherClient.user.user_id }) // user_id is stripped
      .expect(201);
    saved = res.body as SavedPlaceJson;
    expect(saved).toMatchObject({
      establishment_id,
      visited_at: null,
      review_id: null,
      establishment: { establishment_id, cover_photo: null },
    });
    const row = await prisma.savedPlace.findUnique({
      where: { saved_place_id: saved.saved_place_id },
      select: { user_id: true },
    });
    expect(row?.user_id).toBe(client.user.user_id); // identity from the token
  });

  it('409 when saving the same place again (V25)', async () => {
    const res = await http()
      .post('/api/saved-places')
      .set(authHeader(client.token))
      .send({ establishment_id })
      .expect(409);
    expect(res.body).toMatchObject({
      status_code: 409,
      message: 'Place already saved',
    });
  });

  it('400 on a non-integer id', async () => {
    await http()
      .patch('/api/saved-places/abc')
      .set(authHeader(client.token))
      .send({ visited: true })
      .expect(400);
  });

  it("403 when another client changes or deletes someone's saved place", async () => {
    await http()
      .patch(`/api/saved-places/${saved.saved_place_id}`)
      .set(authHeader(otherClient.token))
      .send({ visited: true })
      .expect(403);
    await http()
      .delete(`/api/saved-places/${saved.saved_place_id}`)
      .set(authHeader(otherClient.token))
      .expect(403);
  });

  it('?status=to_visit lists it before it is visited', async () => {
    const res = await http()
      .get('/api/saved-places?status=to_visit')
      .set(authHeader(client.token))
      .expect(200);
    const page = res.body as PageJson<SavedPlaceJson>;
    expect(page.data.map((s) => s.saved_place_id)).toContain(
      saved.saved_place_id,
    );
  });

  it('PATCH {visited:true} sets visited_at', async () => {
    const res = await http()
      .patch(`/api/saved-places/${saved.saved_place_id}`)
      .set(authHeader(client.token))
      .send({ visited: true })
      .expect(200);
    const body = res.body as SavedPlaceJson;
    expect(body.visited_at).toEqual(expect.any(String));
  });

  it('?status=visited filters, and returns { data, meta }', async () => {
    const visited = await http()
      .get('/api/saved-places?status=visited')
      .set(authHeader(client.token))
      .expect(200);
    const page = visited.body as PageJson<SavedPlaceJson>;
    expect(page.meta).toEqual({ page: 1, limit: 10, total: 1, total_pages: 1 });
    expect(page.data[0].saved_place_id).toBe(saved.saved_place_id);

    const toVisit = await http()
      .get('/api/saved-places?status=to_visit')
      .set(authHeader(client.token))
      .expect(200);
    expect((toVisit.body as PageJson<SavedPlaceJson>).data).toEqual([]);

    await http()
      .get('/api/saved-places?status=reviewed')
      .set(authHeader(client.token))
      .expect(400);
  });

  it('shows review_id once the client has reviewed the place', async () => {
    // Step 8 (reviews API) is not merged yet: insert the review row directly.
    const review = await prisma.review.create({
      data: {
        user_id: client.user.user_id,
        establishment_id,
        rating: 4,
        review_title: 'B test review',
        review_text: 'B test review text for the saved places e2e spec.',
      },
      select: { review_id: true },
    });
    const res = await http()
      .get('/api/saved-places')
      .set(authHeader(client.token))
      .expect(200);
    expect((res.body as PageJson<SavedPlaceJson>).data[0].review_id).toBe(
      review.review_id,
    );
  });

  it('PATCH {visited:false} clears visited_at', async () => {
    const res = await http()
      .patch(`/api/saved-places/${saved.saved_place_id}`)
      .set(authHeader(client.token))
      .send({ visited: false })
      .expect(200);
    expect((res.body as SavedPlaceJson).visited_at).toBeNull();
  });

  it('DELETE → 204, then 404', async () => {
    await http()
      .delete(`/api/saved-places/${saved.saved_place_id}`)
      .set(authHeader(client.token))
      .expect(204);
    await http()
      .delete(`/api/saved-places/${saved.saved_place_id}`)
      .set(authHeader(client.token))
      .expect(404);
  });

  it('POST {visited:true} records a past visit', async () => {
    const res = await http()
      .post('/api/saved-places')
      .set(authHeader(client.token))
      .send({ establishment_id, visited: true })
      .expect(201);
    expect((res.body as SavedPlaceJson).visited_at).toEqual(expect.any(String));
  });
});
