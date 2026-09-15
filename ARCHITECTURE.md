# Arquitetura do PlaylistPort

Este documento explica como o sistema é organizado, por que cada decisão foi tomada e como estendê-lo.
As limitações das APIs que motivaram várias dessas decisões estão em [`docs/API_FEASIBILITY.md`](docs/API_FEASIBILITY.md).

## Visão geral

```mermaid
flowchart LR
  subgraph Browser
    UI[Next.js pages<br/>React client components]
  end
  subgraph Web["Web process (Next.js)"]
    API[Route handlers /api/*]
    SVC[Services]
  end
  subgraph Worker["Worker process (tsx)"]
    JOBS[pg-boss handlers]
    RUN[MigrationRunner]
    ENG[SyncEngine]
  end
  subgraph Core["Domain core (framework-free)"]
    MATCH[TrackMatcher]
    PLAN[Sync planner]
    ADP[MusicPlatformAdapter]
  end
  DB[(PostgreSQL<br/>Prisma + pg-boss)]
  SP[Spotify Web API]
  YT[YouTube Data API v3]
  AI[AIProvider (optional)]

  UI -->|fetch JSON| API --> SVC
  SVC -->|enqueue| DB
  JOBS -->|dequeue| DB
  JOBS --> RUN & ENG
  RUN & ENG --> MATCH & ADP
  ENG --> PLAN
  SVC --> ADP
  ADP --> SP & YT
  MATCH -. ambiguous only .-> AI
  SVC & RUN & ENG --> DB
```

- **Dois processos**: o web (Next.js) atende a UI e a API e só **enfileira** trabalho. O worker processa migrações, ciclos de sync, o agendador e a retenção de dados. As plataformas serverless (Vercel) não mantêm processos longos, então o worker roda à parte (Railway, Render, Fly, VM).
- **Postgres é a única infraestrutura**. O pg-boss implementa a fila sobre o mesmo banco, com retry, backoff, cron e singleton, e dispensa Redis.

## Camadas e pastas

| Camada | Pasta | Regra |
|---|---|---|
| Domínio | `src/domain` | Tipos e erros puros. Sem I/O. Importável no cliente |
| Utilitários | `src/lib` | HTTP com retry, crypto, logger, env, formatação |
| Integrações | `src/server/platforms` | Adapters e OAuth por plataforma. **Único lugar que conhece Spotify e YouTube** |
| Matching | `src/server/matching` | Normalização, similaridade, score e cache de mapeamentos |
| IA | `src/server/ai` | `AIProvider`, implementação OpenAI e gate de política |
| Migração | `src/server/migration` | Runner reentrante e store (porta + Prisma + memória) |
| Sync | `src/server/sync` | Planner puro, engine e store (porta + Prisma + memória) |
| Cota | `src/server/quota` | Ledger atômico de cota por plataforma |
| Jobs | `src/server/jobs` | Filas, handlers e retenção |
| Serviços | `src/server/services` | Casos de uso chamados pela API e pelas páginas; DTOs |
| Auth | `src/server/auth` | Sessão e fluxo OAuth |
| HTTP | `src/server/http` | Envelope de resposta, erros, CSRF e parse de params |
| UI | `src/app`, `src/components`, `src/hooks` | Páginas finas; lógica de negócio fica no servidor |
| Worker | `src/worker` | Entrypoint do processo de background |

As regras de negócio críticas (matcher, planner, engine, runner) dependem de **portas** (`SyncStore`, `MigrationStore`, `MappingCache`, `QuotaStore`, `SandboxStore`). Por isso são testadas em memória e, nos testes de integração, com Postgres real.

## Adapter pattern

```ts
interface MusicPlatformAdapter {
  platform; capabilities;
  getUser(); getPlaylists(); getPlaylist(id); getPlaylistTracks(id); getPlaylistSnapshotToken(id);
  createPlaylist(input); updatePlaylist(id, input);
  addTracks(id, tracks); removeTracks(id, entries);
  searchTracks(query, { limit }); getTrack(id); parseTrackUrl(url);
}
interface PlatformAuthProvider { buildAuthorizationUrl; exchangeCode; refresh; revoke; fetchAccount }
```

- `authenticate()` do requisito corresponde ao **`PlatformAuthProvider`**. Ele é separado do adapter porque roda antes de existir uma conexão com tokens.
- **`PlatformCapabilities`** descreve as diferenças que o restante do sistema precisa respeitar sem conhecer a plataforma: busca por ISRC, tamanho de lote, remoção por faixa ou por entrada, visibilidades suportadas, token de mudança barato, buscas permitidas por faixa e concorrência recomendada.
- **`PlaylistEntry.itemRef`** abstrai o identificador de remoção: URI no Spotify, `playlistItemId` no YouTube.
- **`registry.ts`** é o único ponto que instancia implementações concretas.
- **`SandboxAdapter`** imita as mesmas capabilities e semânticas sobre dados fictícios, para desenvolvimento local. Fica desativado em produção.

### Como adicionar uma plataforma (ex.: Deezer)
1. Criar `src/server/platforms/deezer/` com `DeezerAuthProvider` e `DeezerAdapter`, declarando `capabilities` corretas.
2. Registrar ambos em `registry.ts`, marcar `available: true` em `PLATFORM_INFO` e adicionar as variáveis ao `env.ts` e ao `.env.example`.
3. Revisar os termos e atualizar `AI_DATA_POLICIES` (o padrão é bloqueado).
4. Nenhuma mudança de schema, matcher, runner ou engine é necessária.

## Matching (`TrackMatcher`)

Pipeline para cada faixa de origem:

1. **Cache de mapeamentos** (`TrackMapping`): primeiro a escolha do usuário, depois o cache global de matches com score ≥ 90. No YouTube expira em 30 dias.
2. **Candidatos locais**: faixas que já estão na playlist de destino. Não fazem chamada de API.
3. **ISRC**, se a origem tiver e o destino suportar busca por ISRC.
4. **Busca por metadados**, limitada por `maxSearchQueriesPerTrack` (1 no YouTube por causa da cota).
5. **Score determinístico** de cada candidato (`scorer.ts`):
   - normalização: acentos latinos, pontuação, `&`→`and`, créditos "feat.", ruído como "(Official Video)" e sufixos de canal ("- Topic", "VEVO");
   - similaridade: título (token set/sort + Levenshtein), artista (melhor par ou menção no título do vídeo), duração (faixas de tolerância) e álbum;
   - pesos: título 0,45 · artista 0,30 · duração 0,20 · álbum 0,05. Componentes ausentes são redistribuídos;
   - penalidades de versão: live, remix, cover, acústico, sped up etc. presentes em só um lado;
   - travas: artista < 0,5 → no máximo 60; título < 0,6 → no máximo 45; sem duração → no máximo 89 (nunca "muito confiável"); ISRC igual → 100.
6. **Classificação**, com o limiar configurável por usuário (padrão 75):
   - ≥ limiar e sem ambiguidade → `MATCHED`;
   - ≥ 50 → `NEEDS_REVIEW`, o usuário escolhe entre os candidatos, pula ou cola um link;
   - < 50 → `NOT_FOUND`.
   - Com `reviewMode = AUTO_ACCEPT` (escolhido no início da migração), `NEEDS_REVIEW` usa a melhor candidata na hora e entra na fase de adição com as demais. `NOT_FOUND` nunca é aceito automaticamente.
   - Ambiguidade: os dois melhores ficam a até 3 pontos um do outro e abaixo de 90.
7. **IA opcional** apenas para desempate entre candidatos ambíguos, com três condições: (a) o usuário ativou, (b) há provider configurado, (c) `evaluateAiPolicy` permite **todas** as plataformas envolvidas. A IA recebe só título, artistas, álbum e duração, e não pode elevar um candidato acima do que os metadados sustentam.

| Score | Significado |
|---|---|
| 90–100 | Muito confiável |
| 75–89 | Provável (contado como *alternative match*) |
| 50–74 | Incerto → revisão |
| < 50 | Nunca selecionado automaticamente |

## Migração

```mermaid
stateDiagram-v2
  [*] --> QUEUED
  QUEUED --> RUNNING: worker picks job
  RUNNING --> COMPLETED
  RUNNING --> WAITING_QUOTA: QuotaExceededError
  WAITING_QUOTA --> RUNNING: re-enqueued at resetAt
  RUNNING --> QUEUED: transient error (retry with backoff)
  RUNNING --> FAILED: permanent error / max runs
  QUEUED --> CANCELLED
  RUNNING --> CANCELLED
  COMPLETED --> QUEUED: user resolves a review item
  FAILED --> QUEUED: retry
```

`MigrationRunner.run(jobId)` é **reentrante**: cada passo fica persistido.
1. Snapshot das faixas de origem em `MigrationItem` (idempotente por `jobId + position`).
2. Criação da playlist de destino, com o id salvo imediatamente.
3. **Releitura do destino a cada execução**: faixas já presentes viram `ALREADY_PRESENT`. É isso que impede duplicação quando o processo morre entre a escrita na plataforma e a atualização no banco.
4. **Fase 1 — matching** de todas as faixas, em lotes de 20, com concorrência pela capability da plataforma.
   **Fase 2 — adição na ordem cronológica da origem** (data de adição, da mais antiga para a mais nova), uma faixa por vez com `addedAtResolutionMs` + margem de intervalo (Spotify e YouTube gravam a data com precisão de segundos; faixas adicionadas na mesma chamada empatam) e **inseridas na posição original** (`insertionIndex`). Assim tanto a ordem da playlist quanto a ordenação por "adicionadas recentemente" ficam iguais à origem, inclusive em playlists com as mais novas no topo. Faixas resolvidas depois na revisão entram na posição certa, mas com a data do momento da confirmação.
5. Erros **por faixa** não interrompem o job. Um lote rejeitado é refeito item a item para isolar a faixa problemática.
6. Erros **de job**: cota → `WAITING_QUOTA`; rate limit, indisponibilidade ou erro interno → retry com backoff; reautenticação, permissão ou playlist removida → `FAILED`.
7. A UI faz polling de `GET /api/migrations/:id`. Fechar a página não afeta o job.
8. Rede de segurança: o tick de manutenção re-enfileira jobs parados (fila perdida, worker morto).

## Sincronização bidirecional

### Por que polling
Nenhuma das duas APIs emite eventos de mudança em playlists. O agendador roda a cada 5 minutos por padrão e enfileira os syncs com `nextRunAt` vencido. Cada sync tem intervalo próprio, com mínimo configurável.

### Ciclo (`SyncEngine.runCycle`)
1. **Detecção barata**: se as duas plataformas oferecem token de mudança (`snapshot_id`), ele não mudou e não há operações pendentes nem retentativas vencidas → `SKIPPED` sem ler as faixas.
2. **Leitura** das faixas dos lados que mudaram.
3. **Reconciliação** de operações `PENDING` deixadas por um ciclo interrompido, comparando com o conteúdo real das playlists: se a escrita chegou, `APPLIED`; se não chegou, `ABANDONED`.
4. **Planejamento puro** (`planSyncCycle`): diff de conjuntos entre o ledger e o conteúdo atual → adições, remoções, mudanças de `itemRef` e retentativas vencidas.
5. **Remoções**: marcar no ledger e, se a propagação estiver ligada, remover do outro lado.
6. **Adições**: registrar a observação no ledger **antes** de tocar a outra plataforma; tentar ligar a uma entrada órfã ou a uma faixa que já existe no destino (sem API); só então fazer matching e escrever.
7. Um **matching sem sucesso** é reagendado com backoff (6 h, 24 h, 72 h). Não se repete a cada ciclo, para não gastar cota.
8. **Tokens**: se o ciclo escreveu num lado, o token desse lado é descartado, forçando leitura completa no próximo ciclo. Isso evita que uma edição do usuário se esconda atrás do token pós-escrita.

### Prevenção de loop e idempotência (requisito crítico)

O problema: Spotify adiciona A → sistema adiciona A no YouTube → próximo ciclo vê "YouTube adicionou A" → devolve A ao Spotify.

Três mecanismos combinados impedem isso:

1. **Ledger (`SyncItem`) com as escritas do próprio sistema.** Cada entrada representa uma música lógica, com `keyA/refA/presentA` e `keyB/refB/presentB`. Quando o sistema adiciona A no YouTube, grava `keyB = videoId, presentB = true` na mesma entrada. No ciclo seguinte o diff do lado B compara o conteúdo do YouTube com o ledger. Como A já está registrado ali, **não é uma adição**. A mudança feita pelo sistema é reconhecida porque o sistema a registrou; não é inferida.
2. **Operações com chave de idempotência** (`SyncEvent.idempotencyKey = sync:TYPE:side:entry:gGeneration`). A linha `PENDING` é criada **antes** da chamada à plataforma. A mesma chave não gera uma segunda escrita. Se o processo morrer entre a escrita e o registro, o próximo ciclo reconcilia pelo conteúdo real, e a escrita não se repete.
3. **Leitura antes da escrita.** Antes de adicionar, o engine confere se o destino já contém a faixa (ou equivalente com score ≥ 85) e só **liga** as entradas.

Além disso:
- `generation` é incrementado quando uma música removida volta a ser adicionada, então chaves antigas não bloqueiam o novo ciclo de vida.
- A fila `stately` do pg-boss garante no máximo um ciclo ativo por sync.
- Playlists são tratadas como **conjuntos** (duplicatas colapsam), coerente com a remoção por URI do Spotify, que remove todas as ocorrências.

Os testes em `tests/unit/sync/*.test.ts` e `tests/integration/prisma-stores.test.ts` cobrem: merge inicial, ciclos repetidos sem escritas, propagação única de adição, remoção sem ressurreição, adição simultânea dos dois lados (liga sem duplicar), falha entre escrita e registro, crash com operação `PENDING`, sync unidirecional e retentativas espaçadas.

## Jobs e filas

| Fila | Política | Função |
|---|---|---|
| `migration-run` | stately, singletonKey = jobId | Executa ou retoma uma migração |
| `sync-run` | stately, singletonKey = syncId | Executa um ciclo de sync |
| `maintenance-tick` | singleton, cron `SYNC_SCHEDULER_CRON` | Enfileira syncs vencidos e recupera migrações paradas |
| `data-retention` | singleton, cron diário | Aplica a política de retenção |

Concorrência por worker via `WORKER_MIGRATION_CONCURRENCY` e `WORKER_SYNC_CONCURRENCY`. Para escalar, basta subir mais workers: as filas `stately` e os locks no Postgres evitam trabalho duplicado.

## Cota e rate limiting
- **`HttpClient`**: timeout, retry com backoff exponencial e jitter para 429 e 5xx, respeito a `Retry-After`. Esperas longas não bloqueiam o worker: o erro sobe e o job é reagendado.
- **`QuotaLedger`**: contagem atômica por plataforma, bucket e dia (dia no fuso da cota). O consumo é reservado **antes** da chamada. Jobs de background não usam a reserva interativa. Uma resposta `quotaExceeded` da API marca o bucket como esgotado.
- **`withAuthRetry`**: em 401, faz um refresh e tenta de novo. Um segundo 401 vira `REAUTH_REQUIRED`.

## Autenticação e segurança
- **OAuth Authorization Code + PKCE (S256) + `state`**. `state` e `verifier` ficam num cookie httpOnly **cifrado**, com validade de 10 minutos. `returnTo` é sanitizado contra open redirect.
- **Tokens** cifrados com **AES-256-GCM** (`TOKEN_ENCRYPTION_KEY`), com suporte a rotação (`TOKEN_ENCRYPTION_KEY_PREVIOUS`). Nunca aparecem em DTOs ou logs.
- **Refresh concorrente** serializado com `pg_advisory_xact_lock`. Se o provedor não devolver um novo refresh token, o anterior é mantido. `invalid_grant` → conexão `REAUTH_REQUIRED` + notificação.
- **Sessão**: token aleatório no cookie (`httpOnly`, `SameSite=Lax`, `Secure` sob HTTPS). O banco guarda só o SHA-256.
- **CSRF**: cookies `Lax` mais verificação de `Origin` em métodos mutáveis.
- **Desconexão**: revoga no provedor quando possível (Google) e apaga tokens, cache de playlists, mapeamentos do usuário, syncs e itens de migração relacionados.
- **Headers**: `X-Frame-Options`, `nosniff`, `Referrer-Policy`, `Permissions-Policy`.
- **`proxy.ts`** (antigo middleware): só um redirecionamento otimista. A autorização real acontece em cada página e handler.

## Tratamento de erros

`AppError` e `PlatformError` carregam `code`, `userMessage` e `httpStatus`:

| Código | Origem típica | Comportamento |
|---|---|---|
| `AUTH_EXPIRED` | 401 | Refresh automático e repetição |
| `REAUTH_REQUIRED` | `invalid_grant` ou 401 após refresh | Conexão marcada, notificação, job `FAILED` |
| `RATE_LIMITED` | 429 | Retry com `Retry-After`; se a espera for longa, reagenda |
| `QUOTA_EXCEEDED` | ledger ou `quotaExceeded` | `WAITING_QUOTA` até o reset |
| `UNAVAILABLE` | 5xx ou rede | Retry com backoff, depois reagenda |
| `NOT_FOUND` | playlist removida | Falha permanente com mensagem clara |
| `FORBIDDEN` | playlist não própria, conta fora da allowlist | Mensagem específica por plataforma |
| `BAD_REQUEST` | faixa indisponível | Só a faixa falha |

A API responde `{ error: { code, message, issues? } }`. A UI mostra `message`, que nunca expõe detalhes internos.

## Logging
- **pino** em JSON com `event` tipado: `migration.started/completed/paused/failed`, `track.matched/unmatched`, `sync.started/completed/failed`, `api.error/retry/rate_limited/quota_exceeded`, `auth.connected/error/token_refreshed`, entre outros.
- Duas camadas de proteção: `sanitizeForLog` redige recursivamente chaves com token, secret, password, authorization, cookie ou verifier, e o `redact` do pino também atua.
- Os logs carregam ids e scores. Metadados de faixas e tokens ficam fora.

## Modelo de dados (resumo)

```mermaid
erDiagram
  User ||--o{ Session : has
  User ||--o{ PlatformConnection : connects
  PlatformConnection ||--o{ Playlist : caches
  User ||--o{ MigrationJob : runs
  MigrationJob ||--o{ MigrationItem : contains
  User ||--o{ PlaylistSync : owns
  PlaylistSync ||--o{ SyncItem : ledger
  PlaylistSync ||--o{ SyncEvent : operations
  PlaylistSync ||--o{ SyncHistory : runs
  Track ||--o{ TrackMapping : source
  Track ||--o{ TrackMapping : target
  User ||--o{ Notification : receives
```

- `Platform` é um enum genérico (SPOTIFY, YOUTUBE, APPLE_MUSIC, DEEZER, TIDAL, AMAZON_MUSIC). Os campos específicos ficam em colunas genéricas: `externalId`, `itemRef`, `snapshotToken`.
- `TrackMapping.scope`: `global` para matches automáticos confiáveis, `user:<id>` para escolhas e rejeições do usuário.
- `ApiQuotaUsage`: contagem por plataforma, bucket e dia.

## Retenção de dados
O job diário (`runDataRetention`) remove, respeitando `DATA_RETENTION_DAYS` (≤ 30):
- metadados do YouTube: `Track`, mapeamentos expirados, cache de playlists;
- itens de migrações finalizadas que envolvem o YouTube;
- eventos antigos;
- sessões expiradas, notificações e cota com mais de 90 ou 7 dias.

## Decisões e trade-offs
- **OAuth próprio em vez de Auth.js**: o controle fino do ciclo de vida dos tokens por conexão (refresh sob lock, revogação, `REAUTH_REQUIRED`) pesou mais que a conveniência.
- **pg-boss em vez de BullMQ**: evita Redis e dá atomicidade transacional com o mesmo Postgres.
- **Polling com intervalo mínimo** em vez de "tempo real": as APIs não oferecem eventos, e a cota do YouTube não suporta polling agressivo.
- **Playlists como conjuntos no sync**: decorre da semântica de remoção por URI do Spotify. A migração preserva a ordem da origem.
- **Marcadores neutros** em vez de logos: evita sugerir parceria. Em produção, siga as diretrizes de atribuição de cada plataforma.
