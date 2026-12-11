# Configuração de CORS

Toda a configuração de CORS vive em **`src/config/cors.ts`** — não espalhes lógica de CORS por outros ficheiros.

## O que está definido

- **Rotas documentadas** — `CORS_ROUTES` lista os mount points principais da API. Não é uma whitelist aplicada: o middleware CORS corre globalmente e o acesso cross-origin é controlado pela origem.
- **Origens permitidas** — lidas exclusivamente de `CORS_ALLOWED_ORIGINS` (separadas por vírgula). Cada origem precisa estar cadastrada; não há liberação automática de localhost, portas ou subdomínios.
- **Métodos** — `GET`, `POST`, `PUT`, `PATCH`, `DELETE` (sem `*`).
- **Headers** — `Content-Type`, `Authorization`, `Accept`, `x-tenant-slug`. O `x-tenant-slug` está na whitelist porque o frontend o envia em **todas** as requisições para identificar a loja/tenant ativa (multi-tenant); sem ele, o preflight devolve `Access-Control-Allow-Headers` sem esse header e o navegador bloqueia o pedido real.
- **Credentials** — `false` (a API autentica via header `Authorization`/JWT, não cookies). Muda para `true` só se passares a usar cookies/sessão — e nesse caso **nunca** uses `origin: '*'`.
- **Preflight** — `OPTIONS` tratado pelo middleware `cors`, com `maxAge: 86400` (cache de 24h).

## Como documentar mount points

Edita o array `CORS_ROUTES` em `src/config/cors.ts` (documento — não condiciona o middleware):

```ts
export const CORS_ROUTES = [
  '/api/users',
  '/api/blog',
  '/api/products',
  '/api/novo-modulo', // ← documentação do mount point usado em app.ts
] as const;
```

> O middleware CORS corre globalmente (`app.use(corsMiddleware)`); o controlo de
> segurança é pela whitelist de origens (`CORS_ALLOWED_ORIGINS`). Nunca uses `origin: '*'`.

## Como configurar as origens por ambiente

No `.env` (ou nas variáveis de ambiente do deploy):

```bash
# Desenvolvimento: cadastrar explicitamente todas as portas usadas
CORS_ALLOWED_ORIGINS=http://localhost:3000,http://localhost:5173

# Produção
CORS_ALLOWED_ORIGINS=https://app.example.com,https://dashboard.example.com
```

Espaços e barras finais são removidos e duplicidades eliminadas. Apenas origens HTTPS
e origens HTTP de loopback (`localhost`, `127.0.0.1` ou `[::1]`) são válidas.
Sem a variável, ou com valor vazio, nenhuma origem recebe permissão CORS. Uma origem
inválida interrompe a inicialização com erro de configuração. Pedidos sem header
`Origin` continuam permitidos; não são pedidos cross-origin. Origens não cadastradas
não recebem headers CORS e são registadas no log.

No Render, abra o serviço → **Environment** → **Add Environment Variable** e
cadastre `CORS_ALLOWED_ORIGINS` com a lista separada por vírgulas. Edite esse valor
para adicionar ou remover origens e reinicie/reimplante o serviço para aplicar.
Não use `*`. Configure apenas as origens reais do frontend e as portas locais
necessárias em desenvolvimento.

## Integração (src/app.ts)

```ts
import { corsMiddleware } from './config/cors.js';
app.use(corsMiddleware); // ← antes das rotas
```
