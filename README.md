# Roblox ID Finder

Encontre o **ID de qualquer conta do Roblox** a partir do nome de usuário — ou o contrário. Uma interface moderna, em português, feita para buscar em lote, copiar rápido e organizar resultados.

**Site ao vivo:** https://roblox-id-finder-mu.vercel.app

![Next.js](https://img.shields.io/badge/Next.js-16-black?logo=nextdotjs)
![TypeScript](https://img.shields.io/badge/TypeScript-5.9-3178c6?logo=typescript&logoColor=white)
![Deploy](https://img.shields.io/badge/deploy-Vercel-black?logo=vercel)

## ✨ O que tem

- **Busca em lote** — cole até 50 nomes (vírgula, espaço ou uma por linha) e receba todos de uma vez. IDs numéricos também funcionam.
- **Dados reais da API pública do Roblox** — perfil, nome de exibição, bio, data de criação e avatar (headshot).
- **Cópia instantânea** — copie um ID, use o chip do ID ou copie todos de uma vez.
- **Exportação** — CSV (pronto para Excel), JSON completo ou lista de IDs em `.txt`.
- **Favoritos e histórico** — salvos no `localStorage`, sem login e sem servidor.
- **Tema claro/escuro**, animações discretas e layout responsivo.
- **Atalhos**: `/` foca a busca, `Ctrl/Cmd + Enter` busca, `Esc` fecha menus.
- **Fallback inteligente** — cada conta sem thumbnail ganha um avatar "blocky" gerado localmente; falhas de rede recebem tratamento amigável.
- **Contas verificadas** — o selo oficial do Roblox (`hasVerifiedBadge`) aparece ao lado do nome quando existe.
- **Modo demonstração** — quando o ambiente de desenvolvimento não tem acesso à API do Roblox, a interface mostra perfis fictícios com um aviso claro. Em produção o fallback fica desligado (a menos que `ALLOW_DEMO_FALLBACK=1`), para nunca exibir dados inventados como se fossem reais.

## 🧱 Stack

| Camada | Tecnologia |
| --- | --- |
| Framework | Next.js 16 (App Router, Turbopack) |
| UI | React 19 + TypeScript |
| Estilo | CSS autoral (design tokens, glass, aurora) |
| Fontes | Inter Variable + JetBrains Mono (self-hosted via Fontsource) |
| API | Route Handler `POST /api/lookup` com cache em memória e retry |

Sem bibliotecas de UI e sem imagens externas: tipografia, cores, ícones e avatares são todos locais.

## 🚀 Rodando localmente

```bash
npm install
npm run dev
# http://localhost:3000
```

Build de produção:

```bash
npm run build
npm start
```

> A API do Roblox é pública, mas exige saída de rede. Em desenvolvimento sem internet, a aplicação entra no modo demonstração. Para permitir esse fallback também em produção, defina `ALLOW_DEMO_FALLBACK=1`.

## 🔌 API

O front-end conversa com um proxy interno para evitar CORS e centralizar cache, timeout e retries.

```http
POST /api/lookup
Content-Type: application/json

{ "terms": ["Roblox", "Builderman", "3042556495"] }
```

```http
GET /api/lookup?terms=Roblox,Builderman
```

Resposta:

```json
{
  "mode": "live",
  "tookMs": 412,
  "results": [
    {
      "query": "Roblox",
      "status": "found",
      "user": {
        "id": 1,
        "name": "Roblox",
        "displayName": "Roblox",
        "created": "2006-02-27T21:06:40.3Z",
        "description": "The official Roblox account.",
        "avatar": "https://tr.rbxcdn.com/...",
        "profileUrl": "https://www.roblox.com/users/1/profile"
      }
    }
  ]
}
```

`status` pode ser `found`, `not_found` ou `error`. O servidor aceita até 50 termos por busca, aplica cache de 10 minutos para leituras e limita 60 requisições por minuto por IP.

## 📁 Estrutura

```
app/
  api/lookup/route.ts   # proxy + validação + rate limit
  layout.tsx            # metadata, fontes, tema inicial
  page.tsx              # entrada da aplicação
  globals.css           # design system completo
components/
  id-finder-app.tsx     # estado, busca, abas e atalhos
  result-card.tsx       # cartão de conta encontrada / não encontrada
  user-avatar.tsx       # thumbnail com fallback local
  icons.tsx             # ícones SVG inline
  toast-stack.tsx       # avisos
lib/
  roblox.ts             # cliente da API do Roblox (server-side)
  demo.ts               # dados de demonstração
  avatar.ts             # gerador de avatares SVG determinísticos
  format.ts             # parsing, datas, CSV, clipboard
  types.ts              # tipos compartilhados
```

## ☁️ Deploy na Vercel

O projeto é um Next.js padrão — basta importar o repositório na Vercel (framework detectado automaticamente) e publicar. Nenhuma variável de ambiente é necessária. O site deste repositório está publicado em https://roblox-id-finder-mu.vercel.app.

```bash
vercel --prod
```

## ☁️ Deploy na Cloudflare (Workers + OpenNext)

> **Atenção:** não use a tela de *Build configurations* do **Cloudflare Pages** para este projeto. O adapter `@cloudflare/next-on-pages` suporta apenas Next.js `<= 15.5.2`, e este app usa **Next.js 16.5.1** com uma rota dinâmica (`/api/lookup`). O caminho suportado pela Cloudflare para Next.js moderno é **Workers + OpenNext**.

O repositório já vem configurado:

- `open-next.config.ts` — configuração do OpenNext
- `wrangler.jsonc` — Worker `roblox-id-finder`, assets e `nodejs_compat`
- `public/_headers` — cache imutável para `/_next/static/*`
- Scripts: `cf:build`, `cf:preview`, `cf:deploy`

### Pelo dashboard (Workers Builds)

1. Cloudflare Dashboard → **Workers & Pages** → **Create** → **Worker** → **Connect to Git** (ou "Import a repository").
2. Selecione o repositório `ssj4bgohan/roblox-id-finder` e a branch `main`.
3. **Build command:** `npm run cf:build`
4. **Deploy command:** `npx wrangler deploy`
5. Em *Variables and Secrets*, adicione `NODE_VERSION=22` se o build reclamar da versão do Node.
6. Salve. A URL será algo como `https://roblox-id-finder.SEUSUBDOMINIO.workers.dev`.

### Pela CLI

```bash
npx wrangler login
npm run cf:deploy
```

Para testar o bundlelocalmente antes de publicar:

```bash
npm run cf:preview   # build + wrangler dev
```

### Erro comum: `Output directory "npx wrangler deploy" not found`

Se o log do build terminar com:

```text
Error: Output directory "npx wrangler deploy" not found.
Failed: build output directory not found
```

o projeto foi criado como **Pages**, e o comando de deploy foi colado no campo **"Diretório de saída da build"**. O Pages só publica arquivos estáticos e **não executa Workers**.

Correção:

1. Abandone (ou exclua) esse projeto de Pages.
2. Crie um **Worker**: *Workers & Pages → Create → Worker → Connect to Git*.
3. Em **Build command**, use `npm run cf:build`.
4. Em **Deploy command**, use `npx wrangler deploy`.
5. Não existe "Build output directory" no Workers Builds — o Wrangler usa o `wrangler.jsonc` do repositório.

O log `Checking for configuration in a Wrangler configuration file (BETA)` + `pages_build_output_dir` também é assinatura do Pages. No Worker, o `wrangler.jsonc` é lido normalmente.

### Caminho mais rápido (sem dashboard)

Na sua máquina, com Node 22:

```bash
git clone https://github.com/ssj4bgohan/roblox-id-finder.git
cd roblox-id-finder
npm install
npx wrangler login
npm run cf:deploy
```

Isso compila com OpenNext e publica o Worker direto na sua conta.

> O cache de 10 min e o rate limit vivem na memória de cada isolate do Worker. Para escala, troque por KV/Durable Objects. A Vercel continua sendo uma opção de deploy; a Cloudflare é uma alternativa.

## ⚠️ Aviso

Projeto independente, **não afiliado à Roblox Corporation**. Nomes, avatares e demais dados pertencem aos seus respectivos donos. A busca usa apenas endpoints públicos e não pede login, senha ou cookie de terceiros.
