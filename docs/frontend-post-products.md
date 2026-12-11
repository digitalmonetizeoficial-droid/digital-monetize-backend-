# API — Produtos Associados a Posts (Blog ↔ Produtos)

> **Destinatário:** time de Frontend
> **Fonte:** auditado no código (`src/modules/blog/posts.{routes,service,repository}.ts`, `src/modules/products/products.{types,repository}.ts`).
> **Base URL (dev):** `http://localhost:10000`
> **Envelope padrão:** `{ success: boolean, data: T | null, message: string }`

---

## TL;DR — qual rota usar?

| Preciso de… | Use |
|---|---|
| **Só os produtos** do post (cards no fim do artigo) | `GET /api/blog/posts/:id/products` |
| **Post + produtos** na mesma resposta | `GET /api/blog/posts/:slug` → campo `related_products` |
| **Salvar** os produtos de um post (Dashboard) | `POST /api/blog/posts` ou `PUT /api/blog/posts/:id` com `product_ids: [...]` |

> ⚠️ A rota `GET /api/blog/posts/:id/products` aceita **APENAS o UUID do post**. Se você enviar o slug, recebe `404 "Post not found"`.
> Fluxo correto: `GET /api/blog/posts/:slug` → pegue `data.id` (UUID) → use esse UUID na rota de produtos.

---

## 1. `GET /api/blog/posts/:id/products` — Produtos do post

Retorna **array puro** de produtos associados ao post, ordenados pela ordem de exibição (`display_order`) definida no Dashboard.

### Requisição

```
GET /api/blog/posts/550e8400-e29b-41d4-a716-446655440000/products
```

| Header | Obrigatório | Valor |
|---|---|---|
| `X-Tenant-Slug` | ✅ (site anônimo) | ex.: `default` |
| `Authorization` | ❌ (só Dashboard) | `Bearer <JWT>` |

- **Anônimo (site):** só posts `published` e **apenas produtos com `status = "active"`**. Nunca vazam rascunhos.
- **Com JWT válido do tenant:** vê também posts não publicados e produtos `draft`/`archived` (a rota não checa role — qualquer usuário autenticado do tenant enxerga tudo).
- Post sem produtos → `data: []` (`success: true`).

### Resposta `200`

```json
{
  "success": true,
  "message": "OK",
  "data": [
    {
      "id": "183cff7f-059d-45ae-966e-421759985693",
      "nome": "Automação de Processos",
      "slug": "automacao-de-processos",
      "kind": "service",
      "price": 2900,
      "images": [
        { "url": "https://cdn.exemplo.com/img-1.png", "displayOrder": 0 },
        { "url": "https://cdn.exemplo.com/img-2.png", "displayOrder": 1 }
      ],
      "status": "active",
      "attributes": { "price": 2900, "currency": "BRL" },
      "meta_title": null,
      "meta_description": null,
      "og_image_url": null
    }
  ]
}
```

### Campos de cada produto

| Campo | Tipo | Notas |
|---|---|---|
| `id` | `uuid` | Use para montar o link: `/api/products/:id` ou `/produtos/:slug` |
| `nome` | `string` | Título do card |
| `slug` | `string` | Slug público (rota `/api/products/:slug`) |
| `kind` | `string` | Texto livre (ex.: `service`, `vehicle`, `experience`) |
| `price` | `number \| null` | Pode vir `null` |
| `images` | `array` | **Sempre array** (pode ser `[]`). Objeto: `{ url, alt?, displayOrder }` |
| `status` | `'draft' \| 'active' \| 'archived'` | Site anônimo só recebe `active` |
| `attributes` | `object` | JSONB livre (preço, moeda, etc.). Nunca array |
| `meta_title` | `string \| null` | SEO do produto (pode vir `null`) |
| `meta_description` | `string \| null` | SEO do produto |
| `og_image_url` | `string \| null` | Imagem Open Graph |

> ℹ️ Não vem `tenant_id`, `category_id`, `created_at`/`updated_at` nem `description`/`descricao` nessa rota — se precisar do produto completo, chame `GET /api/products/:idOrSlug`.

### Erros

| Status | `message` | Causa |
|---|---|---|
| `404` | `Post not found` | UUID inexistente, de outro tenant, post não publicado (anônimo) **ou slug enviado no lugar do UUID** |
| `401` | `Missing tenant identification` | Faltou `X-Tenant-Slug` no acesso anônimo |
| `401` | `Unknown or inactive tenant` | Slug de tenant inválido |

---

## 2. `GET /api/blog/posts/:idOrSlug` — Detalhe do post (com `related_products`)

Aceita **UUID ou slug**. Se o seu front já carrega o post, **não precisa de outra chamada**: os produtos vêm embutidos.

```
GET /api/blog/posts/como-chatbots-com-ia-podem-transformar-o-atendimento-da-sua-empresa
```

### Resposta `200` (recorte)

```json
{
  "success": true,
  "message": "OK",
  "data": {
    "id": "8ed99606-64f4-48c2-bdc2-e2eaa9169ca0",
    "title": "Como chatbots com IA podem transformar o atendimento...",
    "slug": "como-chatbots-com-ia-podem-transformar-o-atendimento-da-sua-empresa",
    "excerpt": "...",
    "content": "<h2>...</h2>",
    "cover_image_url": "https://...",
    "status": "published",
    "featured": true,
    "published_at": "2026-11-01T10:00:00.000Z",
    "category_id": "2a6f2714-...",
    "meta_title": null,
    "meta_description": null,
    "og_image_url": null,
    "tags": [],
    "created_at": "2026-11-01T09:00:00.000Z",
    "updated_at": "2026-11-20T12:00:00.000Z",
    "related_products": [
      {
        "id": "183cff7f-059d-45ae-966e-421759985693",
        "nome": "Automação de Processos",
        "slug": "automacao-de-processos",
        "kind": "service",
        "price": null,
        "images": [],
        "status": "active",
        "attributes": {},
        "meta_title": null,
        "meta_description": null,
        "og_image_url": null
      }
    ]
  }
}
```

- `related_products` **é sempre um array** (`[]` quando não há produtos).
- Mesma regra de visibilidade: anônimo recebe só `status = "active"`; com JWT do tenant recebe tudo.
- `meta_title` / `meta_description` / `og_image_url` do post vêm do banco (podem ser `null` — use fallback: `meta_title ?? title`, `og_image_url ?? cover_image_url`).

ℹ️ A listagem `GET /api/blog/posts` **não** retorna `related_products` (evita N+1). Se precisar dos produtos na listagem, chame a rota do item 1 por post, ou use o detalhe.

---

## 3. Salvar a associação (Dashboard)

Não existe rota dedicada de escrita. A associação é feita **junto com o post**:

```
POST /api/blog/posts        (criar)
PUT  /api/blog/posts/:id    (editar)
```

**Headers:** `Authorization: Bearer <JWT>` + role `admin` (ou `editor`).

### Body (recorte)

```json
{
  "title": "Meu post",
  "content": "<p>...</p>",
  "product_ids": [
    "183cff7f-059d-45ae-966e-421759985693",
    "5162be1e-785b-4467-9546-2cfaa466f3c8"
  ],
  "meta_title": "Título para SEO",
  "meta_description": "Descrição para SEO",
  "og_image_url": "https://cdn.exemplo.com/og.png"
}
```

### Regras de `product_ids`

| Situação | Comportamento |
|---|---|
| Campo **omitido** no `PUT` | **Preserva** os vínculos atuais (não mexe) |
| `product_ids: []` | **Remove todos** os vínculos |
| `product_ids: [a, b]` | **Substitui** toda a lista (delete + insert) |
| Duplicatas no array | Deduplicadas no backend |
| ID inexistente / de outro tenant | `400 "Products not found in this tenant: <ids>"` |
| Ordem | A ordem do array vira o `display_order` (a mesma ordem que a rota do item 1 devolve) |

### Response `201` / `200`

```json
{ "success": true, "message": "Created", "data": { "id": "550e8400-...", "title": "Meu post", "...": "..." } }
```

> ⚠️ O retorno do `POST`/`PUT` **não** inclui `related_products`. Após salvar, se precisar re-renderizar os cards, chame `GET /api/blog/posts/:id/products`.

### Campos de SEO (`meta_title`, `meta_description`, `og_image_url`)

Aceitos em `POST` e `PUT` de posts e de produtos (`/api/products`).

| Regra | Comportamento |
|---|---|
| `""` (vazio) ou só espaços | Convertido para `null` (limpa o campo) |
| Omitido no `PUT` | Preserva o valor atual |
| `og_image_url` fora de formato URL | `400` de validação |
| Limites | `meta_title` ≤ 200 · `meta_description` ≤ 500 |

---

## Exemplo de integração (site — cards no fim do artigo)

```ts
const res = await fetch(`${API}/api/blog/posts/${post.id}/products`, {
  headers: { 'X-Tenant-Slug': tenantSlug },
});
if (!res.ok) throw new Error('Falha ao carregar produtos');
const { data: products } = await res.json();

// renderizar cards
products.map((p) => ({
  titulo: p.nome,
  imagem: p.images[0]?.url ?? '/placeholder.png',
  preco: p.price,
  link: `/produtos/${p.slug}`,
}));
```

Ou, em uma única chamada (detalhe do post):

```ts
const { data: post } = await (await fetch(
  `${API}/api/blog/posts/${slug}`,
  { headers: { 'X-Tenant-Slug': tenantSlug } },
)).json();

const cards = post.related_products; // já ordenado, já filtrado (só active)
```

---

## Checklist de erros comuns

| Sintoma | Causa provável |
|---|---|
| `404 "Route not found"` | Está usando uma versão antiga do backend — a rota existe desde a última release |
| `404 "Post not found"` na rota de produtos | Você enviou o **slug**; envie o **UUID** (`post.id`) |
| `401 "Missing tenant identification"` | Faltou o header `X-Tenant-Slug` no acesso público |
| `data: []` mas o Dashboard mostra produtos | Produtos estão `draft`/`archived` — anônimo só recebe `active` |
| Produto some depois do `PUT` | Você enviou `product_ids` sem os itens que queria manter (o `PUT` substitui a lista) |
