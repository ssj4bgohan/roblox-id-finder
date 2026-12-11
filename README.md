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

## ⚠️ Aviso

Projeto independente, **não afiliado à Roblox Corporation**. Nomes, avatares e demais dados pertencem aos seus respectivos donos. A busca usa apenas endpoints públicos e não pede login, senha ou cookie de terceiros.
