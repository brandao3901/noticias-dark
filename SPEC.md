# Canal Dark — Especificação do estado atual

> **Este documento descreve o que o sistema faz hoje.**
> O histórico cronológico de cada mudança fica em [`RELATORIO-CANAL-DARK.md`](RELATORIO-CANAL-DARK.md).
> Quando os dois divergirem, **vale este arquivo**.

Última atualização: 28/11/2026.

---

## 1. Visão e escopo

**Canal Dark** é um estúdio local que transforma uma notícia (ou uma pauta de radar) em **Short
vertical 1080×1920** com narração neural pt-BR, avatar sincronizado à fala, legendas, capa, pacote de
direitos e **publicação no YouTube** — tudo rodando na máquina do usuário, sem assinatura de vídeo.

O que ele faz:

- descobre pautas (RSS/Google News, radar de nichos, dossiê com GDELT);
- gera roteiro com Gemini, com auditoria de retenção;
- busca mídia licenciada em acervos, gera ilustração por IA local e aceita **arquivos do próprio PC**;
- sintetiza voz (Kokoro offline, Gemini TTS ou Edge), monta o vídeo com FFmpeg;
- empacota (vídeo, capa, legendas, roteiro, manifesto de direitos, QC);
- publica no YouTube (OAuth, upload resumível, thumbnail, legendas) e agenda/automatiza;
- roda como app desktop (Electron) ou **portátil** (pasta com tudo dentro).

O que ele **não** faz: edição por timeline, música de fundo, versão mobile, publicação em massa
automática sem revisão.

---

## 2. Arquitetura

| Camada | Tecnologia |
|---|---|
| Cliente | Angular 22 (standalone, zoneless, signals), Tailwind v4, Material Icons |
| Servidor | Express 5 + `@angular/ssr/node` (SSR) — serve a API e a interface |
| Desktop | Electron 45 (`npm run app`), servidor como **processo filho** |
| Portátil | electron-builder (alvo `portable`), FFmpeg embutido, Node do próprio Electron |
| Mídia | FFmpeg/FFprobe (segmentos, Ken Burns, legendas, loudnorm) |
| Voz | Kokoro ONNX (CPU, Python) · Gemini TTS (HTTP) · Edge (reserva) |
| IA de imagem | Stable Diffusion Turbo em CPU (Python + `torch`/`diffusers`) |

O estado de cada pauta vive em disco (`projects/`); o servidor é a fonte de verdade e o cliente
espelha em `localStorage`.

---

## 3. Fluxo do produto

1. **Descoberta** — notícias recentes (feeds) ou **Radar** (tendências + histórias atemporais).
2. **Dossiê** — fontes, GDELT, extração do artigo, checagem de fatos.
3. **Roteiro** — Gemini gera cenas; motor de retenção audita e reescreve ganchos.
4. **Mídia e Voz** — acervo licenciado, busca "foto real primeiro", IA local, arquivos do PC;
   voz do canal (única para todas as pautas).
5. **QC / Render** — gate (aprovação + QC), fila com progresso em SSE, MP4 final.
6. **Publicação** — YouTube (com trava de canal), TikTok/Instagram (tokens), agendamento/autopilot.

---

## 4. Módulos do servidor (`src/server/`)

| Arquivo | Responsabilidade |
|---|---|
| `feeds.ts` | Feeds editoriais, ranking de notícias, descoberta |
| `research.ts` | Dossiê: GDELT, extração de artigo, busca de mídia (Wikimedia/Archive), casamento de assets |
| `radar.ts` | Radar de nichos: 12 feeds de tendência + ~19 atemporais, clusterização, viralidade, análise por IA |
| `gemini.ts` | Roteiro estruturado, auditoria de retenção, URL Context, TTS Gemini |
| `narration.ts` | Escolha de motor, síntese por cena, cache, envelope de boca, fallback |
| `kokoro.ts` | Voz local: modelos, mistura, `voz_canal.npy`, `config.json` |
| `export-video.ts` | Pipeline FFmpeg: segmentos, Ken Burns, transições, avatar, tarja, legendas, áudio |
| `subtitles.ts` | SRT/VTT/ASS (clássica e karaokê), retiming |
| `news-card.ts` | Cartões tipográficos do formato "cartões" |
| `document-page.ts` | Página da fonte do formato "documento" |
| `avatar-svg.ts` / `avatar-overlay.ts` | Avatar vetorial, expressões, boca, vídeo com alfa |
| `imagegen.ts` | Ilustração por IA (sd-turbo CPU), prompt pela fala, cache |
| `media-providers.ts` | Openverse, NASA, Pexels + busca agregada |
| `local-media.ts` | Upload/serving/exclusão de arquivos do PC |
| `render-jobs.ts` | Fila serial, progresso, SSE, cancelamento |
| `projects.ts` | Persistência da pauta, artefatos, lixeira, paths |
| `publish-service.ts` | Publicação (YouTube/TikTok/Instagram), estados, cota |
| `publish-metadata.ts` | Título/descrição/tags por plataforma |
| `publish-quota.ts` | Consumo de cota do YouTube (unidades) |
| `youtube-auth.ts` / `youtube-upload.ts` | OAuth, upload resumível, thumbnail, legendas |
| `youtube-insights.ts` | Analytics e comentários |
| `tiktok.ts` / `instagram.ts` | Publicação nas redes (requer tokens) |
| `scheduler.ts` | Agendamento e autopilot |
| `ssrf-guard.ts` / `http.ts` | Bloqueio de rede privada nas buscas, User-Agents |
| `ffmpeg-bin.ts` | Resolve FFmpeg embutido (`FFMPEG_BIN`) ou do PATH |

---

## 5. Modelo de dados

**PautaRecord** (`projects/<id>/project.json`)

```
id, url, title, editorial, stage, qc, dossier, script, narration, radar?,
approvalNote, render?, publish?, createdAt, updatedAt
```

`stage`: `DRAFTED` → `REVIEWED` → `ASSETS_READY` → `APPROVED` (o render final exige `APPROVED`).

**ScriptScene** — `id, order, durationSec, narration, visualQueryPt/En, avatarMode, avatarExpression,
sourceIds, detectedEntities, isDocumentaryMedia`, mídia em `mediaAssets[]` (legado: `mediaAsset`).

**MediaAsset** — `provider` (`wikimedia | openverse | nasa | pexels | internet_archive | article |
local | ai_cloud | ai_local`), `kind` (`image | video`), `mediaUrl`, `thumbUrl`, `author`,
`licenseName`, `licenseUrl`, `attributionText`, `isIllustrative`, `width/height/orientation`,
`durationSec?`, **`localPath?`** (arquivo no disco — usado pelo render).

**NarrationState** — `mode`, `engine`, `voiceName`, `style`, `dynamics`, `captions`, `videoMode`
(`fotos | cartoes | documento`), `motion` (`none | kenburns`), `rate`, `useChannelVoice`.

**Artefatos por pauta**

O nome da pasta é o **nome da matéria** (`<slug-do-titulo>-<sufixo>`), para localizar no Explorer
sem abrir o app. Pautas antigas (`pauta-<timestamp>-<rand>`) são renomeadas automaticamente ao abrir
o app (o servidor expõe `POST /api/projects/:id/rename`). Se uma aba antiga tentar gravar com o id
legado, o servidor **redireciona a gravação** para a pauta já renomeada — nada de pasta duplicada.

```
projects/<slug-do-titulo>-<sufixo>/
├── project.json            # pauta completa
├── video.mp4               # Short 1080×1920
├── thumbnail.jpg
├── legendas.srt / .vtt
├── roteiro.txt
├── manifesto-direitos.json # fonte + licença de cada mídia
├── qc-report.json
├── render.json             # duração, motor de voz, formato, cortes
├── publish.json            # publicação, metadados, channelId
└── media/                  # arquivos enviados do PC (fotos/vídeos) + miniaturas
```

O download do vídeo também sai com o nome da matéria: `short-<slug>.mp4`.

---

## 6. API HTTP

Todas as rotas são servidas pelo Express (porta 3000 por padrão).

### Projetos e arquivos
| Método | Rota | Função |
|---|---|---|
| GET | `/api/projects` | Lista pautas |
| GET/PUT | `/api/projects/:id` | Lê/grava a pauta |
| DELETE | `/api/projects/:id` | Move para `projects/.trash` |
| GET | `/api/projects/:id/video` | Vídeo com Range |
| GET | `/api/projects/:id/video-info` | Metadados do vídeo existente |
| DELETE | `/api/projects/:id/video` | Apaga o vídeo (vai para lixeira) |
| GET | `/api/projects/:id/thumbnail` | Capa |
| GET | `/api/projects/:id/file/:name` | Arquivos do pacote (lista fixa) |
| GET | `/api/projects/:id/publish` | Estado da publicação |

### Mídia local (arquivos do PC)
| Método | Rota | Função |
|---|---|---|
| POST | `/api/projects/:id/media` | Upload binário (`x-file-name`), até 300 MB |
| GET | `/api/projects/:id/media` | Lista o acervo da pauta |
| GET | `/api/projects/:id/media/:name` | Serve o arquivo (Range) |
| DELETE | `/api/projects/:id/media/:name` | Remove e limpa as cenas |

### Busca e geração de mídia
| Método | Rota | Função |
|---|---|---|
| GET | `/api/media/search` | Busca (`provider=auto|wikimedia|openverse|nasa|pexels|internet_archive`) |
| GET | `/api/media/providers` | Disponibilidade de cada fonte |
| POST | `/api/media/smart` | Foto real primeiro; IA só se não houver |
| POST | `/api/media/generate` | Ilustração por IA |
| GET | `/api/media/ai-status` | Modo da IA de imagem |
| POST | `/api/media/auto-fill` | Preenche mídia por nomes citados (todas as fontes) |
| GET | `/api/ai-images/*` | Serve as ilustrações geradas |

### Render e fila
| Método | Rota | Função |
|---|---|---|
| POST | `/api/render` | Enfileira render (payload da interface) |
| POST | `/api/studio/render/:id` | Render pela pauta salva (CLI/testes) |
| GET | `/api/jobs`, `/api/jobs/:id` | Fila e job |
| GET | `/api/jobs/events` | Progresso por SSE |
| POST | `/api/jobs/:id/cancel` | Cancela |
| POST | `/api/export/render-mp4` | Export direto do MP4 |

### Radar, pesquisa e roteiro
| Método | Rota | Função |
|---|---|---|
| GET | `/api/radar` | Radar (`radar=tendencias|documental`, `viral=0|2`, `limit`, `refresh`, `ai`) |
| POST | `/api/radar/analyze` | Analisa uma pauta do radar |
| GET | `/api/research/gdelt` | Cobertura GDELT |
| POST | `/api/research/extract` | Extrai artigo |
| POST | `/api/gemini/script` | Gera roteiro estruturado |
| POST | `/api/gemini/url-context` | URL Context |

### Voz
| Método | Rota | Função |
|---|---|---|
| GET/PUT | `/api/voice/default` | Voz padrão do canal |
| GET | `/api/kokoro/state` | Modelos e vozes |
| POST | `/api/kokoro/preview` | Prévia da mistura |
| POST | `/api/kokoro/voice` | Salva a voz do canal |
| POST | `/api/tts/preview` | Prévia TTS |

### Publicação, agenda e autopilot
| Método | Rota | Função |
|---|---|---|
| POST | `/api/publish` | Publica (YouTube/TikTok/Instagram) |
| POST | `/api/publish/metadata` | Gera metadados |
| GET | `/api/youtube/status` | Conexão e canal |
| GET | `/api/youtube/auth/start` | Inicia OAuth |
| GET | `/api/youtube/auth/callback` | Retorno OAuth |
| POST/DELETE | `/api/youtube/config` | Config OAuth |
| POST/DELETE | `/api/youtube/expected-channel` | Trava de canal |
| POST | `/api/youtube/disconnect` | Desconecta |
| POST | `/api/youtube/thumbnail` | Troca a capa |
| GET | `/api/youtube/analytics` | Métricas |
| GET | `/api/youtube/comments` | Comentários |
| POST | `/api/youtube/comments/reply` | Responde |
| POST | `/api/youtube/comments/moderate` | Modera |
| GET/POST | `/api/schedule` | Agenda |
| POST | `/api/schedule/:id/cancel` | Cancela agendamento |
| GET/PUT | `/api/autopilot` | Autopilot |
| GET | `/api/config/status` | Configuração ativa (chaves presentes, canal) |

---

## 7. Render

Fluxo: **segmentos por shot** → concat → **passe final** (tarja, cartões, barra, vinheta,
avatar, legendas, áudio).

| Item | Valor |
|---|---|
| Saída | **1080×1920, 30 fps**, H.264 + AAC |
| Áudio | `loudnorm` a **−14 LUFS** |
| Formatos | `fotos` (foto + fundo desfocado), `cartões` (tipografia), `documento` (página da fonte) |
| Compostagem da foto | fundo desfocado 1620×2880 + foto **inteira** sobre ele (`force_original_aspect_ratio=decrease`) |
| Planos por cena | **1 mídia = 1 plano** com a duração inteira da cena (sem re-enquadrar no meio da fala) |
| Vídeo contínuo | com `continuous: true` o vídeo **atravessa as cenas seguintes** usando `-ss` acumulado (não reinicia); cenas com mídia própria **pausam** e as seguintes retomam de onde parou; `continuousUntilSceneId` limita o fim do trecho ("até a cena X") |
| Corte do vídeo | `trimStart`/`trimEnd` (segundos no arquivo) recortam o trecho usado; se o trecho for menor que a cena, o último quadro **congela** (`tpad`) para não faltar imagem |
| Ken Burns | `zoompan` contínuo **100% → 104%** na cena toda, sem pan, com pré-ampliação 2× (evita tremor); **não** se aplica a imagem com texto ou menor que 1600 px |
| Imagem com texto | `hasText` (checkbox por mídia ou nome `screenshot/print/captura/tela`) → imagem parada e inteira |
| Transições | corte, flash, punch (assadas no segmento); documento tem fade de 0,22 s |
| Avatar | `full` (tela), **`pip`** (canto, quando há foto) e **`desk`** (bancada, quando não há foto) |
| Tarja da notícia | em **1420–1580 px** (fora da área que o YouTube cobre) |
| Legendas | ASS/SRT, modo clássico ou karaokê |
| CPU | FFmpeg limitado a `min(8, núcleos − 4)` threads para a interface não travar |

O template de arquivo do render é `render.json`, com duração, motor de voz, formato e cortes.

---

## 8. Voz

| Motor | Como funciona | Requisito |
|---|---|---|
| **Kokoro** | ONNX em CPU, mistura de duas vozes + velocidade; grava `voz_canal.npy` | Python + `kokoro-v1.0.onnx` (310 MB) + `voices-v1.0.bin` (27 MB) |
| **Gemini TTS** | HTTP, vozes `Kore/Charon/Puck/Aoede/Fenrir` | `GEMINI_API_KEY` |
| **Edge** | `msedge-tts` (reserva) | internet |

Regras:

- a voz do canal (`config.json.default`) vale para **todas** as pautas;
- `useChannelVoice: false` na pauta mantém a voz própria;
- pedir Kokoro **sem os modelos** cai automaticamente para Gemini (com chave) ou Edge — o render não quebra;
- o envelope da boca do avatar vem do áudio sintetizado (30 fps).

---

## 9. Mídia

### Fontes licenciadas
| Fonte | Chave | Licença |
|---|---|---|
| Wikimedia Commons | — | CC (varia) |
| Internet Archive | — | domínio público/variado |
| Openverse | — | CC comercial/modificação |
| NASA | — | domínio público |
| Pexels | `PEXELS_API_KEY` | Pexels License |
| Artigo da matéria | — | material do veículo (marcado como ilustrativo) |

**Fluxo "foto real primeiro"** (`/api/media/smart`): busca em todas as fontes → régua de qualidade
(descarta gráfico, logo, mapa, print) → se houver foto, anexa; **só gera IA se nada servir**.

### IA de imagem
- modelo `sd-turbo` em CPU (~34 s por imagem 1080×1920), passos configuráveis;
- prompt montado **pela fala da cena** (sem nomes próprios), estilo por personalidade;
- cache por prompt+seed em `projects/.ai-images/`;
- sai sempre marcada como **ilustrativa**.

### Arquivos do PC
- upload até **300 MB**; `jpg/jpeg/png/webp/gif/avif` e `mp4/webm/mov/m4v`;
- **toda imagem é normalizada** no upload: AVIF/WEBP/GIF → JPG (ou PNG com transparência).
  Sem isso o FFmpeg não abre o arquivo com `-loop 1` e a cena cairia no cenário padrão;
- miniatura automática (imagem 480 px; vídeo = frame em 1 s) e duração por `ffprobe`;
- imagem abaixo de 800 px é marcada `lowResolution` e **nunca** recebe movimento;

### IA (Gemini) configurada no app
- Roteiro tenta **até 6 vezes** com espera progressiva (2·4·8·12·15 s) e botão **Cancelar**;
  503/429 são transitórios e o app insiste sozinho. Esgotou? Oferece o dossiê externo.
- Modelo de texto em `ai.json` (`CANAL_DARK_CONFIG_DIR` no portátil): aba **Roteiro → IA**
  permite escolher, digitar outro nome, **Testar** e **Salvar** sem reiniciar nem editar o `.env`.
- `GET/PUT /api/ai/config` e `POST /api/ai/test`; o último modelo que respondeu vira o preferido.

### Dossiê externo (pior caso)
- `GET /api/projects/:id/dossier.md`: markdown com título, link da matéria, **todas as fontes com
  link e trecho**, cobertura GDELT, mídias/licenças e **instruções prontas** (prompt pt-BR com formato,
  regras e JSON de saída) para gerar o roteiro em outra IA.
- Botões **Dossiê .md**, **Copiar** (aba Dossiê) e **Gerar externamente** (aba Roteiro quando esgota).
- guardados em `projects/<pauta>/media/`, com `localPath` **relativo** (portátil continua válido);
- remoção limpa as referências nas cenas;
- no "Mídia da cena", se a busca não achar, a interface oferece **"Não achou? Enviar foto do PC"**.

---

## 10. Radar e motor de retenção

- **Escopos**: `tendencias` (12 edições Google News: US, GB, JP, DE, FR, ES, CN, EG + tecnologia/ciência)
  e `documental` (~19 fontes atemporais: Quanta, ScienceAlert, BBC Science, NYT Science, Conversation,
  Nautilus, Big Think, Knowable, Aeon, Smithsonian, Atlas Obscura, Hakai, IEEE, NASA…).
- **Clusterização** por similaridade de título (Jaccard ≥ 0,45), com filtros de promoção e conteúdo sensível.
- **Viralidade**: 40% veículos + 30% países + 20% idiomas + 10% velocidade; rótulos
  `viralizando / repercutindo / emergente / isolada`. Ordenação prioriza virais (não filtra só eles).
- **Presets por personalidade** (documentário, misterioso, impactante, explicativo, jornalístico):
  definem estilo de voz, velocidade, formato e movimento.
- **Motor de retenção**: auditoria de 7 critérios no roteiro (gancho factual, promessa cumprida,
  densidade de informação, ritmo, clareza, fechamento, risco factual) com até 2 reescritas.

---

## 11. Publicação

- **YouTube**: OAuth 2.0, upload resumível, thumbnail, legendas, `privacy` configurável,
  **trava de canal** (`YOUTUBE_EXPECTED_CHANNEL_ID`), controle de cota (unidades por operação),
  metadados gerados por IA.
- **TikTok / Instagram**: implementados, exigem tokens (`TIKTOK_ACCESS_TOKEN`, `IG_USER_ID`,
  `FB_ACCESS_TOKEN`) — não validados ponta a ponta neste repositório.
- **Agendamento/autopilot**: fila com `publish` e execução agendada.

---

## 12. Portátil

```bash
npm run portatil     # build + prepara FFmpeg + gera o portátil
```

- Gera `release/CanalDark-Portatil/` (pasta, ~1,04 GB) e `release/Canal-Dark-Portatil-0.0.0.exe`
  (arquivo único, ~491 MB).
- Leva **FFmpeg + FFprobe + DLLs** (`resources/ffmpeg`), os scripts Python, as **modelos do Kokoro**
  e a voz do canal.
- O servidor roda com o **Node do próprio Electron** (`ELECTRON_RUN_AS_NODE`), sem exigir Node instalado.
- Dados em `CanalDarkData/` ao lado do executável (`PORTABLE_EXECUTABLE_DIR`), incluindo `.env` e `config.json`.
- **Nesta máquina o `.exe` único fecha sozinho**: o Electron exige `--no-sandbox`, e o stub do arquivo
  único não repassa o argumento. Use a **pasta** (`Canal Dark.lnk`, que já passa `--no-sandbox`).
- Kokoro e IA de imagem precisam de **Python instalado** (não embutimos o runtime Python).

---

## 13. Configuração (`.env`)

| Variável | Uso |
|---|---|
| `GEMINI_API_KEY` | roteiro, URL Context, TTS e metadados |
| `GEMINI_MODEL` | modelo de texto (fallback automático) |
| `TTS_ENGINE` | motor padrão (`kokoro`, `gemini`, `edge`) |
| `GEMINI_TTS_MODEL`, `GEMINI_TTS_VOICE`, `GEMINI_TTS_LANGUAGE`, `TTS_STYLE_INSTRUCTIONS` | voz do Gemini |
| `TTS_FALLBACK_EDGE` | cai no Edge se o Gemini falhar |
| `YOUTUBE_CLIENT_ID`, `YOUTUBE_CLIENT_SECRET`, `YOUTUBE_REDIRECT_URI` | OAuth |
| `YOUTUBE_PRIVACY_DEFAULT`, `YOUTUBE_MONETARY_SCOPE`, `CANAL_DARK_YOUTUBE_TOKEN` | publicação |
| `YOUTUBE_EXPECTED_CHANNEL_ID` | trava de canal |
| `TIKTOK_ACCESS_TOKEN`, `TIKTOK_AUDITED` | TikTok |
| `IG_USER_ID`, `FB_ACCESS_TOKEN` | Instagram |
| `CANAL_DARK_PUBLIC_BASE_URL` | URL pública (upload resumível) |
| `CHANNEL_LABEL` | tarja fixa do canal |
| `IMAGE_AI` (`native|cloud|off`), `IMAGE_STEPS`, `IMAGE_AI_CLOUD` | IA de imagem |
| `PEXELS_API_KEY` | acervo Pexels (opcional) |

**Variáveis internas** (usadas pelo pacote/portátil, não precisam estar no `.env`):
`FFMPEG_BIN`, `FFPROBE_BIN`, `CANAL_DARK_ROOT`, `CANAL_DARK_CONFIG_DIR`, `CANAL_DARK_CONFIG_PATH`,
`CANAL_DARK_PROJECTS_DIR`, `CANAL_DARK_WORK_DIR`, `PYTHON_BIN`, `CANAL_DARK_NODE`.

---

## 14. O que funciona, o que é limitado, o que não existe

### 14.1 Funciona (validado em execução)

| Recurso | Evidência |
|---|---|
| Render nos 3 formatos | MP4 gerados em `fotos`, `cartões` e `documento` a 1080×1920 |
| Ken Burns sem tremor | 39 dB de PSNR entre quadros consecutivos, sem quadros repetidos |
| Avatar `pip` com foto / `desk` sem foto / `full` em cartões | frames conferidos |
| Tarja fora da área do YouTube | tarja em 1420–1580 px |
| Voz Kokoro (mistura) e Gemini | render com `engine: kokoro, voice: blend`; Gemini com chave |
| Fallback de voz | Kokoro sem modelos cai para Gemini/Edge sem quebrar o render |
| Busca em acervos | Openverse 18 imagens/0,96 s · NASA 20/0,56 s · `auto` 46/2 s |
| "Foto real primeiro" | `/api/media/smart` devolve `library` com foto ou `none` sem gastar IA |
| IA de imagem local | 1080×1920 em ~34 s (2 passos), cache por prompt |
| Mídia local do PC | upload 201, miniatura, serving 200, render com a foto |
| Radar de nichos | 18 pautas, virais no topo, escopo documental sem notícia do dia |
| Publicação YouTube | upload, capa, legendas, trava de canal |
| Portátil | pasta inicia, FFmpeg embutido, Kokoro pronto, `.env` lido |

### 14.2 Limitado (funciona com condição)

| Item | Condição |
|---|---|
| Kokoro | precisa de **Python** + modelos; sem isso cai para Gemini/Edge |
| IA de imagem | `IMAGE_AI=native` exige Python + `torch` (~1 GB) |
| `IMAGE_AI=cloud` | a API pública gratuita passou a responder **402** — só com endpoint próprio em `IMAGE_AI_CLOUD` |
| Pexels | exige chave gratuita |
| Radar "viral" | clusterização entre idiomas raramente funde a mesma notícia — viral é **priorização**, não filtro exclusivo |
| Retenção | auditoria é rígida: fontes fracas continuam marcadas "revisar" (é intencional) |
| `.exe` único | precisa de `--no-sandbox` nesta máquina; usar a pasta |
| TikTok/Instagram | código pronto, **não validado** ponta a ponta |

### 14.3 Não implementado

- música de fundo (decisão de produto: voz limpa);
- aceleração por GPU (DirectML/ROCm) — tudo em CPU;
- versão mobile;
- edição por timeline no app;
- publicação automática em massa sem revisão humana;
- biblioteca de mídia global (arquivos ficam dentro de cada pauta).

---

## 15. Checklist de verificação

```bash
npm run lint          # tipos (tsc --noEmit)
npm run build         # build de produção
npm start             # servidor em http://localhost:3000
npm run app           # janela Electron
npm run portatil      # gera o portátil
npm run render -- <pautaId> --formato cartoes --voz blend
```

Testes manuais rápidos:

1. **Render**: abrir uma pauta aprovada → *Baixar vídeo* → confirmar 1080×1920 com áudio.
2. **Mídia local**: *Mídia e Voz* → *Enviar arquivos* → *Usar* na cena → renderizar → foto no MP4.
3. **Voz**: *Voz do canal* → prévia → salvar → renderizar (deve usar a mistura).
4. **Publicação**: conectar YouTube → publicar como `private` → conferir no Studio.
5. **Portátil**: abrir `release/CanalDark-Portatil/Canal Dark.lnk` → abrir uma pauta → renderizar.

---

## 16. Repositório

```
src/app/          cliente Angular (components, services, models)
src/server/       servidor (29 módulos — ver seção 4)
electron/         shell desktop
python/           sidecars (Kokoro TTS, geração de imagem)
scripts/          CLI de render, preparação do portátil, utilitários
public/           assets (cenário de estúdio, ícones)
projects/         dados das pautas (fora do git)
release/          artefatos do portátil (fora do git)
```

Arquivos **fora do git**: `projects/`, `release/`, `build/`, `.env`, `.youtube-token.json`,
`logs/`, `node_modules/`, `dist/`.
