# Relatório de mudanças — Canal Dark

> **Histórico cronológico.** Para o estado atual do sistema (arquitetura, API, limites e o que
> funciona), veja [SPEC.md](SPEC.md). Este arquivo registra o que mudou e por quê.

## Diagnóstico completo e proposta de interface visual (histórico)

**RepositÃ³rio:** https://github.com/brandao3901/noticias-dark.git (clone em `C:\CanalDark\noticias-dark`, branch `main`, HEAD `4a22392`)
**Data da anÃ¡lise:** 25/11/2026
**Escopo:** leitura dos 44 arquivos do projeto + verificaÃ§Ã£o de build/execuÃ§Ã£o + proposta de interface para **gerar, editar e visualizar** vÃ­deos.

---

## 0. Como validei (nÃ£o Ã© achismo)

| VerificaÃ§Ã£o | Comando | Resultado |
|---|---|---|
| Clone | `git -c http.sslBackend=openssl clone ...` | OK (o backend `schannel` falha nesta mÃ¡quina) |
| DependÃªncias | `npm install --ignore-scripts --cache .npm-cache` | 628 pacotes, OK |
| Tipos | `npm run lint` (`tsc --noEmit`) | **0 erros** |
| Build | `npm run build` (`ng build`, SSR) | **OK em 5,6 s** â€” 510,62 kB inicial (warning: budget de 500 kB) |
| Servidor SSR | `node dist/canal-dark/server/server.mjs` | sobe e responde: `{"geminiConfigured":false,...}` em `/api/config/status` |
| Desktop (Electron) | `node -e "import('./dist/.../server.mjs')"` + fetch :3000 | **quebrado** â€” a porta 3000 nÃ£o escuta (ECONNREFUSED) |
| VÃ­deo de referÃªncia do repo | `ffprobe short_pauta-*.mp4` | 1080Ã—1920, H.264/AAC, 75 s â€” prova de que o render jÃ¡ funcionou |

ObservaÃ§Ã£o de ambiente: o sandbox bloqueia `spawn` com pipes, entÃ£o o build sÃ³ passou com uma execuÃ§Ã£o Ãºnica de acesso total. O cÃ³digo em si estÃ¡ sadio.

---

## 1. InventÃ¡rio â€” o que existe de fato

### 1.1 Frente (Angular 22, zoneless, standalone, signals, Tailwind v4 + Material icons)

| Arquivo | Linhas | Papel |
|---|---|---|
| `src/app/app.ts` | 242 | Casca do app: topbar, fila lateral de pautas, 5 abas por `signal` (sem router â€” `app.routes.ts` Ã© vazio), faixa de feedback global |
| `src/app/services/studio-store.ts` | 1777 | **CÃ©rebro do estado**: signal store Ãºnico, persistÃªncia em `localStorage` (`canal_dark_pautas_v1`), orquestra pesquisa, roteiro, mÃ­dia, QC, legendas, manifesto |
| `src/app/models/studio.models.ts` | 218 | Contratos: `PautaRecord`, 9 estÃ¡gios do pipeline, `DossierEvidence`, `EditableScript`, `ScriptScene`, `MediaAsset` com licenÃ§a, `NarrationState`, `QcReport` |
| `src/app/services/speech-preview.ts` | 412 | Web Speech pt-BR + `AudioContext` (RMS â†’ `jawOpen`), normalizaÃ§Ã£o de nÃºmeros/siglas, Ã¡udio importado, loop de animaÃ§Ã£o |
| `src/app/components/discovery-view.ts` | 347 | Cadastro por URL + 11 feeds RSS com filtro por editoria |
| `src/app/components/dossier-view.ts` | 355 | ExtraÃ§Ã£o da matÃ©ria, GDELT, RSS, sÃ­ntese Gemini, tabela de fontes com IDs |
| `src/app/components/script-view.ts` | 457 | Editor do roteiro por cenas (texto, duraÃ§Ã£o, avatar, expressÃ£o, queries PT/EN, vÃ­nculo de fontes) |
| `src/app/components/media-voice-view.ts` | 685 | Busca de acervo (Wikimedia/Internet Archive), auto-preenchimento por nomes citados, ordenaÃ§Ã£o de mÃ­dias, narraÃ§Ã£o TTS/Clipchamp |
| `src/app/components/studio-qc-view.ts` | 699 | PrÃ©via 9:16 + QC + aprovaÃ§Ã£o + downloads (MP4/SRT/VTT/JSON/TXT) + comando FFmpeg |
| `src/app/components/presenter-avatar.ts` | 208 | Avatar SVG procedural (boca, sobrancelhas, expressÃµes) â€” **sÃ³ no DOM** |

### 1.2 Servidor (Express 5 + Angular SSR)

| Arquivo | Linhas | Papel |
|---|---|---|
| `src/server.ts` | 289 | 9 endpoints REST + estÃ¡tico + SSR catch-all |
| `src/server/research.ts` | 1415 | ExtraÃ§Ã£o HTML/JSON-LD, GDELT DOC 2.0, Wikimedia/Wikipedia, Internet Archive, auto-fill por entidades |
| `src/server/gemini.ts` | 437 | `@google/genai`: URL Context (sem grounding) + roteiro com `responseSchema`, pausa global em 429 |
| `src/server/feeds.ts` | 322 | 11 feeds (g1, Folha, UOL, R7, MetrÃ³poles Ã—3, Gente/iG), dedup, cache 5 min |
| `src/server/ssrf-guard.ts` | 299 | Bloqueio de IP privado/loopback, `.local`, X/Twitter, redirect manual com revalidaÃ§Ã£o, limite de bytes, charset |
| `src/server/export-video.ts` | 235 | Render FFmpeg: download seguro, segmentos 1080Ã—1920, concat, `drawtext` + `subtitles`, Ã¡udio opcional |
| `electron/main.js` | 55 | Processo principal do Electron (importa o SSR e abre janela em `:3000`) |

### 1.3 Documento de produto escondido no repositÃ³rio

`public/assets/aistudio/Paste_November_24__2026_-_3_14PM_aab74d2c` (300 linhas) Ã© a **especificaÃ§Ã£o completa**: RF-01â€¦RF-14, 15 critÃ©rios de aceite, arquitetura alvo (SQLite + diretÃ³rios por pauta), decisÃµes sobre Gemini/Grok/X, avatar e monetizaÃ§Ã£o. Vale renomear para `docs/ESPECIFICACAO.md` â€” hoje ele Ã© inalcanÃ§Ã¡vel.

---

## 2. O que jÃ¡ estÃ¡ pronto

### 2.1 NÃºcleo editorial (a parte mais valiosa e mais madura)

1. **Entrada de pauta por URL** com validaÃ§Ã£o de esquema, normalizaÃ§Ã£o, detecÃ§Ã£o de duplicata e bloqueio explÃ­cito de links do X.
2. **Descoberta por 11 feeds pÃºblicos** com cache de 5 min, dedup por URL/tÃ­tulo, contagem `responded/total` e status por veÃ­culo.
3. **ExtraÃ§Ã£o SSRF-safe**: JSON-LD, `og:*`, `<p>` filtrados, detecÃ§Ã£o de paywall, limite de 1,5 MB, timeout 8,5 s, redirects revalidados um a um, charset `windows-1252` tratado.
4. **GDELT DOC 2.0** (sem chave, Ãºltimos 3 dias) com cache e tratamento de 429.
5. **Gemini URL Context** com filtro de URLs (sem X/Instagram/login), cache de 10 min, e uso explÃ­cito de `urlContextMetadata` para sÃ³ citar o que foi realmente recuperado.
6. **Roteiro estruturado por cenas** via `responseSchema`, com filtro estrito dos `sourceIds` contra o dossiÃª (nÃ£o deixa a IA inventar IDs) e guia de extensÃ£o por versÃ£o (curta/expandida).
7. **Dois fallbacks sem IA**: â€œMontar rascunho do dossiÃªâ€ (determinÃ­stico, uma cena por fonte, ressalva automÃ¡tica) e â€œCriar roteiro manualâ€.
8. **Ficha de direitos** por ativo (autor, licenÃ§a, URL da licenÃ§a, atribuiÃ§Ã£o, data de captura) + **manifesto JSON auditÃ¡vel** com `autoPublishEnabled: false`.

### 2.2 MÃ­dia licenciada (bem acima da mÃ©dia)

9. Wikimedia por dois caminhos (foto canÃ´nica do artigo da WikipÃ©dia â†’ Commons API) + Internet Archive com resoluÃ§Ã£o do arquivo real.
10. **Filtros de licenÃ§a reais**: rejeita ND (`by-nd`, `nc-nd`), exige licenÃ§a identificÃ¡vel, rejeita SVG/mapa/bandeira/logo/meme por regex, exige resoluÃ§Ã£o mÃ­nima, pontua coerÃªncia com a busca e penaliza erro geogrÃ¡fico (Argentina/Chile quando a pauta Ã© Brasil).
11. **Auto-preenchimento por nomes citados** na ordem em que aparecem na narraÃ§Ã£o, com cache por termo, dedupe global e entidades ignorÃ¡veis (`ignoredEntities`).

### 2.3 Qualidade, legenda e export

12. **QC com 6 verificaÃ§Ãµes** (fontes, vÃ­nculo de afirmaÃ§Ãµes, direitos, voz, duraÃ§Ã£o/monetizaÃ§Ã£o >60 s, gate humano) e **bloqueio real da aprovaÃ§Ã£o** quando hÃ¡ erro bloqueante.
13. **SRT/VTT** com quebra por 42 caracteres e timing proporcional Ã  duraÃ§Ã£o da cena.
14. **Render MP4** 1080Ã—1920 H.264/AAC via FFmpeg, com legenda queimada, faixa do canal e Ã¡udio opcional â€” comprovadamente funcional (o MP4 de 75 s estÃ¡ no repo).
15. **UI dark coerente**, responsiva, com prÃ©via 9:16 que toca narraÃ§Ã£o e anima a boca do avatar.

---

## 3. O que falta â€” e o que estÃ¡ quebrado

### 3.1 Lacunas que impedem â€œgerar, editar e visualizar vÃ­deosâ€ de verdade

| # | Lacuna | EvidÃªncia no cÃ³digo | Impacto |
|---|---|---|---|
| 1 | **A prÃ©via nÃ£o Ã© o vÃ­deo** | `presenter-avatar.ts` Ã© SVG no DOM; `export-video.ts` nÃ£o compÃµe avatar nenhum, sÃ³ escreve `drawtext='CANAL DARK Â· APRESENTADOR VIRTUAL'` | O arquivo final nÃ£o tem apresentador. O spec (Â§16, critÃ©rio 10) admite que estÃ¡ pendente; a UI nÃ£o avisa |
| 2 | **Render Ã© sÃ­ncrono e descartÃ¡vel** | `POST /api/export/render-mp4` devolve `Buffer` como download; `execFileAsync` com 30 s/segmento e 90 s final; sem job, sem %, sem cancelar | Para 10â€“20 cenas a requisiÃ§Ã£o pode passar de minutos e o navegador fica pendurado; nada fica salvo |
| 3 | **NÃ£o existe biblioteca de vÃ­deos** | Nenhum endpoint de listagem/streaming; `stage: 'RENDERED'` **nunca Ã© atribuÃ­do** (sÃ³ existe no type) | â€œVisualizar vÃ­deosâ€ hoje = prÃ©via sintÃ©tica. NÃ£o hÃ¡ como reabrir, reassistir ou rebaixar um render |
| 4 | **PersistÃªncia sÃ³ em `localStorage`** | `persist()` engole `QuotaExceededError`; nada no servidor | Contraria a arquitetura alvo (SQLite + pasta por pauta); perde tudo ao limpar o navegador, nÃ£o hÃ¡ backup, nÃ£o cabe em muitas pautas (URLs de mÃ­dia + trechos) |
| 5 | **Sem Ã¡udio exportÃ¡vel por padrÃ£o** | `narration.mode: 'tts'` â†’ na hora do render, `audioBase64` sÃ³ existe se o usuÃ¡rio exportou WAV no **Clipchamp manualmente**; senÃ£o entra `anullsrc` (silÃªncio) | O caminho â€œgerar vÃ­deo prontoâ€ termina em MP4 mudo. Ã‰ o maior bloqueio prÃ¡tico |
| 6 | **EdiÃ§Ã£o pobre** | Sem arrastar cena, sem trim por mÃ­dia, sem duraÃ§Ã£o por ativo (usa thresholds de progresso), sem transiÃ§Ãµes, sem trilha/efeitos, sem estilo de legenda, sem undo/redo, sem versÃµes do roteiro | O â€œeditorâ€ Ã© um formulÃ¡rio. Roteiro Ã© 1 por pauta, sem histÃ³rico (spec Â§6 pede versÃµes) |
| 7 | **Pipeline incompleto** | `REVIEWED` sÃ³ aparece em comparaÃ§Ã£o; `RENDERED` nunca setado; `analyticsNotes` nunca usado | MÃ¡quina de estados existe no papel e nÃ£o no fluxo (critÃ©rio 14 nÃ£o atendido) |
| 8 | **Pexels nÃ£o existe** | `MediaAsset.provider` aceita `'pexels'`, nenhum cÃ³digo implementa; RF-07 pede | Fonte de vÃ­deo vertical (a que tem melhor qualidade para 9:16) ausente |
| 9 | **Sem aviso real de envio ao Gemini** | `promptNoticeAccepted: true` hardcoded em 4 lugares | O consentimento que a spec Â§20 exige Ã© decorativo |

### 3.2 Bugs e problemas tÃ©cnicos verificados

| # | Problema | Como comprovei |
|---|---|---|
| 10 | **Electron nunca sobe o servidor** â€” `server.mjs` sÃ³ chama `app.listen` quando `isMainModule(import.meta.url)`; importado pelo Electron, Ã© `false`; a janela carrega `localhost:3000` apÃ³s 1,2 s fixos | `import(...)` + `fetch(:3000)` â†’ **ECONNREFUSED** |
| 11 | `electron/main.js` Ã© ESM sem `"type": "module"` no `package.json` | Hoje passa porque o Node 26/Electron recente auto-detecta ESM; Ã© frÃ¡gil (renomear para `.mjs` resolve) |
| 12 | Electron sem `preload`/IPC, sem `safeStorage` para a chave (spec Â§20 exige), sem Ã­cone, `electron-builder` mÃ­nimo | leitura de `electron/main.js` + bloco `build` do `package.json` |
| 13 | **Ãcones e fontes vÃªm do CDN do Google** | `src/index.html` linhas 17â€“23 â†’ offline/desktop sem `mat-icon` |
| 14 | **Servidor escuta em `0.0.0.0`** com a chave Gemini no processo, sem autenticaÃ§Ã£o | `src/server.ts:284` e `angular.json` (`host: 0.0.0.0`) â†’ qualquer mÃ¡quina da LAN gasta sua cota |
| 15 | **Corpo de 25 MB Ã— Ã¡udio base64 de 20 MB = 26,7 MB** | `express.json({limit:'25mb'})` Ã— `MAX_AUDIO_BYTES` â†’ 413 para WAV grande; o limite de Ã¡udio Ã© inalcanÃ§Ã¡vel |
| 16 | Legenda quebra em **42** no SRT e em **40** na prÃ©via | `buildSubtitles` (42) Ã— `studio-qc-view.ts:481` (40) â†’ prÃ©via â‰  arquivo |
| 17 | Duas cÃ³pias dos extratores de entidades e das stopwords | `studio-store.ts` Ã— `research.ts` (~150 linhas duplicadas) |
| 18 | **Zero testes** | nenhum `*.spec.ts`, apesar de `tsconfig.spec.json` existir; `lint` Ã© sÃ³ `tsc` |
| 19 | README Ã© o boilerplate do Angular CLI | 59 linhas, nada sobre o produto |
| 20 | Budget estourado | build acima: 510,62 kB > 500 kB |
| 21 | Modelo `gemini-4-hydrogen` hardcoded | `gemini.ts:10`; a spec fala â€œGemini 3.8 Flashâ€ â€” divergÃªncia e risco de 404 na conta |
| 22 | Mistura de idioma na UI | `stage` (`DISCOVERED`) e `severity` (`blocking`) crus na tela |

---

## 4. Proposta de interface visual completa

### 4.1 PrincÃ­pio: separar o que jÃ¡ Ã© bom do que precisa ser refeito

O app tem um **nÃºcleo editorial forte** (dossiÃª, vÃ­nculo de fontes, licenÃ§as, QC, aprovaÃ§Ã£o) e uma **camada de vÃ­deo fraca** (render sÃ­ncrono, sem biblioteca, sem Ã¡udio real, prÃ©via fictÃ­cia). A interface nova deve:

- manter o nÃºcleo editorial como estÃ¡ (Ã© o diferencial e o que a spec protege);
- trocar a camada de vÃ­deo por **jobs + artefatos persistidos + player real**;
- fazer a prÃ©via **ser** o vÃ­deo (mesmo compositor, resoluÃ§Ã£o menor).

### 4.2 Arquitetura alvo

```
â”Œâ”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€ Navegador (Angular) â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”
â”‚ Biblioteca â”‚ Wizard (5 passos) â”‚ Editor (timeline+player+inspetor)    â”‚
â”‚ Player final â”‚ Fila de jobs (SSE) â”‚ ConfiguraÃ§Ãµes                      â”‚
â””â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”¬â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”˜
                â”‚ REST + SSE
â”Œâ”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â–¼â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€ Express (BFF) â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”
â”‚ /api/projects  /api/jobs  /api/videos  /api/render  /api/tts          â”‚
â”‚ /api/media  (existentes: rss, gdelt, extract, gemini, auto-fill)      â”‚
â”‚ â”Œâ”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”  â”Œâ”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”  â”Œâ”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”  â”Œâ”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”  â”‚
â”‚ â”‚ Fila de    â”‚  â”‚ Armazenamentoâ”‚  â”‚ Motor FFmpeg  â”‚  â”‚ Motor TTS   â”‚  â”‚
â”‚ â”‚ jobs (1:1) â”‚  â”‚ SQLite+files â”‚  â”‚ (render)      â”‚  â”‚ pt-BR       â”‚  â”‚
â”‚ â””â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”˜  â””â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”˜  â””â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”˜  â””â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”˜  â”‚
â””â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”˜
```

**Novos endpoints**

| MÃ©todo | Rota | FunÃ§Ã£o |
|---|---|---|
| `GET/POST` | `/api/projects` | Lista/cria pauta (substitui o `localStorage`) |
| `GET/PATCH/DELETE` | `/api/projects/:id` | Carrega/salva o projeto inteiro (roteiro, cenas, mÃ­dias, QC) |
| `POST` | `/api/projects/:id/import-legacy` | MigraÃ§Ã£o Ãºnica do `localStorage` |
| `POST` | `/api/jobs` | Enfileira `research`, `script`, `media`, `tts`, `render-preview`, `render-final` |
| `GET` | `/api/jobs`, `/api/jobs/:id` | Estado, etapa, %, ETA, log |
| `GET` | `/api/jobs/events` | **SSE** para a fila ao vivo |
| `POST` | `/api/jobs/:id/cancel` | Cancelar |
| `GET` | `/api/videos` | Biblioteca (paginada, filtro por status) |
| `GET` | `/api/videos/:id/stream` | MP4 com **HTTP Range** (seek no player) |
| `GET` | `/api/videos/:id/artifacts/:name` | SRT, VTT, manifesto, thumbnail, roteiro |
| `POST` | `/api/videos/:id/duplicate` | Duplicar para variaÃ§Ã£o (A/B de duraÃ§Ã£o) |

### 4.3 As seis telas

**1) Biblioteca (nova home)**
Grid de cards 9:16 (thumb do meio da cena 1) com: tÃ­tulo, editoria, selo de status (`Rascunho / Pronto para render / Renderizado / Aprovado`), duraÃ§Ã£o, data, e aÃ§Ãµes rÃ¡pidas (Abrir no editor, â–¶ Assistir, â¬‡ MP4, â‹¯ duplicar/excluir). Filtros por status e editoria + busca. BotÃ£o fixo **â€œNovo vÃ­deoâ€** que abre o wizard.
*Resolve:* â€œvisualizar os vÃ­deosâ€ e a ausÃªncia total de biblioteca.

**2) Wizard de geraÃ§Ã£o (5 passos, cancelÃ¡vel)**
Barra de progresso horizontal com etapas vivas:

1. **Pauta** â€” URL ou manchete dos feeds; editoria; versÃ£o (45â€“60 s / 90â€“150 s).
2. **Fontes** â€” roda extraÃ§Ã£o + GDELT + RSS + URL Context em paralelo, mostrando cada fonte chegar (chip verde/Ã¢mbar/cinza). BotÃ£o â€œrefazer com outro termoâ€.
3. **Roteiro** â€” Gemini com streaming do JSON â†’ cenas aparecem conforme chegam; trÃªs botÃµes de origem (Gemini / rascunho do dossiÃª / manual). Aviso explÃ­cito de envio ao Gemini com checkbox (conserta o item 9).
4. **MÃ­dia e voz** â€” auto-fill por nomes citados; grade de candidatos com licenÃ§a visÃ­vel; escolha da voz pt-BR e **geraÃ§Ã£o do Ã¡udio real** com botÃ£o â–¶ para ouvir.
5. **Render** â€” preview 540Ã—960 (rÃ¡pido) e final 1080Ã—1920, com fila, % e log.

Cada passo grava no servidor; fechar o navegador nÃ£o perde nada.

**3) Editor â€” a â€œmesa de ediÃ§Ã£oâ€ (3 painÃ©is + topbar)**

```
â”Œ topbar: [â—€ Biblioteca]  TÃ­tulo do vÃ­deoâ€¦   âŸ² â†·  â— Salvo 2s  [PrÃ©via] [Renderizar final] â”
â”œâ”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”¬â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”¬â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”¤
â”‚ CENAS         â”‚        PREVIEW 9:16              â”‚  INSPETOR (cena selecionada)         â”‚
â”‚ â”Œâ”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â” â”‚  â”Œâ”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”          â”‚  NarraÃ§Ã£o (textarea + contador)      â”‚
â”‚ â”‚ 01 Â· 6s â£¿ â”‚ â”‚  â”‚                    â”‚          â”‚  DuraÃ§Ã£o [slider 3â€“30 s]             â”‚
â”‚ â”‚ [thumb]   â”‚ â”‚  â”‚   <video> real     â”‚          â”‚  Avatar: tela cheia / PiP / oculto   â”‚
â”‚ â”‚ â— 2 fontesâ”‚ â”‚  â”‚       1080Ã—1920    â”‚          â”‚  ExpressÃ£o: neutraâ€¦encerramento      â”‚
â”‚ â””â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”˜ â”‚  â”‚                    â”‚          â”‚  â”€â”€ MÃ­dias da cena â”€â”€                â”‚
â”‚ â”Œâ”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â” â”‚  â””â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”˜          â”‚  [1] â–¬â–¬â–¬â–¬â–¬ 3,2 s  â£¿ âœ•              â”‚
â”‚ â”‚ 02 Â· 8s â£¿ â”‚ â”‚  â–¶ 00:12 / 00:58   â”€â”€â”€â”€â”€â—â”€â”€      â”‚  [2] â–¬â–¬â–¬ 2,1 s     â£¿ âœ•   [+ add]    â”‚
â”‚ â””â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”˜ â”‚  [Safes zones] [9:16] [Auto]     â”‚  â”€â”€ Legenda â”€â”€                       â”‚
â”‚ [+ nova cena] â”‚                                  â”‚  Estilo: bloco/preview, tamanho      â”‚
â”‚               â”‚                                  â”‚  â”€â”€ Fontes vinculadas â”€â”€             â”‚
â”‚               â”‚                                  â”‚  [SRC-1] [SRC-3]  âš  cena sem fonte   â”‚
â””â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”´â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”´â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”˜
```

- **Timeline vertical com drag & drop** (reordenar cenas), badge de duraÃ§Ã£o total, e uma **rÃ©gua de 60 s** marcando o limite de monetizaÃ§Ã£o.
- **Player real**: `<video>` tocando um **proxy renderizado** (720Ã—1280, 12 fps, `ultrafast`) â€” nÃ£o uma simulaÃ§Ã£o. Play, pause, seek, volume, e toggle de safe zones desenhadas em SVG por cima.
- **Inspetor** com trim por mÃ­dia (barras arrastÃ¡veis), estilo de legenda com preview ao lado, e aviso vermelho quando a cena nÃ£o tem fonte vinculada (o QC antecipado).
- **Topbar** com undo/redo (pilha de patches no store), indicador de autosave (â€œSalvo hÃ¡ 2 sâ€), e dois botÃµes: **PrÃ©via** (rÃ¡pido, 720p) e **Renderizar final** (vai para a fila, 1080p).

**4) Player / visualizador final (modal)**
`<video>` com Range streaming e abas: **VÃ­deo Â· Legendas Â· Roteiro Â· DossiÃª Â· Manifesto Â· QC**. Cada aba Ã© exportÃ¡vel (MP4, SRT, VTT, TXT, JSON). Aqui entram os campos de `analyticsNotes` (views, % assistido) para o critÃ©rio 14.

**5) Fila de execuÃ§Ã£o (drawer global)**
Jobs com etapa (`Baixando mÃ­dia 3/8`), barra de %, ETA, log expansÃ­vel, botÃ£o cancelar. Alimentada por SSE â€” o usuÃ¡rio pode navegar sem perder o progresso.

**6) ConfiguraÃ§Ãµes**
Chave Gemini (mascarada; `safeStorage` no Electron), voz pt-BR padrÃ£o, fontes de mÃ­dia habilitadas, limite de cota/pausa, pasta de projetos, e um botÃ£o â€œRodar diagnÃ³sticoâ€ (ffmpeg presente? chave vÃ¡lida? feeds respondendo?).

### 4.4 Modelo de dados e arquivos

```sql
projects(id, title, url, editorial, stage, mode, created_at, updated_at, approved_at, approval_note)
sources(id, project_id, kind, domain, title, url, published_at, consulted_at, excerpt)
scenes(id, project_id, order, duration_sec, narration, visual_pt, visual_en,
       avatar_mode, avatar_expression, transition, source_ids_json)
scene_media(id, scene_id, asset_id, position, start_sec, end_sec, is_documentary)
media_assets(id, provider, kind, media_url, page_url, author, license_name, license_url, attribution)
renders(id, project_id, kind /*preview|final*/, status, progress, path, duration_sec, bytes, error)
script_versions(id, project_id, payload_json, created_at, origin /*gemini|dossie|manual*/)
jobs(id, project_id, kind, status, stage, pct, message, log, created_at, started_at, finished_at)
```

```
CanalDark/projects/<projectId>/
â”œâ”€â”€ project.json          (snapshot legÃ­vel, Ã  prova de corrupÃ§Ã£o do SQLite)
â”œâ”€â”€ assets/<assetId>.jpg
â”œâ”€â”€ audio/narracao.mp3
â”œâ”€â”€ subs/legendas.srt|.vtt|.ass
â”œâ”€â”€ render/preview.mp4
â”œâ”€â”€ render/final.mp4
â””â”€â”€ manifesto-direitos.json
```

### 4.5 O problema central: paridade entre prÃ©via e arquivo final

Hoje existem dois mundos: a prÃ©via (SVG no navegador) e o MP4 (FFmpeg). A correÃ§Ã£o Ã© **um Ãºnico compositor canÃ´nico** alimentando os dois.

1. **Render de prÃ©via** = mesmo pipeline do final, com `scale=720:1280`, `-r 12`, `preset ultrafast`, `crf 30`, e cortando em N cenas para responder em segundos.
2. **Avatar dentro do MP4** â€” duas rotas:
   - **(a) recomendada:** rasterizar o SVG (canvas offscreen ou Playwright) em sequÃªncia PNG com `jawOpen` vindo do envelope de Ã¡udio jÃ¡ calculado no servidor â†’ `ffmpeg -i frames/%05d.png -i fundo -filter_complex overlay`;
   - **(b) atalho:** `MediaRecorder` no navegador gerando WebM do canvas em tempo real (simples, mas exige reproduzir o vÃ­deo inteiro e tem qualidade inferior).
3. **Legendas**: trocar `drawtext` + `subtitles` por **ASS gerado por template** com fonte empacotada localmente (`Anton` ou `Bebas`), Ã¡rea segura, contorno e estilo configurÃ¡vel â€” o mesmo ASS alimenta a prÃ©via via WebVTT.
4. **Ãudio**: TTS pt-BR real (`edge-tts` `pt-BR-AntonioNeural`/`FranciscaNeural`, gratuito, com `WordBoundary`), mixagem com mÃºsica em ducking (`sidechaincompress`) e `loudnorm -14 LUFS`.
5. **Movimento**: `Ken Burns` em stills (`zoompan`) e transiÃ§Ãµes `xfade` entre segmentos â€” hoje tudo Ã© corte seco.

### 4.6 Caminho alternativo (e provavelmente o mais rÃ¡pido): motor `purffle-shorts`

VocÃª jÃ¡ tem, nesta mesma pasta, o **`C:\CanalDark\purffle-shorts`** â€” um pipeline Python em produÃ§Ã£o que:

- gera **voz pt-BR neural** (`edge:pt-BR-AntonioNeural`, confirmado em `metadata.json`);
- legendas **palavra por palavra** a partir de `WordBoundary` (renderizadas como PNG com emoji);
- transiÃ§Ãµes, grade de cor, mÃºsica com ducking, loudness, `cover.jpg`, `captions.srt`, `metadata.json`;
- exporta **1080Ã—1920 H.264/AAC** de verdade (5 vÃ­deos prontos em `output_videos/`, um de 77,5 s);
- expÃµe **REST API com jobs + SSE** (`/api/make`, `/api/draft`, `/api/jobs`, `/api/events`, `/api/videos`, `/api/videos/<id>/file/...`) e MCP;
- aceita **`script_file` JSON** exatamente no formato que o Canal Dark jÃ¡ sabe produzir:

```json
{ "title": "...", "hook": "...", "scenes": [
    { "narration": "texto pt-BR", "search_query": "meteor night sky" } ], "cta": "" }
```

- aceita **mÃ­dia local** (`MEDIA_DIR` + `VISUAL_SOURCES=local`): dÃ¡ para despejar as mÃ­dias **licenciadas e com atribuiÃ§Ã£o do Canal Dark** em `media/` e usar `visualQueryEn` como `search_query`, preservando a proveniÃªncia.

**Como ficaria a integraÃ§Ã£o**

```
Angular (editor) â†’ Express â†’ POST http://127.0.0.1:8765/api/make  (X-Studio-Token)
                              body = script.json montado do PautaRecord
                              â†“ SSE /api/events (etapa/%)
                â† copia output_videos/<id>/short.mp4 + captions.srt + cover.jpg
                â† grava em projects/<id>/render/final.mp4 e atualiza stage=RENDERED
```

**O que delegar** ao purffle: TTS, legendas palavra-a-palavra, transiÃ§Ãµes, mÃºsica, grade, render e biblioteca de arquivos.
**O que nunca delegar**: dossiÃª, vÃ­nculo de afirmaÃ§Ãµes, QC, aprovaÃ§Ã£o humana e manifesto de direitos (o `metadata.json` do purffle lista `pixabay` por id, **sem autor nem URL de licenÃ§a** â€” nÃ£o serve como ficha de direitos).

**Riscos**: dois runtimes (Node + Python), porta/token extras, e o fork pode divergir do upstream. MitigaÃ§Ã£o: contrato em um Ãºnico arquivo (`purffle-bridge.ts`) e fallback para o motor FFmpeg nativo se a ponte falhar.

### 4.7 Roadmap sugerido (ordem que entrega valor a cada fase)

| Fase | Entrega | EsforÃ§o |
|---|---|---|
| **F0 â€” FundaÃ§Ã£o** | SQLite + `/api/projects` + jobs + SSE + biblioteca + `GET /api/videos/:id/stream`; migraÃ§Ã£o do `localStorage`; `stage: RENDERED` real | 2â€“3 d |
| **F1 â€” Editor** | Timeline com drag & drop + trim por mÃ­dia + inspetor + undo/redo + autosave; player de **prÃ©via renderizada** | 4â€“6 d |
| **F2 â€” Ãudio e paridade** | TTS pt-BR real; avatar no MP4; ASS templatizado; transiÃ§Ãµes + mÃºsica; preview/final | 3â€“5 d |
| **F3 â€” GeraÃ§Ã£o guiada** | Wizard 5 passos com progresso e cancelamento; fila em lote; versÃ£o curta/expandida A/B | 2â€“3 d |
| **F4 â€” VisualizaÃ§Ã£o** | Player final com Range + abas (roteiro/dossiÃª/manifesto/QC) + analytics manual | 2 d |
| **F5 â€” Desktop** | Electron corrigido, `preload`+IPC, chave com `safeStorage`, fontes/Ã­cones locais, instalador | 2â€“3 d |
| **F6 â€” ConsolidaÃ§Ã£o** | Testes Vitest nos mÃ³dulos puros (subtitles, entidades, ssrf, args de FFmpeg), README, CI | contÃ­nuo |

### 4.8 Quick wins (menos de um dia, alto impacto)

1. `export function startServer(port)` em `server.ts` e o Electron chamando â€” **hoje o desktop abre em tela branca**.
2. Bind em `127.0.0.1` por padrÃ£o (com flag `--lan`).
3. Setar `stage: 'RENDERED'` apÃ³s render OK + guardar o Ãºltimo MP4 em `projects/<id>/`.
4. Unificar a quebra de legenda (42) entre prÃ©via e export.
5. Elevar o budget para 600 kB (ou lazy-load do Material).
6. Empacotar Material Icons e as fontes em `public/assets/fonts/`.
7. `README.md` do produto + `.env.example` com `GEMINI_API_KEY`, `PORT`, `TTS_VOICE`.
8. Aviso real de envio ao Gemini (substituir `promptNoticeAccepted: true`).
9. Corrigir o limite de corpo (30 MB) ou enviar Ã¡udio por `multipart/form-data`.
10. Deduplicar os extratores de entidades em um mÃ³dulo compartilhado.

### 4.9 CritÃ©rios de aceite da nova interface

1. Do zero ao MP4 com avatar, voz e legenda em **â‰¤ 8 cliques**.
2. PrÃ©via de 60 s renderizada em **< 20 s**; final em **< 3 min**; progresso visÃ­vel e cancelÃ¡vel.
3. Nenhuma aÃ§Ã£o destrutiva sem undo; autosave â‰¤ 2 s; fechar o navegador nÃ£o perde trabalho.
4. A biblioteca sobrevive a reinÃ­cio e o player faz **seek** (Range).
5. Arquivo final **Ã© igual** Ã  prÃ©via (mesma composiÃ§Ã£o, avatar e legenda).
6. QC bloqueante impede render final sem fonte/licenÃ§a.
7. Zero `localStorage` como fonte de verdade; zero `any` na fronteira de API.

---

## 5. DecisÃµes que preciso de vocÃª

1. **Motor de render:** (a) evoluir sÃ³ o FFmpeg nativo do app; (b) **hÃ­brido**, usando o `purffle-shorts` para TTS/legendas/transiÃ§Ãµes e o Canal Dark como front editorial (mais rÃ¡pido para chegar a vÃ­deo com voz); (c) adotar o purffle inteiro e aposentar o Angular.
2. **Onde roda:** desktop Electron (offline, chaves locais) ou navegador local (`127.0.0.1`)?
3. **Avatar:** manter o SVG procedural (rÃ¡pido, sem licenÃ§a de terceiros) ou partir para um modelo neural (avatarz/WebGL â†’ mais realista, precisa de licenÃ§a comercial do personagem)?
4. **PublicaÃ§Ã£o:** fica fora do escopo (como a spec manda) ou entra como â€œexportar pacote pronto para uploadâ€ jÃ¡ na F4?

Com essas respostas, a F0 + F1 saem como cÃ³digo funcionando na prÃ³xima rodada.

---

## 6. AtualizaÃ§Ã£o de 25/11/2026 â€” chave Gemini instalada e funcionando

Depois do diagnÃ³stico, a chave Gemini de faixa gratuita foi configurada **apenas no servidor** e validada de ponta a ponta. O que mudou:

### 6.1 CorreÃ§Ãµes aplicadas

| # | MudanÃ§a | Motivo |
|---|---|---|
| 1 | `.env`, `.env.local`, `.env.*.local` adicionados ao `.gitignore` (`!.env.example`) | O `.env` **nÃ£o estava ignorado**: a chave poderia ir para o commit |
| 2 | `.env` criado (nunca versionado) com `GEMINI_API_KEY` e `GEMINI_MODEL` | Segredo isolado no processo Node |
| 3 | Modelo passou de `gemini-4-hydrogen` (const) para `activeGeminiModel()` lendo `GEMINI_MODEL` | Constante de mÃ³dulo lia o ambiente **antes** do `process.loadEnvFile()` |
| 4 | `DEFAULT_GEMINI_MODEL = 'gemini-flash-lite-latest'` | `gemini-4-hydrogen`/`3.8-flash` retornam **503 UNAVAILABLE** com frequÃªncia; `gemini-2.5-*` retornam **404 "no longer available to new users"** |
| 5 | `httpOptions.apiVersion = 'v1beta'` no cliente Gemini | O SDK usa **v1** por padrÃ£o, onde aliases `*-flash-lite-latest` **nÃ£o existem** (404) e `urlContext` nÃ£o estÃ¡ disponÃ­vel |
| 6 | `withGeminiModelFallback()` + cadeia `['gemini-flash-lite-latest', 'gemini-3.5-flash-lite']` + mensagem clara para 503 | Antes, um 503 devolvia o JSON cru do erro na interface |
| 7 | `.env.example` documenta `GEMINI_MODEL` | Descobribilidade |

### 6.2 EvidÃªncias (medidas nesta mÃ¡quina)

| Teste | Resultado |
|---|---|
| `/api/config/status` | `geminiConfigured: true`, `activeModel: gemini-flash-lite-latest` |
| Chave no bundle do navegador (`/`, `/main.js`) | **nÃ£o aparece** |
| `POST /api/gemini/script` (2 fontes, modo curto) | HTTP 200 em **2,1 s**, 4 cenas, `sourceIds` corretamente vinculados (`SRC-1` para o fato, `SRC-2` para a repercussÃ£o) |
| `POST /api/gemini/url-context` (2 URLs) | HTTP 200 em **7,2 s**, 6 fatos, 4 incertezas, 2 URLs recuperadas |
| `POST /api/research/extract` | `status: ok`, 2.600 caracteres extraÃ­dos |
| `tsc --noEmit` | 0 erros |

### 6.3 ObservaÃ§Ã£o importante de seguranÃ§a

A chave foi enviada pelo chat, portanto **existe no histÃ³rico desta conversa**. Recomenda-se:

1. criar uma chave dedicada ao projeto no AI Studio e revogar esta depois;
2. nunca commitar o `.env` (agora ignorado);
3. manter o servidor em `127.0.0.1` â€” o `npm run dev` do projeto usa `0.0.0.0` e nÃ£o hÃ¡ autenticaÃ§Ã£o.

### 6.4 Como trocar de modelo

Editar `GEMINI_MODEL` no `.env` e reiniciar o servidor (o `.env` Ã© lido no boot). Para listar o que a chave acessa:

```bash
node -e "fetch('https://generativelanguage.googleapis.com/v1beta/models?pageSize=200',{headers:{'x-goog-api-key':process.env.GEMINI_API_KEY}}).then(r=>r.json()).then(j=>console.log(j.models.map(m=>m.name).join('\n')))"
```

---

## 7. CorreÃ§Ã£o de 25/11/2026 â€” render MP4 falhava ao baixar (`drawtext` / fontconfig)

### 7.1 Sintoma

Ao clicar em **Baixar vÃ­deo 9:16 (.MP4)** o servidor devolvia:

```
Fontconfig error: Cannot load default config file: File not found
```

e o processo FFmpeg morria com `0xC0000005` (access violation), sem gerar o arquivo.

### 7.2 Causa

O filtro `drawtext` (faixa "CANAL DARK Â· APRESENTADOR VIRTUAL") precisa de uma fonte. O build do FFmpeg para Windows distribuÃ­do pelo gyan **nÃ£o inclui fontconfig configurado**, entÃ£o o filtro nÃ£o encontra a fonte padrÃ£o e derruba o processo.

Tentativa intermediÃ¡ria tambÃ©m falhou: passar `fontfile=C:/Windows/Fonts/arialbd.ttf` **quebra o parser de filtros**, porque o `:` do drive Ã© lido como separador de opÃ§Ãµes (`No option name near '/Windows/Fonts/...'`).

### 7.3 SoluÃ§Ã£o aplicada (`src/server/export-video.ts`)

1. `resolveLabelFontPath()` escolhe uma fonte existente, nesta ordem: `CANAL_DARK_FONT` (env) â†’ `public/assets/fonts/canal-dark-bold.ttf` (empacotada) â†’ Arial/Segoe UI Bold do Windows â†’ Arial/Liberation/DejaVu (macOS/Linux).
2. A fonte Ã© **copiada para a pasta de trabalho** e referenciada como `fontfile=label-font.ttf` â€” caminho relativo, **sem o `C:`** que quebra o parser.
3. `buildVideoFilter(includeLabel)` monta a cadeia condicionalmente (faixa + legenda).
4. Se o passe final falhar **por causa da faixa**, o render Ã© repetido **sem ela**, preservando a legenda â€” o vÃ­deo nunca mais Ã© perdido por um detalhe cosmÃ©tico.
5. Legenda reposicionada para a zona segura: `MarginV=48`, `FontSize=12` (â‰ˆ 80 px de texto e â‰ˆ 320 px de margem no 1080Ã—1920, acima da barra do Shorts).

### 7.4 EvidÃªncias

| Teste | Resultado |
|---|---|
| ReproduÃ§Ã£o isolada do `drawtext` sem `fontfile` | crash `0xC0000005` + erro de fontconfig |
| `drawtext` com `fontfile` relativo | exit 0 |
| `drawtext` + `subtitles` juntos | exit 0, imagem com diferenÃ§a PSNR 18 dB vs. fundo liso (texto realmente renderizado) |
| `POST /api/export/render-mp4` (2 cenas, 8 s, sem Ã¡udio) | **HTTP 200 em 2,6 s**, 246 KB, H.264 1080Ã—1920 + AAC, 8,0 s |
| InspeÃ§Ã£o visual do frame | faixa do canal legÃ­vel com caixa preta; legenda "O Copom manteve a Selic em 15% ao ano." com acentos corretos na zona segura |

Amostra gerada: `C:\CanalDark\teste-render-1080x1920.mp4`.

### 7.5 PendÃªncias relacionadas (do diagnÃ³stico inicial)

- O vÃ­deo final **ainda nÃ£o contÃ©m o avatar** â€” a faixa textual Ã© sÃ³ rÃ³tulo. Ver Â§4.5 (rasterizar o SVG e sobrepor).
- VÃ­deos sem Ã¡udio importado continuam saindo com faixa silenciosa (`anullsrc`); a soluÃ§Ã£o definitiva Ã© o TTS pt-BR (Â§4.5, item 4).

---

## 8. Avatar no MP4 e narraÃ§Ã£o automÃ¡tica em pt-BR (implementados em 25/11/2026)

Fecha as duas lacunas de Â§7.5.

### 8.1 NarraÃ§Ã£o: voz neural sem chave de API

- **Motor:** `msedge-tts` (mesmo serviÃ§o que o Edge/Clipchamp usam), em **Node puro** â€” sem Python, sem chave, sem custo. Vozes: `pt-BR-AntonioNeural` e `pt-BR-FranciscaNeural`.
- **NormalizaÃ§Ã£o compartilhada:** a regra de fala (nÃºmeros, `%`, `R$`, siglas) saiu de `speech-preview.ts` para `src/app/services/pt-br-speech.ts` e passou a ser usada **tambÃ©m no servidor** â€” a prÃ©via do navegador e o Ã¡udio do MP4 pronunciam igual.
- **Timeline dirigida pelo Ã¡udio:** cada cena Ã© sintetizada, medida, e a cena **cresce** quando a fala nÃ£o cabe (com 0,25 s de respiro). O SRT Ã© **retemporalizado** proporcionalmente (`src/server/subtitles.ts`), entÃ£o a legenda nÃ£o atrasa. Nada de voz cortada.
- **Faixa Ãºnica:** PCM 16 kHz mono decodificado via FFmpeg, concatenado com silÃªncio de preenchimento, gravado como WAV para o passe final (AAC 44,1 kHz).
- **Falha de TTS nÃ£o perde o vÃ­deo:** cena muda vira silÃªncio; se a narraÃ§Ã£o foi pedida e nada foi gerado, a API responde com erro explÃ­cito em vez de entregar um vÃ­deo mudo sem avisar.

### 8.2 Avatar: SVG do componente rasterizado e sobreposto

- `src/server/avatar-svg.ts` Ã© o **porte fiel** do componente `presenter-avatar.ts` (mesmas coordenadas, sobrancelhas por expressÃ£o, inclinaÃ§Ã£o da cabeÃ§a, balanÃ§o ao falar, boca e dentes).
- `src/server/avatar-overlay.ts` rasteriza com **`@resvg/resvg-js`** (binÃ¡rio nativo, sem navegador) em **8 nÃ­veis de abertura de boca**, monta um `concat` de imagens e codifica um **MOV com canal alfa** (`png/rgba`) na taxa do vÃ­deo.
- **Sincronismo por envelope de Ã¡udio:** `buildJawEnvelope()` calcula o RMS por quadro (30 fps) do PCM da narraÃ§Ã£o, normaliza pelo percentil 92, suaviza e quantiza em 8 nÃ­veis â€” a boca abre quando hÃ¡ fala e fecha no silÃªncio.
- **Por cena:** `avatarMode` define `full` (figura central, acima da legenda), `pip` (cartÃ£o arredondado no topo direito, como na prÃ©via) ou `hidden` (sem avatar). Cada janela entra no passe final via `overlay=...:enable='between(t,a,b)'`.
- Sem narraÃ§Ã£o (Ã¡udio importado do Clipchamp ou nenhum), o avatar usa uma respiraÃ§Ã£o suave para nÃ£o parecer congelado.

### 8.3 Interface

Na aba **EstÃºdio e QC â†’ Pacote de saÃ­da**, antes dos botÃµes de download:

- â˜‘ **NarraÃ§Ã£o pt-BR neural** + seletor de voz (Antonio/Francisca);
- â˜‘ **Avatar no vÃ­deo**;
- texto de apoio explicando o que cada opÃ§Ã£o faz.

O payload do render passou a enviar `narration`, `avatarMode` e `avatarExpression` por cena.

### 8.4 EvidÃªncias

| Teste | Resultado |
|---|---|
| Render 3 cenas (full / pip / hidden), sem mÃ­dia, com narraÃ§Ã£o | **HTTP 200 em 12,4 s** |
| DuraÃ§Ã£o planejada vs. real | 16,0 s â†’ **18,07 s** (falas nÃ£o cabiam; SRT remapeado) |
| Ãudio tem fala? | `mean âˆ’21,6 dB`, `peak âˆ’3,7 dB` |
| Frame t=2 s | avatar em tela cheia, boca aberta, **acima da legenda** |
| Frame t=8 s | avatar PiP com cartÃ£o arredondado, legenda livre |
| Frame t=13 s | cena `hidden`, sem avatar |
| Alfa do PNG | composiÃ§Ã£o sobre fundo vermelho sem caixa preta |

Amostra: `C:\CanalDark\teste-avatar-narracao.mp4` (18 s, 1,1 MB).

### 8.5 Infra e dependÃªncias

- **Novas dependÃªncias:** `msedge-tts` (TTS) e `@resvg/resvg-js` (rasterizaÃ§Ã£o). Ambas nativas/binÃ¡rias.
- **`angular.json`:** as duas foram marcadas como `externalDependencies` (build dev e produÃ§Ã£o) e excluÃ­das do `prebundle` do dev-server â€” sem isso o otimizador do Vite tenta empacotar o `.node` e quebra o SSR.
- **Arquivos novos:** `src/server/narration.ts`, `src/server/avatar-svg.ts`, `src/server/avatar-overlay.ts`, `src/server/subtitles.ts`, `src/app/services/pt-br-speech.ts`.

### 8.6 Limites conhecidos (prÃ³ximas etapas)

1. **Empacotamento:** com as dependÃªncias externas, o `server.mjs` de produÃ§Ã£o exige `node_modules` em runtime. O `files` do `electron-builder` hoje nÃ£o inclui `node_modules` â€” o instalador desktop precisarÃ¡ embarcÃ¡-las (Â§5, F5).
2. **TTS exige rede** (serviÃ§o do Edge). Sem internet, o render precisa rodar com narraÃ§Ã£o desligada.
3. **Trilha musical/efeitos** e **transiÃ§Ãµes/Ken Burns** continuam ausentes (Â§4.5, itens 4 e 5).
4. Render Ã© **sÃ­ncrono**: 16 s de vÃ­deo levaram 12 s, mas um Short de 90 s pode passar de um minuto de espera sem barra de progresso â€” a fila com SSE (Â§5, F0) resolve.
5. Boca quantizada em 8 nÃ­veis a 30 fps: leitura natural, sem interpolaÃ§Ã£o fina.

---

## 9. NotÃ­cias mais variadas e mÃ­dia mais coerente (25/11/2026)

### 9.1 Fontes de notÃ­cia: 11 â†’ 51 feeds

| Antes | Depois |
|---|---|
| 11 feeds fixos | **51 feeds**, todos respondendo |
| 143 manchetes (cache) | **400 manchetes** na janela |
| ~10 veÃ­culos | **28 veÃ­culos** |
| Sem filtro de data | **Janela explÃ­cita** (24 h / 48 h / 3 dias / 7 dias / sem filtro) |

**Fontes adicionadas:** 7 feeds do Google News (Brasil, Mundo, Economia, Tecnologia, CiÃªncia, Esportes, Entretenimento), AgÃªncia Brasil (5 editorias), g1 (polÃ­tica, ciÃªncia, esportes, pop), Folha (poder, ilustrada, esporte), UOL (economia, esporte, tecnologia, entretenimento), MetrÃ³poles (esportes), BBC Brasil, CartaCapital, Brasil de Fato, InfoMoney, Exame, Tecnoblog, ShowMeTech, MobileTime, ge, ESPN Brasil, Poder360, CNN Brasil, Jovem Pan, Veja, AgÃªncia Senado.

**SubstituÃ­dos por estarem mortos:** UOL Splash (404), R7 (404), TecMundo (204 sem conteÃºdo), Gazeta do Povo (0 itens), MetrÃ³poles Tecnologia (0 itens), g1 Esportes (0 itens), AgÃªncia CÃ¢mara (0 itens).

**EvidÃªncia do Ãºltimo refresh:** 51/51 feeds OK, 0 vazios, 400 itens, **todos publicados nas Ãºltimas 24 h**, mais recente com 8 minutos.

### 9.2 MÃ­dia: menos imagens, muito mais critÃ©rio

O padrÃ£o passou a ser **1 mÃ­dia por cena** (antes 2). As mudanÃ§as de seleÃ§Ã£o:

1. **Fim do casamento por substring.** `scoreAssetCoherence` usava `includes`, entÃ£o "Selic" casava com "Selic Alaska" e com o sobrenome "Å eliÄ‡". Agora o casamento Ã© por **palavra inteira** (`\b`), sobre tÃ­tulo **e descriÃ§Ã£o/categorias** do acervo (novo campo `description` em `MediaAsset`, vindo do `extmetadata` do Commons).
2. **ExigÃªncia de contexto.** Uma busca de **uma palavra** sÃ³ Ã© aceita se o ativo tambÃ©m trouxer um termo de contexto da cena/pauta. Isso barra homÃ´nimos e nomes parecidos.
3. **Fim dos termos genÃ©ricos.** A editoria saiu da busca e as queries visuais do roteiro sÃ³ entram se nomearem algo concreto (lista de termos genÃ©ricos: "reuniÃ£o", "comitÃª", "economia", "inflaÃ§Ã£o", "meeting", "building"...).
4. **Fim do preenchimento forÃ§ado.** Antes, se a busca nÃ£o achava nada bom, o cÃ³digo preenchia com os primeiros resultados do acervo. Agora a cena fica **sem mÃ­dia** e o render usa o cenÃ¡rio do estÃºdio â€” o que vocÃª pediu: menos imagens, mais coerÃªncia.
5. **Enquadramento como desempate:** vertical +1,5, horizontal âˆ’0,5, resoluÃ§Ã£o alta +1.
6. **RejeiÃ§Ã£o de conteÃºdo nÃ£o fotogrÃ¡fico** por tÃ­tulo/categorias: grÃ¡fico, mapa, logo, bandeira, print, tabela, pÃ´ster.
7. **Dedupe por tÃ­tulo** alÃ©m de id, para nÃ£o repetir a mesma foto em cenas diferentes.

### 9.3 Resultado medido (mesmas cenas, antes e depois)

| Cena | Antes | Depois |
|---|---|---|
| "Copom manteve a Selic em 15%" | `Kulturni programi NBVG - Marko Å eliÄ‡ MarÄelo` (pessoa errada) | `Banco Central do Brasil 1970.jpg` (vertical) |
| "decisÃ£o unÃ¢nime do comitÃª" | `Jennifer Mueller-Applegate FO- Selic Alaska` | **sem mÃ­dia** (nada coerente) |
| "Lula se reuniu com Haddad" | â€” | `Pronunciamento Ã  NaÃ§Ã£o` (foto do Lula, vertical) |
| "enchente na Avenida Paulista" | â€” | `Vista da Avenida Paulista - Sesc` (vertical) |

### 9.4 Na interface

- **Descoberta:** seletor de janela de atualidade + "mais recente dd/MM HH:mm" + botÃ£o **"Mostrar mais manchetes"** (30 por vez).
- **MÃ­dia e Voz:** o seletor de mÃ­dias por cena jÃ¡ abre em **1 mÃ­dia/cena**.

### 9.5 Limites

1. Acervos livres (Wikimedia/Internet Archive) **nÃ£o tÃªm foto do fato noticiado**: para pautas econÃ´micas abstratas, Ã© comum a cena ficar sem mÃ­dia. O caminho para cobrir isso Ã© Pexels/Pixabay (RF-07) ou banco prÃ³prio de imagens.
2. O filtro de coerÃªncia Ã© lexical: entende "Banco Central do Brasil" Ã— "Banco Central do Brasil", mas nÃ£o entende ironia, contexto ou imagem visualmente parecida com outro assunto.
3. Feeds mudam de URL com frequÃªncia; o app mostra o status por veÃ­culo, entÃ£o quebras aparecem no painel em vez de sumirem em silÃªncio.

### 9.6 DecisÃ£o registrada: manter sÃ³ acervos livres

Pexels/Pixabay **nÃ£o** serÃ£o integrados (nem com chave gratuita). ConsequÃªncia aceita de propÃ³sito:

- pautas abstratas (Selic, inflaÃ§Ã£o, PIB) costumam ficar **sem mÃ­dia**;
- a cena sem mÃ­dia usa o **cenÃ¡rio do estÃºdio** (`public/assets/studio-fallback-bg.jpg`), que jÃ¡ tem a faixa do canal e a legenda por cima;
- o QC sinaliza "cobertura visual" como **aviso**, nunca como bloqueio â€” o vÃ­deo pode ser aprovado mesmo sem imagem em alguma cena.

ValidaÃ§Ã£o com o pior caso (nenhuma cena com mÃ­dia): render de **16,1 s em 13,1 s**, 1080Ã—1920 H.264/AAC, avatar em tela cheia e em PiP, narraÃ§Ã£o e legenda sincronizadas. Amostra: `C:\CanalDark\teste-sem-midia.mp4`.

LimitaÃ§Ã£o visÃ­vel desse caminho: o cenÃ¡rio do estÃºdio Ã© **a mesma foto parada** em todas as cenas sem mÃ­dia â€” durante vÃ¡rios segundos e repetida entre cenas. Melhorias possÃ­veis, se fizer sentido: *Ken Burns* (zoom lento) no fundo e alternÃ¢ncia entre 2â€“3 cenÃ¡rios.

---

## 10. Ken Burns em todas as imagens (25/11/2026)

Aplicado o movimento de cÃ¢mera em **toda imagem parada** â€” fotos do acervo **e** o cenÃ¡rio do estÃºdio usado nas cenas sem mÃ­dia. VÃ­deos de verdade e cor sÃ³lida nÃ£o recebem o filtro (jÃ¡ tÃªm movimento ou nÃ£o tÃªm o que mover).

### 10.1 Como funciona

- Filtro `zoompan` com **10% de variaÃ§Ã£o de zoom** ao longo de cada cena, calculado pelo nÃºmero de quadros (`step = 0.1 / (duraÃ§Ã£o Ã— 30)`).
- **AlternÃ¢ncia aproximaÃ§Ã£o/afastamento** por Ã­ndice de segmento: duas cenas seguidas nÃ£o repetem o mesmo movimento.
- Zoom centralizado (`x/y` em `iw/2-(iw/zoom/2)`), para nÃ£o deslocar o enquadramento.
- Entrada da imagem em **30 fps fixos** (`-framerate 30`), senÃ£o o `zoompan` receberia 25 fps por padrÃ£o e o movimento ficaria irregular.
- **Base 1,5Ã—** (`scale=1620:2880` antes do `zoompan`, saÃ­da 1080Ã—1920): o zoom recorta de uma imagem maior, entÃ£o nÃ£o amolece como aconteceria ampliando a partir dos 1080 px finais.

### 10.2 EvidÃªncias

| Teste | Resultado |
|---|---|
| Movimento entre 1 s e 4 s da mesma cena | **PSNR 21,7 dB** (antes do filtro os quadros eram idÃªnticos) |
| Enquadramento | sem bordas pretas; avatar, faixa e legenda estÃ¡ticos (correto: sÃ³ o fundo se move) |
| Tempo de render (2 cenas, 11 s) | **8,9 s** â€” igual ao render sem Ken Burns |
| Arquivo | 1080Ã—1920, 30 fps, H.264/AAC, ~2 MB para 11 s |

Amostra: `C:\CanalDark\teste-ken-burns.mp4`.

### 10.3 Efeito colateral aceitÃ¡vel

O movimento aumenta a taxa de bits (o arquivo ficou ~2Ã— maior) porque o codificador gasta mais em cena com deslocamento. Para Shorts de atÃ© 3 minutos isso continua longe de qualquer limite prÃ¡tico.

---

## 11. PolÃ­tica de duraÃ§Ã£o: o menor vÃ­deo que monetiza (25/11/2026)

**DecisÃ£o do produto:** Shorts curtos, no mÃ­nimo necessÃ¡rio para monetizar. Passar um pouco do alvo Ã© aceitÃ¡vel; ficar **abaixo** do mÃ­nimo, nÃ£o.

### 11.1 O que mudou

| Antes | Depois |
|---|---|
| Modos "curta (45â€“60 s)" e "expandida (90â€“150 s)" | **"Curto (45â€“58 s)"** e **"MonetizÃ¡vel (60â€“75 s)"** |
| Meta de 180â€“230 palavras / 90â€“140 s | **6 cenas de 26 a 32 palavras** (156â€“192 no total) |
| QC avisava quando passava de 60 s | QC avisa quando fica **abaixo de 60 s** e quando passa de 180 s |
| DuraÃ§Ã£o final dependia sÃ³ do roteiro | **Piso determinÃ­stico de 60 s** no render |

### 11.2 Como o piso Ã© garantido (trÃªs camadas)

1. **Meta por cena no prompt.** Modelos seguem "26 a 32 palavras por cena" muito melhor do que um total solto. Se o roteiro sair abaixo de 150 palavras, o servidor faz **uma Ãºnica correÃ§Ã£o** pedindo explicitamente a faixa por cena (nunca um laÃ§o).
2. **Ajuste de velocidade medido.** Se a fala medida ainda ficar abaixo do piso, a narraÃ§Ã£o Ã© re-sintetizada **uma vez** na velocidade corrigida (`medida/alvo`, mÃ­nimo 0,8Ã—). NÃ£o inventa conteÃºdo nem muda o texto.
3. **Respiro distribuÃ­do.** Se nem a 0,8Ã— a fala chega ao piso, a diferenÃ§a Ã© distribuÃ­da como pausa entre as cenas. O Ken Burns e o avatar continuam animando esse tempo, entÃ£o nÃ£o parece tela parada.

### 11.3 EvidÃªncias

| CenÃ¡rio | Resultado |
|---|---|
| Roteiro de 140 palavras / 50 s planejados | 58,3 s com ajuste de velocidade (`0,903Ã—`) â€” curto |
| **116 palavras / 50 s planejados, piso 62 s** | **62,0 s exatos** (`0,8Ã—` + respiro distribuÃ­do) |
| CabeÃ§alhos de resposta | `X-Video-Seconds`, `X-Narration-Rate`, `X-Narration-Seconds` |
| Interface | mostra "Ãšltimo render: 62s Â· voz a 0,8Ã— para alcanÃ§ar o piso de 1 minuto" |

Amostra: `C:\CanalDark\teste-monetizavel.mp4` (62,0 s, 1080Ã—1920).

### 11.4 Nota de honestidade sobre a regra

O "1 minuto" **nÃ£o Ã©** um requisito formal do YouTube: a elegibilidade ao compartilhamento de receita Ã© do **canal** (1.000 inscritos + 10 milhÃµes de visualizaÃ§Ãµes de Shorts em 90 dias), e Shorts podem ter atÃ© **3 minutos**. O minuto foi adotado aqui como **piso editorial de seguranÃ§a** â€” Ã© o que a especificaÃ§Ã£o do projeto jÃ¡ tratava no CritÃ©rio 15 (risco de reivindicaÃ§Ã£o em vÃ­deos acima de 1 minuto) e o que o usuÃ¡rio definiu como alvo. O teto de 3 minutos, esse sim, Ã© regra da plataforma e estÃ¡ no QC.

---

## 12. Etapa 10 da spec: QC e arquivo por pauta (25/11/2026)

Fecha a Ãºltima etapa da lista da spec (Â§2) e os critÃ©rios de aceite 2 e 8 do MVP. SÃ³ os **dados do YouTube** (critÃ©rio 14) ficaram de fora, por decisÃ£o explÃ­cita.

### 12.1 O que passou a existir

Cada pauta agora Ã© um diretÃ³rio com o pacote completo (Â§4.12):

```
projects/<pautaId>/
â”œâ”€â”€ video.mp4                 1080Ã—1920 H.264/AAC
â”œâ”€â”€ thumbnail.jpg             540Ã—960, frame em ~1 s do prÃ³prio vÃ­deo
â”œâ”€â”€ legendas.srt / .vtt       VTT gerado do SRT, com timestamps remapeados
â”œâ”€â”€ roteiro.txt               roteiro + fontes + crÃ©ditos
â”œâ”€â”€ manifesto-direitos.json   autoria, licenÃ§a, atribuiÃ§Ã£o por ativo
â”œâ”€â”€ qc-report.json            relatÃ³rio de QC do momento do render
â”œâ”€â”€ render.json               duraÃ§Ã£o real e velocidade da narraÃ§Ã£o
â””â”€â”€ project.json              snapshot completo da pauta
```

**Endpoints novos**

| MÃ©todo | Rota | FunÃ§Ã£o |
|---|---|---|
| `GET` | `/api/projects` | Lista com `hasVideo`, `hasThumbnail`, `videoSeconds` |
| `GET/PUT/DELETE` | `/api/projects/:id` | LÃª, grava e remove o `project.json` |
| `GET` | `/api/projects/:id/video` | MP4 com **HTTP Range** (player pode buscar) |
| `GET` | `/api/projects/:id/thumbnail` | Capa |
| `GET` | `/api/projects/:id/file/:name` | SRT, VTT, roteiro, manifesto, QC (allowlist) |

**Gate de aprovaÃ§Ã£o (critÃ©rios 2 e 8):** `POST /api/export/render-mp4` agora aceita `pautaId` e `mode`. Em `mode: 'final'` o servidor **lÃª o `project.json` do disco** e recusa com `409` se houver QC bloqueante ou se o estÃ¡gio nÃ£o for `APPROVED`. Sem identificaÃ§Ã£o de pauta (ou com `mode: 'preview'`), devolve o binÃ¡rio/arquiva a prÃ©via sem liberar o pacote.

### 12.2 Cliente

- `StudioStore` passou a **espelhar as pautas no servidor** (PUT debounced de 800 ms, sÃ³ do que mudou), com `localStorage` como cache/fallback e `syncFromServer()` no boot para recuperar pautas de outro navegador.
- `markRendered()` grava `stage: RENDERED` e o `render` na pauta â€” o estÃ¡gio existia no tipo e nunca era atribuÃ­do.
- A aba **EstÃºdio e QC** ganhou **"Renderizar prÃ©via"** ao lado de "Gerar pacote final", cartÃ£o do pacote arquivado (capa, duraÃ§Ã£o, aviso "abaixo de 1 minuto", links para abrir/baixar e para o manifesto/SRT) e mensagem do gate quando o render Ã© recusado.

### 12.3 EvidÃªncias (fluxo real, via API)

| Passo | Resultado |
|---|---|
| `PUT` pauta DRAFTED com QC bloqueante | 200 |
| Render `final` sem aprovaÃ§Ã£o | **409** â€” "O QC tem itens bloqueantesâ€¦" |
| `PUT` pauta APPROVED com QC limpo | 200 |
| Render `final` aprovado | **200** â€” 8 arquivos gravados |
| `GET /video` com `Range: bytes=0-1023` | **206** `bytes 0-1023/1274817` |
| `GET /thumbnail` | 200 `image/jpeg` (60 KB) |
| `GET` manifesto | 200 com o conteÃºdo |
| `GET /api/projects` | `hasVideo: true`, `hasThumbnail: true`, `videoSeconds: 8` |
| Id malicioso (`../../etc`) | **400** |

### 12.4 Bug encontrado e corrigido no caminho

A primeira execuÃ§Ã£o gravou o pacote **sem faixa do canal e sem avatar**. Causa: o grafo montava sempre `[2:v]split=2[avsrcF][avsrcP]`, mas quando **todas** as cenas usavam o mesmo enquadramento, um dos ramos ficava sem conexÃ£o e o FFmpeg abortava com `Filter 'split' has output 0 (avsrcP) unconnected`. O `catch` de seguranÃ§a entÃ£o renderizava sem faixa/avatar â€” falha silenciosa que sÃ³ apareceu porque a thumbnail foi inspecionada.

CorreÃ§Ã£o: o `split` sÃ³ Ã© criado quando os dois enquadramentos existem no vÃ­deo; com um modo sÃ³, o stream `[2:v]` Ã© usado direto. O aviso de fallback tambÃ©m passou a logar sÃ³ a primeira linha do erro, em vez do dump completo do FFmpeg.

### 12.5 SituaÃ§Ã£o da spec

| Item da spec | Estado |
|---|---|
| Â§2, etapas 1â€“9 | âœ… concluÃ­das |
| Â§2, etapa 10 (QC + arquivo) | âœ… **concluÃ­da agora** |
| Â§11, critÃ©rios 1â€“9 | âœ… (critÃ©rios 2 e 8 passaram a ser **impostos pelo servidor**) |
| Â§16, critÃ©rios 10â€“12 | âœ… avatar no MP4, composiÃ§Ã£o e revisÃ£o |
| Â§17, critÃ©rio 15 (QC de direitos/duraÃ§Ã£o) | âœ… |
| **Â§17, critÃ©rio 14 (analytics do YouTube)** | â¸ï¸ **fora de escopo por decisÃ£o do usuÃ¡rio** |

Com isso, a lista de implementaÃ§Ã£o da spec estÃ¡ **fechada**; o que resta Ã© o registro de desempenho, que depende de dados do YouTube.

---

## 13. Fila de render com progresso (25/11/2026)

Antes, "Gerar pacote final" prendia o botÃ£o por ~35 s (e passaria de um minuto num Short de 90 s) sem nenhum retorno. Agora o render roda em fila no servidor e a interface acompanha ao vivo.

### 13.1 Servidor (`src/server/render-jobs.ts`)

- **Um worker por vez:** render Ã© CPU/IO pesado; paralelizar degradaria o FFmpeg.
- **HistÃ³rico de 25 jobs** em memÃ³ria, com `status`, `stage`, `pct`, `message`, `elapsedSec`, `error` e `result`.
- **Progresso real do pipeline**, nÃ£o tempo estimado: cada etapa reporta quando comeÃ§a e quando avanÃ§a (narraÃ§Ã£o cena a cena, montagem segmento a segmento).
- **Cancelamento:** job na fila Ã© cancelado na hora; job em execuÃ§Ã£o recebe o pedido e a interface mostra "cancelamento solicitado" (o pipeline checa entre etapas, sem matar o FFmpeg no meio).
- **SSE** em `/api/jobs/events`, com snapshot inicial, broadcast a cada mudanÃ§a e heartbeat de 15 s.

| MÃ©todo | Rota | FunÃ§Ã£o |
|---|---|---|
| `POST` | `/api/render` | Valida + gate + **enfileira**, devolve `202 { job }` |
| `GET` | `/api/jobs` | Lista (fila + histÃ³rico) |
| `GET` | `/api/jobs/:id` | Um job |
| `POST` | `/api/jobs/:id/cancel` | Cancela |
| `GET` | `/api/jobs/events` | SSE com a lista a cada mudanÃ§a |

O endpoint sÃ­ncrono antigo (`/api/export/render-mp4`) continua funcionando e compartilha a mesma validaÃ§Ã£o, o mesmo gate e a mesma execuÃ§Ã£o â€” os testes de API nÃ£o precisaram ser reescritos.

### 13.2 Cliente (`src/app/services/render-queue.ts`)

- ServiÃ§o com `EventSource`, reconexÃ£o automÃ¡tica e **polling de 2 s como rede de seguranÃ§a** se o SSE cair.
- Sinais `jobs`, `activeJob`, `activeCount`.
- A aba EstÃºdio e QC ganhou **cartÃ£o de progresso** (etapa, barra, mensagem, "N na fila", botÃ£o Cancelar) e o botÃ£o de render desabilita enquanto hÃ¡ job desta pauta.
- Um `effect` reage ao fim do job: grava `stage: RENDERED` + `render` na pauta e mostra o pacote arquivado.

### 13.3 Progresso medido (render de 62 s)

```
na fila 0 â†’ iniciando 1 â†’ narraÃ§Ã£o 3 â†’ 12 â†’ 20 â†’ 28
â†’ montagem 53 â†’ 61 â†’ 70 â†’ avatar 76 â†’ render 88 â†’ arquivo 96 â†’ concluÃ­do 100
```

13 eventos SSE, 34,5 s de ponta a ponta, 8 arquivos no pacote.

### 13.4 Dois bugs corrigidos no caminho

1. **SSE nÃ£o entregava nada:** `/api/jobs/events` estava declarado depois de `/api/jobs/:id`, entÃ£o `"events"` era interpretado como id e a rota respondia 404. Em produÃ§Ã£o o `EventSource` cairia no polling silenciosamente â€” funcionaria, mas sem tempo real. Corrigido movendo a rota para antes.
2. **RÃ©gua fora de ordem:** o avatar Ã© montado *depois* dos segmentos, mas reportava 36% depois de a montagem chegar a 86% â€” a barra andaria para trÃ¡s. A escala passou a ser monotÃ´nica: narraÃ§Ã£o 3â€“28, montagem 44â€“70, avatar 76, render 88, arquivo 96.

### 13.5 PersistÃªncia em uso real

Enquanto a fila era implementada, trÃªs pautas criadas **na interface** jÃ¡ apareceram no disco (`projects/`), incluindo uma `APPROVED` â€” confirmando que o espelhamento do `StudioStore` para o servidor funciona fora dos testes: tÃ­tulo, dossiÃª, QC e estÃ¡gio sobrevivem ao navegador.

---

## 14. Foto real da matÃ©ria no lugar de imagem de acervo (25/11/2026)

O usuÃ¡rio pediu para usar **a foto publicada na matÃ©ria pesquisada** em vez de imagens de acervo sem relaÃ§Ã£o com o fato.

### 14.1 Causa raiz de as imagens "nÃ£o terem sentido"

Duas coisas somadas:

1. **O app nunca extraÃ­a a imagem da matÃ©ria.** `extractArticleMetadata` lia tÃ­tulo, descriÃ§Ã£o, autor e trecho, mas nenhum `og:image` â€” entÃ£o sÃ³ sobrava acervo livre, que raramente tem o fato noticiado.
2. **Os portais bloqueavam o nosso User-Agent.** Teste direto na URL do UOL: UA `CanalDarkEditorial/0.1` â†’ **403 Access Denied**; UA de navegador â†’ **200** com tÃ­tulo e `og:image`. Ou seja, a extraÃ§Ã£o caÃ­a em `limited`, sem texto e sem imagem, e o pipeline seguia sÃ³ com acervo.

### 14.2 O que foi implementado

1. **ExtraÃ§Ã£o da imagem**: `extractArticleImage()` lÃª `og:image`, `og:image:url`, `og:image:secure_url`, `twitter:image` e o `image` do JSON-LD, resolve URL relativa contra a pÃ¡gina e captura `og:image:alt` e crÃ©dito (`credit`/`article:author`).
2. **User-Agent de navegador** centralizado em `src/server/http.ts` (`WEB_USER_AGENT`, sobrescrevÃ­vel por `CANAL_DARK_USER_AGENT`), aplicado em: extraÃ§Ã£o de pÃ¡gina, feeds RSS, GDELT, Internet Archive e download de mÃ­dia. **Wikimedia mantÃ©m o UA descritivo** â€” a polÃ­tica deles exige isso.
3. **Ativo de primeira classe**: a foto vira `MediaAsset` com `provider: 'article'`, `licenseName: 'Â© veÃ­culo (uso editorial a confirmar)'`, `attributionText` e `pageUrl` da matÃ©ria; fica em `pauta.dossier.articleMedia`.
4. **Prioridade na montagem**: `auto-fill` recebe `articleAssets` e os coloca **antes** de qualquer busca de acervo, ocupando a primeira cena (o gancho).
5. **ComposiÃ§Ã£o 9:16 sem cortar o rosto**: imagens paradas passam a entrar **inteiras sobre um fundo desfocado delas mesmas** (`split` + `gblur` + `overlay`), em vez de recorte direto. Foto de retrato era cortada no nariz.
6. **TransparÃªncia**: novo item de QC *"Foto da matÃ©ria (direito do veÃ­culo)"* como **aviso**, e a foto tambÃ©m aparece em **MÃ­dia e Voz** com botÃ£o para anexar a qualquer cena.

### 14.3 EvidÃªncias

| Teste | Antes | Depois |
|---|---|---|
| ExtraÃ§Ã£o da URL do UOL | `limited`, tÃ­tulo vazio, sem imagem | **`ok`**, tÃ­tulo correto com acentos, `og:image` do CDN do UOL |
| Cena 1 do auto-fill | sÃ³ acervo (comitÃª de direitos humanos) | **foto da matÃ©ria**, `provider: article` |
| Render da cena | recorte fechado no rosto | foto inteira sobre fundo desfocado |
| Download da imagem do CDN | â€” | HTTP 200 no render (UA de navegador) |

Amostra: `C:\CanalDark\teste-foto-materia.mp4`.

### 14.4 Aviso que fica registrado no produto

A foto da matÃ©ria Ã© **material de terceiro**: o crÃ©dito e o link vÃ£o para o manifesto, mas o direito de uso Ã© do veÃ­culo. O QC marca como **aviso** (nÃ£o bloqueia) e o texto na interface diz isso explicitamente. Uso jornalÃ­stico com atribuiÃ§Ã£o Ã© prÃ¡tica comum, mas a decisÃ£o â€” e o risco â€” sÃ£o do canal. Se preferir, o filtro de QC pode ser promovido a **bloqueante** com uma linha de cÃ³digo.

---

## 15. Filtro de virais e fontes de celebridades (25/11/2026)

### 15.1 Choquei: testada e descartada (com motivo)

O pedido era adicionar a Choquei. Teste:

| VerificaÃ§Ã£o | Resultado |
|---|---|
| `choquei.com.br` | certificado TLS de **haute.one** â†’ `ERR_TLS_CERT_ALTNAME_INVALID` |
| `www.choquei.com.br` | `*.relay.prd.lvt.services`, `/feed/` â†’ **404** |
| `choquei.com/feed/` | 200, 10 itens, **mas o mais recente Ã© de 31/08** (3 meses) e sÃ£o posts de SEO genÃ©ricos ("Como escolher um streaming de mÃºsica") |

Ou seja: o domÃ­nio antigo agora Ã© outra plataforma e o novo Ã© um WordPress parado. O conteÃºdo real da Choquei vive em X/Instagram, que o projeto **nÃ£o raspa** (decisÃ£o da spec Â§21 e barreira tÃ©cnica: exige login).

**No lugar entraram trÃªs fontes de celebridades que publicam de verdade**, testadas com item do dia:

| Fonte | Feed | Itens | Mais recente |
|---|---|---|---|
| **OFuxico** | `ofuxico.com.br/feed/` | 10 | hoje, 23:00 |
| **Capricho** | `capricho.abril.com.br/feed/` | 20 | hoje, 23:00 |
| **Terra DiversÃ£o** | `terra.com.br/diversao/rss.xml` | 10 | hoje, 22:44 |

Descartadas por estarem mortas: Hugo Gloss (certificado expirado), Em Off (DNS), Ãrea VIP (403), Quem (DNS), Caras (403), LÃ©o Dias (parado desde 2023), Na Telinha (0 itens), Contigo (DNS), Purepeople (404).

### 15.2 Filtro de virais

O ranking **nÃ£o Ã© opiniÃ£o**: soma sinais verificÃ¡veis no prÃ³prio feed.

| Sinal | Peso |
|---|---|
| "viralizou", "bombou", "repercutiu" | 3 |
| "morre", "acidente", "internado", "cÃ¢ncer" | 3 |
| internautas/redes sociais/TikTok/Instagram | 2 |
| treta, detonou, alfinetou, indireta | 2 |
| flagra, assume, confessa, revela, desabafa | 2 |
| namoro, affair, termina, traiÃ§Ã£o | 2 |
| influencer, famosos, BBB, sertanejo, funk | 2 |
| chocante, inacreditÃ¡vel, absurdo | 2 |
| **mesmo assunto em N outros veÃ­culos** | +1 a +3 |
| veÃ­culo de celebridades | +2 |
| Ãºltimas 6h / 24h | +2 / +1 |

O sinal mais forte Ã© a **repetiÃ§Ã£o entre veÃ­culos**: tÃ­tulo repetido em 20+ portais indica assunto quente (ex.: morte do guitarrista do Duran Duran apareceu em 25 veÃ­culos). A contagem usa um Ã­ndice invertido de termos, nÃ£o comparaÃ§Ã£o par a par.

- Endpoint: `GET /api/discovery/rss?viral=1&minViral=4`
- Cada item devolve `viralScore`, `viralReasons` e `sourceCount`, exibidos como selo ðŸ”¥ no cartÃ£o.
- **PadrÃ£o da interface: "ðŸ”¥ Virais"** (era a lista completa antes); o botÃ£o "Tudo" volta ao comportamento antigo.

### 15.3 DetecÃ§Ã£o de feed parado

Um feed pode responder 200 e nÃ£o publicar nada hÃ¡ meses â€” foi exatamente o caso da Choquei, e antes disso passaria silencioso como "ok". Agora a coleta compara o item mais recente com 7 dias e marca `stale`, com aviso na interface: *"Fontes sem publicaÃ§Ã£o recente (respondem, mas estÃ£o paradas): g1 (g1-ciencia)"*.

### 15.4 Resultado medido

| MÃ©trica | Antes | Depois |
|---|---|---|
| Feeds configurados | 51 | **54** |
| Feeds respondendo | 51 | **54** |
| Itens na lista | 400 (todos) | **120 virais** (nota â‰¥ 4) |
| Celebridades/Entretenimento nos virais | 12 | **25** |
| Fontes paradas visÃ­veis | 0 (silencioso) | **1** (`g1-ciencia`) |

---

## 16. O apresentador sai da frente da foto, e as imagens passam a casar (25/11/2026)

TrÃªs queixas do usuÃ¡rio, duas causas reais.

### 16.1 "O narrador aparece em todas as cenas e as fotos nÃ£o aparecem"

A inspeÃ§Ã£o da pauta renderizada mostrou: **as 6 cenas tinham foto** (todas baixando 200) e **as 6 estavam com `avatarMode: 'full'`** â€” ou seja, o apresentador cobria o centro da foto em todas.

**Nova regra do render** (decidida no servidor, olhando o que realmente carregou):

| SituaÃ§Ã£o da cena | Apresentador |
|---|---|
| tem imagem que baixou | **nÃ£o aparece** |
| nÃ£o tem imagem (ou o download falhou) | **tela cheia** |
| Ã© a Ãºltima cena e tem imagem | **PiP** (fechamento) |
| `avatarMode: 'hidden'` explÃ­cito | nunca aparece |

A decisÃ£o usa `sceneVisuals[]`, preenchido durante a montagem: se o download da imagem falhar, a cena conta como "sem imagem" e o apresentador entra â€” o vÃ­deo nunca fica com tela vazia.

A **prÃ©via do app** passou a usar a mesma regra (`effectiveAvatarMode`), entÃ£o o que se vÃª antes de renderizar Ã© o que sai no arquivo.

### 16.2 "As fotos nÃ£o fazem sentido" â€” a causa era o match por palavra solta

Reproduzindo o auto-fill da pauta *Duran Duran*:

| Cena | Antes | Depois |
|---|---|---|
| "Andy Taylor" | **Taylor & Kent tea set** (jogo de chÃ¡ do Andy Mabbett) | `Andy Taylor - Duran Duran 1983.jpg` |
| "Duran Duran" | **Dolores Duran, 1955** / **Carolus-Duran, Mrs. Astor** (pintura) | `Duran Duran 1983.jpg` |

Duas correÃ§Ãµes:

1. **ExpressÃ£o, nÃ£o palavras soltas**: nome composto ("Andy Taylor", "Duran Duran") sÃ³ Ã© aceito se aparecer **como expressÃ£o** no tÃ­tulo/descriÃ§Ã£o do ativo. Antes bastava conter cada palavra em qualquer lugar.
2. **Verbo de manchete nÃ£o Ã© nome**: "Morre Andy Taylor" deixou de virar termo de busca â€” 60 verbos de manchete (morre, revela, confessa, detona, posaâ€¦) sÃ£o removidos do inÃ­cio do nome prÃ³prio, tanto no servidor quanto no cliente.

### 16.3 TransiÃ§Ãµes

- **Troca de imagem**: fade de **0,18 s** no inÃ­cio de cada segmento (menos o primeiro, que viria de preto sem motivo).
- **Apresentador**: entra e sai com fade de **0,25 s** de alfa, por janela â€” nada de aparecer/sumir de estalo.

### 16.4 EvidÃªncias

| VerificaÃ§Ã£o | Resultado |
|---|---|
| Render 3 cenas (foto / sem foto / foto final) | 12,5 s, 1080Ã—1920 |
| Cena 1 (com foto) | **sem apresentador**, foto inteira sobre fundo desfocado |
| Cena 2 (sem foto) | **apresentador em tela cheia** |
| Cena 3 (Ãºltima, com foto) | **apresentador em PiP** |
| Fade no corte t=5 s | brilho **21 â†’ 29 â†’ 37 â†’ 39** (subindo do preto) |
| Fade no corte t=10 s | brilho **50 â†’ 81 â†’ 94** |
| Auto-fill "Andy Taylor" / "Duran Duran" | jogo de chÃ¡ e pintura **rejeitados**; fotos certas aceitas |

Amostra: `C:\CanalDark\teste-avatar-regra.mp4`.

### 16.5 O que o usuÃ¡rio precisa refazer

As fotos **jÃ¡ anexadas** na pauta antiga continuam sendo as erradas (tea set, Dolores Duran): a correÃ§Ã£o vale para novas buscas. Basta limpar as cenas e rodar de novo "Buscar nomes citados e adicionar".

---

## 17. BotÃ£o "Refazer mÃ­dia das cenas" (25/11/2026)

Para nÃ£o exigir limpeza manual cena a cena: um botÃ£o em **MÃ­dia e Voz** descarta a mÃ­dia de todas as cenas e refaz a busca com as regras atuais.

- Store: `refillAllScenesMedia()` roda `autoFillMediaFromNames` com `replaceExisting: true` (o merge descarta o que existia) e reporta quantos ativos entraram e quantas cenas ficaram sem imagem coerente.
- A foto da matÃ©ria continua tendo prioridade (nova busca inclui `articleAssets`).
- Feedback ao final: *"MÃ­dia refeita: N ativo(s) em M cena(s). X cena(s) ficaram sem imagem coerente e usam o cenÃ¡rio do estÃºdio."*

**Teste numa cÃ³pia da pauta do Duran Duran** (a original nÃ£o foi tocada):

| Cena | Antes | Depois |
|---|---|---|
| 1 | foto da matÃ©ria | **foto da matÃ©ria** (mantida) |
| 2 | Duran Duran 1983 | **Andy Taylor â€“ Duran Duran 1983** |
| 3 | Dolores Duran, 1955 | **Duran Duran 1983** |
| 4 | Duran duran pelo 1984 | Andy Taylor SUFC (homÃ´nimo â€” ver nota) |
| 5 | **Taylor & Kent tea set** | **Duran duran pelo 1984** |
| 6 | **Carolus-Duran, Mrs. Astor** | **Duran Duran 1986** |

Tempo: **1,0 s** (cache quente). 6/6 cenas com mÃ­dia; 5/6 com a imagem correta.

**Limite conhecido:** a cena 4 pegou outro "Andy Taylor" (jogador, imagem do Sheffield United). O casamento Ã© lexical â€” nÃ£o distingue homÃ´nimos. A foto estÃ¡ no acervo com o nome exato; trocar manualmente pela busca Ã© o caminho (ou aceitar o cenÃ¡rio do estÃºdio para essa cena).

---

## 18. PublicaÃ§Ã£o no YouTube (implementada em 25/11/2026)

> **Muda o escopo do produto.** A spec (Â§12 e critÃ©rio 8) declara publicaÃ§Ã£o fora do MVP. O app agora publica, **sempre com aprovaÃ§Ã£o humana explÃ­cita**.

### 18.1 O que existe

| MÃ³dulo | FunÃ§Ã£o |
|---|---|
| `src/server/youtube-auth.ts` | OAuth 2.0 sem SDK: consentimento, troca de cÃ³digo, refresh com cache, `youtubeFetch` autenticado, info do canal |
| `src/server/publish-metadata.ts` | TÃ­tulo/descriÃ§Ã£o/tags â€” base **determinÃ­stica** (fontes, crÃ©ditos, aviso de IA) + enriquecimento opcional por Gemini, com validaÃ§Ã£o de limites |
| `src/server/youtube-upload.ts` | Upload **resumable** em chunks de 8 MB, espera de processamento, `thumbnails.set`, `captions.insert` (SRT pt-BR) |
| `src/server/youtube-insights.ts` | Analytics do vÃ­deo e comentÃ¡rios/respostas/moderaÃ§Ã£o |
| `src/server/publish-quota.ts` | Contabilidade de cota (dia do PacÃ­fico, bloqueio em 90%) e limites de post |
| `src/server/publish-service.ts` | Gate + orquestraÃ§Ã£o + `publish.json` + estÃ¡gio `PUBLISHED` |
| `src/server/tiktok.ts` / `instagram.ts` | Adaptadores condicionados a auditoria/app review, com motivo explÃ­cito de bloqueio |
| `src/server/scheduler.ts` | Agendamento + autopilot (com `requireApproval` travado em `true`) |
| `src/app/components/publish-panel.ts` | Painel: conexÃ£o, metadados editÃ¡veis, privacidade, agendamento, resultado, desempenho e comentÃ¡rios |

### 18.2 Guardrails verificados

| Teste | Resultado |
|---|---|
| Publicar sem aprovaÃ§Ã£o | **409** (gate lÃª o `project.json` no disco) |
| Publicar sem `video.mp4` | **409** "Renderize o pacote final antes" |
| YouTube sem credenciais | **409** "defina YOUTUBE_CLIENT_IDâ€¦" |
| PÃºblico com foto de veÃ­culo sem confirmaÃ§Ã£o | **409** (direitos avaliados antes de conexÃ£o) |
| TÃ­tulo com 120 caracteres | **422** com a lista de problemas |
| SÃ³ TikTok, sem audit | job roda e falha com "Defina TIKTOK_ACCESS_TOKENâ€¦" |
| Autopilot pedindo `requireApproval: false` | resposta mantÃ©m **`true`** |

### 18.3 Metadados gerados (medido)

- **DeterminÃ­stico**: tÃ­tulo 32/100, categoria 25 (News & Politics), 6 tags (70/500), descriÃ§Ã£o com fontes, crÃ©dito de cada mÃ­dia, ressalva de apuraÃ§Ã£o, aviso de IA/avatar e hashtags.
- **Com Gemini** (3,2 s): tÃ­tulo 58/100, **3 alternativas**, 15 tags (154/500), abertura de descriÃ§Ã£o; se falhar ou vier invÃ¡lido, cai no determinÃ­stico.

### 18.4 PrÃ©-requisitos para funcionar de verdade (aÃ§Ã£o do usuÃ¡rio)

1. Google Cloud: ativar **YouTube Data API v3** e criar credencial **OAuth client** com redirect `http://127.0.0.1:3000/api/youtube/auth/callback`.
2. **Cole Client ID e Secret no prÃ³prio painel** ("Configurar YouTube"): o servidor grava no `.env`, aplica em memÃ³ria (sem reiniciar) e abre a autorizaÃ§Ã£o â€” `POST /api/youtube/config`.
3. Manter o app OAuth **"Em produÃ§Ã£o"** â€” em "Em teste" o refresh token expira em **7 dias**.
4. Canal verificado por telefone para **thumbnail personalizada**.
5. TikTok: sÃ³ apÃ³s o **audit** (antes disso todo post sai privado/SELF_ONLY â€” o app recusa).
6. Instagram: conta **profissional** + app Meta com `instagram_content_publish` + `CANAL_DARK_PUBLIC_BASE_URL` (a API baixa o vÃ­deo de URL pÃºblica; o app roda em 127.0.0.1).

> Nenhuma credencial OAuth pode ser criada por cÃ³digo: o Google exige que o dono da conta crie o cliente no Console. O app removeu todo o resto do atrito (ediÃ§Ã£o de arquivo, reinÃ­cio, colagem de token). Para trocar de conta/projeto: `DELETE /api/youtube/config`.

### 18.5 Cota

`videos.insert` = **1.600 unidades**; thumbnail 50; legenda 400; canal 1 â†’ **~2.050 por publicaÃ§Ã£o**, ou **4â€“5 por dia** na cota padrÃ£o de 10.000. O app bloqueia em 9.000 e informa o horÃ¡rio de reset.

### 18.6 O que **nÃ£o** foi testado

O envio real ao YouTube depende das credenciais acima â€” nÃ£o hÃ¡ conta conectada nesta mÃ¡quina. Todo o caminho atÃ© o upload (gate, metadados, fila, agendamento, autopilot, `publish.json`) foi exercitado; o `videos.insert` em si sÃ³ pode ser validado pelo usuÃ¡rio apÃ³s conectar.

**A/B de thumbnail:** nÃ£o existe API. O app oferece "Trocar capa" (manual) e o teste real fica no **YouTube Studio â†’ Test & Compare**.

---

## 20. Ritmo, gancho e dinÃ¢mica visual (implementado em 26/11/2026)

Motivo: os dois primeiros Shorts ficaram com **25â€“28 s de visualizaÃ§Ã£o mÃ©dia** (37â€“45%) e **47â€“50% de "stayed to watch"**. DiagnÃ³stico medido no MP4 publicado: **6 pausas de 1,30 s** (5 entre cenas + 1 no fim) â€” **7,7 s de silÃªncio em 69,7 s (11%)**.

### 20.1 Causas encontradas

| Causa | Onde |
|---|---|
| Respiro fixo de 0,25 s por cena | `narration.ts` |
| ~1 s de silÃªncio que o TTS devolve nas pontas e nÃ£o era aparado | idem |
| ~0,9 s de pausa **interna** no ponto final de cada frase (o TTS respira) | idem â€” sÃ³ descoberto na mediÃ§Ã£o |
| Cena nunca encolhia: `max(planned, fala + 0,25)` segurava 10 s com 8 s de fala | idem |
| Piso de 62 s distribuÃ­do como silÃªncio em todas as cenas | idem |
| Visual: 1 imagem por cena, Ken Burns sÃ³ com zoom central, "transiÃ§Ã£o" = fade de preto 0,18 s | `export-video.ts` |

### 20.2 O que mudou

**Ãudio**
- `trimSilence()` apara as pontas (RMS 10 ms, margem 60 ms).
- `compressInternalSilence()` encurta pausas internas para **0,30 s** (`NARRATION_MAX_PAUSE_SEC`).
- Respiro entre cenas: **0,15 s** (`NARRATION_BREATH_SEC`).
- A cena encolhe para a fala (`max(1,2 s, fala + respiro)`).
- Sobra de piso: micro-pausas de atÃ© 0,35 s + resto no fim (o card de fechamento cobre).

**Roteiro**
- Novo modo **`rapido`** (padrÃ£o): 4 cenas, 100â€“125 palavras, **38â€“48 s**. `short` e `expanded` (piso 62 s) continuam.
- Gancho obrigatÃ³rio â‰¤ 14 palavras, comeÃ§ando a primeira cena.
- `closing` vira **pergunta ao pÃºblico**.

**Visual**
- Shots de ~2,8 s por cena (atÃ© 4), com **recortes virtuais** da mesma foto quando falta mÃ­dia.
- 6 variantes de cÃ¢mera (zoom in/out, pan Lâ†’R, Râ†’L, duas diagonais).
- TransiÃ§Ãµes: corte seco, **zoom-punch** e **flash branco** (sem fade de preto).
- **Legenda karaokÃª** (ASS, palavra a palavra em Ã¢mbar) â€” SRT/VTT continuam no pacote.
- **Card de gancho** nos primeiros 2 s com a manchete.
- **Card de fechamento** com a pergunta + "COMENTE AQUI EMBAIXO".
- Barra de progresso Ã¢mbar e vinheta leve.

**Contrato**
- `render.json` grava `dynamics`, `cuts`, `avgShotSec`, `firstCutSec`.
- QC novo **`qc-pacing`**: palavras vs. alvo do modo e presenÃ§a de pergunta no fechamento.
- EstÃºdio e QC: toggles de **dinÃ¢mica alta** e **legenda karaokÃª**.

### 20.3 MediÃ§Ãµes depois (render de validaÃ§Ã£o, 4 cenas)

| MÃ©trica | Antes | Depois |
|---|---|---|
| Maior pausa | 1,30 s | **0,31 s** |
| Total de silÃªncio | 7,7 s / 69,7 s | **~1,8 s / 26,1 s** (a cada 0,3 s Ã© o limite configurado) |
| Cortes | 6 (1 por cena) | **11** |
| Shot mÃ©dio | ~11,6 s | **2,38 s** |
| Primeiro corte | ~11 s | **1,49 s** |
| DuraÃ§Ã£o | 69,7 s | 26,1 s (roteiro de teste) |

### 20.4 LimitaÃ§Ãµes e riscos observados

- **Cota do Gemini TTS**: durante os testes a API entrou em 429 e o render caiu para o Edge no meio do vÃ­deo (`tts: "mixed"`). O fallback funcionou; a prÃ³xima renderizaÃ§Ã£o volta ao Gemini quando a pausa expira.
- **Tempo de render**: ~26 s para 4 cenas/11 shots (antes ~28 s para 6 cenas/6 shots). Shots a mais nÃ£o encareceram na proporÃ§Ã£o esperada.
- **Card vs. legenda**: o card de fechamento teve de ir para o topo (10%) porque a legenda ocupa a faixa inferior; o CTA passou a ser a Ãºltima linha do mesmo texto para nÃ£o sobrepor.
- `drawbox` nÃ£o aceita `t` na largura: a barra de progresso Ã© desenhada em passos com `enable`.

---

## 21. Modo documento: o formato "print da fonte" (implementado em 26/11/2026)

ReferÃªncia analisada: um Short de 38 s do canal **Burro News**. MediÃ§Ãµes do arquivo:

| CaracterÃ­stica | ReferÃªncia |
|---|---|
| Cortes | **3** (shots de 7 a 19 s) |
| Visual | pÃ¡ginas/documentos com texto denso, rolagem contÃ­nua |
| Pessoa em cena | nÃ£o (pele â‰ˆ 2,7%) |
| Legenda | bloco **pequeno** no rodapÃ© |
| Ãudio | RMS **âˆ’17,6 dB**, pico âˆ’1,0 dB, com trilha de fundo |

Ou seja: o vÃ­deo nÃ£o Ã© montagem de fotos â€” Ã© **a fonte na tela**.

### 21.1 O que foi implementado

**`src/server/document-page.ts`** â€” "pÃ¡gina" sintÃ©tica em SVG â†’ PNG (resvg):
- cabeÃ§alho com o **veÃ­culo** em Ã¢mbar (domÃ­nio longo vai truncado; a data migra para o rodapÃ©);
- manchete em Arial Bold;
- parÃ¡grafos do trecho da matÃ©ria, com **trecho destacado** (marca-texto Ã¢mbar);
- **pull quote** com barra Ã¢mbar preenchendo a sobra da folha;
- rodapÃ© com URL e data;
- altura dinÃ¢mica (texto longo â†’ pÃ¡gina mais alta â†’ rolagem).

**`export-video.ts`** â€” modo `videoMode: 'documento'`:
- cada cena vira uma **pÃ¡gina com rolagem vertical** (`crop` com `y` animado por `t` â€” ~40 px/s);
- sem fotos, sem avatar, **sem tarja** (o cabeÃ§alho da pÃ¡gina jÃ¡ identifica o veÃ­culo);
- legenda **compacta** (FontSize 7, MarginV 22) no rodapÃ©;
- cortes sÃ³ na troca de documento.

**Ãudio** â€” `loudnorm=I=-14:TP=-1.5:LRA=11` no passe final (padrÃ£o de Shorts).

**Contrato** â€” `RenderRequest.videoMode` e `sources[]`; `NarrationState.videoMode`; `render.json` grava `videoMode`.

**UI** â€” seletor **Formato: Fotos / Documento** no EstÃºdio e QC.

### 21.2 MediÃ§Ãµes do render de validaÃ§Ã£o (4 cenas, 2 fontes)

| MÃ©trica | ReferÃªncia | Nosso modo documento |
|---|---|---|
| DuraÃ§Ã£o | 38,3 s | 22,8 s (roteiro de teste) |
| Cortes | 3 | **3** |
| Rolagem | contÃ­nua | **confirmada** (frames de 8 s e 14 s diferentes) |
| Ãudio | âˆ’17,6 dB RMS / âˆ’1,0 pico | **âˆ’13,8 dB / âˆ’1,4** |
| Pessoa em cena | nÃ£o | nÃ£o |

### 21.3 Limites

- O print Ã© **sintÃ©tico**, nÃ£o uma captura do site: capturar a pÃ¡gina real exigiria navegador headless, lida com paywall e layout que muda. O efeito visual Ã© o mesmo e o texto vem do dossiÃª (fonte citada).
- A pÃ¡gina usa o `excerpt` do RSS; artigos com trecho muito curto geram folha mais vazia (o pull quote mitiga).
- A **trilha de fundo** da referÃªncia nÃ£o foi adicionada: vocÃª pediu sem mÃºsica. Fica como fase opcional.
- O modo documento **nÃ£o substitui** o de fotos: Ã© escolha por pauta.

---

## 22. Modo cartÃµes: tipografia cinÃ©tica na identidade da Brasa (implementado em 26/11/2026)

ReferÃªncia visual: Shorts de canal de notÃ­cias com **cartÃµes tipogrÃ¡ficos** sobre fundo escuro, cartÃ£o da matÃ©ria e faixa de fonte. A cÃ³pia Ã© estrutural; a identidade Ã© a da Brasa.

### 22.1 Como o frame Ã© montado (`src/server/news-card.ts`)

1. Fundo `#0a0d12` com **brilho de brasa** (gradiente Ã¢mbar) no terÃ§o inferior.
2. **Chip do canal** no topo esquerdo, Ã¢mbar â€” usa `CHANNEL_LABEL` sem o sufixo.
3. **Bloco tipogrÃ¡fico** com atÃ© 4 elementos: `pill` Ã¢mbar (ex.: "SEGUNDO AGENDADOPODER.COM.BR"), linha fina cinza-azulada (editoria), **palavra gigante** branca (atÃ© 118 px) e `pill` de aÃ§Ã£o.
4. **CartÃ£o da matÃ©ria**: papel `#f7f5ef`, `rx 26`, crÃ©dito do veÃ­culo, tÃ­tulo, **trecho marcado em Ã¢mbar** e corpo.
5. **Faixa inferior**: barra preta 80%, borda Ã¢mbar, manchete em caixa alta e `FONTE Â· veÃ­culo Â· veÃ­culo`.

Todo texto Ã© **medido antes de desenhar** (Arial Bold â‰ˆ 0,68 em/caractere) e a fonte Ã© reduzida atÃ© caber â€” nada Ã© cortado na borda.

### 22.2 Beats e render

- `buildSceneBeats()` (determinÃ­stico): `pill` = "SEGUNDO \<veÃ­culo\>", `line` = editoria, `word` = entidade detectada, `action` = abertura da segunda frase. Cena com mais de uma frase gera **2 beats** (o segundo Ã© sÃ³ o cartÃ£o ampliado).
- Cada beat â†’ **um segmento PNG** com duraÃ§Ã£o `cena / beats`; cortes secos, sem avatar, sem tarja (o chip Ã© a marca), sem Ken Burns.
- Legenda do transcript em estilo `cards` (menor, acima da faixa inferior).
- `render.json` grava `videoMode: 'cards'`.

### 22.3 Contrato e UI

- `videoMode: 'fotos' | 'documento' | 'cards'` no render e no `NarrationState`.
- Seletor **Formato** no EstÃºdio e QC com as trÃªs opÃ§Ãµes.
- `editorial` no payload vira a linha fina dos cartÃµes.

### 22.4 ValidaÃ§Ã£o

- Render de 3 cenas / 17,6 s: **6 beats**, chip, cartÃ£o e faixa corretos.
- TrÃªs correÃ§Ãµes feitas no caminho: chip sem truncar no meio da frase, legenda deixando de cobrir a faixa inferior (MarginV 40) e mediÃ§Ã£o de largura recalibrada (0,62 â†’ 0,68 + letter-spacing).

### 22.5 Limites

- CartÃ£o **sintÃ©tico** a partir do trecho do dossiÃª â€” nÃ£o Ã© captura do site.
- A "aÃ§Ã£o" do pill Ã© heurÃ­stica (abertura da segunda frase); sem Gemini, pode sair genÃ©rica.
- Sem trilha sonora nesta versÃ£o.

---

## 23. Voz offline com Kokoro + console Streamlit (implementado em 26/11/2026)

Pedido: voz prÃ³pria, offline, sem CUDA/PyTorch, com mistura de vozes, e uma interface local de 3 abas.

### 23.1 Ambiente verificado

| Item | Resultado |
|---|---|
| Python | 3.12.10 Â· pip 25.0.1 |
| `kokoro-onnx` | **0.6.1** (+ `onnxruntime` 1.32, `phonemizer`, `espeakng-loader`) |
| Modelos | `kokoro-v1.0.onnx` (310 MB) + `voices-v1.0.bin` (27 MB) na raiz |
| espeak-ng | resolvido pelo `espeakng-loader` (nÃ£o precisou instalar binÃ¡rio) |
| Desempenho | **2,8 s** para 5,8 s de fala (~2Ã— tempo real em CPU Ryzen) |
| Vozes pt-BR | `pm_alex`, `pf_dora`, `pm_santa` |

### 23.2 Como ficou

**Python** (`python/`): `voices.py` (mistura de vetores + config), `tts.py` (CLI textoâ†’WAV), `voice_studio.py` (prÃ©via/salvar), `download_models.py`, `smoke_test.py`.

**Node**: `src/server/kokoro.ts` spawna o CLI (processo separado, nÃ£o prende o Express), resolve a raiz do projeto de forma robusta (o SSR pode rodar com cwd diferente) e devolve WAV 24 kHz que o pipeline reamostra para 16 kHz â€” igual aos outros motores.

**Motor**: `TtsEngine = 'kokoro' | 'gemini' | 'edge'`. Kokoro Ã© o padrÃ£o quando os modelos existem (`TTS_ENGINE=kokoro`); se o Python falhar, cai no Edge sem deixar cena muda â€” e o motivo fica em `ttsFallback`.

**Identidade da voz**: mistura Ã© mÃ©dia ponderada dos vetores de estilo (510Ã—1Ã—256). 70% `pm_alex` + 30% `pf_dora` â†’ `voz_canal.npy`; preferÃªncias em `config.json`. O vetor misto fica 70% mais prÃ³ximo da voz A (distÃ¢ncia 6,4 contra 15,0), confirmando a matemÃ¡tica.

**Console** (`studio_app.py`, Streamlit em **http://localhost:8501**):
- **Gerar vÃ­deo** â€” lista pautas, edita a narraÃ§Ã£o de cada cena, salva e dispara `POST /api/studio/render/:id` (endpoint novo: monta cenas, SRT e opÃ§Ãµes do `project.json`), com barra de progresso, player e download.
- **EstÃºdio de voz** â€” duas vozes, slider de mistura e velocidade, frase de teste com prÃ©via imediata, e botÃ£o para salvar a voz padrÃ£o.
- **HistÃ³rico** â€” vÃ­deos renderizados com player/download e configuraÃ§Ã£o da URL da API.

### 23.3 Prova de execuÃ§Ã£o

- `smoke_test.py`: 5,78 s de Ã¡udio em 2,8 s (pt-BR, mistura 70/30).
- Render real pelo console: `engine: kokoro`, `voice: blend`, 13,03 s, Ã¡udio **âˆ’15,2 dB RMS / âˆ’1,4 dB pico**, **0 pausas â‰¥0,35 s**.

### 23.4 Limites

- Modelos somam ~354 MB e ficam **fora do git** (`*.onnx`, `*.bin`, `voz_canal.npy`).
- O console Ã© uma **casca**: o render, os formatos e a publicaÃ§Ã£o continuam no app Angular/Node.
- Kokoro nÃ£o tem controle de estilo (Ã¢ncora/urgente); o `style` do Gemini Ã© ignorado nesse motor.

---

## 24. Voz do canal global e estÃºdio dentro do app (implementado em 26/11/2026)

Problema: a voz era escolhida **por pauta**, entÃ£o cada vÃ­deo novo exigia reconfigurar â€” e o estÃºdio de mistura sÃ³ existia no Streamlit (uma segunda porta).

### 24.1 Regra nova

- `config.json.default = { "engine": "kokoro", "voice": "blend" }` Ã© a **voz do canal**.
- `parseRenderRequest`: se `narration.useChannelVoice !== false`, o servidor **descarta** `engine`/`voice` do payload e usa a voz do canal. Pautas antigas (Gemini/Charon) passam a sair com a voz do canal **sem serem editadas**.
- `defaultTtsEngine()` e `resolveTtsVoice()` leem esse padrÃ£o primeiro; `.env` vira sÃ³ fallback.
- ExceÃ§Ã£o: `useChannelVoice: false` mantÃ©m a voz prÃ³pria daquela pauta.

### 24.2 EstÃºdio no app

`src/app/components/kokoro-voice-studio.ts`, em **MÃ­dia e Voz**:

- Voz 1 / Voz 2, mistura (%) e velocidade (0,70â€“1,40);
- frase de teste + **Ouvir prÃ©via** (`POST /api/kokoro/preview`, mistura avulsa sem gravar);
- **Salvar como voz do canal** (`POST /api/kokoro/voice`) â†’ `.npy` + `config.json`, e jÃ¡ marca `default`.
- O seletor de voz do app (`narration-voice-picker`) agora **mostra** a voz do canal e, ao trocar, grava o novo padrÃ£o (`PUT /api/voice/default`) â€” escolher Ã© salvar.

### 24.3 Rotas novas

| Rota | FunÃ§Ã£o |
|---|---|
| `GET/PUT /api/voice/default` | voz do canal (todas as pautas) |
| `GET /api/kokoro/state` | vozes + mistura salva |
| `POST /api/kokoro/preview` | WAV da mistura (sem salvar) |
| `POST /api/kokoro/voice` | grava a mistura e a torna padrÃ£o |

### 24.4 Prova

- Pauta gravada com `gemini`/`Charon`, renderizada **sem** `useChannelVoice` â†’ `engine: kokoro`, `voice: blend`.
- Mesma pauta com `useChannelVoice: false` â†’ `engine: edge`, `voice: pt-BR-AntonioNeural` (exceÃ§Ã£o respeitada).
- `POST /api/kokoro/preview` â†’ 200 `audio/wav`; misturas 20/80 e 80/20 geram arquivos de tamanhos diferentes (158 KB e 155 KB).
- App e fluxo completo em **uma porta** (3000); Streamlit virou opcional.






---

## 19. Voz: Gemini TTS no lugar da voz genÃ©rica (implementado em 26/11/2026)

### 19.1 O que mudou

A narraÃ§Ã£o deixou de ser sÃ³ Edge (`pt-BR-AntonioNeural`) e passou a ter **motor plugÃ¡vel**, com **Gemini TTS como padrÃ£o**, usando a mesma chave Gemini e a faixa gratuita.

| Arquivo | MudanÃ§a |
|---|---|
| `src/server/gemini.ts` | `synthesizeSpeechWithGemini()`: `responseModalities: [AUDIO]`, `speechConfig` com voz e `languageCode: pt-BR`; pausa de cota **separada** da geraÃ§Ã£o de texto; cadeia de modelos TTS |
| `src/server/narration.ts` | Motores `gemini`/`edge`, catÃ¡logo `TTS_VOICES`, presets de estilo, **cache de PCM**, fallback automÃ¡tico e `engineUsed`/`ttsModel` no resultado |
| `src/server/export-video.ts` | `narration.engine`/`style`/`fallbackToEdge`; o resultado leva motor, voz e modelo |
| `src/server/projects.ts` | `render.json` grava `tts: { engine, voice, model }` |
| `src/server.ts` | `POST /api/tts/preview` (WAV para ouvir), `tts` em `/api/config/status`, parse do motor/estilo |
| `src/app/components/narration-voice-picker.ts` | Seletor Ãºnico (motor Â· voz Â· estilo Â· **Ouvir amostra**) usado no QC e em MÃ­dia e Voz |
| Modelo | `NarrationState.engine` e `.style` (opcionais: pautas antigas seguem vÃ¡lidas) |

### 19.2 Vozes disponÃ­veis (Gemini)

Kore (firme, feminina) Â· Charon (grave, masculina) Â· Puck (jovem, masculina) Â· Aoede (leve, feminina) Â· Fenrir (intensa, masculina).
**Reserva:** Antonio e Francisca (Edge). Estilos: Ã¢ncora Â· explicativo Â· urgente Â· leve Â· neutro.

### 19.3 MediÃ§Ãµes reais nesta mÃ¡quina

| Teste | Resultado |
|---|---|
| Preview (Kore, WAV) | **10,61 s** de Ã¡udio, 24 kHz mono, gerado em **7,1 s** |
| Render E2E com Gemini | 62 s de vÃ­deo (piso respeitado), `tts.engine=gemini`, voz Kore, `gemini-2.5-flash-preview-tts` |
| Render E2E com Edge | 62 s de vÃ­deo, `rate=0.8` (desaceleraÃ§Ã£o do piso) |
| Ãudio do MP4 â€” Gemini | mÃ©dia **âˆ’24,2 dB** Â· pico **âˆ’1,4 dB** |
| Ãudio do MP4 â€” Edge | mÃ©dia **âˆ’29,0 dB** Â· pico **âˆ’4,4 dB** |
| Cache de TTS | segunda sÃ­ntese do mesmo texto: **0,0 s** (sem chamada Ã  API) |
| Fallback | chave invÃ¡lida â†’ cenas caem no Edge e a faixa Ã© gerada (nunca fica muda) |

### 19.4 Como usar

1. Aba **EstÃºdio e QC** (ou **MÃ­dia e Voz**) â†’ seÃ§Ã£o de narraÃ§Ã£o.
2. Escolha motor **Gemini TTS**, a voz e o estilo.
3. Clique **Ouvir amostra** (toca a voz real, nÃ£o a do navegador).
4. Renderize: o MP4 sai com essa voz; `render.json` registra motor/voz/modelo.

### 19.5 Limites conhecidos

- **LatÃªncia:** 6â€“20 s por cena (6 cenas â‰ˆ 1â€“2 min de TTS). O render total mediu ~55 s para 2 cenas, incluindo ffmpeg.
- **Cota gratuita diÃ¡ria:** a API nÃ£o informa o saldo; 4 chamadas seguidas passaram sem 429. Se estourar, o vÃ­deo continua com o Edge e o job informa o motivo.
- **Sem controle de velocidade no Gemini:** o piso de 62 s Ã© garantido por respiro distribuÃ­do (o Edge ainda usa desaceleraÃ§Ã£o).
- **Estilo:** a instruÃ§Ã£o vai no prompt; se o modelo comeÃ§ar a lÃª-la em voz alta, `TTS_STYLE_INSTRUCTIONS=0` desliga.
- **Amostras para escolher:** `C:\CanalDark\amostras\amostra-gemini-*.wav` e `amostra-edge-*.wav` (mesma frase, mesmo estilo).
















---

## 25. `CanalDark.bat`: um arquivo para tudo (26/11/2026)

Duplo clique resolve o ambiente inteiro, em ordem, com mensagens claras:

1. **Node.js** â€” se faltar, explica onde instalar e para.
2. **DependÃªncias do app** â€” `npm install` sÃ³ quando `node_modules` nÃ£o existe.
3. **FFmpeg** â€” avisa (sem travar) se nÃ£o estiver no PATH.
4. **Python + Kokoro** â€” confere versÃ£o, instala `requirements.txt` se preciso e baixa os
   modelos (~354 MB) apenas na primeira vez; qualquer falha aqui **nÃ£o impede** o app de
   funcionar (cai para Gemini/Edge).
5. **Servidor** â€” se a porta 3000 jÃ¡ estiver ocupada, sÃ³ abre o navegador; senÃ£o sobe o app
   e abre o navegador apÃ³s compilar.

VariÃ¡vel `CANAL_DARK_NO_BROWSER=1` impede a abertura automÃ¡tica (Ãºtil em teste/automaÃ§Ã£o).

Testado nos dois caminhos: servidor jÃ¡ rodando (sai em 0 sem duplicar processo) e partida
fria (app no ar em 6 s, voz do canal ativa).

---

## 26. Rodar sem navegador: CLI, modo app e lixeira (26/11/2026)

Problema: a aba do Chrome caÃ­a com **Out of Memory** em sessÃµes longas (modo dev + hot reload,
prÃ©via de mÃ­dia carregando vÃ­deo inteiro, SSE sem fechar).

### 26.1 CLI (`scripts/render-cli.mjs`)

- `npm run cli -- list` e `npm run render -- <id> --formato â€¦ --voz â€¦`
- Sobe o servidor de produÃ§Ã£o sozinho (`dist/` compilado na hora se faltar), usa
  `POST /api/studio/render/:id`, desenha a barra de progresso e imprime caminho, duraÃ§Ã£o,
  formato, voz e cortes.
- **Nenhuma aba envolvida** â€” resolve o OOM por construÃ§Ã£o.
- `render.bat`: menu de pauta e formato para uso sem terminal.

### 26.2 Modo app

- `CanalDark.bat` agora compila quando o cÃ³digo mudou, sobe `npm start` (produÃ§Ã£o) e abre em
  janela `--app` do Edge/Chrome (fallback: navegador padrÃ£o). `CanalDark.bat --dev` mantÃ©m o HMR.
- PWA: `public/manifest.webmanifest` + Ã­cones 192/512/apple-touch, `display: standalone`.

### 26.3 MemÃ³ria

- `MemoryGuard`: aviso quando o heap passa de ~600 MB (ou 55% do limite), com **Recarregar** e
  **Modo leve** (desliga o vÃ­deo de prÃ©via â€” o maior consumidor).
- `render-queue` fecha o `EventSource` no destroy.

### 26.4 Lixeira

`deleteProject` passou a **mover** a pauta para `projects/.trash/<id>-<data>` em vez de apagar.
Motivo: o botÃ£o de excluir Ã© um clique e some com vÃ­deo + dossiÃª; 7 pautas foram perdidas hoje
assim (nÃ£o havia lixeira). Para esvaziar: apague a pasta `.trash` quando quiser.

### 26.5 ValidaÃ§Ã£o

| Teste | Resultado |
|---|---|
| `cli list` | lista pautas com estÃ¡gio e se tÃªm vÃ­deo |
| `render --formato cartoes` | 25 s, 15 cortes, plano 2,97 s, `formato: cards` |
| `render --formato fotos` | 55 s, 18 cortes, 8 MB |
| produÃ§Ã£o | app 200, `manifest.webmanifest` 200, Ã­cone 200, HTML aponta o manifest |

---

## 27. Cena parada: controle de movimento (26/11/2026)

Pedido: tirar o movimento das cenas.

### 27.1 O que existia

| Fonte de movimento | Onde |
|---|---|
| Ken Burns (6 variantes: zoom in/out, pan, diagonal) | `buildKenBurnsFilter` |
| `flash` (fade branco 0,07 s) e `punch` (zoom soco) | escolha de transiÃ§Ã£o por corte |
| Rolagem da pÃ¡gina | modo documento (`crop` animado por `t`) |
| AlternÃ¢ncia tipografiaâ†”cartÃ£o | modo cartÃµes (~3 s por cartÃ£o) |

### 27.2 Regra nova

`motion: 'none' | 'kenburns'` (padrÃ£o **none**), por pauta, no render e no CLI (`--movimento parado|kenburns`).

Com **Parado**:
- fotos: imagem fixa (sem `zoompan`, transiÃ§Ã£o sempre `cut`, sem flash/punch);
- documento: pÃ¡gina enquadrada no topo, sem rolagem;
- cartÃµes: **um cartÃ£o por cena** (sem troca no meio).

### 27.3 Prova (PSNR de frames a 0,15 s de distÃ¢ncia, mesma cena)

| Modo | PSNR | Leitura |
|---|---|---|
| Fotos + Parado | **67,7 dB** | praticamente idÃªntico = sem movimento |
| Fotos + Ken Burns | **23,3 dB** | movimento real |
| Documento + Parado | **67,5 dB** | sem rolagem |
| CartÃµes + Parado | 3 cortes (3 cenas) | 1 cartÃ£o por cena |
| CartÃµes + Ken Burns | 5 cortes | alternÃ¢ncia normal |

> Nota de mÃ©todo: a primeira mediÃ§Ã£o deu "diferente" por causa da legenda e do card de gancho
> (que sai aos 2 s); a comparaÃ§Ã£o passou a usar recorte sem legenda e instantes apÃ³s o gancho.

### 27.4 Interface

Select **Movimento** ao lado de **Formato** no EstÃºdio e QC, gravado em
`pauta.narration.motion` e enviado no payload do render.

---

## 28. App desktop com Electron (26/11/2026)

Pedido: rodar o app como aplicativo de desktop, por `npm run app`.

### 28.1 O que jÃ¡ existia e o que faltava

O `package.json` jÃ¡ declarava Electron 45 + `electron-builder`, mas:
- o **binÃ¡rio do Electron nÃ£o estava baixado** (`node_modules/electron/dist` ausente);
- `electron/main.js` usava `import` sem `"type": "module"` (nÃ£o carregava), importava o
  servidor **no processo principal**, fixava a porta 3000 e esperava `setTimeout(1200)`.

### 28.2 Arquitetura nova

`electron/main.mjs` (ESM) + `scripts/app-launcher.mjs`:

1. **Perfil portÃ¡til** em `.electron-data/` (o `%APPDATA%` pode negar escrita).
2. **Porta livre** (3000, 3001, â€¦) testando bind antes.
3. **Servidor como processo filho**: `node dist/canal-dark/server/server.mjs` com
   `PORT`, `HOST=127.0.0.1`, `NODE_ENV=production`, log em `logs/electron-server.log`.
4. **Espera a API** responder (`/api/config/status`, atÃ© 60 s) em vez de sleep fixo.
5. **Janela** 1440Ã—960, fundo `#0a0d12`, Ã­cone da Brasa, menu em portuguÃªs.
6. **Fechamento limpo**: `before-quit` â†’ `taskkill /T /F` no filho (leva FFmpeg/Python).
7. **InstÃ¢ncia Ãºnica**; se o lock falhar, segue mesmo assim em vez de abrir nada.
8. **Falha do servidor**: pÃ¡gina de erro local com o caminho do log.

Launcher: confere o binÃ¡rio (com instruÃ§Ã£o se faltar), compila quando `src/` estÃ¡ mais novo
que `dist/`, e **repete sem `--no-sandbox`** se o Chromium cair com `STATUS_BREAKPOINT`
(comum em conta de administrador/sessÃ£o sem desktop).

### 28.3 Server: `HOST` e pasta de trabalho

- `HOST` (padrÃ£o `0.0.0.0`) â€” o Electron usa `127.0.0.1`.
- `createWorkDir()`: o render usa `CANAL_DARK_WORK_DIR` â†’ TEMP â†’ `build/render-tmp`.
  Motivo: dentro do app desktop o TEMP estava bloqueado (`EPERM` em `mkdtemp`) e o render
  falhava; agora ele acha uma pasta gravÃ¡vel.

### 28.4 Prova

| Teste | Resultado |
|---|---|
| `npm run app:smoke` | janela carrega o app, `SMOKE OK <tÃ­tulo>`, sai em 1,3 s |
| Fechar a janela | electron encerra e a porta 3000 fica livre |
| Porta 3000 ocupada | sobe em **3001** e carrega normalmente |
| Render dentro do app | **done**, 12,65 s, formato `cards`, voz `kokoro` |
| Log | `logs/electron-server.log` com subida e prontidÃ£o |

---

## 29. Radar Global: pautas fora do Brasil (27/11/2026)

AdaptaÃ§Ã£o da especificaÃ§Ã£o "Radar Global de Nichos" ao **nosso** stack (Angular + Node +
Gemini). A spec original falava do PurffleShorts (Python); aqui ela foi traduzida para os
mÃ³dulos que jÃ¡ existem, **sem tocar no fluxo de notÃ­cias**.

### 29.1 O que foi adicionado

`src/server/radar.ts`:

| PeÃ§a | Como funciona |
|---|---|
| **Radar de tendÃªncias** | Google News em 12 ediÃ§Ãµes (EUA, Reino Unido, JapÃ£o, Alemanha, FranÃ§a, Espanha, China, Egito) + seÃ§Ãµes de ciÃªncia/tecnologia |
| **Radar documental** | 10 veÃ­culos evergreen (ScienceDaily, Phys.org, NASA, Smithsonian, IEEE Spectrum, New Atlas, Ars Technica, Live Science, Atlas Obscura, Hakai) |
| **Agrupamento** | tÃ­tulos normalizados em tokens (sem acentos/stopwords) e Jaccard â‰¥ 0,45 â†’ mesmo assunto vira **uma** pauta com N fontes |
| **Filtro editorial** | remove promoÃ§Ã£o/varejo (Black Friday, cupom, oferta) e violÃªncia explÃ­cita, igual ao critÃ©rio do canal |
| **Nota observada** | 0â€“100 por fontes (30), paÃ­ses (20), idiomas (15), recÃªncia (20) e velocidade (15) |
| **Nota da IA** | 8 critÃ©rios da spec em uma chamada sÃ³ (top 12), com formato e personalidade sugeridos |
| **Nota final** | 45% observado + 55% editorial, sempre separados na interface |
| **AnÃ¡lise da pauta** | `POST /api/radar/analyze` â†’ fatos, incertezas, Ã¢ngulo, gancho, formato, personalidade e tÃ©cnicas |

Endpoints: `GET /api/radar?radar=tendencias|documental&refresh=1&ai=0` e
`POST /api/radar/analyze`.

### 29.2 Interface

Aba **Radar** (entre Descoberta e DossiÃª), sem mexer na aba Descoberta:

- alternadores **TendÃªncias** / **Documental** e botÃ£o **Atualizar**;
- cartÃµes com categoria, nÂº de fontes, paÃ­ses, idade, resumo em portuguÃªs (IA), duas barras
  (dados Ã— editorial), recomendaÃ§Ã£o, formato e tom sugeridos;
- **Produzir esta pauta** â†’ cria a pauta com a URL de origem e leva ao DossiÃª (escolha
  continua manual, nada Ã© produzido sem aprovaÃ§Ã£o).

Editorias sÃ£o encartadas nas que jÃ¡ existem (Tecnologia/Economia/Esportes/Celebridades/Brasil)
para nÃ£o mexer nos filtros atuais.

### 29.3 Prova

| Teste | Resultado |
|---|---|
| TendÃªncias (sem IA) | 80 pautas agrupadas, 0 feeds com erro, ~0,9 s (cache 5 min) |
| TendÃªncias (com IA) | 12 pautas avaliadas, formato/tom sugeridos, ~7 s |
| Documental | 80 pautas, **0** itens de promoÃ§Ã£o (filtro ativo) |
| AnÃ¡lise da pauta | responde fatos/incertos/Ã¢ngulo/gancho |
| **RegressÃ£o notÃ­cias** | `/api/discovery/rss`: 400 itens, **54/54 fontes**, inalterado |

### 29.4 PrÃ³ximas fases (nÃ£o incluÃ­das)

1. **Motor de RetenÃ§Ã£o** no `gemini.ts`: tÃ©cnicas (lacuna, quebra de expectativa, antecipaÃ§Ã£o,
   recompensas, identificaÃ§Ã£o), formato narrativo e **auditoria automÃ¡tica** antes de liberar.
2. **Etapas 3â€“4 da criaÃ§Ã£o** na interface: anÃ¡lise da pauta + escolha automÃ¡tica de formato
   visÃ­veis antes do roteiro.
3. **Personalidade** influenciando TTS (estilo) e formato visual (documento/cartÃµes/fotos).

---

## 30. Motor de RetenÃ§Ã£o PsicolÃ³gica (27/11/2026)

Fase 2 da spec. Fica dentro do gerador de roteiro que jÃ¡ existia
(`generateStructuredShortScript`), sem mexer no fluxo de notÃ­cias.

### 30.1 Como funciona

1. **Briefing de retenÃ§Ã£o** injetado no prompt:
   - **formato narrativo** (notÃ­cia, minidocumentÃ¡rio, curiosidade, investigativa, descoberta) com a estrutura de cada um;
   - **personalidade** (documentÃ¡rio, misterioso, impactante, explicativo, jornalÃ­stico) definindo tom e ritmo;
   - **tÃ©cnicas** (atÃ© 3): lacuna de curiosidade, quebra de expectativa, antecipaÃ§Ã£o, recompensas progressivas, identificaÃ§Ã£o pessoal â€” cada uma com instruÃ§Ã£o de *como aplicar*;
   - permissÃ£o explÃ­cita para reorganizar a pauta, com **limites inviolÃ¡veis**: nÃ£o inventar fatos, nÃ£o distorcer, nÃ£o prometer o que nÃ£o entrega.
2. **Auditoria automÃ¡tica** (`auditRetention`): uma segunda chamada avalia 7 critÃ©rios (gancho, densidade, ritmo, repetiÃ§Ã£o, foco, promessas, desfecho) e devolve problemas + instruÃ§Ã£o de correÃ§Ã£o.
3. **Reescrita com nota**: atÃ© **2 tentativas**, cada uma recebendo os pontos fracos exatos (ex.: "ritmo 5/10, repetiÃ§Ã£o 5/10"). Um roteiro novo sÃ³ substitui o anterior se **cumprir melhor a promessa do gancho** â€” soma de notas nÃ£o decide sozinha.
4. **Entrega transparente**: o roteiro carrega `format`, `personality` e `retention { aprovado, notas, problemas, reescrito }`; a aba Roteiro mostra os chips *formato*, *tom* e **retenÃ§Ã£o aprovada / revisar** (com os problemas no tooltip).

### 30.2 Regras editoriais novas no prompt

- Gancho em pergunta sÃ³ se a resposta for entregue atÃ© o fim; senÃ£o, fato de impacto.
- **Fonte Ãºnica/escassa** (menos de ~700 caracteres): proibido suspense â€” abre com fato concreto.
- Nunca repetir o texto do gancho na primeira cena.

### 30.3 Prova

| Caso | Antes | Depois |
|---|---|---|
| Pauta com anÃ¡lise do Radar (formato/tom/gancho) | â€” | `format: minidocumentario`, `tom: misterioso`, gancho da anÃ¡lise, auditoria **aprovada** (gancho 9, promessas 10) em 3,8 s |
| NotÃ­cia com fonte Ãºnica (obituÃ¡rio) | gancho em pergunta, promessas 4/10 | gancho **fato**: "morreu aos 63 anos", **promessas 8/10**, 2 reescritas |
| NotÃ­cia normal (1 fonte, sem Radar) | â€” | segue funcionando; formato/tom ficam com a IA |

> A auditoria Ã© deliberadamente dura: quando o material Ã© fraco ela **reprova** e a
> interface avisa "retenÃ§Ã£o: revisar", em vez de esconder o problema.

### 30.4 IntegraÃ§Ã£o com o Radar

`POST /api/radar/analyze` devolve formato, tom, tÃ©cnicas, fatos e gancho; o botÃ£o
**Produzir esta pauta** guarda isso em `pauta.radar` e o gerador de roteiro usa
automaticamente (`format`, `personality`, `techniques`, `analysis` no `/api/gemini/script`).

### 30.5 PrÃ³ximo (fase 3)

- Personalidade influenciando o **TTS** (estilo de fala) e o **formato visual**.
- Etapa de anÃ¡lise visÃ­vel na tela (hoje ela roda no "Produzir" e vai para o roteiro).

---

## 31. Personalidade na voz e no visual + anÃ¡lise na tela (27/11/2026)

Fase 3 da spec, fechando o ciclo: Radar â†’ anÃ¡lise â†’ formato/tom â†’ roteiro â†’ voz/visual.

### 31.1 Personalidade define voz e formato

`setPautaRadar` (store) agora semeia a pauta quando o Radar/anÃ¡lise escolhe a personalidade:

| Personalidade | Voz (estilo) | Velocidade | Formato visual | Movimento |
|---|---|---|---|---|
| documentÃ¡rio | Ã¢ncora | 0,95 | documento | parado |
| misterioso | Ã¢ncora | 0,92 | documento | parado |
| impactante | urgente | 1,06 | cartÃµes | Ken Burns |
| explicativo | explicativo | 1,00 | cartÃµes | parado |
| jornalÃ­stico | Ã¢ncora | 1,00 | fotos | parado |

O usuÃ¡rio continua livre para trocar no EstÃºdio e QC â€” isso Ã© sÃ³ o ponto de partida.

### 31.2 AnÃ¡lise da pauta na tela

Nova seÃ§Ã£o **"AnÃ¡lise da pauta"** no topo da aba Roteiro:

- botÃ£o **Analisar pauta** (ou *Reanalisar*) â†’ `POST /api/radar/analyze` com as fontes do dossiÃª;
- mostra **formato**, **tom**, **tÃ©cnicas**, **Ã¢ngulo**, **gancho sugerido**, **fatos sustentados** (verde)
  e **em aberto / nÃ£o afirmar** (Ã¢mbar);
- esses dados alimentam automaticamente a geraÃ§Ã£o do roteiro.

### 31.3 Gancho que promete Ã© corrigido por cÃ³digo

O modelo leve insistia em ganchos do tipo *"a verdade vai te frustrar"* sem entregar a promessa.
Agora, antes da auditoria, `enforceFactualHook` troca esse gancho por **uma frase que a narraÃ§Ã£o
realmente fala** (preferindo uma com nÃºmero), ignorando frases que tambÃ©m prometem.

### 31.4 Prova final

| Teste | Resultado |
|---|---|
| AnÃ¡lise de pauta (exoplaneta) | formato `descoberta`, tom `misterioso`, 3 tÃ©cnicas, Ã¢ngulo anti-hype â€” 1,7 s |
| Roteiro com essa anÃ¡lise | **auditoria aprovada**: gancho 9, densidade 8, ritmo 8, repetiÃ§Ã£o 9, foco 10, **promessas 9**, desfecho 8 |
| NotÃ­cia sem Radar | segue funcionando; formato/tom ficam com a IA |
| Gancho promessa | reescrito para fato falado; promessas subiram de 4 para 9 |

---

## 32. Radar passa a priorizar o que Ã© viral (27/11/2026)

Problema relatado: *"estÃ¡ pegando todas as pautas, nÃ£o as mais virais"*.

### 32.1 O que mudou

- **Viralidade medida** por pauta: `40% veÃ­culos + 30% paÃ­ses + 20% idiomas + 10% velocidade`
  â†’ rÃ³tulo `viralizando` (â‰¥55), `repercutindo` (â‰¥30 com 2+ fontes/paÃ­ses), `emergente`, `isolada`.
- **CritÃ©rio honesto**: sÃ³ Ã© "viral" quem apareceu em **2+ veÃ­culos ou 2+ paÃ­ses** â€”
  um item de fonte Ãºnica nunca recebe rÃ³tulo de repercussÃ£o.
- **Peso na nota final**: 40% viralidade + 30% dados + 30% editorial (antes a IA mandava).
- **Lista ordenada**: virais primeiro; as emergentes entram depois para preencher (dia fraco
  nÃ£o devolve lista vazia).
- **Limite**: 18 pautas por padrÃ£o (`?limit=`), com `?viral=2` para **sÃ³ virais** e
  `?viral=0` para ver tudo.
- **Interface**: cabeÃ§alho mostra "**N viral(is)** no topo, X exibidas de Y", cada cartÃ£o traz
  o rÃ³tulo de viralidade e a nota (ex.: `repercutindo Â· viralidade 50/100`), e hÃ¡ o botÃ£o
  **SÃ³ virais**.

### 32.2 Prova (execuÃ§Ã£o real)

| Consulta | Resultado |
|---|---|
| `tendencias&ai=0` | 18 exibidas de 80 Â· **2 virais** no topo Â· 0,9 s |
| `tendencias` (com IA) | 18 de 80 Â· 1 viral Â· 5,8 s Â· IA avalia primeiro os mais virais |
| `tendencias&viral=2` | sÃ³ as virais |
| `tendencias&viral=0` | todas as 80 |
| `documental` | 18 de 80 (documental nÃ£o usa o filtro viral) |

Exemplo de topo: `repercutindo Â· viralidade 50/100` (2 fontes, 2 paÃ­ses) antes de itens de
fonte Ãºnica com nota editorial alta â€” exatamente a ordem que faltava.

---

## 33. Radar com histÃ³rias atemporais (nÃ£o sÃ³ notÃ­cia do dia) (27/11/2026)

Relato: *"sÃ³ manda curiosidade atual, nada interessante como coisas do cotidiano"*.

### 33.1 O que mudou

- **PadrÃ£o do Radar agora Ã© "HistÃ³rias e curiosidades"** (documental); tendÃªncias virou a segunda aba.
- **Fontes evergreen ampliadas** para 14 veÃ­culos de ciÃªncia, histÃ³ria e conhecimento:
  Quanta, ScienceAlert, BBC Science, NYT Science, The Conversation, Nautilus, Big Think,
  Knowable, Aeon, Smithsonian, Atlas Obscura, Hakai, IEEE Spectrum, NASA, ScienceDaily, Phys.org,
  New Atlas, Ars Technica, Live Science.
- **Filtro anti-notÃ­cia no documental**: tÃ­tulo de notÃ­cia do dia (breaking, storm hits, without power,
  election, police say, stock market, "dozens dead"â€¦) sÃ³ entra se tambÃ©m for explicaÃ§Ã£o/descoberta
  (`how`, `why`, `history`, `ancient`, `discover`, `mystery`, `study`â€¦).
- Feeds que retornavam 404/403 (Mental Floss, Britannica, BBC Future, HowStuffWorks) foram
  substituÃ­dos por Quanta, ScienceAlert, BBC Science e NYT Science â€” **0 feeds com erro** agora.

### 33.2 Prova (execuÃ§Ã£o real, com IA)

```
8,4 s Â· 18 itens Â· 0 feeds com erro Â· IA: true

[curiosidade/explicativo]  Ilhas naturais flutuantes instaladas em parques de Glasgow
[minidocumentario/documentario] DNA antigo revela cruzamento entre neandertais e humanos
[curiosidade/misterioso]  Nova espÃ©cie de samambaia descrita apÃ³s 200 anos
[curiosidade/documentario]  Como corvos da cidade e do campo enxergam o mundo diferente
[descoberta/impactante]  CrÃ¢nio prÃ©-histÃ³rico no Tibete revela parente das hienas
[curiosidade/explicativo]  Por que a palavra "huge" soa tÃ£o grande
```

Cada cartÃ£o jÃ¡ vem com **resumo em portuguÃªs** e **formato/tom sugeridos** pela IA â€” o que
alimenta direto o Motor de RetenÃ§Ã£o.

---

## 34. Tarja acima da UI do YouTube, personagem fixo e animaÃ§Ã£o no documento (27/11/2026)

TrÃªs pedidos do usuÃ¡rio sobre o vÃ­deo renderizado.

### 34.1 Tarja da notÃ­cia acima da Ã¡rea que o YouTube cobre

O YouTube Shorts cobre ~330 px do rodapÃ© (tÃ­tulo, canal, botÃµes). A tarja ficava em
`1710â€“1886` e sumia atrÃ¡s da interface.

- Tarja agora em **1420â€“1580** (`barHeight 160`, `barTop = H - 500`) â€” visÃ­vel.
- Legenda do modo cartÃµes subiu junto (`MarginV 40 â†’ 80`) para nÃ£o ficar atrÃ¡s da tarja.

### 34.2 Personagem no canto o tempo todo

Antes: cena com imagem escondia o apresentador (sÃ³ o fechamento mostrava PiP).

- Agora, quando o avatar estÃ¡ ligado: **PiP em todas as cenas com imagem**; sem imagem, tela cheia.
- PiP reduzido de 430 â†’ **340 px**.
- **Canto reservado**: em cartÃµes, a tipografia ocupa sÃ³ a largura livre (`reserveRight 340`),
  entÃ£o nada passa por baixo do personagem; em documento, o PiP vai para a Ã¡rea vazia
  (meio-direita), sem cobrir data/manchete.

### 34.3 AnimaÃ§Ã£o no estilo documentÃ¡rio

O modo documento era estÃ¡tico (ou sÃ³ rolava).

- **Zoom lento** (`zoompan` 1 â†’ 1,035 ao longo da cena) quando o movimento estÃ¡ ligado.
- **TransiÃ§Ã£o em preto** entre cenas: fade-in 0,22 s + fade-out 0,16 s assados no segmento.
- Teste: PSNR 17 dB entre 3,4 s e 3,9 s (hÃ¡ movimento) e frame a 37/255 de brilho em 9,5 s
  (fronteira de cena escurecendo) â€” as duas coisas confirmadas.

### 34.4 Provas visuais

- `arte-canal/layout-2.png`: cartÃµes com tarja alta, personagem no canto e texto sem sobreposiÃ§Ã£o.
- `arte-canal/doc-final-layout.png`: documento com data/manchete intactas e personagem na Ã¡rea livre.

---

## 35. Ken Burns sem tremor (27/11/2026)

Relato: *"no Ken Burns a imagem fica tremendo â€” quero mudar isso, mas nÃ£o o efeito quando a imagem muda"*.

### 35.1 Causa

`zoompan` calcula `x`/`y` em **pixels inteiros da imagem de entrada**. Com a entrada em 1080 px,
o movimento de ~0,05 px por quadro arredonda: alguns quadros nÃ£o saem do lugar e o seguinte
"pula" 1 px â€” na tela isso Ã© tremor. Havia ainda um `if(eq(zoom,1),0,â€¦)` que dava um salto no
primeiro quadro do shot.

### 35.2 CorreÃ§Ã£o

- **Entrada ampliada 3Ã—** (3240Ã—5760) antes do `zoompan`: o mesmo deslocamento vira 1/3 de pixel
  e o movimento fica contÃ­nuo.
- FÃ³rmula de pan sem salto: `x = (iw - iw/zoom) * fraÃ§Ã£o`, com fraÃ§Ã£o indo de 0,32 a 0,68
  (antes ia de 0,08 a 0,72 â€” pan longo demais, que tambÃ©m dava impressÃ£o de instabilidade).
- **TransiÃ§Ãµes intactas**: flash e punch continuam iguais; o punch deixou de ser aplicado aos
  pans (sÃ³ nos zooms), porque num pan ele parecia um "solavanco".

### 35.3 MediÃ§Ã£o (quadros consecutivos da mesma cena, 16 amostras)

| VersÃ£o | PSNR entre quadros | Quadros idÃªnticos |
|---|---|---|
| antes | 33,8 dB | sim, em alguns passos |
| depois | **39,2 dB** (37â€“43 dB estÃ¡vel) | **0** |

PSNR maior entre quadros consecutivos = deslocamento menor e mais uniforme por quadro.
O movimento continua existindo: entre 2 s e 3 s o PSNR Ã© ~19 dB (a imagem claramente se move).

---

## 36. Imagens ilustrativas geradas por IA, de graÃ§a e no PC (27/11/2026)

Pedido: *"geraÃ§Ã£o de imagens relacionadas Ã  matÃ©ria de forma grÃ¡tis, nativa no PC como a narraÃ§Ã£o"*.

### 36.1 O que foi verificado antes

| Caminho | Resultado |
|---|---|
| **Pollinations** (nuvem sem chave) | funcionou no primeiro teste, mas passou a responder **HTTP 402** (cobranÃ§a) â€” descartado |
| Library of Congress | 403 (Cloudflare) |
| Met Museum | API aposentada (410) |
| **SD-Turbo local (CPU)** | **funciona**: 1080Ã—1920 em **~34 s** (2 passos) no Ryzen 5 5600G |

### 36.2 Como ficou

- `python/imagegen.py`: Stable Diffusion **sd-turbo** em CPU (`torch` + `diffusers`), 512Ã—896 â†’ recorte/upscale para 1080Ã—1920, seed e passos configurÃ¡veis. Modelo baixado uma vez na primeira execuÃ§Ã£o (~6 min).
- `src/server/imagegen.ts`: decide o modo (`IMAGE_AI=native|cloud|off`), monta o **prompt em inglÃªs**
  a partir da cena (remove nomes prÃ³prios para nÃ£o inventar rosto de pessoa real), aplica estilo por
  personalidade e guarda em `projects/.ai-images/<hash>.png` com **cache por prompt+seed**.
- **Render**: `MediaAsset.localPath` faz o render ler o arquivo do disco (sem HTTP e sem passar pelo
  guard de SSRF). O QC envia esse campo no payload.
- **Interface**: botÃ£o **"+ Gerar imagem (IA)"** em cada cena da aba MÃ­dia e Voz; a imagem entra
  marcada como **ilustrativa**, com crÃ©dito "Imagem ilustrativa gerada por IA".
- Rotas novas: `POST /api/media/generate`, `GET /api/media/ai-status`, `/api/ai-images/*` (estÃ¡tico).

### 36.3 Limites (honestos)

- ~**34 s por imagem** em CPU (roda junto com o resto; com 6 cenas, ~3 min).
- Qualidade Ã© **ilustraÃ§Ã£o**, nÃ£o foto jornalÃ­stica: serve para ambientaÃ§Ã£o, nunca como "a foto do fato".
- Prompt sem nomes de pessoas reais, por decisÃ£o editorial (evitar rosto fabricado).
- `requirements-image.txt` separado: `torch` (~1 GB de instalaÃ§Ã£o) + modelo (~2,5 GB) sÃ³ para quem
  quiser a geraÃ§Ã£o local.

### 36.4 Prova

| Teste | Resultado |
|---|---|
| GeraÃ§Ã£o direta (CLI) | 1080Ã—1920, **33,7 s** (2 passos) e 42,6 s (4 passos) |
| Pela API | `POST /api/media/generate` â†’ `provider: ai_local`, arquivo em `projects/.ai-images`, URL servida (200 image/png) |
| Cache | mesmo prompt+seed responde na hora |
| Render | vÃ­deo gerado usando a imagem local (amostra em `amostras/teste-ia-local-24s.mp4`) |

---

## 37. Mais acervos de foto e "foto real antes da IA" (27/11/2026)

Pedido: *"adicione os outros modos de pesquisa de imagens; avaliar se nÃ£o tem opÃ§Ã£o antes de pedir para gerar por IA"*.

### 37.1 Fontes novas (`src/server/media-providers.ts`)

| Fonte | Endpoint | Chave | LicenÃ§a |
|---|---|---|---|
| **Openverse** | `api.openverse.org/v1/images/` | nÃ£o | CC comercial/modificaÃ§Ã£o |
| **NASA** | `images-api.nasa.gov/search` | nÃ£o | domÃ­nio pÃºblico |
| **Pexels** | `api.pexels.com/v1/search` | `PEXELS_API_KEY` (opcional) | Pexels License |

- Todas devolvem `MediaAsset` com autor, licenÃ§a, URL da licenÃ§a e crÃ©dito.
- Dedupe por URL entre provedores; `Promise.allSettled` para um nÃ£o derrubar o outro.

### 37.2 Foto real primeiro

`POST /api/media/smart` decide em uma chamada:

1. busca em **todas** as fontes (`visualQueryEn`/`Pt` da cena);
2. passa pela rÃ©gua de qualidade existente (`evaluateAssetMatch`), agora com o
   **contexto da cena** (tÃ­tulo + narraÃ§Ã£o) â€” antes um termo de 1 palavra era sempre recusado;
3. se nada passa na rÃ©gua estrita, usa o **critÃ©rio relaxado** (termo presente + coerÃªncia â‰¥ 2,5);
4. sÃ³ se **nada** for aceito e o pedido permitir, gera **1 ilustraÃ§Ã£o** por IA;
5. sem permissÃ£o de geraÃ§Ã£o, devolve `source: 'none'` para a interface oferecer.

### 37.3 Autofill

`autoFillScenesMedia` passou a consultar **todas as fontes** (Openverse, NASA, Pexels quando houver
chave, Wikimedia, Archive) e **nunca** chama a IA.

### 37.4 Interface (MÃ­dia e Voz)

- Seletor: **Todas as fontes** (padrÃ£o) Â· Wikimedia Â· Openverse Â· NASA Â· Archive Â· Pexels
  (Pexels desabilitado com a instruÃ§Ã£o quando falta a chave â€” disponibilidade lida de `/api/media/providers`).
- BotÃ£o **"MÃ­dia da cena"**: busca foto real e anexa atÃ© 2; se nÃ£o houver, avisa e aponta o
  botÃ£o **"+ Gerar imagem (IA)"**, que continua manual.

### 37.5 MediÃ§Ãµes

| Teste | Resultado |
|---|---|
| Openverse "neymar" | 18 imagens em 0,96 s |
| NASA "mars" | 20 imagens em 0,56 s |
| `provider=auto` "courthouse" | 46 ativos em 2,0 s |
| Pexels sem chave | erro claro ("adicione PEXELS_API_KEY") |
| `smart` "courthouse" | `library` Â· 8 fotos Â· 1,6 s (relaxado) |
| `smart` "mars exploration" | `library` Â· 8 fotos Â· 0,9 s (estrito) |
| `smart` termo inexistente | `none` (nÃ£o gasta IA) |
| Autofill "Nasa encontra Ã¡gua em Marte" | NASA + Wikimedia + Openverse, 9 s para 2 cenas |

---

## 38. Trocar de formato sem travar + imagem pela fala da cena (27/11/2026)

### 38.1 O vÃ­deo antigo

Antes: cada pauta tem um `video.mp4` e a URL era **sempre** `/api/projects/<id>/video` â€” depois de
renderizar outro formato o player servia o **cache antigo**, e o arquivo continuava sendo servido
enquanto o novo era escrito.

Agora:

- `GET /api/projects/:id/video-info` â†’ `{ exists, sizeBytes, renderedAt, videoMode, durationSec }`
- `DELETE /api/projects/:id/video` â†’ move `video.mp4`, `thumbnail.jpg` e `render.json` para
  `projects/.trash/<id>-video-<data>/` e limpa `pauta.render`
- `POST /api/render` e `POST /api/studio/render/:id` aceitam **`replaceExisting`**:
  sem ele, respondem **409** com o que jÃ¡ existe e **nÃ£o renderizam nada**
- **Cache-bust**: `videoUrl`/`thumbnailUrl` ganham `?v=<timestamp>`

Interface:

- Ao renderizar com vÃ­deo existente aparece o aviso:
  *"JÃ¡ existe um vÃ­deo desta pauta. VÃ­deo de fotos (45 s, 7,8 MB) de 27/11 19:05 â€” gerar outro
  apaga esse arquivo (ele vai para a lixeira)."* â†’ **Apagar e gerar o novo** / **Cancelar**
- BotÃ£o **"Apagar vÃ­deo"** ao lado dos downloads (com confirmaÃ§Ã£o implÃ­cita no rÃ³tulo e lixeira).
- O 409 do servidor (ex.: outra aba) abre o mesmo diÃ¡logo â€” nada de erro cru.

### 38.2 Imagem pela fala da cena

`buildIllustrationPrompt` passou a usar **somente a narraÃ§Ã£o da cena** (duas primeiras frases,
sem nomes prÃ³prios). O tÃ­tulo da matÃ©ria sÃ³ entra se a cena ainda nÃ£o tiver fala.

Prova: tÃ­tulo "Alerj aprova reajuste do governador" + fala "O governador sancionou o projeto em
uma cerimÃ´nia fechada, sem imprensa" â†’ prompt:
`cinematic documentary photograph, ... governador sancionou projeto cerimonia fechada`
(nenhuma menÃ§Ã£o a "reajuste").

### 38.3 Testes

| Teste | Resultado |
|---|---|
| `video-info` | `exists: true Â· fotos Â· 44,6 s Â· 8,2 MB` |
| render sem confirmaÃ§Ã£o | **409** `requiresReplace` |
| `DELETE /video` | 200, arquivo no `.trash`, `video-info` â†’ `exists: false` |
| restaurar do `.trash` | vÃ­deo de 7,8 MB volta e a pauta responde normal |
| prompt pela fala | contÃ©m `sancionou/cerimonia`, nÃ£o contÃ©m `reajuste` |

---

## 39. App leve: render nÃ£o come a mÃ¡quina, interface simplificada (27/11/2026)

Relato: *"travou novamente; coloque o botÃ£o de apagar por baixo e simplifique o app deixando mais leve"*.

### 39.1 O que pesava

| Peso | CorreÃ§Ã£o |
|---|---|
| **FFmpeg pegando os 12 nÃºcleos** | `-threads` e `-filter_threads` em **todas** as 7 chamadas: deixa **4 nÃºcleos livres** (teto 8) para a interface |
| **Ken Burns a 3Ã— (3240Ã—5760)** | voltou para **2Ã—** (2160Ã—3840) â€” a suavidade medida Ã© a mesma e o custo cai |
| PrÃ©via com vÃ­deo nas cenas | **Modo leve agora vem ligado** (sem `<video>` de prÃ©via); desliga em `localStorage canal_dark_modo_leve=0` |
| HistÃ³rico de jobs crescendo sem limite | teto de **30 jobs** na fila (resultados antigos saÃ­am da memÃ³ria do navegador) |
| Aba escondida continuava recebendo SSE | conexÃ£o **pausa** com `visibilitychange` e volta ao focar |
| 6 imagens carregando de imediato | `loading="lazy"` + `decoding="async"` |
| BotÃ£o destrutivo no meio dos downloads | **"Apagar vÃ­deo desta pauta"** desceu para a linha de baixo (`basis-full`) |

### 39.2 MediÃ§Ã£o

| CenÃ¡rio | Antes | Depois |
|---|---|---|
| Render 3 cenas (21 s de vÃ­deo) | ~12,7 s com todos os nÃºcleos | **20,6 s** com 4 nÃºcleos livres |
| Cores ocupados pelo FFmpeg | 12/12 | **8/12** |

O vÃ­deo sai mais devagar â€” de propÃ³sito: o ganho Ã© o app continuar respondendo enquanto renderiza.

### 39.3 ObservaÃ§Ã£o honesta

O 409 de "jÃ¡ existe vÃ­deo" apareceu no meio dos testes e **funcionou**: sem `replaceExisting`, o render Ã© recusado. Isso confirma que a proteÃ§Ã£o estÃ¡ no caminho real do cliente (`POST /api/render`).

---

## 40. ExecutÃ¡vel portÃ¡til (27/11/2026)

### 40.1 O que foi feito

- **`scripts/preparar-portatil.mjs`**: copia FFmpeg + FFprobe + DLLs do sistema para
  `build/portable/ffmpeg` (234,8 MB), que o electron-builder coloca em `resources/ffmpeg`.
- **`src/server/ffmpeg-bin.ts`**: todas as chamadas passam a resolver o binÃ¡rio por
  `FFMPEG_BIN`/`FFPROBE_BIN` (pacote) ou PATH (desenvolvimento).
- **`electron/main.mjs`**: no pacote o servidor roda com o **Node do prÃ³prio Electron**
  (`ELECTRON_RUN_AS_NODE`), sem exigir Node instalado; variÃ¡veis apontam FFmpeg, pasta de dados
  (`CanalDarkData`, ao lado do .exe) e config.
- **`src/server.ts`**: carrega `.env` de `CANAL_DARK_CONFIG_DIR` (portÃ¡til) ou da raiz (dev).
- **`narration.ts` / `export-video.ts`**: pedir Kokoro sem os modelos agora **cai para o motor
  padrÃ£o** (Gemini com chave, senÃ£o Edge) em vez de derrubar o render.
- `package.json`: alvo `portable` + `extraResources` (ffmpeg, python, config.json); `asar: false`.

### 40.2 Artefatos

| Artefato | Tamanho | Estado |
|---|---|---|
| `release/CanalDark-Portatil/` (pasta) | 704 MB | **funciona** â€” abrir por `Canal Dark.lnk` (ou `.bat`) |
| `release/Canal-Dark-Portatil-0.0.0.exe` (arquivo Ãºnico) | 186,6 MB | criado, mas nesta mÃ¡quina o stub **nÃ£o repassa `--no-sandbox`** e fecha |

### 40.3 Testes no portÃ¡til (execuÃ§Ã£o real)

| Teste | Resultado |
|---|---|
| Arranque | 5 processos, servidor em `127.0.0.1:3000` |
| Interface | HTML de 27 KB servido |
| API | `/api/media/providers` e `/api/config/status` (`geminiConfigured: true`) |
| FFmpeg embutido | `ffmpeg version 9.1-full_build` |
| **Render completo** | **done**, vÃ­deo de 7,36 s gerado com voz Gemini e FFmpeg do pacote |
| Python (Kokoro/IA local) | nÃ£o incluÃ­do â€” voz local exige Python instalado |

### 40.4 Limites

- Voz local (Kokoro) e geraÃ§Ã£o de imagem por IA **nÃ£o viajam** no pacote: dependem de Python +
  modelos. O portÃ¡til usa Gemini (chave no `.env` ao lado do .exe) ou Edge.
- O `.exe` Ãºnico precisa de `--no-sandbox` nesta mÃ¡quina; a pasta resolve isso pelo atalho.

### 40.5 Kokoro no pacote (correÃ§Ã£o)

O portÃ¡til abria com "Modelos ausentes": os modelos do Kokoro nÃ£o viajavam no pacote.

- `extraResources` passou a incluir **kokoro-v1.0.onnx (310 MB)**, **voices-v1.0.bin (27 MB)**,
  **voz_canal.npy** e `config.json` â€” todos em `resources/`.
- `electron/main.mjs` exporta `CANAL_DARK_ROOT=resources`, entÃ£o `findProjectRoot()` acha
  `resources/python/tts.py` e os modelos ao lado.
- **Requisito**: o Kokoro roda em Python. O pacote leva os scripts (`resources/python`), mas usa o
  **Python instalado na mÃ¡quina** (com `kokoro-onnx`, `onnxruntime`, `espeakng-loader`). Sem Python,
  a voz cai para Gemini/Edge automaticamente.

Verificado no pacote (execuÃ§Ã£o real):

| Teste | Resultado |
|---|---|
| `/api/kokoro/state` | `modelsReady: true` |
| `/api/config/status` | `kokoro.modelsReady: true` |
| Render com `engine=kokoro, voice=blend` | **done** â€” `render.json` registra `engine: kokoro Â· voice: blend Â· model: kokoro-onnx` |

Tamanhos: pasta **1.051 MB** Â· `.exe` Ãºnico **491 MB**.

---

## 41. Avatar na bancada quando a cena nÃ£o tem foto (27/11/2026)

### 41.1 Pedido

Cena sem foto mostra o cenÃ¡rio de estÃºdio, mas o avatar aparecia no canto superior. Com foto, o canto
Ã© obrigatÃ³rio (nÃ£o pode cobrir a imagem). Ou seja: **precisa de um terceiro enquadramento**.

### 41.2 O que foi feito

- Novo modo **`desk`** (bancada): usado quando **nÃ£o hÃ¡ foto real** na cena (modo fotos) â€” o
  apresentador entra maior, centralizado, com a base na linha da mesa do cenÃ¡rio.
- **`pip`** continua para cenas **com foto** (canto, 340 px).
- **`full`** continua para cartÃµes/documento sem pÃ¡gina.
- Base do avatar esmaecida (gradiente no SVG) para o busto "entrar" atrÃ¡s da mesa em vez de cortar seco.
- O grafo monta **apenas os grupos existentes** (`split=N` dinÃ¢mico): vÃ­deo sÃ³ com bancada, sÃ³ com
  PiP, ou os dois.

### 41.3 Bug sÃ©rio encontrado no caminho

O `buildStillFilterComplex` compunha em **1620Ã—2880** (fundo desfocado 2Ã—) e **nunca reduzia** para
1080Ã—1920. Resultado: todo vÃ­deo do modo **fotos** saÃ­a em 1620Ã—2880 â€” maior, mais pesado, mais
lento de decodificar e com o avatar posicionado em coordenadas erradas (Ã© por isso que ele parecia
pequeno e no lugar errado).

CorreÃ§Ã£o: o filtro agora termina em `scale=1080:1920` quando nÃ£o hÃ¡ movimento (o zoompan jÃ¡ devolve
1080Ã—1920).

### 41.4 Testes

| Teste | Resultado |
|---|---|
| Cena sem foto | avatar **na bancada**, base na mesa, fade embaixo â€” frame conferido |
| Cena com foto (`cards`) | avatar no canto (PiP), sem cobrir |
| VÃ­deo misto (bancada + foto) | render **done**, grafo com `split` de 2 grupos, sem erro do FFmpeg |
| ResoluÃ§Ã£o do MP4 | **1080Ã—1920** (antes 1620Ã—2880) |

### 41.5 A causa real do "avatar no canto sobre o cenÃ¡rio"

O sintoma (avatar no canto quando a cena nÃ£o tinha foto) tinha **duas** causas:

1. o modo bancada ainda nÃ£o existia (corrigido em 41.2);
2. **cenas com UMA foto paisagem falhavam** no filtro de imagem parada: a frente era
   `scale=1620:-1` e, numa foto 1200Ã—800, sobrava sÃ³ 1080 px de altura â€” o `crop=1620:2880`
   era invÃ¡lido, o FFmpeg errava o segmento e a cena caÃ­a no **cenÃ¡rio padrÃ£o**, deixando o
   avatar no canto sem foto nenhuma na tela. Cenas com 2+ fotos escapavam (cropZoom 1).

CorreÃ§Ã£o: a frente agora usa `force_original_aspect_ratio` â€”

- shot 1: `scale=1620:2880:decrease` (imagem inteira sobre o fundo desfocado, padrÃ£o de telejornal);
- shots de detalhe: `scale=â€¦:increase,crop=1620:2880` (preenche 9:16).

### 41.6 VerificaÃ§Ã£o final (pauta real de 6 cenas, 41,6 s)

| Cena | MÃ­dia | Resultado |
|---|---|---|
| 0â€“4 | foto | foto renderizada, avatar no canto |
| 5 | nenhuma | cenÃ¡rio de estÃºdio, avatar **na bancada** |

ResoluÃ§Ã£o: **1080Ã—1920**. InstrumentaÃ§Ã£o de depuraÃ§Ã£o removida do cÃ³digo.

---

## 42. MÃ­dias locais nas pautas e cenas (28/11/2026)

Pedido: quando a busca do app nÃ£o achar a imagem, poder colocar a foto que o usuÃ¡rio jÃ¡ tem baixada.

### 42.1 Servidor (`src/server/local-media.ts`)

- Arquivos vÃ£o para `projects/<pautaId>/media/`, com nome `<slug>-<hash8>.<ext>`.
- `localPath` gravado **relativo Ã  raiz de projetos** (portÃ¡til continua funcionando se a pasta mudar);
  o resolvedor aceita tambÃ©m caminho absoluto (imagens de IA antigas).
- Miniatura gerada por FFmpeg: imagem reduzida a 480 px; vÃ­deo â†’ frame em 1 s + duraÃ§Ã£o (`ffprobe`).
- Formatos: `jpg, jpeg, png, webp, gif, avif`, `mp4, webm, mov, m4v`. Outro â†’ **415**; acima de
  **300 MB** â†’ **413**.

| Rota | FunÃ§Ã£o |
|---|---|
| `POST /api/projects/:id/media` | upload binÃ¡rio (`express.raw`), nome no header `x-file-name` |
| `GET /api/projects/:id/media` | lista o acervo local |
| `GET /api/projects/:id/media/:name` | serve o arquivo (Range para vÃ­deo) |
| `DELETE /api/projects/:id/media/:name` | remove arquivo + miniatura e **limpa as cenas** |

### 42.2 Render â€” dois bugs corrigidos

1. `/api/studio/render/:id` montava `mediaItems` **sem `localPath`** â†’ mÃ­dia local/IA caÃ­a no cenÃ¡rio padrÃ£o.
2. O payload do QC tambÃ©m nÃ£o enviava `localPath`, e o render checava `existsSync(item.localPath)`
   com caminho relativo (que nÃ£o resolve). Agora usa `resolveLocalMediaPath()`.

### 42.3 Interface (MÃ­dia e Voz)

- Aviso de busca vazia ganhou **"NÃ£o achou? Enviar foto do PC"**.
- Bloco **"MÃ­dias locais da pauta"**: enviar vÃ¡rios arquivos, miniatura, tamanho, seletor de cena +
  **Usar**, e **remover**.
- Cada cena ganhou **"+ Enviar arquivo"**, que jÃ¡ anexa direto na cena.

### 42.4 Testes (execuÃ§Ã£o real)

| Teste | Resultado |
|---|---|
| Upload PNG 1080Ã—1920 | **201**, `provider: local`, `localPath` relativo, thumb gerada |
| Listagem | 1 item, nome correto |
| Serving | 200 `image/png` |
| `.txt` | **415** com a lista de formatos |
| Render com a foto local | **done** â€” a foto aparece no MP4 e o avatar fica no canto |
| Delete | 200, arquivo some e as cenas ficam sem referÃªncia (0 assets) |

### 42.5 CorreÃ§Ã£o: mÃ­dia local nÃ£o aparecia no vÃ­deo da interface

O upload e a anexaÃ§Ã£o funcionavam (a cena mostrava a miniatura), mas o MP4 saÃ­a com o cenÃ¡rio padrÃ£o.

Causa: o parser de `POST /api/render` (`parseRenderRequest`) montava `mediaItems` copiando apenas
`kind`, `mediaUrl` e `thumbUrl` â€” o **`localPath` era descartado**. Sem ele, o render nÃ£o encontra o
arquivo no disco e cai no cenÃ¡rio de estÃºdio.

CorreÃ§Ã£o:
- o parser agora preserva `localPath`;
- **rede de seguranÃ§a** no servidor: se o cliente mandar sÃ³ `mediaUrl` de mÃ­dia local
  (`/api/projects/<id>/media/<arquivo>`), o caminho Ã© deduzido automaticamente.

Verificado pelo caminho real da interface (`POST /api/render`): foto enviada do PC apareceu no MP4.

