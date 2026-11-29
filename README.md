# Canal Dark — estúdio de Shorts jornalísticos

Aplicativo Angular 22 + SSR (Express 5) que transforma uma notícia em **Short vertical de 1080×1920** com
narração neural, avatar sincronizado à fala, legendas, capa e **publicação automática no YouTube**.

Funciona local: nada de assinatura de vídeo, nada de nuvem. O estado de cada pauta vive em `projects/`.

> **Documentação de referência:** [`SPEC.md`](SPEC.md) descreve o estado atual do sistema
> (arquitetura, API, render, limites e o que não está implementado). Este README é o guia de uso;
> [`RELATORIO-CANAL-DARK.md`](RELATORIO-CANAL-DARK.md) é o histórico de mudanças.

---

## O que o app faz hoje

- **Descoberta** de pautas por feeds e por **radar de nichos** (tendências + histórias atemporais),
  com viralidade e presets por personalidade.
- **Dossiê** com GDELT, extração do artigo e checagem de fatos.
- **Roteiro** gerado pelo Gemini com **motor de retenção** (auditoria de 7 critérios e reescritas).
- **Mídia**: acervos licenciados (Wikimedia, Openverse, NASA, Pexels, Internet Archive), **ilustração
  por IA local** e **arquivos do seu PC** (foto/vídeo até 300 MB).
- **Voz do canal** única para todas as pautas: Kokoro offline (mistura de vozes), Gemini TTS ou Edge.
- **Render** em três formatos — fotos, cartões e documento — com Ken Burns, avatar (canto ou bancada),
  tarja fora da área do YouTube, legendas e áudio normalizado a −14 LUFS.
- **Publicação** no YouTube (OAuth, upload resumível, capa, legendas, trava de canal) e agendamento.
- **Desktop e portátil**: janela Electron (`npm run app`) ou executável com FFmpeg e modelos embutidos
  (`npm run portatil`).

---

## Voz do canal (Kokoro, offline)

A voz é configurada **uma vez** e vale para **todas as pautas** — não existe configuração por pauta.

No app (http://localhost:3000) → aba **Mídia e Voz** → *Voz do canal (Kokoro offline)*:

- escolha **Voz 1** e **Voz 2**, a **mistura** (%) e a **velocidade**;
- **Ouvir prévia** toca a mistura antes de salvar;
- **Salvar como voz do canal** grava `voz_canal.npy` + `config.json`.

O render segue `config.json.default` (`{"engine":"kokoro","voice":"blend"}`), então pautas antigas
também passam a usar a voz nova sem serem editadas. Exceção consciente: uma pauta com
`useChannelVoice: false` mantém a própria voz.

Instalação (uma vez): `pip install -r requirements.txt` e `python python/download_models.py` (~354 MB).

## Console opcional (Streamlit)

`studio_app.py` continua no repositório como alternativa, mas **não é necessário**:

```bash
python -m streamlit run studio_app.py --server.runOnSave true
```

Abre em http://localhost:8501 (abas Gerar vídeo / Estúdio de voz / Histórico).

## Gerar vídeo pelo terminal (sem navegador)

Se a página estiver pesando, nenhum vídeo precisa passar pelo navegador:

```bash
npm run cli -- list                                  # pautas salvas
npm run render -- <pautaId> --formato cartoes --voz blend --abrir
```

- `--formato fotos|documento|cartoes`, `--voz blend|pm_alex|pf_dora|pm_santa|Kore`, `--motor kokoro|gemini|edge`
- O CLI sobe o servidor de produção sozinho se a porta estiver livre, mostra o progresso no terminal e imprime o caminho do MP4.
- No Windows: duplo clique em **`render.bat`** (menu com as pautas e o formato) ou arraste/usar `render.bat <id> --formato cartoes`.
- O CLI **sobe um servidor temporário** e o encerra ao terminar; se já houver um servidor no ar (janela do `CanalDark.bat`), ele só reaproveita.
- Parar um servidor manual: `npm run cli -- stop`.

## App desktop (Electron)

```bash
node node_modules/electron/install.js   # uma vez: baixa o runtime (~120 MB)
npm run app                             # abre em janela própria, sem navegador
npm run app:dev                         # usa o servidor de desenvolvimento (npm run dev)
```

O Electron sobe o servidor SSR como processo filho, espera a API responder e abre a janela.
Fechar a janela encerra o servidor (e FFmpeg/Python junto). Se a porta 3000 estiver ocupada,
ele escolhe 3001 em diante. Logs em `logs/electron-server.log`.

## Interface como app

**`CanalDark.bat`** compila (só quando o código muda), sobe em modo produção e abre numa
**janela de app** (Edge/Chrome `--app`, sem abas nem barra de endereço). Use `CanalDark.bat --dev`
para o modo desenvolvimento com hot reload.

O app também é instalável: **`manifest.webmanifest`** + ícones → "Instalar Canal Dark" no navegador
abre em janela própria com atalho.

Se a aba ficar pesada, aparece um aviso com **Recarregar** e **Modo leve** (desliga o vídeo de
prévia). Nada se perde: o estado vem do servidor.

## Requisitos

| Item | Versão / observação |
|---|---|
| **Node.js** | 22 ou superior (testado em 26) |
| **ffmpeg** | no `PATH` — obrigatório (narração, render, capa, cortes) |
| **Chave Gemini** | cota gratuita serve (`GEMINI_API_KEY`) |
| **Windows** | o projeto roda em Windows, macOS e Linux; os caminhos do `.env` são relativos |

Confira o ffmpeg antes de qualquer coisa:

```bash
ffmpeg -version
```

---

## Instalação

```bash
git clone https://github.com/brandao3901/noticias-dark.git
cd noticias-dark
npm install
cp .env.example .env      # Windows: copy .env.example .env
```

Depois edite o `.env`:

```ini
GEMINI_API_KEY=sua-chave-aqui
GEMINI_MODEL=gemini-flash-lite-latest
TTS_ENGINE=gemini
CHANNEL_LABEL=NOTÍCIAS NA BRASA · APRESENTADOR VIRTUAL
```

O `.env` **nunca** entra no git (está no `.gitignore`).

---

## Iniciar em desenvolvimento

```bash
npm run dev
```

Abre em **http://localhost:3000** com hot reload. Para expor só na máquina local:

```bash
npx ng serve --host 127.0.0.1 --port 3000
```

**No Windows, sem terminal:** duplo clique em **`CanalDark.bat`** — ele faz tudo:
confere Node, dependências, FFmpeg e Python, instala o que faltar, baixa os modelos de voz
na primeira vez (com aviso), sobe o app e abre o navegador.

Opções mais simples também continuam: **`iniciar.cmd`** (desenvolvimento) e
**`iniciar-producao.cmd`** (compila e serve). Todos detectam servidor já no ar e, nesse caso,
apenas abrem o navegador.

## Iniciar em produção (build servido pelo Express)

```bash
npm run build     # gera dist/canal-dark
npm start         # sobe o SSR na porta 3000
```

Porta diferente: `PORT=4000 npm start`. O servidor escuta em `0.0.0.0`.

> Rode o `npm run build` **depois** de qualquer alteração — o `npm start` serve o que está em `dist/`.

## Parar / reiniciar

- Dev: `Ctrl + C` no terminal que roda o `npm run dev`.
- Porta ocupada: `npx kill-port 3000` (ou feche o processo pelo Gerenciador de Tarefas).

---

## Primeiro uso (5 minutos)

1. **Descoberta** → cole um link de notícia ou escolha uma manchete; o app extrai fontes, fotos e apuração.
2. **Dossiê** → confira fontes (RSS, GDELT, Wikimedia) e o contexto.
3. **Roteiro** → escolha a duração (**Rápido ~42 s** é o padrão, melhor retenção; *Monetizável* força 60–75 s), gere com Gemini e edite cenas.
4. **Mídia e Voz** → escolha a voz (**Gemini TTS** · Kore/Charon/Puck/Aoede), o estilo e clique **Ouvir amostra**.
5. **Estúdio e QC** → escolha o **Movimento** (*Parado* = imagem fixa, sem zoom/pan/flash/rolagem, é o padrão; *Ken Burns* = zoom e pan) e o **Formato** (*Fotos* para Ken Burns, *Documento* para o print da fonte com rolagem, *Cartões* para tipografia de impacto + cartão da matéria), resolva os itens de QC, **Aprove** a pauta e clique em **Baixar vídeo 9:16 (.MP4)**.
6. **Publicar no YouTube** → conecte a conta, revise título/descrição/tags, escolha a privacidade e publique.

---

## Publicação no YouTube

### Conectar a conta (uma vez)

1. **Google Cloud** → crie um projeto e ative a **YouTube Data API v3**.
2. **Tela de consentimento** → tipo **Externo**, preencha nome/e-mail e coloque seu e-mail em **Usuários de teste**.
3. **Credenciais** → **Criar credenciais** → **ID do cliente OAuth** → tipo **Aplicativo para computador** (não pede URI)
   ou **Aplicativo da Web** com redirect `http://127.0.0.1:3000/api/youtube/auth/callback`.
4. No painel do app: cole **Client ID** e **Client Secret** → **Salvar e conectar** → aprove no Google.

### Trava de canal (importante)

O token OAuth pertence à **conta Google**, não ao canal. Se a conta tiver mais de um canal, a API pode
publicar no canal errado. Para evitar:

1. Conecte a conta dona do canal desejado (o nome aparece no painel).
2. Clique em **Fixar este canal** — a partir daí o app **recusa** publicar em qualquer outra conta/canal.
3. Cada envio confere o `channelId` que o YouTube devolve e grava em `publish.json`.

### Cota e limites

- `videos.insert` custa **1.600** unidades; com thumbnail (50) e legenda (400) cada publicação gasta ~**2.050**.
- Cota gratuita padrão: **10.000/dia** → **4 a 5 publicações**. O app bloqueia em 9.000 e avisa.
- App OAuth em **"Em teste"** expira o token em **7 dias**; use **"Publicar app"** para evitar.

---

## Onde ficam os dados

```
projects/<pautaId>/
├── project.json            # pauta completa (roteiro, fontes, QC, estágio)
├── video.mp4               # Short renderizado (1080×1920)
├── thumbnail.jpg
├── legendas.srt / .vtt
├── roteiro.txt
├── manifesto-direitos.json # fontes + licenças das mídias
├── qc-report.json
├── render.json             # duração, motor de voz, modelo
└── publish.json            # vídeo publicado, metadados, channelId
```

`projects/`, `.env` e `.youtube-token.json` são locais e não vão para o git.

---

## Comandos

| Comando | O que faz |
|---|---|
| `npm run dev` | Dev server com hot reload (porta 3000) |
| `npm run build` | Build de produção em `dist/` |
| `npm start` | Serve o build (SSR/Express) |
| `npm run app` | Abre a janela desktop (Electron) |
| `npm run portatil` | Gera o executável portátil em `release/` |
| `npm run lint` | `tsc --noEmit` (tipos) |
| `npm test` | Vitest |

---

## Problemas comuns

| Sintoma | Causa / solução |
|---|---|
| `Fontconfig error: Cannot load default config file` | fonte ausente na renderização da tarja; o app usa `label-font.ttf` local — reinstale as fontes do sistema |
| `ffmpeg: command not found` | instale o ffmpeg e reinicie o terminal |
| `403: access_denied` ao conectar | e-mail fora de **Usuários de teste** na tela de consentimento |
| `redirect_uri_mismatch` | URI de redirecionamento não cadastrada no cliente Web |
| `invalid_client` | Client Secret errado/incompleto |
| `429` do Gemini | cota gratuita momentânea; o app pausa e cai na voz reserva (Edge) |
| Token do YouTube expira toda semana | app OAuth em "Em teste" → clique em **Publicar app** |
| Porta 3000 ocupada | `PORT=4000 npm start` ou `npx kill-port 3000` |
| Vídeo sem áudio | confira se a narração está ligada e se há cenas com texto |

---

## Estrutura

```
src/
├── app/                      # cliente Angular (zoneless, signals)
│   ├── components/           # discovery, radar, dossier, script, media-voice, studio-qc, publish-panel…
│   ├── services/             # studio-store (estado), render-queue (SSE), speech-preview
│   └── models/               # tipos compartilhados
└── server/                   # servidor (Express + SSR), 29 módulos
    ├── feeds.ts research.ts  # descoberta, apuração, extração de mídia
    ├── radar.ts              # radar de nichos (tendências + atemporais, viralidade)
    ├── gemini.ts             # roteiro, retenção, URL Context e TTS (Gemini)
    ├── narration.ts kokoro.ts# motores de voz, mistura, cache e fallback
    ├── media-providers.ts    # Openverse, NASA, Pexels + busca agregada
    ├── local-media.ts        # arquivos do PC (upload, miniatura, remoção)
    ├── imagegen.ts           # ilustração por IA (sd-turbo em CPU)
    ├── export-video.ts       # FFmpeg: Ken Burns, avatar, legendas, tarja
    ├── news-card.ts document-page.ts # formatos "cartões" e "documento"
    ├── youtube-*.ts          # OAuth, upload resumível, analytics, comentários
    ├── publish-*.ts          # metadados, cota, serviço de publicação
    └── render-jobs.ts        # fila de jobs com progresso via SSE
electron/                     # shell desktop + empacotamento portátil
python/                       # sidecars (Kokoro TTS, geração de imagem)
```

---

## Licença e direitos de mídia

O código é do projeto. **As imagens não**: cada mídia entra com autor, licença e URL de origem no
`manifesto-direitos.json`. Fotos de matéria (`provider: article`) são material do veículo — publicar como
**público** exige confirmação explícita no painel.
