# PlaylistPort

**Suas playlists. Em qualquer lugar.** Migre e sincronize playlists entre serviços de música. Interface em português do Brasil.

A V1 conecta **Spotify** e **YouTube Music** (via YouTube Data API): migração manual nas duas direções, matching inteligente com revisão manual e sincronização bidirecional por polling. A arquitetura está pronta para Apple Music, Deezer, Tidal e Amazon Music.

> O nome do produto fica em `src/lib/brand.ts`. Para renomear, basta alterar ali.

- [Arquitetura](ARCHITECTURE.md)
- [Viabilidade e limitações das APIs](docs/API_FEASIBILITY.md)

---

## Sumário
- [Funcionalidades](#funcionalidades)
- [Stack](#stack)
- [Arquitetura em 1 minuto](#arquitetura-em-1-minuto)
- [Requisitos](#requisitos)
- [Instalação rápida (sandbox, sem credenciais)](#instalação-rápida-sandbox-sem-credenciais)
- [Variáveis de ambiente](#variáveis-de-ambiente)
- [Configurar Spotify OAuth](#configurar-spotify-oauth)
- [Configurar Google / YouTube OAuth](#configurar-google--youtube-oauth)
- [Executar localmente](#executar-localmente)
- [Testes](#testes)
- [Build e deploy](#build-e-deploy)
- [Limitações conhecidas das APIs](#limitações-conhecidas-das-apis)
- [Estrutura de pastas](#estrutura-de-pastas)
- [Roadmap](#roadmap)

## Funcionalidades
- Landing page, login via OAuth (sem senha) e modo sandbox para desenvolvimento.
- Dashboard com plataformas conectadas, migrações recentes, syncs ativos e uso da cota do YouTube.
- **Migração** em 5 passos (origem → playlist → destino → nova ou existente → revisão), executada em background com progresso ao vivo. Continua mesmo se a página for fechada.
- **Matching** por cache, ISRC, título, artista, álbum, duração e detecção de versões (live, remix, cover…), com score de 0 a 100. Revisão manual: escolher candidato, pular ou colar um link. Ou, ao iniciar, escolher **aceitar automaticamente a primeira opção** (as divergências já entram na ordem original).
- **IA opcional** apenas para desempate, com gate por política de plataforma. Bloqueada para dados do Spotify.
- **Sync** bidirecional ou unidirecional, com remoções opcionais, intervalo configurável, anti-loop e idempotência. Pausar, retomar, executar agora e excluir.
- Histórico, notificações, configurações (tema, limiar de auto-aceite, IA) e exclusão de conta.
- Tratamento de cota esgotada, rate limit, token expirado, playlist removida e falhas parciais.
- Logs estruturados sem segredos, retenção automática de dados, dark mode, responsivo e acessível.

## Stack
| Camada | Tecnologia |
|---|---|
| Web | Next.js 16 (App Router), React 19, TypeScript strict, Tailwind CSS v4, lucide-react, next-themes |
| API | Route Handlers REST + camada de serviços |
| Banco | PostgreSQL + Prisma 7 (driver adapter `pg`) |
| Jobs | pg-boss 12 (fila sobre Postgres) em processo worker separado |
| Validação | zod 4 |
| Logs | pino (JSON) |
| Testes | Vitest 4 (unitários + integração com Postgres) |

## Arquitetura em 1 minuto
- **Web** (Next.js): UI e API. Só enfileira trabalho.
- **Worker** (`npm run worker`): migrações, ciclos de sync, agendador e retenção.
- **Adapters** (`MusicPlatformAdapter`) isolam cada plataforma. O restante do código só conhece tipos normalizados.
- **TrackMatcher** puro e testável. **SyncEngine** usa um ledger por par de playlists e operações idempotentes para evitar loops.
- Detalhes em [ARCHITECTURE.md](ARCHITECTURE.md).

## Requisitos
- Node.js **20.19+** (testado com Node 24)
- PostgreSQL **14+** (Docker Compose incluso)
- Para uso real: app no Spotify Developer Dashboard e projeto no Google Cloud (ver abaixo)

## Instalação rápida (sandbox, sem credenciais)
```bash
git clone <repo> tunebridge && cd tunebridge
npm install                      # também roda `prisma generate`
cp .env.example .env
openssl rand -base64 32          # cole em TOKEN_ENCRYPTION_KEY no .env
docker compose up -d             # Postgres em 127.0.0.1:5432 (+ banco tunebridge_test)
npm run db:migrate               # aplica as migrations
npm run dev                      # web em http://127.0.0.1:3000 + worker
```
Abra **http://127.0.0.1:3000/login** e clique em **Testar no sandbox**. O sandbox cria um usuário com contas simuladas de Spotify e YouTube, preenchidas com um catálogo **fictício**. Ele exercita todos os casos de matching (confiável, provável, revisão, não encontrado), além de migração, sync, pausa e simulação de mudanças. Nenhuma API externa é chamada, e o sandbox é desativado automaticamente com `NODE_ENV=production`.

> Sem Docker: aponte `DATABASE_URL` para qualquer Postgres acessível.

## Variáveis de ambiente
Todas estão documentadas em [`.env.example`](.env.example).

| Variável | Obrigatória | Padrão | Descrição |
|---|---|---|---|
| `APP_URL` | sim | `http://127.0.0.1:3000` | URL pública. Base dos redirect URIs. **Não use `localhost`** (o Spotify rejeita) |
| `DATABASE_URL` | sim | — | Conexão PostgreSQL |
| `TEST_DATABASE_URL` | não | — | Banco dos testes de integração |
| `TOKEN_ENCRYPTION_KEY` | sim | — | 32 bytes em base64 (AES-256-GCM dos tokens) |
| `TOKEN_ENCRYPTION_KEY_PREVIOUS` | não | — | Chaves antigas, separadas por vírgula, para rotação |
| `SANDBOX_MODE` | não | `false` | Habilita o sandbox (sempre desligado em produção) |
| `SPOTIFY_CLIENT_ID` / `SPOTIFY_CLIENT_SECRET` | para Spotify | — | Credenciais do app Spotify |
| `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` | para YouTube | — | Credenciais OAuth do Google |
| `YOUTUBE_DAILY_QUOTA_UNITS` | não | `10000` | Unidades por dia do projeto |
| `YOUTUBE_DAILY_SEARCH_CALLS` | não | `100` | Buscas por dia (bucket separado desde jun/2026) |
| `YOUTUBE_QUOTA_RESERVE_UNITS` | não | `500` | Reserva para ações interativas |
| `YOUTUBE_SEARCH_RESERVE_CALLS` | não | `5` | Reserva de buscas interativas |
| `SYNC_DEFAULT_INTERVAL_MINUTES` | não | `60` | Intervalo padrão de sync |
| `SYNC_MIN_INTERVAL_MINUTES` | não | `15` | Intervalo mínimo permitido |
| `SYNC_SCHEDULER_CRON` | não | `*/5 * * * *` | Frequência do agendador |
| `WORKER_MIGRATION_CONCURRENCY` | não | `2` | Migrações simultâneas por worker |
| `WORKER_SYNC_CONCURRENCY` | não | `2` | Syncs simultâneos por worker |
| `AI_PROVIDER` | não | `none` | `none` ou `openai` |
| `OPENAI_API_KEY` / `AI_MODEL` / `AI_BASE_URL` | se IA | — | Provider compatível com Chat Completions |
| `DATA_RETENTION_DAYS` | não | `30` | Retenção de dados do YouTube (máx. recomendado: 30) |
| `LOG_LEVEL` | não | `info` | `debug`, `info`, `warn`, `error` |

## Configurar Spotify OAuth
1. Acesse <https://developer.spotify.com/dashboard> com uma conta **Premium**. Em Development Mode, o dono do app precisa ser Premium.
2. **Create app**:
   - *Redirect URIs*: `http://127.0.0.1:3000/api/auth/spotify/callback`. Em produção, `https://SEU_DOMINIO/api/auth/spotify/callback`.
   - *APIs used*: **Web API**.
3. Copie *Client ID* e *Client secret* para `SPOTIFY_CLIENT_ID` e `SPOTIFY_CLIENT_SECRET`.
4. Em **User Management**, adicione nome e e-mail de cada conta que vai usar o app (**máximo 5** em Development Mode).
5. Escopos solicitados: `playlist-read-private playlist-read-collaborative playlist-modify-public playlist-modify-private`.
6. O Spotify não oferece endpoint de revogação. Ao desconectar, o PlaylistPort apaga os tokens e mostra o link <https://www.spotify.com/account/apps/>.

## Configurar Google / YouTube OAuth
1. Em <https://console.cloud.google.com>, crie um projeto.
2. **APIs & Services → Library**: habilite **YouTube Data API v3**.
3. **OAuth consent screen** (Google Auth Platform):
   - tipo *External*; preencha nome, e-mail de suporte e domínios;
   - escopos: `openid`, `email`, `profile`, `https://www.googleapis.com/auth/youtube`;
   - **Test users**: adicione as contas Google que vão testar.
4. **Credentials → Create credentials → OAuth client ID → Web application**:
   - *Authorized redirect URIs*: `http://127.0.0.1:3000/api/auth/youtube/callback`, e o equivalente HTTPS em produção.
5. Copie as credenciais para `GOOGLE_CLIENT_ID` e `GOOGLE_CLIENT_SECRET`.
6. A conta Google precisa ter um **canal do YouTube** para criar playlists.

Observações importantes:
- Com o consent screen em **Testing**, o refresh token expira em **7 dias**. O app pede reconexão.
- `youtube` é um escopo **sensível**. Para lançamento público é preciso passar pela verificação do Google, e apps não verificados ficam limitados a 100 usuários.
- Para ampliar a cota: formulário *YouTube API Services – Quota extension* (exige compliance audit).

## Executar localmente
```bash
npm run dev          # web (127.0.0.1:3000) + worker, com saída prefixada
# ou separadamente:
npm run dev:web
npm run dev:worker
```
Outros comandos úteis:
```bash
npm run db:migrate   # nova migration em desenvolvimento
npm run db:deploy    # aplica migrations (CI/produção)
npm run typecheck
npm run lint
```
Logs são JSON. Para leitura humana: `npm run worker | npx pino-pretty`.

## Testes
```bash
npm test                                   # unitários + integração (pula integração sem TEST_DATABASE_URL)
node scripts/prepare-test-db.mjs           # aplica migrations no TEST_DATABASE_URL
npm run test:integration                   # só integração (Postgres real)
```
Cobertura principal:
- `tests/unit/matching`: normalização, score, versões, ISRC, cache, ambiguidade e gate de IA.
- `tests/unit/sync`: diff, planner, reconciliação e engine (loops, duplicação, remoção, crash e retry).
- `tests/unit/migration`: falhas parciais, pausa por cota, retomada sem duplicar, revisão e cancelamento.
- `tests/unit/platforms`: adapters Spotify e YouTube com HTTP simulado (paginação, refresh, cota, erros) e parsers.
- `tests/unit/lib` e `quota`: retry/backoff, criptografia, redação de logs, ledger de cota e fuso/DST.
- `tests/integration`: stores Prisma, cota atômica concorrente, idempotência de operações, sync e migração completos com Postgres.

## Build e deploy
```bash
npm run build        # prisma generate + next build
npm start            # servidor web
npm run worker       # processo de background (obrigatório)
```

**Topologia recomendada**
| Componente | Onde |
|---|---|
| Web (Next.js) | Vercel, Railway, Render, Fly |
| Worker | Railway, Render (Background Worker), Fly, VM — **não** serverless |
| PostgreSQL | Neon, Supabase, Railway, RDS |

Checklist de produção:
1. `APP_URL` com HTTPS; atualizar os redirect URIs no Spotify e no Google.
2. `npm run db:deploy` no pipeline antes de subir web e worker.
3. `TOKEN_ENCRYPTION_KEY` forte e igual em web e worker.
4. `SANDBOX_MODE` desligado (ele é forçado a `false` em produção de qualquer forma).
5. Publicar a política de privacidade (`/privacy` é um modelo; revise com o jurídico).
6. Healthcheck: `GET /api/health`.
7. Com PgBouncer em modo transaction, use uma conexão direta (session) para o worker, por causa do pg-boss.

## Limitações conhecidas das APIs
Resumo. A análise completa, com trechos e fontes, está em [docs/API_FEASIBILITY.md](docs/API_FEASIBILITY.md).

| Limitação | Impacto | Como o PlaylistPort lida |
|---|---|---|
| **Spotify Development Mode:** 5 usuários, dono Premium; Extended Quota só para empresas com 250k MAU | Não viabiliza SaaS público sem acordo comercial | Self-hosted ou uso pessoal; documentado |
| **Spotify:** itens só de playlists próprias ou colaborativas | Não migra playlists seguidas ou editoriais | UI marca como "não legível" |
| **Spotify:** busca com `limit` ≤ 10 | Menos candidatos por busca | Até 2 consultas por faixa |
| **Spotify:** remoção por URI remove todas as ocorrências | Duplicatas não são preservadas no sync | Sync trata playlists como conjuntos |
| **Ambas:** "data de adição" gravada com precisão de segundos | Faixas adicionadas juntas empatam ao ordenar por "mais recentes" | A migração adiciona uma faixa por vez (~1 s de intervalo), da mais antiga para a mais nova, na posição original |
| **Spotify:** proíbe enviar conteúdo a modelos de IA | IA indisponível em pares com Spotify | Gate `AI_DATA_POLICIES` |
| **YouTube Music:** sem API oficial | Faixas são vídeos do YouTube | YouTube Data API; prefere vídeos "Topic" oficiais |
| **YouTube:** 100 buscas/dia + 10.000 unidades/dia **por projeto** | ~100 faixas novas por dia rumo ao YouTube | Ledger de cota, pausa e retomada, cache global, link manual |
| **YouTube:** sem ISRC | Matching só por metadados e duração | Score com penalidades de versão e revisão manual |
| **Ambas:** sem webhooks de playlist | Sync não é em tempo real | Polling com intervalo mínimo e `snapshot_id` |
| **Google:** escopo sensível; Testing expira refresh em 7 dias | Reconexões frequentes em teste | Estado `REAUTH_REQUIRED` + notificação |
| **YouTube:** dados guardados por no máx. 30 dias | Cache e histórico detalhado expiram | Job diário de retenção |

## Estrutura de pastas
```
prisma/                 schema.prisma, migrations
scripts/                dev.mjs (web+worker), prepare-test-db.mjs
src/app/                páginas (landing, login, (app)/*) e API (/api/*)
src/components/         ui/, shell/, marketing/, migration/, sync/, playlists/, ...
src/domain/             tipos e erros de domínio (sem I/O)
src/hooks/              hooks de cliente
src/lib/                env, http, crypto, logger, formatação, tipos da API
src/server/
  ai/                   AIProvider, OpenAIProvider, política de dados
  auth/                 sessão e fluxo OAuth
  http/                 helpers de route handlers
  jobs/                 filas pg-boss, handlers, retenção
  matching/             normalize, similarity, scorer, TrackMatcher, cache
  migration/            MigrationRunner e stores
  platforms/            adapters (spotify, youtube, sandbox), registry, tokens
  quota/                QuotaLedger e store Prisma
  services/             casos de uso e DTOs
  sync/                 planner, SyncEngine e stores
src/worker/             entrypoint do worker
tests/unit · tests/integration
docs/API_FEASIBILITY.md · ARCHITECTURE.md
```

## Roadmap
| Versão | Escopo | Status |
|---|---|---|
| **V1** | Spotify → YouTube e YouTube → Spotify, migração manual | ✅ implementado |
| **V2** | Sincronização bidirecional | ✅ implementado (polling; sujeito às cotas) |
| **V3** | Matching assistido por IA | 🟡 arquitetura pronta; bloqueada para Spotify por política |
| **V4** | Apple Music (MusicKit; exige Apple Developer Program e user token) | ⏳ planejado |
| **V5** | Deezer | ⏳ planejado |
| **V6** | Tidal | ⏳ planejado |
| **V7** | Amazon Music | ⏳ planejado |

Próximos passos técnicos sugeridos:
- Escopo incremental no Google (readonly primeiro, escrita só ao migrar para o YouTube).
- Paginação da lista de itens em migrações muito grandes.
- Revalidação periódica de mapeamentos do YouTube via `videos.list` (1 unidade por 50 ids).
- Auditoria de cota do YouTube e pedido de Extended Quota no Spotify, se virar produto comercial.
