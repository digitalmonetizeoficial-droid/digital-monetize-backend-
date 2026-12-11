# API Contract — Produtos & Associação Blog ↔ Produtos

> **Destinatário:** time de Frontend
> **Fonte:** auditado diretamente no código (`src/modules/products/*`, `src/modules/blog/postProducts.*`, `src/app.ts`).
> **Base URL (dev):** `http://localhost:10000`
> **Envelope padrão de todas as respostas:** `{ success: boolean, data: T | null, message: string }`

## Convenções globais

### Autenticação / Tenant

| Cenário | Headers exigidos |
|---|---|
| **Público (site)** | `X-Tenant-Slug: <slug>` (ex.: `default`) — sem `Authorization` |
| **Dashboard (admin/editor)** | `Authorization: Bearer <JWT>` + `X-Tenant-Slug` (ou o tenant é derivado do token) |

- Anônimo (`X-Tenant-Slug` sem JWT): só vê produtos com `status = 'active'`.
- Autenticado: pode passar `status` na query e ver drafts/archived.

### Paginação

`?page=1&limit=20` (limit máx **100**, default **20**). Respostas paginadas trazem `data.meta`.

### Erros

Mesmo envelope, com `success: false`, `data: null` e `message` descritivo. Ex.: `404` → `{"success":false,"data":null,"message":"Product not found"}`.

---

## 1. Listagem de Produtos — `GET /api/products`

**Query params aceitos (todos opcionais):**

| Param | Tipo | Valores / Descrição |
|---|---|---|
| `page` | number | default `1` |
| `limit` | number | default `20`, máx `100` |
| `category` | string | **UUID ou slug** da categoria (resolvido no backend) |
| `status` | string | `draft` \| `active` \| `archived` — **só com JWT** (anônimo é forçado `active`) |
| `kind` | string | `vehicle` \| `package` \| `gear` \| `experience` \| `destination` |
| `category_slug` | string | Filtra pelo slug em `product_categories` (ex.: `ecommerce`, `sites`, `bots`, `pagamentos`) |
| `niche` | string | Alias temporário de `category_slug` para compatibilidade |
| `partner` | string | Slug do parceiro |
| `partner_id` | uuid | ID do parceiro |
| `tags` | string \| string[] | `"praia,mergulho"` (vírgula) ou repetido `tags=a&tags=b`. Semântica: **tem pelo menos uma** das tags |
| `sort` | string | `newest` \| `oldest` \| `name_asc` \| `name_desc` \| `price_asc` \| `price_desc` \| `display_order` (alias legado de `newest`, pois a coluna foi removida; default: `newest`) |

> ⚠️ **Não existe filtro `featured` em produtos** (existe em posts). `preco` numérico também não existe mais na nova tabela — o preço vive em `attributes` (JSONB).

**Resposta:** `ApiResponse<{ items: Product[], meta: PaginatedMeta }>`

```json
{
  "success": true,
  "message": "OK",
  "data": {
    "items": [
      {
        "id": "8f1c2e34-5a6b-4c7d-9e0f-1a2b3c4d5e6f",
        "nome": "Aluguel de SUV em Lisboa",
        "slug": "aluguel-de-suv-em-lisboa",
        "images": [{ "url": "https://cdn.exemplo.com/suv.jpg", "alt": "SUV prata", "displayOrder": 0 }],
        "kind": "vehicle",
        "partner_id": "f1c2e34a-5a6b-4c7d-9e0f-1a2b3c4d5e6f",
        "partner": { "nome": "Rentcars", "logo_url": "https://cdn.exemplo.com/rentcars.png" },
        "preco": 45.9,
        "price_unit": "por dia",
        "affiliate_url": "https://parceiro.com/offer/suv-lisboa?ref=meusite",
        "category_id": "c3d4e5f6-0000-0000-0000-000000000000",
        "niche": "veiculos",
        "metadata": { "campaign": "summer-2026" },
        "status": "active",
        "featured": true,
        "tags": ["carro", "europa"]
      }
    ],
    "meta": { "page": 1, "limit": 20, "total": 1, "totalPages": 1 }
  }
}
```

Campos novos do domínio de ofertas/afiliados:

| Campo | Tipo | Notas |
|---|---|---|
| `kind` | `'vehicle' \| 'package' \| 'gear' \| 'experience' \| 'destination'` | Sempre presente |
| `affiliate_url` | `string` (URL) | **NUNCA nulo** na nova tabela (constraint `NOT NULL`) |
| `niche` | `string` | Segmento do produto, usado também como filtro da listagem |
| `partner_id` | `uuid \| null` | Parceiro associado; validado dentro do tenant |
| `partner` | `{ nome, logo_url } \| null` | Dados do parceiro embutidos na listagem |
| `price_unit` | `string \| null` | Ex.: `"por dia"`, `"por pessoa"` |
| `attributes` | `object \| null` | JSONB flexível (preço, moeda, etc.). Nunca é array |
| `metadata` | `object` | JSONB flexível adicional, retorna `{}` quando não informado na criação |

---

## 2. Detalhe do Produto — `GET /api/products/:idOrSlug`

✅ **Aceita tanto UUID quanto slug.** O backend valida com regex de UUID: se for UUID busca por `id`, senão busca por `slug`.

```
GET /api/products/8f1c2e34-5a6b-4c7d-9e0f-1a2b3c4d5e6f   → por UUID
GET /api/products/aluguel-de-suv-em-lisboa               → por slug
```

- Anônimo: retorna `404` se o produto não estiver `active`.
- Não paginado: `data` é **um único objeto** `Product` (incluindo `niche`, `kind`, `affiliate_url`, `partner_id`, `price_unit`, `attributes` e `metadata`).

```json
{
  "success": true,
  "message": "OK",
  "data": {
    "id": "8f1c2e34-5a6b-4c7d-9e0f-1a2b3c4d5e6f",
    "nome": "Aluguel de SUV em Lisboa",
    "slug": "aluguel-de-suv-em-lisboa",
    "status": "active",
    "niche": "veiculos",
    "kind": "vehicle",
    "affiliate_url": "https://parceiro.com/offer/suv-lisboa?ref=meusite",
    "partner_id": "f1c2e34a-5a6b-4c7d-9e0f-1a2b3c4d5e6f",
    "partner": { "nome": "Rentcars", "logo_url": "https://cdn.exemplo.com/rentcars.png" },
    "price_unit": "por dia",
    "attributes": { "price": 45.9, "currency": "EUR", "seats": 7 },
    "metadata": { "campaign": "summer-2026" },
    "images": [{ "url": "https://cdn.exemplo.com/suv.jpg", "alt": "SUV prata", "displayOrder": 0 }],
    "tags": ["carro", "europa"]
  }
}
```

> Rota admin equivalente (drafts inclusos): `GET /api/products/admin/list` (mesmos query params + JWT + role `admin|editor`).

---

## 3. 🔴⚠️ **ROTA CRÍTICA — PRODUTOS DE UM POST: `GET /api/blog/posts/:id/products`** ⚠️🔴

# **🚨 ESTA ROTA SÓ ACEITA O UUID DO POST. 🚨**

## **NÃO ACEITA SLUG. NUNCA.**

- O path param `:id` é usado direto como `post_id` (PK `uuid`).
- **Se o Frontend enviar o SLUG do post, o backend NÃO encontra o post e retorna `404 "Post not found"`.**
- **Fluxo obrigatório:** `GET /api/blog/posts` (ou `GET /api/blog/posts/:idOrSlug`) → pegue `post.id` (UUID) → use esse UUID aqui.

```
✅ GET /api/blog/posts/550e8400-e29b-41d4-a716-446655440000/products
❌ GET /api/blog/posts/meu-post-em-lisboa/products  → 404 "Post not found"
```

- **Header:** `X-Tenant-Slug` (público) ou `Bearer JWT` (dashboard vê também produtos não-ativos).
- **Retorno:** `ApiResponse<Product[]>` — **array PURO de produtos, SEM paginação, SEM `meta`**. Ordenados por `display_order` do vínculo.
- O backend faz `JOIN` interno com `blog_post_products` (inner join) e **filtra apenas `status = 'active'`** para visitantes anônimos — rascunhos nunca vazam.
- Se o post não tem produtos: `data: []` (array vazio, ainda `success: true`).

**Exemplo exato de resposta:**

```json
{
  "success": true,
  "message": "OK",
  "data": [
    {
      "id": "8f1c2e34-5a6b-4c7d-9e0f-1a2b3c4d5e6f",
      "tenant_id": "a1b2c3d4-0000-0000-0000-000000000000",
      "category_id": "c3d4e5f6-0000-0000-0000-000000000000",
      "nome": "Aluguel de SUV em Lisboa",
      "slug": "aluguel-de-suv-em-lisboa",
      "descricao": "SUV 7 lugares com ar-condicionado, retirada no aeroporto.",
      "images": [{ "url": "https://cdn.exemplo.com/suv.jpg", "alt": "SUV prata", "displayOrder": 0 }],
      "status": "active",
      "display_order": 1,
      "featured": true,
      "meta_title": null,
      "meta_description": null,
      "created_at": "2026-10-01T10:00:00.000Z",
      "updated_at": "2026-10-20T18:30:00.000Z",
      "tags": ["carro", "europa"],
      "kind": "vehicle",
      "affiliate_url": "https://parceiro.com/offer/suv-lisboa?ref=meusite",
      "provider": "Rentcars",
      "price_unit": "por dia",
      "attributes": { "price": 45.9, "currency": "EUR", "seats": 7 }
    },
    {
      "id": "9a2b3c4d-1111-2222-3333-444455556666",
      "tenant_id": "a1b2c3d4-0000-0000-0000-000000000000",
      "category_id": null,
      "nome": "Tour de Bicicleta em Sintra",
      "slug": "tour-de-bicicleta-em-sintra",
      "descricao": null,
      "images": [],
      "status": "active",
      "display_order": 2,
      "featured": false,
      "meta_title": null,
      "meta_description": null,
      "created_at": "2026-10-02T09:00:00.000Z",
      "updated_at": "2026-10-02T09:00:00.000Z",
      "tags": ["tour"],
      "kind": "experience",
      "affiliate_url": "https://parceiro.com/tour/sintra-bike",
      "provider": "GetYourGuide",
      "price_unit": "por pessoa",
      "attributes": { "price": 35, "currency": "EUR", "duration_hours": 4 }
    }
  ]
}
```

### Verificação no backend (auditada) — `BlogPostProductsRepository.listByPost`

`src/modules/blog/postProducts.repository.ts`:

```ts
async listByPost(postId, tenantId, includeInactive): Promise<Product[]> {
  let query = this.db
    .from('blog_post_products')
    .select('display_order, products!inner(*)')   // JOIN com products (inner)
    .eq('post_id', postId)                        // ← EXIGE UUID do post
    .eq('products.tenant_id', tenantId)           // isolamento multi-tenant
    .order('display_order');
  if (!includeInactive) query = query.eq('products.status', 'active'); // ✅ não vaza rascunhos
  ...
}
```

✅ Confirmado no código: faz o **JOIN** com `blog_post_products`, retorna `products.*` (**inclui `kind`, `affiliate_url`, `provider`, `price_unit`, `attributes`**), ordena por `display_order` do vínculo e **filtra `status = 'active'`** quando o chamador é anônimo. Nenhuma correção foi necessária.

---

## 4. Escrita da associação (Dashboard) — post ↔ produtos

Todas exigem **JWT** + role `admin` ou `editor` (+ tenant).

### `POST /api/blog/posts/:id/products`

Associa (upsert) um ou mais produtos a um post. `:id` = **UUID do post**.

```json
// Body
{ "product_ids": ["8f1c2e34-5a6b-4c7d-9e0f-1a2b3c4d5e6f", "9a2b3c4d-1111-2222-3333-444455556666"] }
```

- `product_ids`: array de **UUIDs de produtos do mesmo tenant**, `min(1)`, obrigatório.
- Duplicatas no array são deduplicadas pelo backend (Set).
- Idempotente (upsert na PK composta `(post_id, product_id)`) — reenviar o mesmo id não duplica.

**Resposta `200`:**

```json
{ "success": true, "message": "Associated", "data": { "post_id": "550e8400-e29b-41d4-a716-446655440000" } }
```

Erros: `404 "Post not found"` (post inexistente/fora do tenant **ou slug enviado**), `400 "Product <uuid> does not exist in this tenant"` (produto inválido), `401/403`.

### `DELETE /api/blog/posts/:id/products/:productId`

Remove **um** vínculo. `:id` = UUID do post, `:productId` = UUID do produto.

**Resposta `200`:**

```json
{ "success": true, "message": "Dissociated", "data": { "post_id": "550e8400-...", "product_id": "8f1c2e34-..." } }
```

Erros: `404 "Post not found"` / `404 "Product not found in this tenant"`.

> ℹ️ Nota de integridade: `DELETE /api/products/:id` (admin) retorna `409 Conflict` se o produto estiver vinculado a posts — use `?force=true` para forçar (remove os vínculos via FK).

---

## Resumo rápido para o Frontend

| Rota | Método | Aceita slug? | Retorno em `data` |
|---|---|---|---|
| `/api/products` | GET | — | `{ items: Product[], meta }` paginado |
| `/api/products/:idOrSlug` | GET | ✅ UUID **ou** slug | `Product` (objeto único) |
| `/api/blog/posts/:id/products` | GET | ❌ **SÓ UUID DO POST** | `Product[]` (array puro, sem meta) |
| `/api/blog/posts/:id/products` | POST | ❌ SÓ UUID | `{ post_id }` |
| `/api/blog/posts/:id/products/:productId` | DELETE | ❌ SÓ UUID | `{ post_id, product_id }` |
