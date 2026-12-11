import { beforeEach, describe, expect, it, vi } from 'vitest';
import { BlogPostsService } from './posts.service.js';
import type { BlogPostsRepository } from './posts.repository.js';
import type { BlogCategoriesRepository } from './categories.repository.js';
import type { ProductsRepository } from '../products/products.repository.js';
import { ConflictError, NotFoundError, ValidationError } from '../../shared/errors/index.js';
import { StorageService } from '../../shared/storage/StorageService.js';
import { SupabaseStorageRepository } from '../../shared/storage/SupabaseStorageRepository.js';
import { env } from '../../config/env.js';

const TENANT = '11111-1111-1111-1111-111';

function makePostsRepo(): BlogPostsRepository {
  return {
    findById: vi.fn().mockResolvedValue(null),
    findBySlug: vi.fn().mockResolvedValue(null),
    list: vi.fn().mockResolvedValue({ items: [], total: 0 }),
    insert: vi.fn().mockImplementation((v) => Promise.resolve({ id: 'new', ...v })),
    update: vi.fn().mockImplementation((id, _t, v) => Promise.resolve({ id, ...v })),
    delete: vi.fn().mockResolvedValue(undefined),
    countByCoverUrl: vi.fn().mockResolvedValue(0),
    syncProducts: vi.fn().mockResolvedValue(undefined),
    deleteAllProducts: vi.fn().mockResolvedValue(undefined),
    findRelatedProducts: vi.fn().mockResolvedValue([]),
  } as unknown as BlogPostsRepository;
}

const categoriesRepo = {
  findById: vi.fn().mockResolvedValue({ id: 'cat-1' }),
  findBySlug: vi.fn().mockResolvedValue(null),
} as unknown as BlogCategoriesRepository;

// Storage mocks (capa)
const BUCKET = env.blogStorageBucket;
const makeStorageRepo = () => {
  const repo = Object.create(SupabaseStorageRepository.prototype) as SupabaseStorageRepository;
  repo.extractPathFromPublicUrl = vi.fn((url: string, bucket: string) => {
    const marker = `/object/public/${bucket}/`;
    const idx = url.indexOf(marker);
    return idx === -1 ? null : url.slice(idx + marker.length);
  }) as SupabaseStorageRepository['extractPathFromPublicUrl'];
  return repo;
};
const storage = { deleteImage: vi.fn().mockResolvedValue(undefined) } as unknown as StorageService;

const productsRepo = {
  findManyByIds: vi.fn().mockImplementation((ids: string[]) =>
    Promise.resolve(ids.map((id) => ({ id }))),
  ),
} as unknown as ProductsRepository;

function makeService(repo: BlogPostsRepository): BlogPostsService {
  return new BlogPostsService(repo, categoriesRepo, storage, makeStorageRepo(), productsRepo);
}

let repo: BlogPostsRepository;
let service: BlogPostsService;

beforeEach(() => {
  repo = makePostsRepo();
  service = makeService(repo);
  (storage.deleteImage as ReturnType<typeof vi.fn>).mockClear();
});

describe('BlogPostsService.create', () => {
  it('gera slug, sanitiza content e seta published_at', async () => {
    await service.create(TENANT, {
      title: 'Meu Post!! Novo',
      content: '<p>texto</p><script>alert(1)</script>',
      status: 'published',
    });
    expect(repo.insert).toHaveBeenCalledWith(
      expect.objectContaining({
        slug: 'meu-post-novo',
        content: '<p>texto</p>',
        published_at: expect.any(String),
      }),
    );
  });

  it('published_at null para draft', async () => {
    await service.create(TENANT, { title: 'Rascunho', content: 'x' });
    expect(repo.insert).toHaveBeenCalledWith(
      expect.objectContaining({ published_at: null }),
    );
  });

  it('rejeita slug duplicado no tenant', async () => {
    vi.mocked(repo.findBySlug).mockResolvedValue({ id: 'x', slug: 'a' } as never);
    await expect(
      service.create(TENANT, { title: 'A', content: 'x', slug: 'a' }),
    ).rejects.toThrow(ConflictError);
  });

  it('rejeita categoria de outro tenant', async () => {
    vi.mocked(categoriesRepo.findById).mockResolvedValue(null as never);
    await expect(
      service.create(TENANT, { title: 'P', content: 'x', category_id: 'other' }),
    ).rejects.toThrow(ValidationError);
  });
});

describe('BlogPostsService sanitização de content', () => {
  it('create: remove onerror de <img>', async () => {
    await service.create(TENANT, {
      title: 'T',
      content: '<img src="https://x/y.png" onerror="alert(1)">',
    });
    const saved = vi.mocked(repo.insert).mock.calls[0]?.[0] as { content: string } | undefined;
    expect(saved?.content).not.toContain('onerror');
    expect(saved?.content).toContain('src="https://x/y.png"');
  });

  it('create: bloqueia href javascript:', async () => {
    await service.create(TENANT, {
      title: 'T',
      content: '<a href="javascript:alert(1)">link</a>',
    });
    const saved = vi.mocked(repo.insert).mock.calls[0]?.[0] as { content: string } | undefined;
    expect(saved?.content).not.toContain('javascript:');
  });

  it('update: sanitiza content quando presente', async () => {
    vi.mocked(repo.findById).mockResolvedValue({
      id: 'p1',
      status: 'draft',
      published_at: null,
    } as never);
    await service.update('p1', TENANT, { content: '<s>riscado</s><script>x()</script>' });
    expect(repo.update).toHaveBeenCalledWith(
      'p1',
      TENANT,
      expect.objectContaining({ content: '<s>riscado</s>' }),
    );
  });

  it('update: não toca content quando ausente', async () => {
    vi.mocked(repo.findById).mockResolvedValue({
      id: 'p1',
      status: 'draft',
      published_at: null,
    } as never);
    await service.update('p1', TENANT, { title: 'Só título' });
    const args = vi.mocked(repo.update).mock.calls[0]?.[2] as Record<string, unknown> | undefined;
    expect(args?.content).toBeUndefined();
  });
});

describe('BlogPostsService limpeza de capa (storage)', () => {
  const OLD_URL = `https://proj.supabase.co/storage/v1/object/public/${BUCKET}/tenant-1/2026/10/old.jpg`;
  const EXT_URL = 'https://images.unsplash.com/photo-1.jpg';

  it('update trocando capa → deleteImage chamado com path da URL antiga', async () => {
    vi.mocked(repo.findById).mockResolvedValue({
      id: 'p1',
      status: 'draft',
      cover_image_url: OLD_URL,
    } as never);
    await service.update('p1', 'tenant-1', { cover_image_url: 'https://x/new.png' });
    expect(storage.deleteImage).toHaveBeenCalledWith(BUCKET, 'tenant-1', 'tenant-1/2026/10/old.jpg');
  });

  it('update sem trocar capa → deleteImage NÃO chamado', async () => {
    vi.mocked(repo.findById).mockResolvedValue({
      id: 'p1',
      status: 'draft',
      cover_image_url: OLD_URL,
    } as never);
    await service.update('p1', 'tenant-1', { title: 'Outro título' });
    expect(storage.deleteImage).not.toHaveBeenCalled();
  });

  it('update com URL externa → deleteImage NÃO chamado', async () => {
    vi.mocked(repo.findById).mockResolvedValue({
      id: 'p1',
      status: 'draft',
      cover_image_url: EXT_URL,
    } as never);
    await service.update('p1', 'tenant-1', { cover_image_url: null });
    expect(storage.deleteImage).not.toHaveBeenCalled();
  });

  it('update com URL ainda usada por outro post → deleteImage NÃO chamado', async () => {
    vi.mocked(repo.findById).mockResolvedValue({
      id: 'p1',
      status: 'draft',
      cover_image_url: OLD_URL,
    } as never);
    vi.mocked(repo.countByCoverUrl).mockResolvedValue(2);
    await service.update('p1', 'tenant-1', { cover_image_url: 'https://x/new.png' });
    expect(storage.deleteImage).not.toHaveBeenCalled();
  });

  it('delete de post com capa → deleteImage chamado antes do delete no banco', async () => {
    vi.mocked(repo.findById).mockResolvedValue({
      id: 'p1',
      status: 'draft',
      cover_image_url: OLD_URL,
    } as never);
    await service.delete('p1', 'tenant-1');
    expect(storage.deleteImage).toHaveBeenCalledWith(BUCKET, 'tenant-1', 'tenant-1/2026/10/old.jpg');
    expect(repo.delete).toHaveBeenCalled();
  });

  it('delete de post sem capa → deleteImage NÃO chamado', async () => {
    vi.mocked(repo.findById).mockResolvedValue({
      id: 'p1',
      status: 'draft',
      cover_image_url: null,
    } as never);
    await service.delete('p1', 'tenant-1');
    expect(storage.deleteImage).not.toHaveBeenCalled();
    expect(repo.delete).toHaveBeenCalled();
  });
});

describe('BlogPostsService.update', () => {
  it('draft->published define published_at se ainda não tiver', async () => {
    vi.mocked(repo.findById).mockResolvedValue({
      id: 'p1',
      status: 'draft',
      published_at: null,
    } as never);
    await service.update('p1', TENANT, { status: 'published' });
    expect(repo.update).toHaveBeenCalledWith(
      'p1',
      TENANT,
      expect.objectContaining({ published_at: expect.any(String) }),
    );
  });

  it('published->draft mantém published_at (histórico)', async () => {
    const past = '2024-01-01T00:00:00Z';
    vi.mocked(repo.findById).mockResolvedValue({
      id: 'p1',
      status: 'published',
      published_at: past,
    } as never);
    await service.update('p1', TENANT, { status: 'draft' });
    expect(repo.update).toHaveBeenCalledWith(
      'p1',
      TENANT,
      expect.objectContaining({ published_at: past }),
    );
  });

  it('404 quando post não existe', async () => {
    await expect(service.update('nope', TENANT, { title: 'X' })).rejects.toThrow(NotFoundError);
  });
});

describe('BlogPostsService listagem pública', () => {
  it('getById público esconde não-publicados', async () => {
    vi.mocked(repo.findById).mockResolvedValue({ id: 'p1', status: 'draft' } as never);
    await expect(service.getById('p1', TENANT, true)).rejects.toThrow(NotFoundError);
    await expect(service.getById('p1', TENANT, false)).resolves.toBeDefined();
  });
});

describe('BlogPostsService.list — filtro category (UUID ou slug)', () => {
  const UUID_CAT = '123e4567-e89b-42d3-a456-426614174000';

  it('category=UUID passa direto pro repo', async () => {
    await service.list(TENANT, {
      pagination: { page: 1, limit: 20, offset: 0 },
      categoryId: UUID_CAT,
      publishedOnly: true,
    });
    expect(repo.list).toHaveBeenCalledWith(
      TENANT,
      expect.objectContaining({ categoryId: UUID_CAT }),
    );
    expect(categoriesRepo.findBySlug).not.toHaveBeenCalled();
  });

  it('category=slug resolve via findBySlug', async () => {
    vi.mocked(categoriesRepo.findBySlug).mockResolvedValue({ id: 'cat-9' } as never);
    await service.list(TENANT, {
      pagination: { page: 1, limit: 20, offset: 0 },
      categoryId: 'marketing-digital',
      publishedOnly: true,
    });
    expect(categoriesRepo.findBySlug).toHaveBeenCalledWith('marketing-digital', TENANT);
    expect(repo.list).toHaveBeenCalledWith(
      TENANT,
      expect.objectContaining({ categoryId: 'cat-9' }),
    );
  });

  it('category=slug inexistente retorna lista vazia (total 0, sem 404)', async () => {
    vi.mocked(categoriesRepo.findBySlug).mockResolvedValue(null as never);
    const result = await service.list(TENANT, {
      pagination: { page: 1, limit: 20, offset: 0 },
      categoryId: 'nao-existe',
      publishedOnly: true,
    });
    expect(result.items).toEqual([]);
    expect(result.meta.total).toBe(0);
    expect(repo.list).not.toHaveBeenCalled();
  });
});

describe('BlogPostsService — product_ids (post_products)', () => {
  const P1 = '123e4567-e89b-42d3-a456-426614174001';
  const P2 = '123e4567-e89b-42d3-a456-426614174002';

  it('create: insere o post e sincroniza os produtos', async () => {
    await service.create(TENANT, { title: 'Post', content: 'x', product_ids: [P1, P2] });
    expect(productsRepo.findManyByIds).toHaveBeenCalledWith([P1, P2], TENANT);
    expect(repo.insert).toHaveBeenCalledWith(
      expect.not.objectContaining({ product_ids: expect.anything() }),
    );
    expect(repo.syncProducts).toHaveBeenCalledWith('new', TENANT, [P1, P2]);
  });

  it('create: sem product_ids não sincroniza', async () => {
    await service.create(TENANT, { title: 'Post', content: 'x' });
    expect(repo.syncProducts).not.toHaveBeenCalled();
  });

  it('create: rejeita produto de outro tenant', async () => {
    vi.mocked(productsRepo.findManyByIds).mockResolvedValueOnce([] as never);
    await expect(
      service.create(TENANT, { title: 'Post', content: 'x', product_ids: [P1] }),
    ).rejects.toThrow(ValidationError);
    expect(repo.insert).not.toHaveBeenCalled();
  });

  it('update: lista vazia limpa os vínculos', async () => {
    vi.mocked(repo.findById).mockResolvedValue({
      id: 'p1',
      status: 'draft',
      published_at: null,
    } as never);
    await service.update('p1', TENANT, { product_ids: [] });
    expect(repo.syncProducts).toHaveBeenCalledWith('p1', TENANT, []);
  });

  it('update: sem product_ids preserva os vínculos', async () => {
    vi.mocked(repo.findById).mockResolvedValue({
      id: 'p1',
      status: 'draft',
      published_at: null,
    } as never);
    await service.update('p1', TENANT, { title: 'Só título' });
    expect(repo.syncProducts).not.toHaveBeenCalled();
  });

  it('delete: remove vínculos antes de apagar o post', async () => {
    vi.mocked(repo.findById).mockResolvedValue({
      id: 'p1',
      status: 'draft',
      cover_image_url: null,
    } as never);
    await service.delete('p1', TENANT);
    expect(repo.deleteAllProducts).toHaveBeenCalledWith('p1', TENANT);
  });
});

describe('BlogPostsService — related_products no detalhe', () => {
  it('getBySlug público filtra apenas produtos ativos', async () => {
    vi.mocked(repo.findBySlug).mockResolvedValue({ id: 'p1', status: 'published' } as never);
    vi.mocked(repo.findRelatedProducts).mockResolvedValue([{ id: 'pr1' }] as never);
    const post = await service.getBySlug('meu-post', TENANT, true);
    expect(repo.findRelatedProducts).toHaveBeenCalledWith('p1', TENANT, false);
    expect(post.related_products).toEqual([{ id: 'pr1' }]);
  });

  it('getById autenticado inclui inativos', async () => {
    vi.mocked(repo.findById).mockResolvedValue({ id: 'p1', status: 'draft' } as never);
    const post = await service.getById('p1', TENANT, false);
    expect(repo.findRelatedProducts).toHaveBeenCalledWith('p1', TENANT, true);
    expect(post.related_products).toEqual([]);
  });
});

describe('BlogPostsService.listProducts (GET /api/blog/posts/:id/products)', () => {
  it('retorna os produtos ativos do post para visitante anônimo', async () => {
    vi.mocked(repo.findById).mockResolvedValue({ id: 'p1', status: 'published' } as never);
    vi.mocked(repo.findRelatedProducts).mockResolvedValue([{ id: 'pr1' }] as never);
    const products = await service.listProducts('p1', TENANT, true);
    expect(repo.findById).toHaveBeenCalledWith('p1', TENANT);
    expect(repo.findRelatedProducts).toHaveBeenCalledWith('p1', TENANT, false);
    expect(products).toEqual([{ id: 'pr1' }]);
  });

  it('autenticado recebe também produtos inativos', async () => {
    vi.mocked(repo.findById).mockResolvedValue({ id: 'p1', status: 'draft' } as never);
    await service.listProducts('p1', TENANT, false);
    expect(repo.findRelatedProducts).toHaveBeenCalledWith('p1', TENANT, true);
  });

  it('404 quando o id não existe no tenant', async () => {
    vi.mocked(repo.findById).mockResolvedValue(null as never);
    await expect(service.listProducts('nope', TENANT, true)).rejects.toThrow(NotFoundError);
  });

  it('404 anônimo para post não publicado', async () => {
    vi.mocked(repo.findById).mockResolvedValue({ id: 'p1', status: 'draft' } as never);
    await expect(service.listProducts('p1', TENANT, true)).rejects.toThrow(NotFoundError);
  });
});

describe('BlogPostsService — campos de SEO', () => {
  const SEO = {
    meta_title: 'Título SEO',
    meta_description: 'Descrição SEO',
    og_image_url: 'https://cdn.exemplo.com/og.png',
  };

  it('create envia os campos de SEO ao repositório', async () => {
    await service.create(TENANT, { title: 'Post SEO', content: 'x', ...SEO });
    expect(repo.insert).toHaveBeenCalledWith(expect.objectContaining(SEO));
  });

  it('create sem SEO grava null', async () => {
    await service.create(TENANT, { title: 'Post sem SEO', content: 'x' });
    expect(repo.insert).toHaveBeenCalledWith(
      expect.objectContaining({ meta_title: null, meta_description: null, og_image_url: null }),
    );
  });

  it('update só altera SEO informado', async () => {
    vi.mocked(repo.findById).mockResolvedValue({
      id: 'p1',
      status: 'draft',
      published_at: null,
    } as never);
    await service.update('p1', TENANT, { meta_title: 'Novo' });
    const args = vi.mocked(repo.update).mock.calls[0]?.[2] as Record<string, unknown> | undefined;
    expect(args?.meta_title).toBe('Novo');
    expect(args?.og_image_url).toBeUndefined();
  });

  it('getBySlug mantém os campos de SEO no retorno', async () => {
    vi.mocked(repo.findBySlug).mockResolvedValue({
      id: 'p1',
      status: 'published',
      tenant_id: TENANT,
      ...SEO,
    } as never);
    const post = await service.getBySlug('post-seo', TENANT, true);
    expect(post).toEqual(expect.objectContaining(SEO));
    expect(post).not.toHaveProperty('tenant_id');
  });
});

describe('PostsService — SEO: normalização', () => {
  it('create: "" vira null e aplica trim', async () => {
    await service.create(TENANT, {
      title: 'Post',
      content: 'x',
      meta_title: '  ',
      meta_description: '  desc  ',
      og_image_url: '',
    });
    expect(repo.insert).toHaveBeenCalledWith(
      expect.objectContaining({ meta_title: null, meta_description: 'desc', og_image_url: null }),
    );
  });

  it('update: "" limpa o campo', async () => {
    vi.mocked(repo.findById).mockResolvedValue({
      id: 'p1',
      status: 'draft',
      published_at: null,
    } as never);
    await service.update('p1', TENANT, { og_image_url: '' });
    expect(repo.update).toHaveBeenCalledWith(
      'p1',
      TENANT,
      expect.objectContaining({ og_image_url: null }),
    );
  });
});
