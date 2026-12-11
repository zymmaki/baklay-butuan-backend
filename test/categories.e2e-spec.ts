import type { INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import request from 'supertest';
import type { App } from 'supertest/types';
import { parseAdminEmails } from '../src/modules/auth/admin-emails';
import type { CategoryResponse } from '../src/modules/categories/categories.mapper';
import { PrismaService } from '../src/modules/prisma/prisma.service';
import { authHeader, loginUser, registerUser } from './utils/auth';
import { createTestApp } from './utils/test-app';

// Step 6 "done when" (SKILL.md section 14). Needs `npm run db:seed` first
// (four categories + the admin account). Uses 3 /auth/* requests.
describe('Categories (e2e)', () => {
  let app: INestApplication<App>;
  let adminToken: string;
  let clientToken: string;
  const createdEmails: string[] = [];
  const createdCategoryIds: number[] = [];
  // Unique, developer-tagged name (section 19.8).
  const name = `A test category ${Date.now()}`;

  beforeAll(async () => {
    app = await createTestApp();
    const config = app.get(ConfigService);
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
    const client = await registerUser(app, { dev: 'a', role: 'client' });
    createdEmails.push(client.email);
    clientToken = client.token;
  });

  afterAll(async () => {
    const prisma = app.get(PrismaService);
    await prisma.category.deleteMany({
      where: { category_id: { in: createdCategoryIds } },
    });
    await prisma.user.deleteMany({ where: { email: { in: createdEmails } } });
    await app.close();
  });

  const http = () => request(app.getHttpServer());

  it('GET /api/categories is public and lists the seeded four with establishment_count', async () => {
    const res = await http().get('/api/categories').expect(200);
    const list = res.body as CategoryResponse[];
    const names = list.map((c) => c.category_name);
    for (const n of ['Tourist Spots', 'Hotels', 'Cafes', 'Restaurants']) {
      expect(names).toContain(n);
    }
    for (const c of list) {
      expect(Object.keys(c).sort()).toStrictEqual([
        'category_id',
        'category_name',
        'description',
        'establishment_count',
      ]);
      expect(typeof c.category_id).toBe('number');
      expect(typeof c.establishment_count).toBe('number');
    }
    // ordered by name (checked on the seeded four, whose order holds in any collation)
    const seeded = names.filter((n) =>
      ['Cafes', 'Hotels', 'Restaurants', 'Tourist Spots'].includes(n),
    );
    expect(seeded).toStrictEqual([
      'Cafes',
      'Hotels',
      'Restaurants',
      'Tourist Spots',
    ]);
  });

  it('POST without a token → 401, as a client → 403', async () => {
    await http()
      .post('/api/categories')
      .send({ category_name: name })
      .expect(401);
    await http()
      .post('/api/categories')
      .set(authHeader(clientToken))
      .send({ category_name: name })
      .expect(403);
  });

  it('admin creates, reads, updates, and a duplicate name (any case) → 409', async () => {
    const created = await http()
      .post('/api/categories')
      .set(authHeader(adminToken))
      .send({ category_name: `  ${name}  `, description: 'Temporary' })
      .expect(201);
    const cat = created.body as CategoryResponse;
    createdCategoryIds.push(cat.category_id);
    expect(cat).toMatchObject({
      category_name: name,
      description: 'Temporary',
      establishment_count: 0,
    });

    const dup = await http()
      .post('/api/categories')
      .set(authHeader(adminToken))
      .send({ category_name: name.toUpperCase() })
      .expect(409);
    expect(dup.body).toMatchObject({ status_code: 409 });

    await http()
      .patch('/api/categories/' + cat.category_id)
      .set(authHeader(adminToken))
      .send({ category_name: 'cafes' })
      .expect(409);

    const updated = await http()
      .patch('/api/categories/' + cat.category_id)
      .set(authHeader(adminToken))
      .send({ description: null })
      .expect(200);
    expect((updated.body as CategoryResponse).description).toBeNull();

    await http()
      .get('/api/categories/' + cat.category_id)
      .expect(200);
  });

  it('id params and bodies are validated', async () => {
    await http().get('/api/categories/abc').expect(400);
    await http().get('/api/categories/999999999').expect(404);
    await http()
      .post('/api/categories')
      .set(authHeader(adminToken))
      .send({ category_name: '' })
      .expect(400);
  });

  it('admin deletes an unused category → 204, then 404', async () => {
    const id = createdCategoryIds[0];
    await http()
      .delete('/api/categories/' + id)
      .set(authHeader(clientToken))
      .expect(403);
    await http()
      .delete('/api/categories/' + id)
      .set(authHeader(adminToken))
      .expect(204);
    await http()
      .delete('/api/categories/' + id)
      .set(authHeader(adminToken))
      .expect(404);
  });
});
