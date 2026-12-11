# Digital Monetize Backend

## Configuração de CORS

Configure as origens autorizadas na variável `CORS_ALLOWED_ORIGINS`, separadas
por vírgula. As entradas são comparadas como origens exatas: HTTPS é aceito para
domínios e HTTP somente para endereços locais. Espaços, barras finais e
duplicidades são normalizados. Wildcards, caminhos e origens HTTP públicas são
rejeitados.

Exemplos para `.env`:

```env
# Desenvolvimento — inclua explicitamente cada porta que sua aplicação utiliza
CORS_ALLOWED_ORIGINS=http://localhost:3000,http://localhost:5173

# Produção — substitua pelos domínios reais do frontend
CORS_ALLOWED_ORIGINS=https://app.example.com,https://dashboard.example.com
```

No Render, abra o serviço, acesse **Environment** e adicione ou edite
`CORS_ALLOWED_ORIGINS`. Informe a lista de origens separada por vírgulas; para
adicionar ou remover uma origem, altere somente esse valor. Reinicie ou
reimplante o serviço para aplicar a configuração. Se a variável estiver ausente
ou vazia, nenhuma origem receberá permissão CORS.
