import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ProductCategoriesService } from './productCategories.service.js';
import { ProductCategoriesRepository } from './productCategories.repository.js';
import type { SupabaseClient } from '@supabase/supabase-js';
import { ConflictError, NotFoundError } from '../../shared/errors/index.js';
import { createProductCategorySchema } from './productCategories.validation.js';

const TENANT = '11111-1111-1111-1111-111';

function makeRepo(): ProductCategoriesRepository {
  return {
    findById: vi.fn().mockResolvedValue(null),
    findBySlug: vi.fn().mockResolvedValue(null),
    listActive: vi.fn().mockResolvedValue([]),
    insert: vi.fn().mockImplementation((v) => Promise.resolve({ id: 'new', ...v })),
    update: vi.fn().mockImplementation((id, _t, v) => Promise.resolve({ id, ...v })),
    delete: vi.fn().mockResolvedValue(undefined),
    countProductsByCategory: vi.fn().mockResolvedValue(0),
    countActiveProducts: vi.fn().mockResolvedValue(0),
    countActiveProductsGrouped: vi.fn().mockResolvedValue(new Map()),
  } as unknown as ProductCategoriesRepository;
}

let repo: ProductCategoriesRepository;
let service: ProductCategoriesService;

beforeEach(() => {
  repo = makeRepo();
  service = new ProductCategoriesService(repo);
});

describe('ProductCategoriesService.create', () => {
  it('gera slug a partir do nome', async () => {
    await service.create(TENANT, { nome: 'Sites e Landing Pages' });
    expect(repo.insert).toHaveBeenCalledWith(
      expect.objectContaining({ slug: 'sites-e-landing-pages', tenant_id: TENANT }),
    );
  });

  it('persiste descricao e banner_image_url na criação', async () => {
    await service.create(TENANT, {
      nome: 'Sites',
      descricao: 'Sites profissionais',
      banner_image_url: 'https://storage.example.com/sites.png',
    });
    expect(repo.insert).toHaveBeenCalledWith(
      expect.objectContaining({
        descricao: 'Sites profissionais',
        banner_image_url: 'https://storage.example.com/sites.png',
      }),
    );
  });

  it('rejeita slug duplicado no tenant', async () => {
    vi.mocked(repo.findBySlug).mockResolvedValue({ id: 'x', slug: 'sites' } as never);
    await expect(service.create(TENANT, { nome: 'Sites', slug: 'sites' }))
      .rejects.toThrow(ConflictError);
  });
});

describe('ProductCategoriesService.update', () => {
  it('404 quando não existe no tenant', async () => {
    await expect(service.update('nope', TENANT, { nome: 'X' }))
      .rejects.toThrow(NotFoundError);
  });

  it('repassa descricao e banner_image_url para persistência', async () => {
    vi.mocked(repo.findById).mockResolvedValue({ id: 'cat-1', nome: 'Sites' } as never);
    await service.update('cat-1', TENANT, {
      descricao: 'Sites institucionais',
      banner_image_url: 'https://storage.example.com/banner.png',
    });
    expect(repo.update).toHaveBeenCalledWith(
      'cat-1',
      TENANT,
      expect.objectContaining({
        descricao: 'Sites institucionais',
        banner_image_url: 'https://storage.example.com/banner.png',
      }),
    );
  });
});

describe('ProductCategoriesService.listWithProductCount', () => {
  it('retorna categorias com product_count (0 quando sem produtos)', async () => {
    vi.mocked(repo.listActive).mockResolvedValue([
      { id: 'cat-1', nome: 'A' },
      { id: 'cat-2', nome: 'B' },
    ] as never);
    vi.mocked(repo.countActiveProductsGrouped).mockResolvedValue(new Map([['cat-2', 4]]));
    const result = await service.listWithProductCount(TENANT);
    expect(result).toEqual([
      expect.objectContaining({ id: 'cat-1', product_count: 0 }),
      expect.objectContaining({ id: 'cat-2', product_count: 4 }),
    ]);
  });
});

describe('ProductCategoriesRepository.listActive', () => {
  it('inclui descricao e banner_image_url nos resultados', async () => {
    const categoryRow = {
      id: 'cat-1',
      tenant_id: TENANT,
      nome: 'Sites',
      slug: 'sites',
      descricao: 'Criação de sites',
      banner_image_url: 'https://example.com/sites.png',
      created_at: '2026-01-01T00:00:00.000Z',
      updated_at: '2026-01-01T00:00:00.000Z',
    };
    const query = {
      select: vi.fn(),
      eq: vi.fn(),
      order: vi.fn(),
    };
    query.select.mockReturnValue(query);
    query.eq.mockReturnValue(query);
    query.order.mockResolvedValue({ data: [categoryRow], error: null });
    const db = {
      from: vi.fn().mockReturnValue(query),
    } as unknown as SupabaseClient;
    const repository = new ProductCategoriesRepository(db);

    const categories = await repository.listActive(TENANT);

    expect(query.select).toHaveBeenCalledWith(
      expect.stringContaining('descricao, banner_image_url'),
    );
    expect(categories[0]).toEqual(
      expect.objectContaining({
        descricao: categoryRow.descricao,
        banner_image_url: categoryRow.banner_image_url,
      }),
    );
  });
});

describe('product category validation', () => {
  it('create exige apenas nome', () => {
    expect(createProductCategorySchema.validate({ nome: 'Sites' }).error).toBeUndefined();
    expect(createProductCategorySchema.validate({}).error).toBeDefined();
  });

  it('aceita descricao e URL do banner na criação', () => {
    expect(
      createProductCategorySchema.validate({
        nome: 'Sites',
        descricao: 'Sites institucionais',
        banner_image_url: 'https://storage.example.com/banner.png',
      }).error,
    ).toBeUndefined();
  });
});

describe('ProductCategoriesService.delete', () => {
  it('bloqueia delete com produtos associados sem force', async () => {
    vi.mocked(repo.findById).mockResolvedValue({ id: 'cat-1' } as never);
    vi.mocked(repo.countProductsByCategory).mockResolvedValue(2);
    await expect(service.delete('cat-1', TENANT, false)).rejects.toThrow(ConflictError);
  });

  it('permite delete com force=true', async () => {
    vi.mocked(repo.findById).mockResolvedValue({ id: 'cat-1' } as never);
    vi.mocked(repo.countProductsByCategory).mockResolvedValue(2);
    await expect(service.delete('cat-1', TENANT, true)).resolves.toBeUndefined();
  });
});
