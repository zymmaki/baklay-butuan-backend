import {
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { AuthUser } from '../../common/decorators/current-user.decorator';
import { AssetUrlService } from '../../common/storage/asset-url.service';
import type { PrismaService } from '../prisma/prisma.service';
import { SavedPlacesService } from './saved-places.service';

// The unit Jest config cannot load the generated Prisma client (its .js
// imports need the e2e config's moduleNameMapper), so stand in for
// PrismaService (a fake is passed in below) and isPrismaError (a plain code
// check on a fake error).
jest.mock('../prisma/prisma.service', () => ({ PrismaService: class {} }));
jest.mock('../../common/utils/prisma-errors', () => ({
  isPrismaError: (e: unknown, code: string) =>
    (e as { code?: string } | null)?.code === code,
}));

const client: AuthUser = {
  user_id: 7,
  email: 'b.client@example.com',
  role: 'client',
  is_admin: false,
};

const establishment = {
  establishment_id: 12,
  establishment_name: 'B test Cafe',
  address: 'Sample address',
  cover_photo: null,
  category: { category_id: 3, category_name: 'Cafes' },
};

const row = (over: Partial<{ visited_at: Date | null }> = {}) => ({
  saved_place_id: 9,
  user_id: 7,
  establishment_id: 12,
  saved_at: new Date('2026-11-01T02:00:00.000Z'),
  visited_at: null,
  establishment,
  ...over,
});

const knownError = (code: string) =>
  Object.assign(new Error('prisma'), { code });

function setup() {
  const prisma = {
    establishment: { findUnique: jest.fn() },
    savedPlace: {
      findUnique: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
      delete: jest.fn(),
    },
    review: { findMany: jest.fn().mockResolvedValue([]) },
  };
  const assets = new AssetUrlService(
    new ConfigService({ PUBLIC_BASE_URL: 'http://localhost:3001' }),
  );
  const service = new SavedPlacesService(
    prisma as unknown as PrismaService,
    assets,
  );
  return { prisma, service };
}

describe('SavedPlacesService', () => {
  describe('create', () => {
    it('404 when the establishment does not exist', async () => {
      const { prisma, service } = setup();
      prisma.establishment.findUnique.mockResolvedValue(null);
      await expect(
        service.create(client, { establishment_id: 999 }),
      ).rejects.toThrow(NotFoundException);
      expect(prisma.savedPlace.create).not.toHaveBeenCalled();
    });

    it('409 Place already saved on a duplicate (P2002)', async () => {
      const { prisma, service } = setup();
      prisma.establishment.findUnique.mockResolvedValue({
        establishment_id: 12,
      });
      prisma.savedPlace.create.mockRejectedValue(knownError('P2002'));
      await expect(
        service.create(client, { establishment_id: 12 }),
      ).rejects.toThrow(new ConflictException('Place already saved'));
    });

    it('saves for the token user; visited: true sets visited_at', async () => {
      const { prisma, service } = setup();
      prisma.establishment.findUnique.mockResolvedValue({
        establishment_id: 12,
      });
      prisma.savedPlace.create.mockResolvedValue(
        row({ visited_at: new Date() }),
      );
      const result = await service.create(client, {
        establishment_id: 12,
        visited: true,
      });
      const data = (
        prisma.savedPlace.create.mock.calls[0] as [
          { data: { user_id: number; visited_at: Date | null } },
        ]
      )[0].data;
      expect(data.user_id).toBe(7);
      expect(data.visited_at).toBeInstanceOf(Date);
      expect(result.review_id).toBeNull();
      expect(result.establishment).toEqual(establishment);
    });
  });

  describe('update', () => {
    it("403 on someone else's saved place", async () => {
      const { prisma, service } = setup();
      prisma.savedPlace.findUnique.mockResolvedValue({
        user_id: 99,
        visited_at: null,
      });
      await expect(
        service.update(9, client, { visited: true }),
      ).rejects.toThrow(ForbiddenException);
    });

    it('404 when the saved place does not exist', async () => {
      const { prisma, service } = setup();
      prisma.savedPlace.findUnique.mockResolvedValue(null);
      await expect(
        service.update(9, client, { visited: true }),
      ).rejects.toThrow(NotFoundException);
    });

    it('visited: true keeps an existing visit date; false clears it', async () => {
      const { prisma, service } = setup();
      const earlier = new Date('2026-11-18T09:30:00.000Z');
      prisma.savedPlace.findUnique.mockResolvedValue({
        user_id: 7,
        visited_at: earlier,
      });
      prisma.savedPlace.update.mockResolvedValue(row({ visited_at: earlier }));

      await service.update(9, client, { visited: true });
      await service.update(9, client, { visited: false });
      const calls = prisma.savedPlace.update.mock.calls as [
        { data: { visited_at: Date | null } },
      ][];
      expect(calls[0][0].data.visited_at).toBe(earlier);
      expect(calls[1][0].data.visited_at).toBeNull();
    });

    it("derives review_id from the client's review of the place", async () => {
      const { prisma, service } = setup();
      prisma.savedPlace.findUnique.mockResolvedValue({
        user_id: 7,
        visited_at: null,
      });
      prisma.savedPlace.update.mockResolvedValue(
        row({ visited_at: new Date() }),
      );
      prisma.review.findMany.mockResolvedValue([
        { review_id: 31, establishment_id: 12 },
      ]);
      const result = await service.update(9, client, { visited: true });
      expect(result.review_id).toBe(31);
    });
  });

  describe('remove', () => {
    it("403 on someone else's saved place", async () => {
      const { prisma, service } = setup();
      prisma.savedPlace.findUnique.mockResolvedValue({
        user_id: 99,
        visited_at: null,
      });
      await expect(service.remove(9, client)).rejects.toThrow(
        ForbiddenException,
      );
      expect(prisma.savedPlace.delete).not.toHaveBeenCalled();
    });
  });
});
