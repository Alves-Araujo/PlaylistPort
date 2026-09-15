# Análise de viabilidade das APIs

> Verificada em **14/09/2026** na documentação oficial. APIs de terceiros mudam com frequência:
> revise antes de cada release.

## Resumo executivo

| Funcionalidade | Spotify | YouTube / YouTube Music | Status no PlaylistPort |
|---|---|---|---|
| Ler playlists do usuário | ✅ `GET /me/playlists` | ✅ `playlists.list?mine=true` | Implementado |
| Ler faixas de uma playlist | ⚠️ só playlists próprias ou colaborativas | ✅ `playlistItems.list` | Implementado |
| Criar playlist | ✅ `POST /me/playlists` | ✅ `playlists.insert` (50 unidades) | Implementado |
| Adicionar faixas | ✅ até 100 por request | ✅ 1 por request (50 unidades cada) | Implementado |
| Remover faixas | ✅ por URI (remove **todas** as ocorrências) | ✅ por playlistItem (50 unidades) | Implementado |
| Buscar faixas | ✅ `limit` máx. **10** | ⚠️ **100 buscas/dia por projeto** | Implementado, com controle de cota |
| ISRC | ✅ `external_ids.isrc` + busca `isrc:` | ❌ não existe | Usado quando a origem é o Spotify e o destino aceita ISRC |
| Webhooks / eventos de mudança | ❌ | ❌ (push só para uploads de canal) | Polling com `snapshot_id` e varredura agendada |
| Revogar token via API | ❌ não há endpoint | ✅ `oauth2.googleapis.com/revoke` | Implementado (Spotify: link manual) |
| Enviar metadados a IA | ❌ **proibido** pela política | ⚠️ não proibido explicitamente | Gate de política por plataforma |
| API oficial do YouTube Music | — | ❌ **não existe** | Usa YouTube Data API v3 |
| Produto público com muitos usuários | ❌ só empresas com 250k MAU | ⚠️ verificação OAuth e auditoria de cota | Documentado |

## Spotify Web API

### Modos de acesso
- **Development Mode** (padrão para apps novos): no máximo **5 usuários autorizados**, cadastrados manualmente no Developer Dashboard. **O dono do app precisa ter Spotify Premium.** Desde fevereiro de 2026 há um conjunto reduzido de endpoints disponíveis. Desde julho de 2026 a cota é compartilhada por conta de desenvolvedor.
- **Extended Quota Mode**: desde 15/05/2025 só aceita **organizações** com empresa registrada, serviço lançado e **pelo menos 250 mil MAU**, entre outros critérios.
- **Consequência:** sem aprovação comercial do Spotify, o PlaylistPort serve apenas para uso pessoal ou self-hosted, com até 5 contas.

### Mudanças de 2026 que afetam o projeto
| Data | Mudança | Tratamento |
|---|---|---|
| Fev/2026 | `/playlists/{id}/tracks` → `/playlists/{id}/items`; campo `tracks` → `items`, `track` → `item` | Adapter usa os endpoints novos e aceita os dois nomes de campo |
| Fev/2026 | `POST /users/{id}/playlists` removido → `POST /me/playlists` | Implementado |
| Fev/2026 | Busca: `limit` máximo 50 → **10** | Adapter limita a 10 |
| Fev/2026 | Removidos "Get Several Tracks", "Get User's Playlists" e outros | Não utilizados |
| Mar/2026 | `external_ids` (ISRC) de tracks **restaurado** | Usado no matching |
| Mai/2026 | Novo `account_id` estável no `/me` | Usado como `externalAccountId` |
| Jul/2026 | 429 com `reason: QUOTA_EXCEEDED` | Tratado como rate limit com espera longa |

### Restrições relevantes
- "Get Playlist Items" retorna **403** para playlists que o usuário não criou nem colabora. Playlists editoriais ou apenas seguidas não podem ser migradas.
- Rate limit em janela móvel de 30 s. Resposta 429 com `Retry-After`.
- `snapshot_id` identifica a versão da playlist e serve para detectar mudanças de forma barata.
- Redirect URI: **`localhost` não é aceito**. Use HTTPS ou `http://127.0.0.1:PORT`.
- Escopos usados: `playlist-read-private`, `playlist-read-collaborative`, `playlist-modify-public`, `playlist-modify-private`.
- O refresh pode não devolver um novo `refresh_token`. Nesse caso o anterior é mantido.

### Developer Policy (trechos)
- Transferência: *"Do not build an SDA that enables the transfer of data to another service, except for the purpose of enabling a user to transfer their personal data, or the metadata of the user's playlists to another service."* → **migração permitida**.
- IA: *"Do not use the Spotify Platform or any Spotify Content to train a machine learning or AI model or otherwise ingest Spotify Content into a machine learning or AI model."* → **IA bloqueada para dados do Spotify**.
- Desconexão: *"When a user disconnects … delete and no longer request or process any of that user's personal data."* → implementado em `disconnectPlatform`.
- Atribuição: conteúdo exibido deve ser atribuído ao Spotify conforme os Branding Guidelines. O nome do app não pode sugerir associação.

## YouTube Data API v3 (YouTube / YouTube Music)

### Não existe API do YouTube Music
Bibliotecas como `ytmusicapi` fazem engenharia reversa da API interna e violam os termos. O PlaylistPort usa apenas a **YouTube Data API v3**. Playlists do YouTube aparecem na biblioteca do YouTube Music, e as faixas são **vídeos**, de preferência os vídeos automáticos "Artist - Topic".

### Cota (principal limitação)
Desde **01/06/2026** a cota é dividida em buckets:

| Bucket | Limite padrão (por projeto, por dia) |
|---|---|
| `search.list` | **100 chamadas** |
| `videos.insert` | 100 chamadas (não usado) |
| Demais endpoints | **10.000 unidades** |

| Operação | Custo |
|---|---|
| `playlists.list`, `playlistItems.list`, `videos.list`, `channels.list` | 1 unidade |
| `playlists.insert/update/delete` | 50 unidades |
| `playlistItems.insert/delete` | 50 unidades |
| `search.list` | 1 chamada do bucket de busca |

- A cota **é somada entre todos os usuários** do app e zera à **meia-noite do horário do Pacífico**.
- Toda requisição consome cota, inclusive as inválidas.
- Spotify → YouTube, faixa nova: 1 busca + 1 unidade (`videos.list` para durações) + 50 unidades (inserção). Com a cota padrão isso dá **~100 faixas novas por dia no total**.
- YouTube → Spotify, 127 faixas: cerca de 6 unidades (leitura paginada + durações).
- Mais cota só via formulário de extensão, com **API Compliance Audit**.

**Mitigações implementadas:**
- `QuotaLedger` no Postgres: a cota é reservada antes de cada chamada e existe uma reserva para requisições interativas.
- Jobs pausam em `WAITING_QUOTA` e retomam depois do reset.
- Cache global de mapeamentos (`TrackMapping`): uma faixa já resolvida não consome nova busca.
- `maxSearchQueriesPerTrack = 1` para o YouTube.
- Revisão manual permite colar o link do vídeo, gastando 1 unidade em vez de uma busca.

### OAuth
- Escopo usado: `https://www.googleapis.com/auth/youtube` (leitura e escrita), mais `openid email profile`.
- Escopo **sensível**: lançamento público exige verificação do app pelo Google. Apps não verificados têm limite de **100 usuários**.
- Com a tela de consentimento em modo **Testing**, o **refresh token expira em 7 dias**. O app marca a conexão como `REAUTH_REQUIRED` e pede reconexão.
- Limite de 100 refresh tokens por conta Google por client ID. Tokens sem uso por 6 meses expiram.

### Developer Policies (trechos)
- III.E.4.c: dados autorizados podem ser guardados *"for no longer than 30 calendar days"* → job de retenção (`DATA_RETENTION_DAYS`, padrão 30) e mapeamentos com `expiresAt`.
- Revogação: apagar dados *"within 7 calendar days"*. Se a revogação for feita nas configurações do Google, o prazo é de 30 dias.
- III.E.4.h: *"must not … access or use API Data to create new or derived data or metrics"*. O score de matching é calculado de forma transitória para executar a ação pedida pelo usuário e não é exibido como métrica sobre o conteúdo. **Descrever esse uso na auditoria.**
- É obrigatório exibir a política de privacidade, referenciar a Google Privacy Policy e indicar o YouTube como fonte do conteúdo.

### Detecção de mudanças
- Não há webhooks para playlists. As push notifications (PubSubHubbub) cobrem só uploads de canal.
- ETags reduzem banda, mas não evitam o custo de cota.
- Estratégia: varredura com `playlistItems.list` (1 unidade por 50 itens) em intervalo configurável, com mínimo padrão de 15 min.

## Alternativas propostas para o que não é viável

| Limitação | Alternativa |
|---|---|
| Spotify Extended Quota inacessível | Distribuir como self-hosted (cada pessoa cria o próprio app no Spotify) ou buscar parceria comercial |
| Cota do YouTube | Pedir extensão via auditoria. Enquanto isso: cache global, pausa e retomada, link manual |
| Sem webhooks | Polling agendado, `snapshot_id` no Spotify e intervalo mínimo configurável |
| IA proibida com Spotify | Matching determinístico. IA disponível para plataformas futuras cujos termos permitam |
| Playlists seguidas no Spotify | Orientar o usuário a copiar a playlist para a própria conta no app do Spotify |

## Fontes
- Spotify: [Feb 2026 changelog](https://developer.spotify.com/documentation/web-api/references/changes/february-2026) · [Mar 2026](https://developer.spotify.com/documentation/web-api/references/changes/march-2026) · [May 2026](https://developer.spotify.com/documentation/web-api/references/changes/may-2026) · [Jul 2026](https://developer.spotify.com/documentation/web-api/references/changes/july-2026) · [Migration guide](https://developer.spotify.com/documentation/web-api/tutorials/february-2026-migration-guide) · [Quota modes](https://developer.spotify.com/documentation/web-api/concepts/quota-modes) · [Rate limits](https://developer.spotify.com/documentation/web-api/concepts/rate-limits) · [Redirect URIs](https://developer.spotify.com/documentation/web-api/concepts/redirect_uri) · [Get Playlist Items](https://developer.spotify.com/documentation/web-api/reference/get-playlists-items) · [Search](https://developer.spotify.com/documentation/web-api/reference/search) · [Developer Policy](https://developer.spotify.com/policy)
- Google/YouTube: [Quota costs](https://developers.google.com/youtube/v3/determine_quota_cost) · [Getting started / quota](https://developers.google.com/youtube/v3/getting-started) · [Revision history](https://developers.google.com/youtube/v3/revision_history) · [search.list](https://developers.google.com/youtube/v3/docs/search/list) · [playlistItems](https://developers.google.com/youtube/v3/docs/playlistItems) · [Developer Policies](https://developers.google.com/youtube/terms/developer-policies) · [Derived metrics policy](https://developers.google.com/youtube/terms/derived-metrics-policy) · [OAuth 2.0](https://developers.google.com/identity/protocols/oauth2) · [Unverified apps](https://support.google.com/cloud/answer/7454865)
