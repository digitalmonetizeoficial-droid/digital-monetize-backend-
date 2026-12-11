import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import { ProductsService } from './products.service.js';
import { ProductsRepository } from './products.repository.js';
import {
  createProductSchema,
  listProductsQuerySchema,
  updateProductSchema,
} from './products.validation.js';
import type { ProductCategoriesRepository } from './productCategories.repository.js';
import { ValidationError } from '../../shared/errors/ValidationError.js';

const TENANT = '11111-1111-1111-1111-111';
const UUID_CAT = '123e4567-e89b-42d3-a456-426614174000';

function makeRepo(): ProductsRepository {
  return {
    findById: vi.fn().mockResolvedValue(null),
    findBySlug: vi.fn().mockResolvedValue(null),
    findManyByIds: vi.fn().mockResolvedValue([]),
    list: vi.fn().mockResolvedValue({ items: [], total: 0 }),
    insert: vi.fn().mockImplementation((v) => Promise.resolve({ id: 'new', ...v })),
    update: vi.fn().mockResolvedValue({ id: 'existing' }),
    delete: vi.fn().mockResolvedValue(undefined),
  } as unknown as ProductsRepository;
}

function makeCategoriesRepo(): ProductCategoriesRepository {
  return {
    findById: vi.fn().mockResolvedValue({ id: 'cat-1' }),
    findBySlug: vi.fn().mockResolvedValue(null),
  } as unknown as ProductCategoriesRepository;
}

function makeProductWriteBuilder(data: unknown) {
  const builder = {
    insert: vi.fn(),
    update: vi.fn(),
    eq: vi.fn(),
    select: vi.fn(),
    single: vi.fn().mockResolvedValue({ data, error: null }),
  };
  builder.insert.mockReturnValue(builder);
  builder.update.mockReturnValue(builder);
  builder.eq.mockReturnValue(builder);
  builder.select.mockReturnValue(builder);
  return builder;
}

let repo: ProductsRepository;
let categoriesRepo: ProductCategoriesRepository;
let service: ProductsService;

beforeEach(() => {
  repo = makeRepo();
  categoriesRepo = makeCategoriesRepo();
  service = new ProductsService(repo, categoriesRepo);
});

describe('ProductsService.list — filtro category (UUID ou slug)', () => {
  const opts = (category?: string) => ({
    pagination: { page: 1, limit: 20, offset: 0 },
    categoryId: category,
    includeDrafts: false,
  });

  it('category=UUID passa direto pro repo', async () => {
    await service.listPublic(TENANT, opts(UUID_CAT));
    expect(repo.list).toHaveBeenCalledWith(
      TENANT,
      expect.objectContaining({ categoryId: UUID_CAT }),
    );
    expect(categoriesRepo.findBySlug).not.toHaveBeenCalled();
  });

  it('category=slug resolve via findBySlug', async () => {
    vi.mocked(categoriesRepo.findBySlug).mockResolvedValue({ id: 'cat-9' } as never);
    await service.listPublic(TENANT, opts('marketing'));
    expect(categoriesRepo.findBySlug).toHaveBeenCalledWith('marketing', TENANT);
    expect(repo.list).toHaveBeenCalledWith(
      TENANT,
      expect.objectContaining({ categoryId: 'cat-9' }),
    );
  });

  it('category=slug inexistente retorna lista vazia (total 0, sem 404)', async () => {
    vi.mocked(categoriesRepo.findBySlug).mockResolvedValue(null as never);
    const result = await service.listPublic(TENANT, opts('nao-existe'));
    expect(result.items).toEqual([]);
    expect(result.meta.total).toBe(0);
    expect(repo.list).not.toHaveBeenCalled();
  });

  it('sem category não filtra por categoria', async () => {
    await service.listPublic(TENANT, opts());
    expect(repo.list).toHaveBeenCalledWith(
      TENANT,
      expect.objectContaining({ categoryId: undefined }),
    );
    expect(categoriesRepo.findBySlug).not.toHaveBeenCalled();
  });

  it('category_slug passa direto ao repository para filtrar via relação', async () => {
    await service.listPublic(TENANT, {
      ...opts(),
      categorySlug: 'ecommerce',
    });
    expect(repo.list).toHaveBeenCalledWith(
      TENANT,
      expect.objectContaining({ categorySlug: 'ecommerce' }),
    );
    expect(categoriesRepo.findBySlug).not.toHaveBeenCalled();
  });
});

describe('ProductsRepository.list', () => {
  it('filtra pelo slug via inner join e preserva status e paginação', async () => {
    const builder = {
      select: vi.fn(),
      eq: vi.fn(),
      order: vi.fn(),
      range: vi.fn(),
    };
    builder.select.mockReturnValue(builder);
    builder.eq.mockReturnValue(builder);
    builder.order.mockReturnValue(builder);
    builder.range.mockResolvedValue({ data: [], error: null, count: 0 });
    const db = {
      from: vi.fn().mockReturnValue(builder),
    } as unknown as SupabaseClient;
    const repository = new ProductsRepository(db);

    await repository.list(TENANT, {
      pagination: { page: 1, limit: 8, offset: 0 },
      categorySlug: 'ecommerce',
      includeDrafts: false,
    });

    expect(builder.select).toHaveBeenCalledWith(
      expect.stringContaining('product_categories!inner(slug)'),
      { count: 'exact' },
    );
    expect(builder.eq).toHaveBeenCalledWith('product_categories.slug', 'ecommerce');
    expect(builder.eq).toHaveBeenCalledWith('status', 'active');
    expect(builder.range).toHaveBeenCalledWith(0, 7);
    expect(builder.order).toHaveBeenCalledWith('created_at', { ascending: false });
  });
});

describe('ProductsRepository image persistence', () => {
  const image = { url: 'https://example.com/image.png', displayOrder: 0 };
  const row = {
    id: 'p1',
    tenant_id: TENANT,
    category_id: null,
    nome: 'Analytics',
    slug: 'analytics',
    descricao: null,
    kind: 'service',
    attributes: {},
    images: [image.url],
    price: 0,
    status: 'active',
    featured: false,
    meta_title: null,
    meta_description: null,
    og_image_url: null,
    created_at: '2026-01-01T00:00:00.000Z',
    updated_at: '2026-01-01T00:00:00.000Z',
  };

  it('insert persiste apenas as URLs em images e devolve objetos no produto', async () => {
    const builder = makeProductWriteBuilder(row);
    const db = { from: vi.fn().mockReturnValue(builder) } as unknown as SupabaseClient;
    const repository = new ProductsRepository(db);

    const inserted = await repository.insert({
      tenant_id: TENANT,
      nome: 'Analytics',
      slug: 'analytics',
      images: [image],
    });

    expect(builder.insert).toHaveBeenCalledWith(
      expect.objectContaining({ images: [image.url] }),
    );
    expect(inserted.images).toEqual([image]);
  });

  it('update substitui imagens por URLs e permite limpar enviando array vazio', async () => {
    const builder = makeProductWriteBuilder(row);
    const db = { from: vi.fn().mockReturnValue(builder) } as unknown as SupabaseClient;
    const repository = new ProductsRepository(db);

    await repository.update('p1', TENANT, { images: [image] });
    expect(builder.update).toHaveBeenCalledWith(
      expect.objectContaining({ images: [image.url] }),
    );

    builder.update.mockClear();
    await repository.update('p1', TENANT, { images: [] });
    expect(builder.update).toHaveBeenCalledWith(expect.objectContaining({ images: [] }));
  });
});

describe('ProductsService — schema novo (price/attributes)', () => {
  it('create gera slug, usa kind=service e repassa price/attributes', async () => {
    await service.create(TENANT, {
      nome: 'Consultoria de Marketing',
      price: 1500,
      category_id: UUID_CAT,
      attributes: { prazo: '30 dias', entregaveis: 3 },
      images: [{ url: 'https://x/img.png' }],
    });
    expect(repo.insert).toHaveBeenCalledWith(
      expect.objectContaining({
        slug: 'consultoria-de-marketing',
        price: 1500,
        kind: 'service',
        status: 'active',
        attributes: { prazo: '30 dias', entregaveis: 3 },
      }),
    );
  });

  it('create aceita `preco` legado e grava em `price`', async () => {
    await service.create(TENANT, { nome: 'Site Institucional', preco: 2999.9 });
    expect(repo.insert).toHaveBeenCalledWith(
      expect.objectContaining({ price: 2999.9 }),
    );
  });

  it('create normaliza imagens string para objetos no repositório', async () => {
    await service.create(TENANT, {
      nome: 'Produto com imagem',
      images: ['https://example.com/capa.png'],
    });
    expect(repo.insert).toHaveBeenCalledWith(
      expect.objectContaining({
        images: [{ url: 'https://example.com/capa.png', displayOrder: 0 }],
      }),
    );
  });

  it('create rejeita categoria de outro tenant', async () => {
    vi.mocked(categoriesRepo.findById).mockResolvedValue(null as never);
    await expect(
      service.create(TENANT, { nome: 'Produto', category_id: UUID_CAT }),
    ).rejects.toThrow(ValidationError);
    expect(repo.insert).not.toHaveBeenCalled();
  });

  it('update converte `preco` legado em `price` e remove a chave antiga', async () => {
    vi.mocked(repo.findById).mockResolvedValue({ id: 'p1', slug: 'p1' } as never);
    await service.update('p1', TENANT, { preco: 99.9 });
    expect(repo.update).toHaveBeenCalledWith(
      'p1',
      TENANT,
      expect.objectContaining({ price: 99.9 }),
    );
    const payload = vi.mocked(repo.update).mock.calls[0]?.[2];
    expect(payload).not.toHaveProperty('preco');
  });

  it('delete remove o produto existente', async () => {
    vi.mocked(repo.findById).mockResolvedValue({ id: 'p1' } as never);
    await expect(service.delete('p1', TENANT)).resolves.toBeUndefined();
    expect(repo.delete).toHaveBeenCalledWith('p1', TENANT);
  });
});

describe('products.validation', () => {
  it('create exige apenas nome', () => {
    expect(createProductSchema.validate({ nome: 'X' }).error).toBeUndefined();
    expect(createProductSchema.validate({}).error).toBeDefined();
  });

  it('create aceita imagens como strings ou objetos', () => {
    const { error } = createProductSchema.validate({
      nome: 'Pacote',
      images: [
        'https://example.com/capa.png',
        { url: 'https://example.com/detalhe.png', alt: 'Detalhe', displayOrder: 1 },
      ],
    });
    expect(error).toBeUndefined();
  });

  it('update aceita o campo images', () => {
    const { error } = updateProductSchema.validate({
      images: ['https://example.com/nova.png'],
    });
    expect(error).toBeUndefined();
  });

  it('create aceita price, preco, attributes e featured', () => {
    const { error } = createProductSchema.validate({
      nome: 'Pacote',
      price: 199.9,
      attributes: { destino: 'Porto de Galinhas', noites: 4 },
      featured: true,
    });
    expect(error).toBeUndefined();
  });

  it('create rejeita preço inválido', () => {
    expect(createProductSchema.validate({ nome: 'X', price: -1 }).error).toBeDefined();
    expect(createProductSchema.validate({ nome: 'X', price: 'abc' }).error).toBeDefined();
  });

  it('update rejeita payload vazio', () => {
    expect(updateProductSchema.validate({}).error).toBeDefined();
  });

  it('list aceita sort por preço e filtros novos', () => {
    const { error, value } = listProductsQuerySchema.validate({
      sort: 'price_asc',
      featured: 'true',
      min_price: '10',
      max_price: '500',
    });
    expect(error).toBeUndefined();
    expect(value).toEqual(
      expect.objectContaining({ sort: 'price_asc', featured: true, min_price: 10, max_price: 500 }),
    );
  });

  it('list aceita category_slug', () => {
    const { error, value } = listProductsQuerySchema.validate({
      category_slug: 'ecommerce',
      page: '1',
      limit: '8',
    });
    expect(error).toBeUndefined();
    expect(value).toEqual(
      expect.objectContaining({
        category_slug: 'ecommerce',
        page: 1,
        limit: 8,
      }),
    );
  });

  it('list rejeita sort inválido', () => {
    expect(listProductsQuerySchema.validate({ sort: 'banana' }).error).toBeDefined();
  });
});

describe('ProductsService — campos de SEO', () => {
  const SEO = {
    meta_title: 'Título SEO',
    meta_description: 'Descrição SEO',
    og_image_url: 'https://cdn.exemplo.com/og.png',
  };

  it('create repassa os campos de SEO ao repositório e devolve no DTO', async () => {
    const dto = await service.create(TENANT, { nome: 'Produto SEO', ...SEO });
    expect(repo.insert).toHaveBeenCalledWith(expect.objectContaining(SEO));
    expect(dto).toEqual(expect.objectContaining(SEO));
  });

  it('create sem SEO grava null', async () => {
    await service.create(TENANT, { nome: 'Sem SEO' });
    expect(repo.insert).toHaveBeenCalledWith(
      expect.objectContaining({ meta_title: null, meta_description: null, og_image_url: null }),
    );
  });

  it('update envia apenas os campos de SEO presentes', async () => {
    vi.mocked(repo.findById).mockResolvedValue({ id: 'p1', slug: 'x' } as never);
    vi.mocked(repo.update).mockResolvedValue({
      id: 'p1',
      meta_title: 'Novo título',
      meta_description: null,
    } as never);
    const dto = await service.update('p1', TENANT, { meta_title: 'Novo título', meta_description: null });
    expect(repo.update).toHaveBeenCalledWith(
      'p1',
      TENANT,
      expect.objectContaining({ meta_title: 'Novo título', meta_description: null }),
    );
    expect(dto.meta_title).toBe('Novo título');
  });

  it('validação: og_image_url precisa ser URL; create aceita campos opcionais', () => {
    expect(createProductSchema.validate({ nome: 'X', og_image_url: 'nao-e-url' }).error).toBeDefined();
    const { value, error } = createProductSchema.validate({
      nome: 'X',
      meta_title: '',
      og_image_url: SEO.og_image_url,
    });
    expect(error).toBeUndefined();
    expect(value.og_image_url).toBe(SEO.og_image_url);
  });

  it("create: '' vira null e espaços são removidos", async () => {
    await service.create(TENANT, {
      nome: 'Produto',
      meta_title: '  ',
      meta_description: '  desc  ',
      og_image_url: '',
    });
    expect(repo.insert).toHaveBeenCalledWith(
      expect.objectContaining({ meta_title: null, meta_description: 'desc', og_image_url: null }),
    );
  });

  it('update: meta_title="" limpa o campo', async () => {
    vi.mocked(repo.findById).mockResolvedValue({ id: 'p1', slug: 'x' } as never);
    await service.update('p1', TENANT, { meta_title: '' });
    expect(repo.update).toHaveBeenCalledWith(
      'p1',
      TENANT,
      expect.objectContaining({ meta_title: null }),
    );
  });

  it('validação: update aceita só campos de SEO', () => {
    expect(updateProductSchema.validate({ meta_description: 'D' }).error).toBeUndefined();
  });
});
