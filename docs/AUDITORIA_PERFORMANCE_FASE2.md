# Relatório de Auditoria de Performance — Fase 2

**Escopo:** módulos `products`, `posts`, `blog`, `partners` e infraestrutura (`app.ts`, `config/`, `shared/middleware/`).
**Data:** 2026-11-01 · **Verificação:** `typecheck`, `lint` e `test` (103/103) verdes após a Fase 1.

---

## 1. Gargalos de Banco de Dados (Queries e Índices)

### 1.1 O JOIN `partner:partners(nome, logo_url)` adiciona latência?

**O que está bom:** o embed do PostgREST é resolvido em **uma única query** (JOIN no banco, sem round-trip extra do Node). O PostgREST detecta a FK `products.partner_id → partners.id` e faz `LEFT JOIN` — custo de uma busca por índice por linha.

**O que precisa ser melhorado:** a FK **não cria índice automático no Postgres**. Sem índice em `products.partner_id`, cada JOIN vira scan. E o filtro por slug (`partner:partners.slug`) precisa de índice em `partners(tenant_id, slug)`.

**Arquivos/índices a aplicar** (migration criada: `supabase/migrations/0004_partners_and_performance_indexes.sql`):

```sql
create unique index partners_tenant_slug_uq on partners (tenant_id, slug);
create index partners_tenant_status_nome_idx on partners (tenant_id, status, nome);
create index products_partner_id_idx on products (partner_id) where partner_id is not null;
```

Com isso o JOIN fica em milissegundos mesmo com centenas de milhares de produtos (os dados de `partners` são pequenos e quentes no cache de páginas do Postgres).

### 1.2 Buscas por texto usam `ilike`?

**O que está bom:** o uso de `ilike` está correto e isolado em 3 pontos: `products.repository.ts` (busca de produto — hoje só por filtro removido de `provider`; a busca por nome deve migrar para o padrão abaixo), `partners.repository.ts` (`search` por `nome`) e nenhuma busca de post por título (posts filtram por tag/categoria).

**O que precisa ser melhorado:** `ilike '%termo%'` **não usa b-tree** — é sequencial scan por linha. Com `pg_trgm` (extensão disponível no Supabase) e índice GIN, o mesmo `ilike '%x%'` passa a usar índice:

```sql
create extension if not exists pg_trgm;
create index products_nome_trgm_idx on products using gin (nome gin_trgm_ops);
create index blog_posts_title_trgm_idx on blog_posts using gin (title gin_trgm_ops);
```

Ganho típico: de ~200–800ms (scan) para <10ms em tabelas de 100k+ linhas. Para busca "mais inteligente" (relevância, stemming PT/EN), o passo seguinte é `tsvector` gerado + GIN, mas trigram já cobre o caso atual.

---

## 2. N+1 Queries e Over-fetching

### 2.1 Loops com query individual?

**Achado real (precisa correção):** `BlogPostProductsService.associate` (`src/modules/blog/postProducts.service.ts`) faz:

```ts
for (const productId of unique) {
  const product = await this.productsRepo.findById(productId, tenantId); // 1 query POR produto
  ...
}
```

Um post com 20 produtos = 20 round-trips ao Supabase (rede + auth + parse). **Correção sugerida** — validar em lote:

```ts
// products.repository.ts
async findManyByIds(ids: string[], tenantId: string): Promise<Product[]> {
  const { data } = await this.db
    .from('products').select('id')
    .in('id', ids).eq('tenant_id', tenantId);
  return (data as Product[] | null) ?? [];
}

// postProducts.service.ts
const found = await this.productsRepo.findManyByIds(unique, tenantId);
if (found.length !== unique.length) {
  const missing = unique.filter(id => !found.some(p => p.id === id));
  throw new ValidationError(`Products not found in this tenant: ${missing.join(', ')}`);
}
await this.linksRepo.associate(postId, tenantId, unique);
```

**O que está bom:** o `associate` do repositório já usa `upsert([...])` com array — **bulk insert** correto; e `categories.repository.countActivePostsGrouped` já elimina o N+1 do post_count (1 query agrupada).

### 2.2 Projeções de campos estão enxutas?

**O que está bom:** `posts.repository.list` e `products.repository.buildListQuery` já usam projeção explícita — **sem** `content`, sem `attributes`, sem `descricao` na listagem. Excelente para payload e memória.

**O que precisa ser melhorado:** `findById`/`findBySlug` de posts e produtos usam `select('*')`. No detalhe é aceitável (1 linha), mas o embed de parceiro no detalhe do produto (`findBySlugOrId`) deve incluir `partner:partners(nome, logo_url)` para o front não fazer 2ª chamada:

```ts
.select('*, partner:partners(nome, logo_url)')
```

(`partners` tem poucas colunas; `attributes` é o único campo realmente pesado e só existe no detalhe — correto onde está.)

---

## 3. Infraestrutura e Middlewares

### 3.1 Compressão (Gzip/Brotli)

**Ausente.** `app.ts` usa apenas `express.json()`. Payloads de listagem com imagens/atributos perdem 70–80% de compressão.

**Ação:** `npm i compression @types/compression` e, em `app.ts`, logo após `app.disable('x-powered-by')`:

```ts
import compression from 'compression';
app.use(compression({ threshold: 1024 })); // comprime só respostas > 1KB
```

*(Observação Render/proxy: garantir que o header `Accept-Encoding` do cliente chegue — o Render não stripa; funciona out-of-the-box.)*

### 3.2 Rate Limiting

**Ausente.** Não há nenhum limitador; rotas públicas (`GET /api/products`, `/api/blog/posts`, `/api/partners`) e `/api/users` (login!) estão expostas a brute force e scraping no Render.

**Ação:** `npm i express-rate-limit` + dois limitadores em `app.ts`:

```ts
import rateLimit from 'express-rate-limit';

// Global: 300 req / 15 min / IP — protege contra scrapers
app.use(rateLimit({ windowMs: 15 * 60 * 1000, max: 300, standardHeaders: true }));

// Estrito no login (brute force)
const authLimiter = rateLimit({ windowMs: 15 * 60 * 1000, max: 20 });
app.use('/api/users', authLimiter); // antes de usersRoutes
```

No Render (proxy), definir `app.set('trust proxy', 1)` para o IP real do cliente.

### 3.3 Timeouts no Supabase

**Parcial.** `config/supabase.ts` usa `createClient` com `autoRefreshToken: false` — bom — mas **sem timeout de rede**. Um banco lento/travado prende o event loop do Node indefinidamente (rotas públicas sem limite).

**Ação:** o `supabase-js` usa `fetch`; injetar fetch com `AbortSignal.timeout`:

```ts
import { createClient } from '@supabase/supabase-js';

const fetchWithTimeout: typeof fetch = (input, init) =>
  fetch(input, { ...init, signal: AbortSignal.timeout(10_000) });

export const supabase = createClient(url, key, {
  auth: { autoRefreshToken: false, persistSession: false },
  global: { fetch: fetchWithTimeout },
});
```

10s é suficiente para todas as queries atuais (que são p95 < 100ms com os índices da seção 1).

---

## 4. Estratégia de Cache

### 4.1 Cache de tenant cobre todas as rotas públicas?

**Quase.** O `resolveTenantBySlugIfAnonymous` (cache `Map` em memória, TTL 1h) cobre todas as rotas que o usam: products, blog/categories, blog/posts e partners (as 3 rotas públicas novas incluídas). **Gap:** rotas que **não** chamam o middleware (`/api/users` de login usa fluxo próprio) e o cache **nunca é invalidado** — se um tenant for desativado, ele continua aceitando requests por até 1h (aceitável, mas documentar).

### 4.2 Cache em memória para `GET /api/partners`?

**Sim — recomendado.** Parceiros mudam raramente (editados por admin), são pequenos e são consultados em toda página de produto/blog. Implementação sugerida (padrão do `resolveTenant.middleware.ts`):

```ts
// partners/cache.ts
import NodeCache from 'node-cache';
const cache = new NodeCache({ stdTTL: 300, checkperiod: 120 }); // 5 min

export function cachedPartnersKey(tenantId: string) { return `partners:${tenantId}`; }
export const partnersCache = cache;
```

Na rota pública `GET /`: verificar cache antes de chamar o service; no `PUT/DELETE/POST` admin: `partnersCache.del(cachedPartnersKey(tenantId))` (invalidação por tenant). Ganho: a listagem pública de parceiros passa a custar **0 queries**.

**Custo:** +1 dependência (`node-cache`, ~0 runtime) e risco baixíssimo (dado quase imutável).

---

## Resumo Executivo

| Área | Status | Ação |
|---|---|---|
| JOIN parceiro | ⚠️ correto, sem índice | Migration 0004 (criada) |
| Busca `ilike` | ⚠️ correta, lenta | Índice GIN trigram (na migration) |
| N+1 em `associate` | ❌ existe | `findManyByIds` (código sugerido) |
| Projeções de listagem | ✅ enxutas | Adicionar embed no detalhe |
| Compressão | ❌ ausente | `compression` (1 linha) |
| Rate limiting | ❌ ausente | `express-rate-limit` (2 middlewares) |
| Timeout Supabase | ❌ ausente | `AbortSignal.timeout(10s)` no fetch |
| Cache de tenant | ✅ 1h, quase todo coberto | Documentar invalidação |
| Cache de partners | ❌ ausente | `node-cache` TTL 5 min (código sugerido) |

**Prioridade de execução:** (1) rodar migration 0004 — 5 min, ganho imediato; (2) corrigir N+1 do `associate`; (3) `compression` + `rate-limit`; (4) timeout no fetch do Supabase; (5) cache de partners.

**Arquivos criados na Fase 1:** `src/modules/partners/{types,dtos,validation,repository,service,routes,test}.ts`
**Arquivos alterados:** `products.{types,dtos,validation,repository,service,routes,test}.ts`, `postProducts.repository.ts`, `app.ts` (registro das rotas `/api/partners`).
