<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="./assets/banner-dark.svg">
    <img src="./assets/banner-light.svg" width="100%" alt="PlaylistPort">
  </picture>
</p>

<p align="center">
  <picture><source media="(prefers-color-scheme: dark)" srcset="https://img.shields.io/badge/TypeScript-161B22?style=flat-square&logo=typescript&logoColor=E6EDF3"><img src="https://img.shields.io/badge/TypeScript-EFF2F5?style=flat-square&logo=typescript&logoColor=1F2328" height="22" alt="TypeScript"></picture>
  <picture><source media="(prefers-color-scheme: dark)" srcset="https://img.shields.io/badge/Next.js-161B22?style=flat-square&logo=nextdotjs&logoColor=E6EDF3"><img src="https://img.shields.io/badge/Next.js-EFF2F5?style=flat-square&logo=nextdotjs&logoColor=1F2328" height="22" alt="Next.js"></picture>
  <picture><source media="(prefers-color-scheme: dark)" srcset="https://img.shields.io/badge/React-161B22?style=flat-square&logo=react&logoColor=E6EDF3"><img src="https://img.shields.io/badge/React-EFF2F5?style=flat-square&logo=react&logoColor=1F2328" height="22" alt="React"></picture>
  <picture><source media="(prefers-color-scheme: dark)" srcset="https://img.shields.io/badge/PostgreSQL-161B22?style=flat-square&logo=postgresql&logoColor=E6EDF3"><img src="https://img.shields.io/badge/PostgreSQL-EFF2F5?style=flat-square&logo=postgresql&logoColor=1F2328" height="22" alt="PostgreSQL"></picture>
  <picture><source media="(prefers-color-scheme: dark)" srcset="https://img.shields.io/badge/Prisma-161B22?style=flat-square&logo=prisma&logoColor=E6EDF3"><img src="https://img.shields.io/badge/Prisma-EFF2F5?style=flat-square&logo=prisma&logoColor=1F2328" height="22" alt="Prisma"></picture>
</p>

<p align="center">
  <a href="#como-rodar">
    <picture>
      <source media="(prefers-color-scheme: dark)" srcset="./assets/btn-como-rodar-dark.svg">
      <img src="./assets/btn-como-rodar-light.svg" height="40" alt="Como rodar">
    </picture>
  </a>
</p>

> **Suas playlists. Em qualquer lugar.**

Plataforma para **migrar e sincronizar playlists** entre serviços de música. A versão
atual conecta **Spotify** e **YouTube Music**, nas duas direções, com correspondência
inteligente de faixas, revisão manual e sincronização periódica. Interface em
português do Brasil.

A arquitetura já está pronta para Apple Music, Deezer, Tidal e Amazon Music.

## O que ele faz

| Recurso | O que faz |
| --- | --- |
| **🔁&nbsp;Migração** | Assistente em 5 passos: origem → playlist → destino → nova ou existente → revisão. Roda em segundo plano com progresso ao vivo e continua mesmo se você fechar a página. |
| **🎯&nbsp;Correspondência** | Procura cada faixa por cache, ISRC, título, artista, álbum e duração, detecta versões (ao vivo, remix, cover) e dá uma nota de 0 a 100. Na dúvida, você escolhe o candidato, pula ou cola o link. |
| **🔄&nbsp;Sincronização** | Uni ou bidirecional, com remoções opcionais e intervalo configurável. Tem proteção contra loop e operações idempotentes: rodar de novo não duplica nada. |
| **📊&nbsp;Cota do YouTube** | O painel mostra quanto da cota diária já foi usado. Quando ela acaba, a migração pausa e retoma sozinha no dia seguinte. |
| **🧪&nbsp;Sandbox** | Contas simuladas de Spotify e YouTube com um catálogo fictício, para testar o app inteiro **sem nenhuma credencial**. Desligado à força em produção. |
| **🔐&nbsp;Segurança** | Login por OAuth, sem senha. Tokens cifrados com AES-256-GCM e logs que não registram segredos. |

## Stack

| Camada | Tecnologia |
| --- | --- |
| Web | Next.js 16 (App Router), React 19, TypeScript strict, Tailwind CSS v4 |
| API | Route Handlers REST + camada de serviços |
| Banco | PostgreSQL + Prisma 7 |
| Jobs | pg-boss 12 (fila sobre o próprio Postgres), num processo *worker* separado |
| Validação e logs | zod 4 · pino |
| Testes | Vitest 4 — unitários e integração com Postgres real |

## Como rodar

### Pré-requisitos

- **Node.js 20.19+** (testado com Node 24)
- **PostgreSQL 14+** — via Docker ou instalado na máquina

### 1. Clonar e instalar

```sh
git clone https://github.com/Alves-Araujo/PlaylistPort.git
cd PlaylistPort
npm install                 # também roda o prisma generate
cp .env.example .env
```

Gere a chave de criptografia dos tokens e cole em `TOKEN_ENCRYPTION_KEY` no `.env`:

```sh
openssl rand -base64 32
```

### 2. Subir o banco

**Opção A — Docker** (cria os bancos de desenvolvimento e de teste de uma vez):

```sh
docker compose up -d
```

**Opção B — Postgres instalado na máquina.** Crie o usuário e os dois bancos que o
`.env.example` espera:

```sh
psql postgres -c "CREATE ROLE tunebridge WITH LOGIN PASSWORD 'tunebridge' CREATEDB;"
createdb -O tunebridge tunebridge
createdb -O tunebridge tunebridge_test
```

> Os nomes `tunebridge` são o nome interno do banco e ficaram assim de propósito:
> trocá-los quebra qualquer ambiente já configurado.

### 3. Aplicar as migrations e iniciar

```sh
npm run db:migrate
npm run dev                 # web + worker juntos, com a saída prefixada
```

O `npm run dev` sobe **dois processos**: o site e o *worker*, que executa as
migrações e as sincronizações. Sem o worker, as migrações ficam na fila e não andam.
Se preferir separados: `npm run dev:web` e `npm run dev:worker`.

## Acessar

Com o `npm run dev` rodando:

| Endereço | O que abre |
| --- | --- |
| <http://127.0.0.1:3000> | Página inicial |
| <http://127.0.0.1:3000/login> | Entrada — clique em **Testar no sandbox** para usar sem credenciais |
| <http://127.0.0.1:3000/api/health> | Verificação de saúde (`{"status":"ok"}`) |

Use **`127.0.0.1`**, não `localhost`: o Spotify rejeita `localhost` como endereço de
retorno do login.

> **Por que não há um link público?** Em modo de desenvolvimento, o Spotify limita
> o app a **5 usuários** cadastrados manualmente pelo dono, que precisa ser Premium,
> e só libera acesso amplo para empresas com 250 mil usuários ativos por mês. O
> Google impõe limite parecido enquanto o app não passa pela verificação. Por isso o
> PlaylistPort é pensado para **uso pessoal ou self-hosted**. Os detalhes estão em
> [docs/API_FEASIBILITY.md](docs/API_FEASIBILITY.md).

## Conectar contas reais

O sandbox basta para explorar o app. Para migrar playlists de verdade, é preciso
registrar o app no Spotify e no Google e preencher as credenciais no `.env`.

<details>
<summary><b>Spotify</b></summary>

1. Acesse o [Spotify Developer Dashboard](https://developer.spotify.com/dashboard) com
   uma conta **Premium** — em Development Mode, o dono do app precisa ser Premium.
2. **Create app**:
   - *Redirect URI*: `http://127.0.0.1:3000/api/auth/spotify/callback`
     (em produção, `https://SEU_DOMINIO/api/auth/spotify/callback`);
   - *APIs used*: **Web API**.
3. Copie *Client ID* e *Client secret* para `SPOTIFY_CLIENT_ID` e
   `SPOTIFY_CLIENT_SECRET`.
4. Em **User Management**, cadastre nome e e-mail de cada conta que vai usar o app
   (**máximo 5**).
5. O Spotify não tem endpoint de revogação: ao desconectar, o PlaylistPort apaga os
   tokens e mostra o link <https://www.spotify.com/account/apps/>.

</details>

<details>
<summary><b>Google / YouTube</b></summary>

1. No [Google Cloud Console](https://console.cloud.google.com), crie um projeto.
2. **APIs & Services → Library**: habilite a **YouTube Data API v3**.
3. **OAuth consent screen**: tipo *External*, escopos `openid`, `email`, `profile` e
   `https://www.googleapis.com/auth/youtube`, e cadastre as contas em **Test users**.
4. **Credentials → OAuth client ID → Web application**, com o redirect
   `http://127.0.0.1:3000/api/auth/youtube/callback`.
5. Copie as credenciais para `GOOGLE_CLIENT_ID` e `GOOGLE_CLIENT_SECRET`.
6. A conta Google precisa ter um **canal do YouTube** para criar playlists.

Com o consent screen em *Testing*, o token de renovação expira em **7 dias** e o app
pede reconexão.

</details>

<details>
<summary><b>Todas as variáveis de ambiente</b></summary>

Documentadas também em [`.env.example`](.env.example).

| Variável | Obrigatória | Padrão | Descrição |
| --- | --- | --- | --- |
| `APP_URL` | sim | `http://127.0.0.1:3000` | URL pública, base dos redirects. **Não use `localhost`** |
| `DATABASE_URL` | sim | — | Conexão PostgreSQL |
| `TEST_DATABASE_URL` | não | — | Banco dos testes de integração |
| `TOKEN_ENCRYPTION_KEY` | sim | — | 32 bytes em base64 (AES-256-GCM dos tokens) |
| `TOKEN_ENCRYPTION_KEY_PREVIOUS` | não | — | Chaves antigas, separadas por vírgula, para rotação |
| `SANDBOX_MODE` | não | `false` | Habilita o sandbox (sempre desligado em produção) |
| `SPOTIFY_CLIENT_ID` / `SPOTIFY_CLIENT_SECRET` | para Spotify | — | Credenciais do app Spotify |
| `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` | para YouTube | — | Credenciais OAuth do Google |
| `YOUTUBE_DAILY_QUOTA_UNITS` | não | `10000` | Unidades por dia do projeto |
| `YOUTUBE_DAILY_SEARCH_CALLS` | não | `100` | Buscas por dia |
| `YOUTUBE_QUOTA_RESERVE_UNITS` | não | `500` | Reserva para ações interativas |
| `YOUTUBE_SEARCH_RESERVE_CALLS` | não | `5` | Reserva de buscas interativas |
| `SYNC_DEFAULT_INTERVAL_MINUTES` | não | `60` | Intervalo padrão de sincronização |
| `SYNC_MIN_INTERVAL_MINUTES` | não | `15` | Intervalo mínimo permitido |
| `SYNC_SCHEDULER_CRON` | não | `*/5 * * * *` | Frequência do agendador |
| `WORKER_MIGRATION_CONCURRENCY` | não | `2` | Migrações simultâneas por worker |
| `WORKER_SYNC_CONCURRENCY` | não | `2` | Sincronizações simultâneas por worker |
| `AI_PROVIDER` | não | `none` | `none` ou `openai` |
| `OPENAI_API_KEY` / `AI_MODEL` / `AI_BASE_URL` | se IA | — | Provedor compatível com Chat Completions |
| `DATA_RETENTION_DAYS` | não | `30` | Retenção de dados do YouTube |
| `LOG_LEVEL` | não | `info` | `debug`, `info`, `warn`, `error` |

</details>

## Testes

São **112 testes**: 107 unitários e 5 de integração com Postgres real.

```sh
npm test                    # unitários (a integração é pulada sem TEST_DATABASE_URL)
npm run typecheck
npm run lint
```

Para rodar também a integração, aponte `TEST_DATABASE_URL` para o banco de teste no
`.env` e aplique as migrations nele:

```sh
node scripts/prepare-test-db.mjs
npm run test:integration
```

A cobertura inclui normalização e nota da correspondência, o planejador e o motor de
sincronização (loops, duplicação, falha no meio e nova tentativa), migrações com cota
esgotada e retomada sem duplicar, os adapters de Spotify e YouTube com HTTP simulado,
criptografia, redação de logs e o controle de cota concorrente.

## Arquitetura em 1 minuto

- **Web** (Next.js): interface e API. Só **enfileira** trabalho.
- **Worker** (`npm run worker`): executa migrações, ciclos de sincronização, o
  agendador e a limpeza de dados antigos.
- **Adapters** (`MusicPlatformAdapter`) isolam cada plataforma — o resto do código só
  conhece tipos normalizados. Plataforma nova é um adapter novo.
- **TrackMatcher** é puro e testável. O **SyncEngine** guarda um registro por par de
  playlists para não entrar em loop.

O desenho completo, com o porquê de cada decisão, está em
[ARCHITECTURE.md](ARCHITECTURE.md).

## Build e deploy

```sh
npm run build               # prisma generate + next build
npm start                   # servidor web
npm run worker              # processo de segundo plano (obrigatório)
```

| Componente | Onde hospedar |
| --- | --- |
| Web (Next.js) | Vercel, Railway, Render, Fly |
| Worker | Railway, Render (Background Worker), Fly ou VM — **não** serverless |
| PostgreSQL | Neon, Supabase, Railway, RDS |

Antes de subir: `APP_URL` com HTTPS e os redirects atualizados no Spotify e no
Google; `npm run db:deploy` no pipeline; a mesma `TOKEN_ENCRYPTION_KEY` na web e no
worker; e a política de privacidade em `/privacy` revisada.

## Limitações das APIs

Resumo. A análise completa, com fontes, está em
[docs/API_FEASIBILITY.md](docs/API_FEASIBILITY.md).

| Limitação | Como o PlaylistPort lida |
| --- | --- |
| **Spotify:** 5 usuários em modo de desenvolvimento | Uso pessoal ou self-hosted |
| **Spotify:** só lê faixas de playlists próprias ou colaborativas | Marca as outras como "não legível" |
| **Spotify:** proíbe enviar conteúdo a modelos de IA | IA bloqueada em qualquer par com Spotify |
| **YouTube Music:** não tem API oficial | Usa a YouTube Data API e prefere os vídeos "Topic" oficiais |
| **YouTube:** 100 buscas e 10.000 unidades por dia, **por projeto** | Controle de cota, pausa e retomada, cache global e link manual |
| **YouTube:** não tem ISRC | Correspondência por metadados e duração, com revisão manual |
| **Ambas:** sem webhooks de playlist | Sincronização por consulta periódica, não em tempo real |
| **YouTube:** dados guardados por no máximo 30 dias | Rotina diária de limpeza |

## Estrutura

```
prisma/                 schema e migrations
scripts/                dev.mjs (web + worker), bancos de teste
src/app/                páginas (início, login, painel...) e API (/api/*)
src/components/         interface: ui, shell, migração, sincronização, playlists
src/domain/             tipos e erros de domínio, sem I/O
src/server/
  auth/                 sessão e fluxo OAuth
  jobs/                 filas pg-boss, handlers e retenção
  matching/             normalização, similaridade, nota e TrackMatcher
  migration/            MigrationRunner
  platforms/            adapters: spotify, youtube e sandbox
  quota/                controle de cota do YouTube
  services/             casos de uso
  sync/                 planejador e SyncEngine
src/worker/             ponto de entrada do worker
tests/                  unit · integration
```

> O nome do produto fica em `src/lib/brand.ts` — para renomear, basta alterar ali.

## Roadmap

| Versão | Escopo | Status |
| --- | --- | --- |
| **V1** | Spotify ↔ YouTube, migração manual | ✅ implementado |
| **V2** | Sincronização bidirecional | ✅ implementado |
| **V3** | Correspondência assistida por IA | 🟡 pronta, bloqueada para Spotify por política |
| **V4** | Apple Music | ⏳ planejado |
| **V5** | Deezer | ⏳ planejado |
| **V6** | Tidal | ⏳ planejado |
| **V7** | Amazon Music | ⏳ planejado |
