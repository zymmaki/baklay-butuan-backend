import {
  BadRequestException,
  ConflictException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as bcrypt from 'bcrypt';
import type { AuthUser } from '../../common/decorators/current-user.decorator';
import { AssetUrlService } from '../../common/storage/asset-url.service';
import type { PrismaService } from '../prisma/prisma.service';
import {
  FILE_REQUIRED_MESSAGE,
  OWNS_LISTINGS_MESSAGE,
  UsersService,
  WRONG_PASSWORD_MESSAGE,
} from './users.service';

// The unit Jest config cannot load the generated Prisma client, so stand in
// for PrismaService and isPrismaError (see saved-places.service.spec.ts).
jest.mock('../prisma/prisma.service', () => ({ PrismaService: class {} }));
jest.mock('../../common/utils/prisma-errors', () => ({
  isPrismaError: (e: unknown, code: string) =>
    (e as { code?: string } | null)?.code === code,
}));

const actor: AuthUser = {
  user_id: 7,
  email: 'b.client@example.com',
  role: 'client',
  is_admin: false,
};

const userRow = {
  user_id: 7,
  full_name: 'B Client',
  email: 'b.client@example.com',
  role: 'client' as const,
  profile_photo: '/uploads/profiles/new.png',
  created_at: new Date('2026-11-02T03:15:00.000Z'),
};

const file = {
  buffer: Buffer.from('x'),
  mimetype: 'image/png',
} as Express.Multer.File;
const knownError = (code: string) =>
  Object.assign(new Error('prisma'), { code });

function setup() {
  const tx = {
    user: { findUnique: jest.fn(), delete: jest.fn() },
    reviewPhoto: { findMany: jest.fn().mockResolvedValue([]) },
  };
  const prisma = {
    user: { findUnique: jest.fn(), update: jest.fn() },
    $transaction: jest.fn((fn: (t: typeof tx) => unknown) => fn(tx)),
  };
  const storage = {
    save: jest.fn(),
    remove: jest.fn().mockResolvedValue(undefined),
  };
  const assets = new AssetUrlService(
    new ConfigService({ PUBLIC_BASE_URL: 'http://localhost:3001' }),
  );
  const service = new UsersService(
    prisma as unknown as PrismaService,
    storage,
    assets,
  );
  return { prisma, tx, storage, service };
}

describe('UsersService', () => {
  describe('changePassword', () => {
    it('400 (not 401) on a wrong current password, and does not update', async () => {
      const { prisma, service } = setup();
      prisma.user.findUnique.mockResolvedValue({
        password_hash: await bcrypt.hash('right-password', 4),
      });
      const err = await service
        .changePassword(actor, {
          current_password: 'wrong',
          new_password: 'new-password-1',
        })
        .catch((e: unknown) => e);
      expect(err).toBeInstanceOf(BadRequestException);
      expect((err as BadRequestException).message).toBe(WRONG_PASSWORD_MESSAGE);
      expect(prisma.user.update).not.toHaveBeenCalled();
    });

    it('stores a new bcrypt hash when the current password matches', async () => {
      const { prisma, service } = setup();
      prisma.user.findUnique.mockResolvedValue({
        password_hash: await bcrypt.hash('right-password', 4),
      });
      prisma.user.update.mockResolvedValue({ user_id: 7 });
      await service.changePassword(actor, {
        current_password: 'right-password',
        new_password: 'new-password-1',
      });
      const calls = prisma.user.update.mock.calls as [
        { data: { password_hash: string } },
      ][];
      const { data } = calls[0][0];
      expect(await bcrypt.compare('new-password-1', data.password_hash)).toBe(
        true,
      );
    });
  });

  describe('updateProfilePhoto', () => {
    it('400 when no file is sent', async () => {
      const { service } = setup();
      await expect(
        service.updateProfilePhoto(actor, undefined),
      ).rejects.toThrow(FILE_REQUIRED_MESSAGE);
    });

    it('returns an absolute URL and removes the replaced file', async () => {
      const { prisma, storage, service } = setup();
      prisma.user.findUnique.mockResolvedValue({
        profile_photo: '/uploads/profiles/old.png',
      });
      storage.save.mockResolvedValue('/uploads/profiles/new.png');
      prisma.user.update.mockResolvedValue(userRow);
      const res = await service.updateProfilePhoto(actor, file);
      expect(res.profile_photo).toBe(
        'http://localhost:3001/uploads/profiles/new.png',
      );
      expect(storage.remove).toHaveBeenCalledWith('/uploads/profiles/old.png');
      expect(res).not.toHaveProperty('password_hash');
    });

    it('removes the newly stored file when the update fails', async () => {
      const { prisma, storage, service } = setup();
      prisma.user.findUnique.mockResolvedValue({ profile_photo: null });
      storage.save.mockResolvedValue('/uploads/profiles/new.png');
      prisma.user.update.mockRejectedValue(knownError('P2025'));
      await expect(service.updateProfilePhoto(actor, file)).rejects.toThrow(
        UnauthorizedException,
      );
      expect(storage.remove).toHaveBeenCalledWith('/uploads/profiles/new.png');
    });
  });

  describe('remove', () => {
    it('409 while the account still owns listings, and deletes nothing', async () => {
      const { tx, storage, service } = setup();
      tx.user.findUnique.mockResolvedValue({
        profile_photo: null,
        _count: { establishments: 2 },
      });
      await expect(service.remove(actor)).rejects.toThrow(
        OWNS_LISTINGS_MESSAGE,
      );
      expect(tx.user.delete).not.toHaveBeenCalled();
      expect(storage.remove).not.toHaveBeenCalled();
    });

    it('409 when the RESTRICT FK fires (listing created concurrently)', async () => {
      const { tx, service } = setup();
      tx.user.findUnique.mockResolvedValue({
        profile_photo: null,
        _count: { establishments: 0 },
      });
      tx.user.delete.mockRejectedValue(knownError('P2003'));
      await expect(service.remove(actor)).rejects.toThrow(ConflictException);
    });

    it('deletes the row, then removes the profile and review photos', async () => {
      const { tx, storage, service } = setup();
      tx.user.findUnique.mockResolvedValue({
        profile_photo: '/uploads/profiles/me.png',
        _count: { establishments: 0 },
      });
      tx.reviewPhoto.findMany.mockResolvedValue([
        { photo_url: '/uploads/reviews/a.png' },
        { photo_url: '/uploads/reviews/b.png' },
      ]);
      await service.remove(actor);
      expect(tx.user.delete).toHaveBeenCalledWith(
        expect.objectContaining({ where: { user_id: 7 } }),
      );
      expect(storage.remove).toHaveBeenCalledTimes(3);
      expect(storage.remove).toHaveBeenNthCalledWith(
        1,
        '/uploads/profiles/me.png',
      );
      expect(storage.remove).toHaveBeenNthCalledWith(
        2,
        '/uploads/reviews/a.png',
      );
      expect(storage.remove).toHaveBeenNthCalledWith(
        3,
        '/uploads/reviews/b.png',
      );
    });
  });
});
