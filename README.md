# Idora

**No ar:** https://roblox-id-finder.pages.dev

Encontre o **ID numérico** de qualquer usuário do Roblox a partir do nome — em lote,
rápido e com uma interface em português no estilo iOS (vidro escuro discreto, modo escuro).

- Aceita **até 50 nomes ou IDs** por busca (separados por espaço, vírgula, `;`, `|` ou linha).
- Consulta a API oficial do Roblox no servidor (sem CORS e sem expor chaves).
- Mostra avatar, nome de exibição, selo de verificado, data de criação completa com idade da conta, bio e números públicos (amigos, seguidores, seguindo e grupos) quando a API do Roblox responde. Os números carregam em segundo plano, sem atrasar a busca.
- Copia IDs individuais ou a lista inteira, exporta CSV, JSON ou lista e guarda histórico/favoritos no navegador (histórico sem buscas repetidas).
- **Copiar tudo para o Discord**: gera uma mensagem em markdown com nome, ID, data, selo e o link direto da busca — com a quantidade no aviso de cópia.
- Ordena os resultados por nome, ID, data de criação ou encontrados/não encontrados.
- **Links compartilháveis**: toda busca atualiza a URL (`?user=nome` ou `?users=nome1,nome2`) e o link abre já com a busca feita.
- **Página 404 própria**, em português, com busca rápida e atalho de volta; `robots.txt` e `sitemap.xml` incluídos.

## Stack

| Camada    | Tecnologia                                  |
| --------- | ------------------------------------------- |
| Front-end | Next.js 16 (App Router) + React 19           |
| Estilo    | iOS, vidro escuro discreto + blur, só modo escuro, SF do sistema |
| API       | `lib/roblox.ts` (fetch + cache em memória)   |
| Deploy    | Cloudflare Pages **ou** Cloudflare Workers   |

---

## Rodar localmente

```bash
npm install
npm run dev        # http://localhost:3000
```

O modo demo (dados de exemplo) só é ativado com `NODE_ENV=development` ou
`ALLOW_DEMO_FALLBACK=1`. Em produção os dados vêm sempre da API oficial.

---

## Deploy no Cloudflare Pages (recomendado)

O projeto é publicado como **site estático + uma Pages Function** para a busca:

- `npm run build:pages` gera o HTML/CSS/JS em `out/`;
- `functions/api/lookup.ts` é compilado automaticamente pelo Pages e atende
  `POST /api/lookup` no runtime do Cloudflare.

### Configuração do projeto no painel

Em **Workers & Pages → (seu projeto Pages) → Settings → Build**:

| Campo                     | Valor                |
| ------------------------- | -------------------- |
| Framework preset          | **None**             |
| Build command             | `npm run build:pages` |
| Build output directory    | `out`                |
| Root directory            | `/` (vazio)          |

E em **Settings → Environment variables** (Production e Preview):

| Variável       | Valor |
| -------------- | ----- |
| `NODE_VERSION` | `22`  |

> O preset **None** é importante: presets de Next.js tentam rodar o build
> serverless (`@cloudflare/next-on-pages`), que não suporta Next 16.

### Se o projeto atual está com a configuração errada

Sintomas clássicos (aparecem no log de build):

```
Error: Output directory "npx wrangler deploy" not found.
Wrangler configuration file ... does not appear to be valid
```

Isso acontece quando o campo **Build output directory** recebeu um comando.
Corrija em **Settings → Build** com os valores da tabela acima e clique em
**Retry deployment**. Se o painel não deixar editar, crie um projeto novo:
**Create → Pages → Connect to Git** e use a mesma configuração.

### Testar o build do Pages localmente

```bash
npm run build:pages
npx wrangler pages dev out --port 8788
```

Abra `http://localhost:8788` e faça uma busca: a Function responde em
`/api/lookup`.

---

## Alternativa: Cloudflare Workers (OpenNext)

O app também roda inteiro como Worker (Next.js completo, incluindo o route
handler `app/api/lookup/route.ts`). A configuração fica em
`wrangler.worker.jsonc`.

```bash
npx wrangler login
npm run cf:deploy     # build do OpenNext + wrangler deploy
```

- Build local: `npm run cf:build`
- Preview local: `npm run cf:preview`
- Config: `wrangler.worker.jsonc` (nome do Worker: `roblox-id-finder`)

> O arquivo **não** se chama `wrangler.jsonc` de propósito: se existir um
> `wrangler.jsonc` na raiz, o build do Pages tenta validá-lo e falha.

---

## Deploy na Vercel

Importe o repositório e mantenha os comandos padrão (`npm run build`). Nenhuma
variável de ambiente é obrigatória.

---

## API

| Método | Rota                                          | Descrição                       |
| ------ | --------------------------------------------- | ------------------------------- |
| `GET`  | `/api/lookup?terms=Roblox,Builderman`          | Busca por query string          |
| `POST` | `/api/lookup` com `{ "terms": ["Roblox"] }`   | Busca em lote                   |
| `POST` | `/api/lookup` com `{ "query": "Roblox 156" }` | Atalho para um texto livre      |
| `GET`  | `/api/stats?ids=156,1`                        | Amigos/seguidores/grupos (até 20) |

Resposta:

```json
{
  "mode": "live",
  "tookMs": 412,
  "results": [
    {
      "query": "Builderman",
      "status": "found",
      "user": {
        "id": 156,
        "name": "Builderman",
        "displayName": "Builderman",
        "verified": true,
        "created": "2006-02-27T...",
        "description": "The official Roblox account.",
        "avatar": "https://...",
        "profileUrl": "https://www.roblox.com/users/156/profile"
      }
    }
  ]
}
```

`status` pode ser `found`, `not_found` ou `error` (com `error` explicando o motivo).
Os números sociais são carregados depois, em segundo plano, por `GET /api/stats?ids=156,1`:

```json
{
  "stats": {
    "156": { "friends": 0, "followers": 69922610, "following": 67852415, "groups": 4 }
  },
  "tookMs": 643
}
```

## Marca

O nome do site é **Idora** (de “ID” + sufixo de app). O logotipo final está em
`brand/logo.webp`, com os recortes em `public/` (`logo-mark.png`, `icon-192.png`,
`icon-512.png`, `apple-touch-icon.png`) e o ícone do Next em `app/icon.png`.

Para gerar um logotipo com uma IA, use o prompt pronto em
[`brand/logo-prompt.md`](brand/logo-prompt.md). As mensagens prontas de
divulgação (WhatsApp, Discord, X, Stories) ficam em
[`brand/share-message.md`](brand/share-message.md).

## Limites

- 50 termos por busca (a interface avisa e lista os nomes excedentes).
- A busca é dividida em blocos de 20 termos para respeitar o limite de subrequests do Cloudflare e não perder datas de criação.
- Os números sociais vêm de `/api/stats?ids=…`, em blocos de 8, sem atrasar a busca principal.
- 60 requisições por minuto por IP (best-effort, em memória).
- Cache de 10 minutos para consultas repetidas.
- A API do Roblox é pública e não exige autenticação.

## Estrutura

```
app/                    páginas e estilos (App Router)
components/             UI (busca, cards, avatares, toasts)
lib/roblox.ts           integração com a API do Roblox
lib/share.ts            mensagem markdown de "Copiar tudo" (Discord)
lib/lookup-api.ts       handler HTTP compartilhado (Next + Pages Function)
lib/stats-api.ts        handler dos números públicos da conta
functions/api/lookup.ts Cloudflare Pages Function da busca
functions/api/stats.ts  Cloudflare Pages Function das estatísticas
wrangler.worker.jsonc   deploy alternativo como Worker (OpenNext)
```
