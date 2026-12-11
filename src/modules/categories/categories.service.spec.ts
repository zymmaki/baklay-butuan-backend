import { ConflictException, NotFoundException } from '@nestjs/common';
import type { PrismaService } from '../prisma/prisma.service';
import {
  CATEGORY_IN_USE,
  CATEGORY_NAME_TAKEN,
  CategoriesService,
} from './categories.service';

// The generated Prisma client doesn't load under the unit-test jest config, so
// stand in for isPrismaError with an equivalent check on `code`.
jest.mock('../../common/utils/prisma-errors', () => ({
  isPrismaError: (e: unknown, code: string) =>
    (e as { code?: string } | null)?.code === code,
}));
jest.mock('../prisma/prisma.service', () => ({ PrismaService: class {} }));

const row = {
  category_id: 3,
  category_name: 'Cafes',
  description: 'Coffee shops and light meals',
  _count: { establishments: 4 },
};

function setup() {
  const category = {
    findMany: jest.fn(),
    findUnique: jest.fn(),
    findFirst: jest.fn(),
    create: jest.fn(),
    update: jest.fn(),
    delete: jest.fn(),
  };
  const service = new CategoriesService({
    category,
  } as unknown as PrismaService);
  return { service, category };
}

const prismaError = (code: string) => Object.assign(new Error('x'), { code });

describe('CategoriesService', () => {
  it('maps rows to the Category shape with establishment_count', async () => {
    const { service, category } = setup();
    category.findMany.mockResolvedValue([row]);
    await expect(service.findAll()).resolves.toStrictEqual([
      {
        category_id: 3,
        category_name: 'Cafes',
        description: 'Coffee shops and light meals',
        establishment_count: 4,
      },
    ]);
  });

  it('findOne → 404 when missing', async () => {
    const { service, category } = setup();
    category.findUnique.mockResolvedValue(null);
    await expect(service.findOne(99)).rejects.toBeInstanceOf(NotFoundException);
  });

  it('create → 409 on a case-insensitive duplicate name', async () => {
    const { service, category } = setup();
    category.findFirst.mockResolvedValue({ category_id: 3 });
    await expect(service.create({ category_name: 'cafes' })).rejects.toThrow(
      new ConflictException(CATEGORY_NAME_TAKEN),
    );
    expect(category.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          category_name: { equals: 'cafes', mode: 'insensitive' },
        },
      }),
    );
    expect(category.create).not.toHaveBeenCalled();
  });

  it('update ignores its own row when checking the name', async () => {
    const { service, category } = setup();
    category.findUnique.mockResolvedValue({ category_id: 3 });
    category.findFirst.mockResolvedValue(null);
    category.update.mockResolvedValue({ ...row, category_name: 'CAFES' });
    await service.update(3, { category_name: 'CAFES' });
    expect(category.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          category_name: { equals: 'CAFES', mode: 'insensitive' },
          category_id: { not: 3 },
        },
      }),
    );
  });

  it('remove → 409 while establishments use the category', async () => {
    const { service, category } = setup();
    category.findUnique.mockResolvedValue({ _count: { establishments: 2 } });
    await expect(service.remove(3)).rejects.toThrow(
      new ConflictException(CATEGORY_IN_USE),
    );
    expect(category.delete).not.toHaveBeenCalled();
  });

  it('remove → 409 when a listing appears before the delete (P2003)', async () => {
    const { service, category } = setup();
    category.findUnique.mockResolvedValue({ _count: { establishments: 0 } });
    category.delete.mockRejectedValue(prismaError('P2003'));
    await expect(service.remove(3)).rejects.toBeInstanceOf(ConflictException);
  });

  it('remove → 404 when missing, and deletes an unused category', async () => {
    const { service, category } = setup();
    category.findUnique.mockResolvedValueOnce(null);
    await expect(service.remove(99)).rejects.toBeInstanceOf(NotFoundException);
    category.findUnique.mockResolvedValueOnce({
      _count: { establishments: 0 },
    });
    category.delete.mockResolvedValue({});
    await expect(service.remove(3)).resolves.toBeUndefined();
    expect(category.delete).toHaveBeenCalledWith({ where: { category_id: 3 } });
  });
});
