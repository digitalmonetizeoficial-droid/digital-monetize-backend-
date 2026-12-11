# GUIA DE INTEGRAÇÃO: PRODUTOS E IMAGENS (BACKEND -> DASHBOARD)

Contrato conferido em `src/config/cors.ts`, `src/app.ts` e `src/modules/products/*`.

## Configuração de rede

- URL base local: `http://localhost:10000`
- Origem local do Dashboard: `http://localhost:5173`
- `CORS_ALLOWED_ORIGINS` recebe origens separadas por vírgula. No ambiente local, configure explicitamente, por exemplo, `CORS_ALLOWED_ORIGINS=http://localhost:5173`.
- Em desenvolvimento, somente as origens locais cadastradas em `CORS_ALLOWED_ORIGINS` são permitidas. Portas diferentes e `localhost`/`127.0.0.1` precisam ser configurados explicitamente.
- Em produção, somente as origens configuradas em `CORS_ALLOWED_ORIGINS` são aceitas.
- Requisições sem `Origin` são permitidas (por exemplo, chamadas servidor-servidor). Origens de navegador não autorizadas não recebem cabeçalhos CORS e são registradas no log.
- Headers aceitos: `Authorization`, `Content-Type`, `Accept` e `x-tenant-slug`. Métodos da API: `GET`, `POST`, `PUT`, `PATCH` e `DELETE`. O middleware CORS trata preflight `OPTIONS`.
- A API usa JWT no header `Authorization`, não cookies; `credentials` fica desabilitado.

Todas as respostas usam o envelope:

```json
{ "success": true, "data": {}, "message": "OK" }
```

Erros usam `{ "success": false, "data": null, "message": "..." }`.

## Passo 1 — Upload

`POST /api/products/upload` exige usuário autenticado com papel `admin` ou `editor` e um tenant associado ao JWT.

Envie `multipart/form-data` com o arquivo na chave `file` e o JWT no header `Authorization`. Não defina manualmente o header `Content-Type`: o navegador precisa incluir o boundary do multipart. O limite de tamanho vem de `MAX_UPLOAD_SIZE_MB` (default: 5 MB); são aceitos JPEG, PNG, WebP, AVIF e GIF.

```ts
const formData = new FormData();
formData.append('file', file);

const response = await fetch('http://localhost:10000/api/products/upload', {
  method: 'POST',
  headers: { Authorization: `Bearer ${accessToken}` },
  body: formData,
});

const result = await response.json();
if (!response.ok || !result.success) {
  throw new Error(result.message || 'Falha no upload');
}

const uploadedUrl: string = result.data.url;
```

Resposta de sucesso (`201`):

```json
{
  "success": true,
  "data": {
    "url": "https://<projeto>.supabase.co/storage/v1/object/public/product-images/<tenant>/<ano>/<mes>/<arquivo>.png",
    "path": "<tenant>/<ano>/<mes>/<arquivo>.png",
    "size": 12345,
    "mimetype": "image/png"
  },
  "message": "Upload realizado"
}
```

## Passo 2 — Guardar a URL no formulário

O upload só armazena o arquivo no Storage; ele não associa automaticamente a URL a um produto. Após o sucesso, acrescente `result.data.url` ao estado `images` do produto:

```ts
setForm((previous) => ({
  ...previous,
  images: [...previous.images, result.data.url],
}));
```

Mantenha cada imagem como URL no estado, ou normalize-a para `{ url, alt?, displayOrder? }` ao montar o payload. Não confunda `images` com `og_image_url`: `og_image_url` é um campo SEO separado.

## Passo 3 — Criar ou atualizar o produto

O campo `images` deve ser um array com até 20 itens. A API aceita tanto strings URI quanto objetos `{ url, alt?, displayOrder? }`. O formato recomendado para envio é o array de objetos abaixo; strings também são convertidas para objetos pelo service.

Exemplo de payload para `POST /api/products`:

```json
{
  "nome": "Analytics (Análise de Dados)",
  "images": [
    {
      "url": "https://<projeto>.supabase.co/storage/v1/object/public/product-images/<tenant>/<ano>/<mes>/<arquivo>.png",
      "displayOrder": 0
    }
  ]
}
```

Exemplo de payload para `PUT /api/products/:id` (atualizar imagens):

```json
{
  "images": [
    {
      "url": "https://<projeto>.supabase.co/storage/v1/object/public/product-images/<tenant>/<ano>/<mes>/<arquivo>.png",
      "displayOrder": 0
    }
  ]
}
```

Envie JSON com `Content-Type: application/json` e `Authorization: Bearer <JWT>`. Para apagar todas as imagens, envie explicitamente `"images": []`; omitir `images` no `PUT` preserva o valor atual.

A validação e os DTOs estão em `src/modules/products/products.validation.ts` e `src/modules/products/products.dtos.ts`. A API aceita strings e objetos na entrada, mas o repositório extrai somente as URLs antes de gravar na coluna JSONB. Portanto, o banco armazena `["https://..."]` tanto no `insert` quanto no `update`. Enviar `"images": []` substitui o valor por um array vazio.

## Passo 4 — Ler e renderizar

`GET /api/products` devolve uma lista paginada; `GET /api/products/:idOrSlug` devolve um produto. As rotas aceitam Bearer JWT para o tenant do usuário. Para acesso anônimo, resolva o tenant conforme a configuração da API (por exemplo, `X-Tenant-Slug`).

Exemplo do campo retornado em cada produto:

```json
{
  "id": "<id>",
  "nome": "Analytics (Análise de Dados)",
  "images": [
    {
      "url": "https://<projeto>.supabase.co/storage/v1/object/public/product-images/<tenant>/<ano>/<mes>/<arquivo>.png",
      "displayOrder": 0
    }
  ]
}
```

As respostas são envolvidas no envelope padrão. Na listagem, `data.items` contém os produtos e `data.meta` contém a paginação; no detalhe, `data` é o produto. **O GET retorna `images` como objetos `{ url, displayOrder, alt? }`**, mesmo que o banco guarde uma lista de strings. Para preencher o formulário de edição:

```ts
setForm((previous) => ({
  ...previous,
  images: (product.images ?? []).map((image) => image.url),
}));
```

Renderize a imagem usando `image.url`. A API converte as URLs armazenadas no banco para a lista ordenada de objetos `{ url, displayOrder, alt? }` na resposta.
