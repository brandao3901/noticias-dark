import {
  AngularNodeAppEngine,
  createNodeRequestHandler,
  isMainModule,
  writeResponseToNodeResponse,
} from '@angular/ssr/node';
import express from 'express';
import { existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type {
  DossierSourceItem,
  MediaAsset,
  PautaRecord,
  ScriptVersionMode,
} from './app/models/studio.models';
import { fetchAllEditorialFeeds, matchFeedsByQuery, rankViralItems } from './server/feeds';
import { analyzeRadarTopic, buildRadar } from './server/radar';
import {
  aiImagesDir,
  buildIllustrationPrompt,
  generateIllustration,
  illustrationToAsset,
  imageAiMode,
  resolverScriptPython,
} from './server/imagegen';
import {
  mediaProviders,
  searchAllMedia,
  searchNasaMedia,
  searchOpenverseMedia,
  searchPexelsMedia,
} from './server/media-providers';
import {
  deleteLocalMedia,
  listLocalMedia,
  localMediaFilePath,
  LOCAL_MEDIA_MAX_BYTES,
  saveLocalMedia,
} from './server/local-media';
import type { RadarScope } from './app/models/studio.models';
import { isLegacyProjectId } from './app/models/project-id';
import {
  activeGeminiModel,
  generateStructuredShortScript,
  geminiTtsStatus,
  getGeminiStatus,
  runGeminiUrlContextAnalysis,
  testarModeloGemini,
} from './server/gemini';
import {
  DEFAULT_NARRATION_STYLE,
  KOKORO_VOICES,
  NARRATION_STYLES,
  TTS_VOICES,
  defaultTtsEngine,
  isTtsEngine,
  synthesizeVoicePreview,
} from './server/narration';
import {
  autoFillScenesMedia,
  evaluateAssetMatch,
  extractArticleMetadata,
  scoreAssetForQuery,
  searchGdeltCoverage,
  searchInternetArchiveMedia,
  searchWikimediaMedia,
} from './server/research';
import {
  renderVerticalShortMp4,
  channelLabel,
  type RenderNarrationOptions,
  type RenderSceneInput,
  type RenderSourceInput,
} from './server/export-video';
import {
  cancelJob,
  enqueueJob,
  enqueueRender,
  getJob,
  listJobs,
  subscribe,
  unsubscribe,
  type PublishJobResult,
  type RenderJobResult,
} from './server/render-jobs';
import {
  buildPublishMetadata,
  validateMetadata,
} from './server/publish-metadata';
import {
  assertPublishable,
  hasThirdPartyMedia,
  publishPauta,
  PublishError,
  readPublishRecord,
  type PublishRequest,
} from './server/publish-service';
import { checkYoutubeQuota } from './server/publish-quota';
import {
  kokoroModelsReady,
  previewChannelBlend,
  readChannelVoiceSync,
  readKokoroConfig,
  saveChannelBlend,
  writeChannelVoice,
} from './server/kokoro';
import { instagramStatus } from './server/instagram';
import { tiktokStatus } from './server/tiktok';
import {
  buildConsentUrl,
  clearStoredToken,
  clearYoutubeCredentials,
  exchangeCode,
  getChannelInfo,
  saveYoutubeClientId,
  saveYoutubeCredentials,
  saveExpectedChannelId,
  writeStoredToken,
  youtubeRedirectUri,
  youtubeStatus,
} from './server/youtube-auth';
import {
  fetchVideoAnalytics,
  listComments,
  replyToComment,
  setCommentModeration,
} from './server/youtube-insights';
import { setYoutubeThumbnail } from './server/youtube-upload';
import {
  addSchedule,
  autopilotPublishedToday,
  cancelSchedule,
  finishSchedule,
  listSchedule,
  noteAutopilotPublish,
  readAutopilot,
  startScheduler,
  writeAutopilot,
} from './server/scheduler';
import {
  deleteProject,
  deleteRenderedVideo,
  renameProjectToTitle,
  filePath,
  listProjects,
  projectDir,
  readProject,
  sanitizeProjectId,
  saveRenderArtifacts,
  videoInfo,
  writeProject,
} from './server/projects';
import { srtToVtt } from './server/subtitles';
import { buildDossierMarkdown, dossierInstructions } from './server/dossier-export';
import {
  MODELOS_IA_CONHECIDOS,
  modeloBomConhecido,
  modeloConfigurado,
  modeloValido,
  origemDoModelo,
  readAiConfig,
  writeAiConfig,
} from './server/ai-config';

const serverDistFolder = dirname(fileURLToPath(import.meta.url));
const browserDistFolder = resolve(serverDistFolder, '../browser');

try {
  // Em desenvolvimento o .env fica na raiz do projeto. No portátil ele mora ao
  // lado do .exe (pasta de dados), indicada por CANAL_DARK_CONFIG_DIR.
  const envPortatil = process.env['CANAL_DARK_CONFIG_DIR']?.trim();
  if (envPortatil) {
    const arquivo = resolve(envPortatil, '.env');
    if (existsSync(arquivo)) process.loadEnvFile?.(arquivo);
  } else {
    process.loadEnvFile?.();
  }
} catch {
  // .env é opcional; variáveis de ambiente da plataforma continuam sendo usadas
}

const app = express();
const angularApp = new AngularNodeAppEngine({
  allowedHosts: ['*.run.app', 'localhost', '127.0.0.1'],
});

app.use(express.json({ limit: '25mb' }));

// Status de configuração sem expor segredos
app.get('/api/config/status', async (_req, res) => {
  const kokoroVoice = await readKokoroConfig();
  res.json({
    ...getGeminiStatus(),
    channelLabel: channelLabel(),
    kokoro: {
      modelsReady: kokoroModelsReady(),
      voice: kokoroVoice,
      voices: KOKORO_VOICES,
    },
    tts: {
      ...geminiTtsStatus(),
      defaultEngine: defaultTtsEngine(),
      defaultStyle: DEFAULT_NARRATION_STYLE,
      // Voz do canal: vale para todas as pautas.
      channelVoice: readChannelVoiceSync(),
      voices: TTS_VOICES,
      styles: NARRATION_STYLES,
    },
  });
});

// Amostra de voz para a interface escolher antes de renderizar
// ---------------------------------------------------------------------------
// Voz do canal: uma escolha, válida para todas as pautas
// ---------------------------------------------------------------------------

app.get('/api/voice/default', (_req, res) => {
  res.json({ default: readChannelVoiceSync() });
});

app.put('/api/voice/default', async (req, res) => {
  const body = (req.body ?? {}) as Record<string, unknown>;
  const engine = body['engine'];
  const voice = body['voice'];

  if (engine !== 'kokoro' && engine !== 'gemini' && engine !== 'edge') {
    res.status(400).json({ error: 'Motor de voz inválido.' });
    return;
  }
  if (typeof voice !== 'string' || !voice.trim()) {
    res.status(400).json({ error: 'Escolha uma voz.' });
    return;
  }

  try {
    const saved = await writeChannelVoice(engine, voice.trim());
    res.json({ ok: true, default: saved });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Falha ao salvar a voz.' });
  }
});

app.get('/api/kokoro/state', async (_req, res) => {
  res.json({
    modelsReady: kokoroModelsReady(),
    voices: KOKORO_VOICES,
    current: await readKokoroConfig(),
    default: readChannelVoiceSync(),
  });
});

app.post('/api/kokoro/preview', async (req, res) => {
  const body = (req.body ?? {}) as Record<string, unknown>;
  const a = typeof body['a'] === 'string' ? body['a'] : undefined;
  const b = typeof body['b'] === 'string' ? body['b'] : undefined;
  const mix = Number(body['mix']);

  if (!a || !b) {
    res.status(400).json({ error: 'Escolha as duas vozes da mistura.' });
    return;
  }

  try {
    const wav = await previewChannelBlend({
      a,
      b,
      mix: Number.isFinite(mix) ? Math.min(1, Math.max(0, mix)) : 0.7,
      speed: Number(body['speed']) || 1,
      text: typeof body['text'] === 'string' ? body['text'] : undefined,
    });
    res.setHeader('Content-Type', 'audio/wav');
    res.setHeader('Cache-Control', 'no-store');
    res.send(wav);
  } catch (err) {
    res.status(409).json({
      error: err instanceof Error ? err.message : 'Falha ao gerar a prévia da voz.',
    });
  }
});

app.post('/api/kokoro/voice', async (req, res) => {
  const body = (req.body ?? {}) as Record<string, unknown>;
  const a = typeof body['a'] === 'string' ? body['a'] : undefined;
  const b = typeof body['b'] === 'string' ? body['b'] : undefined;
  const mix = Number(body['mix']);

  if (!a || !b) {
    res.status(400).json({ error: 'Escolha as duas vozes da mistura.' });
    return;
  }

  try {
    const saved = await saveChannelBlend({
      a,
      b,
      mix: Number.isFinite(mix) ? Math.min(1, Math.max(0, mix)) : 0.7,
      speed: Number(body['speed']) || 1,
      lang: typeof body['lang'] === 'string' ? body['lang'] : undefined,
    });
    // Salvar a mistura já a torna a voz de todas as pautas.
    const channel = await writeChannelVoice('kokoro', 'blend');
    res.json({ ok: true, voice: saved.config, default: channel });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Falha ao salvar a voz.' });
  }
});

// ---------------------------------------------------------------------------
// Radar Global: pautas fora do Brasil (preserva o módulo de notícias)
// ---------------------------------------------------------------------------

app.get('/api/radar', async (req, res) => {
  const scope: RadarScope = req.query['radar'] === 'documental' ? 'documental' : 'tendencias';
  const forceRefresh = req.query['refresh'] === '1';
  const withAi = req.query['ai'] !== '0';

  // Filtros: por padrão só o que está repercutindo, no máximo 18 pautas.
  const viralParam = req.query['viral'];
  const viralOnly = viralParam === '0' ? false : undefined;
  const onlyViral = viralParam === '2';
  const limitRaw = Number(req.query['limit']);
  const minScoreRaw = Number(req.query['minScore']);

  try {
    const radar = await buildRadar({
      scope,
      forceRefresh,
      withAi,
      filters: {
        viralOnly,
        onlyViral,
        limit: Number.isFinite(limitRaw) && limitRaw > 0 ? limitRaw : undefined,
        minScore: Number.isFinite(minScoreRaw) ? minScoreRaw : undefined,
      },
    });
    res.json({ radar: scope, ...radar });
  } catch (err) {
    res.status(502).json({
      error: err instanceof Error ? err.message : 'Falha ao consultar o Radar Global.',
    });
  }
});

app.post('/api/radar/analyze', async (req, res) => {
  const body = (req.body ?? {}) as Record<string, unknown>;
  const title = typeof body['title'] === 'string' ? body['title'].trim() : '';
  if (!title) {
    res.status(400).json({ error: 'Informe o título da pauta.' });
    return;
  }

  const urls = Array.isArray(body['urls'])
    ? (body['urls'] as unknown[]).filter((value): value is string => typeof value === 'string').slice(0, 4)
    : [];
  const excerpts = Array.isArray(body['excerpts'])
    ? (body['excerpts'] as unknown[]).filter((value): value is string => typeof value === 'string').slice(0, 4)
    : [];

  const result = await analyzeRadarTopic({
    title,
    urls,
    excerpts,
    category: typeof body['category'] === 'string' ? body['category'] : undefined,
  });

  if (!result.ok) {
    res.status(409).json({ error: result.message ?? 'Não foi possível analisar a pauta.' });
    return;
  }
  res.json({ ok: true, analysis: result.analysis });
});

app.post('/api/tts/preview', async (req, res) => {
  const body = (req.body ?? {}) as Record<string, unknown>;
  try {
    const preview = await synthesizeVoicePreview({
      engine: isTtsEngine(body['engine']) ? body['engine'] : undefined,
      voice: typeof body['voice'] === 'string' ? body['voice'] : undefined,
      style: typeof body['style'] === 'string' ? body['style'] : undefined,
    });

    res.setHeader('Content-Type', 'audio/wav');
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Tts-Engine', preview.engine);
    res.setHeader('X-Tts-Voice', preview.voice);
    if (preview.model) res.setHeader('X-Tts-Model', preview.model);
    res.send(preview.wav);
  } catch (err) {
    res.status(409).json({
      error: err instanceof Error ? err.message : 'Falha ao gerar a amostra de voz.',
    });
  }
});

// Descoberta RSS dos veículos configurados
app.get('/api/discovery/rss', async (req, res) => {
  try {
    const editorial = typeof req.query['editorial'] === 'string' ? req.query['editorial'] : 'Todas';
    const query = typeof req.query['q'] === 'string' ? req.query['q'] : '';
    const refresh = req.query['refresh'] === '1';
    // Janela de atualidade em horas (0 = sem filtro). Padrao: 72h.
    const maxAgeRaw = Number(req.query['maxAge']);
    const maxAge = Number.isFinite(maxAgeRaw) && maxAgeRaw >= 0 ? maxAgeRaw : 72;
    // Filtro de virais: pontua tudo e devolve só o que passa do corte.
    const viral = req.query['viral'] === '1';
    const minViralRaw = Number(req.query['minViral']);
    const minViral = Number.isFinite(minViralRaw) && minViralRaw > 0 ? minViralRaw : 4;

    const result = await fetchAllEditorialFeeds(refresh, maxAge);

    // A pontuação usa a lista inteira (repetição entre veículos é o sinal mais
    // forte), e só depois os filtros de editoria/termo são aplicados.
    let items = viral ? rankViralItems(result.items) : result.items;

    if (editorial && editorial !== 'Todas') {
      items = items.filter((item) => item.editorial.toLowerCase() === editorial.toLowerCase());
    }
    if (query.trim()) {
      items = matchFeedsByQuery(items, query);
    }
    if (viral) {
      items = items.filter((item) => (item.viralScore ?? 0) >= minViral).slice(0, 120);
    }

    res.json({
      items,
      statuses: result.statuses,
      respondedCount: result.respondedCount,
      totalCount: result.totalCount,
      newestAt: result.newestAt,
      maxAgeHours: maxAge,
      viral,
      minViral: viral ? minViral : null,
    });
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : 'Erro ao consultar feeds RSS.',
    });
  }
});

// Extração segura da matéria informada por URL
app.post('/api/research/extract', async (req, res) => {
  const url = typeof req.body?.url === 'string' ? req.body.url.trim() : '';
  if (!url) {
    res.status(400).json({ error: 'Informe uma URL válida.' });
    return;
  }

  try {
    const extracted = await extractArticleMetadata(url);
    res.json(extracted);
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : 'Falha ao extrair metadados da página.',
    });
  }
});

// Consulta de cobertura recente via GDELT DOC 2.0 API (sem chave, últimos 3 dias)
app.get('/api/research/gdelt', async (req, res) => {
  const q = typeof req.query['q'] === 'string' ? req.query['q'].trim() : '';
  if (!q) {
    res.status(400).json({ error: 'Parâmetro q obrigatório para consulta GDELT.' });
    return;
  }

  try {
    const result = await searchGdeltCoverage(q);
    res.json(result);
  } catch (err) {
    res.status(500).json({
      status: 'error',
      articles: [],
      message: err instanceof Error ? err.message : 'Erro ao consultar GDELT.',
    });
  }
});

// Síntese complementar via Gemini URL Context (sem Google Search grounding)
app.post('/api/gemini/url-context', async (req, res) => {
  const topic = typeof req.body?.topic === 'string' ? req.body.topic.trim() : '';
  const urls = Array.isArray(req.body?.urls)
    ? req.body.urls.filter((u: unknown): u is string => typeof u === 'string')
    : [];

  if (!topic) {
    res.status(400).json({ error: 'Informe o tema da pauta.' });
    return;
  }

  const result = await runGeminiUrlContextAnalysis(topic, urls);
  res.json(result);
});

// Geração estruturada de roteiro em cenas com referências por fonte
app.post('/api/gemini/script', async (req, res) => {
  const title = typeof req.body?.title === 'string' ? req.body.title.trim() : '';
  const editorial = typeof req.body?.editorial === 'string' ? req.body.editorial.trim() : 'Brasil';
  const mode: ScriptVersionMode = req.body?.mode === 'expanded' ? 'expanded' : 'short';
  const sources = Array.isArray(req.body?.sources) ? (req.body.sources as DossierSourceItem[]) : [];
  const geminiContextSummary =
    typeof req.body?.geminiContextSummary === 'string' ? req.body.geminiContextSummary : undefined;

  if (!title) {
    res.status(400).json({ error: 'Título da pauta é obrigatório.' });
    return;
  }

  // Motor de Retenção: formato, tom e técnicas podem vir do Radar/análise.
  const FORMATOS = ['noticia', 'minidocumentario', 'curiosidade', 'investigativa', 'descoberta'];
  const PERSONALIDADES = ['documentario', 'misterioso', 'impactante', 'explicativo', 'jornalistico'];
  const rawFormat = typeof req.body?.format === 'string' ? req.body.format : '';
  const rawPersonality = typeof req.body?.personality === 'string' ? req.body.personality : '';
  const rawTechniques = Array.isArray(req.body?.techniques)
    ? (req.body.techniques as unknown[]).filter((v): v is string => typeof v === 'string').slice(0, 3)
    : undefined;
  const rawAnalysis =
    req.body?.analysis && typeof req.body.analysis === 'object'
      ? (req.body.analysis as Record<string, unknown>)
      : undefined;

  const result = await generateStructuredShortScript({
    title,
    editorial,
    mode,
    sources,
    geminiContextSummary,
    format: FORMATOS.includes(rawFormat) ? (rawFormat as never) : undefined,
    personality: PERSONALIDADES.includes(rawPersonality) ? (rawPersonality as never) : undefined,
    techniques: rawTechniques,
    analysis: rawAnalysis
      ? {
          fatos: Array.isArray(rawAnalysis['fatos'])
            ? (rawAnalysis['fatos'] as string[]).slice(0, 6)
            : undefined,
          incertos: Array.isArray(rawAnalysis['incertos'])
            ? (rawAnalysis['incertos'] as string[]).slice(0, 6)
            : undefined,
          angulo: typeof rawAnalysis['angulo'] === 'string' ? rawAnalysis['angulo'] : undefined,
          gancho: typeof rawAnalysis['gancho'] === 'string' ? rawAnalysis['gancho'] : undefined,
          porqueInteressa:
            typeof rawAnalysis['porqueInteressa'] === 'string' ? rawAnalysis['porqueInteressa'] : undefined,
        }
      : undefined,
    retention: req.body?.retention !== false,
  });

  // Erro transitório (503/429): o cliente insiste sozinho com espera progressiva.
  const mensagem = String(result?.message ?? '');
  const transitorio =
    result?.status === 'quota_paused' ||
    (result?.status !== 'ok' && /503|UNAVAILABLE|overloaded|high demand|429|quota/i.test(mensagem));
  res.json({
    ...result,
    retryable: transitorio,
    retryAfterSec: result?.status === 'quota_paused' ? 30 : transitorio ? 6 : undefined,
    model: activeGeminiModel(),
  });
});

// Busca de mídia licenciada sem chave (Wikimedia Commons e Internet Archive)
// ---------------------------------------------------------------------------
// Imagens ilustrativas geradas por IA (grátis: nuvem sem chave ou modelo local)
// ---------------------------------------------------------------------------

app.use('/api/ai-images', express.static(aiImagesDir(), { maxAge: '1h' }));

app.get('/api/media/ai-status', (_req, res) => {
  res.json({
    mode: imageAiMode(),
    nativeScriptReady: Boolean(resolverScriptPython('imagegen.py')),
  });
});

app.post('/api/media/generate', async (req, res) => {
  const body = (req.body ?? {}) as Record<string, unknown>;
  const narration = typeof body['narration'] === 'string' ? body['narration'] : '';
  const title = typeof body['title'] === 'string' ? body['title'] : '';
  const personality = body['personality'];
  const pedido = typeof body['prompt'] === 'string' ? body['prompt'].trim() : '';

  const prompt =
    pedido ||
    buildIllustrationPrompt({
      narration,
      title,
      editorial: typeof body['editorial'] === 'string' ? body['editorial'] : undefined,
      personality:
        personality === 'documentario' ||
        personality === 'misterioso' ||
        personality === 'impactante' ||
        personality === 'explicativo' ||
        personality === 'jornalistico'
          ? personality
          : undefined,
    });

  try {
    const generated = await generateIllustration({
      prompt,
      seed: Number.isFinite(Number(body['seed'])) ? Number(body['seed']) : undefined,
      mode:
        body['mode'] === 'native' || body['mode'] === 'cloud' || body['mode'] === 'off'
          ? (body['mode'] as 'native' | 'cloud' | 'off')
          : undefined,
    });

    const asset = illustrationToAsset(generated, title || narration.slice(0, 60));
    res.json({
      ok: true,
      asset,
      cached: generated.cached,
      provider: generated.provider,
      prompt: generated.prompt,
      seed: generated.seed,
    });
  } catch (err) {
    res.status(502).json({
      error: err instanceof Error ? err.message : 'Falha ao gerar a imagem ilustrativa.',
    });
  }
});

// Foto real primeiro: busca em todos os acervos e só gera IA se nada servir.
app.post('/api/media/smart', async (req, res) => {
  const body = (req.body ?? {}) as Record<string, unknown>;
  const query = String(body['query'] ?? body['term'] ?? '').trim();
  const kind: 'image' | 'video' = body['kind'] === 'video' ? 'video' : 'image';
  const allowGeneration = body['allowGeneration'] === true;

  if (!query) {
    res.status(400).json({ error: 'Informe o termo de busca da cena.' });
    return;
  }

  try {
    const merged = await searchAllMedia(query, kind);
    // Contexto = palavras da cena (título/narração), não a própria busca.
    const contextTokens = `${String(body['title'] ?? '')} ${String(body['narration'] ?? '')}`
      .toLowerCase()
      .split(/[^a-z0-9à-ú]+/i)
      .filter((token) => token.length >= 4);

    const scored = merged.assets
      .map((asset) => {
        const match = evaluateAssetMatch(asset, query, contextTokens);
        return { asset, strict: match.accepted, score: match.score + scoreAssetForQuery(asset, query) };
      })
      .sort((a, b) => b.score - a.score);

    const strict = scored.filter((entry) => entry.strict);
    // Critério relaxado: o termo aparece no título/descrição (coerência alta), mas
    // a régua estrita não achou contexto. Melhor foto real do que IA.
    const relaxed = scored.filter((entry) => !entry.strict && entry.score >= 2.5);
    const accepted = (strict.length ? strict : relaxed).slice(0, 8).map((entry) => entry.asset);

    if (accepted.length) {
      res.json({
        source: 'library',
        assets: accepted,
        relaxed: strict.length === 0,
        errors: merged.errors,
        message: `${accepted.length} foto(s) real(is) encontrada(s) no acervo.`,
      });
      return;
    }

    if (!allowGeneration) {
      res.json({
        source: 'none',
        assets: [],
        errors: merged.errors,
        message: 'Nenhuma foto real encontrada. Você pode gerar uma ilustração por IA.',
      });
      return;
    }

    const generated = await generateIllustration({
      prompt:
        String(body['prompt'] ?? '').trim() ||
        buildIllustrationPrompt({
          narration: String(body['narration'] ?? query),
          title: typeof body['title'] === 'string' ? body['title'] : undefined,
          editorial: typeof body['editorial'] === 'string' ? body['editorial'] : undefined,
          personality:
            body['personality'] === 'documentario' ||
            body['personality'] === 'misterioso' ||
            body['personality'] === 'impactante' ||
            body['personality'] === 'explicativo' ||
            body['personality'] === 'jornalistico'
              ? (body['personality'] as 'documentario' | 'misterioso' | 'impactante' | 'explicativo' | 'jornalistico')
              : undefined,
        }),
    });

    res.json({
      source: 'ai',
      asset: illustrationToAsset(generated, String(body['title'] ?? query)),
      errors: merged.errors,
      message: 'Nenhuma foto real encontrada: geramos uma ilustração por IA (marcada como ilustrativa).',
    });
  } catch (err) {
    res.status(502).json({
      error: err instanceof Error ? err.message : 'Falha ao buscar/gerar mídia para a cena.',
    });
  }
});

app.get('/api/media/search', async (req, res) => {
  const q = typeof req.query['q'] === 'string' ? req.query['q'].trim() : '';
  const rawProvider = String(req.query['provider'] ?? 'auto');
  const kind = req.query['kind'] === 'video' ? 'video' : 'image';

  if (!q) {
    res.status(400).json({ error: 'Informe termos de busca para pesquisar mídia.' });
    return;
  }

  // "auto" consulta todos os acervos disponíveis e ordena pelo critério de qualidade.
  if (rawProvider === 'auto') {
    const merged = await searchAllMedia(q, kind);
    res.json({
      assets: [...merged.assets].sort((a, b) => scoreAssetForQuery(b, q) - scoreAssetForQuery(a, q)),
      provider: 'auto',
      errors: merged.errors,
      configured: true,
    });
    return;
  }

  const result =
    rawProvider === 'openverse'
      ? await searchOpenverseMedia(q, kind)
      : rawProvider === 'nasa'
        ? await searchNasaMedia(q)
        : rawProvider === 'pexels'
          ? await searchPexelsMedia(q, kind)
          : rawProvider === 'internet_archive'
            ? await searchInternetArchiveMedia(q, kind)
            : await searchWikimediaMedia(q, kind);

  res.json({
    ...result,
    provider: rawProvider,
    assets: [...result.assets].sort((a, b) => scoreAssetForQuery(b, q) - scoreAssetForQuery(a, q)),
    configured: !result.error,
  });
});

app.get('/api/media/providers', (_req, res) => {
  res.json({ providers: mediaProviders() });
});

// Busca automática de nomes citados e preenchimento múltiplo de mídia por cena
app.post('/api/media/auto-fill', async (req, res) => {
  const pautaTitle = typeof req.body?.pautaTitle === 'string' ? req.body.pautaTitle.trim() : '';
  const editorial = typeof req.body?.editorial === 'string' ? req.body.editorial.trim() : 'Brasil';
  const kindPreference =
    req.body?.kindPreference === 'image' || req.body?.kindPreference === 'video'
      ? req.body.kindPreference
      : 'both';
  const maxPerScene = Math.max(1, Math.min(4, Number(req.body?.maxPerScene) || 2));
  const rawScenes = Array.isArray(req.body?.scenes) ? req.body.scenes : [];
  // Imagens da matéria vêm do cliente (extraídas no dossiê) e entram primeiro.
  const articleAssets = Array.isArray(req.body?.articleAssets)
    ? (req.body.articleAssets as MediaAsset[]).filter(
        (asset) => asset && typeof asset.mediaUrl === 'string' && asset.mediaUrl.startsWith('http'),
      )
    : [];

  const scenes = rawScenes
    .filter((s: unknown): s is Record<string, unknown> => Boolean(s && typeof s === 'object'))
    .slice(0, 15)
    .map((s: Record<string, unknown>) => ({
      id: typeof s['id'] === 'string' ? s['id'] : '',
      narration: typeof s['narration'] === 'string' ? s['narration'] : '',
      visualQueryPt: typeof s['visualQueryPt'] === 'string' ? s['visualQueryPt'] : '',
      visualQueryEn: typeof s['visualQueryEn'] === 'string' ? s['visualQueryEn'] : '',
      ignoredEntities: Array.isArray(s['ignoredEntities'])
        ? s['ignoredEntities'].filter((x): x is string => typeof x === 'string')
        : [],
    }))
    .filter((s: { id: string }) => Boolean(s.id));

  if (!scenes.length) {
    res.status(400).json({ error: 'Informe ao menos uma cena do roteiro para buscar mídia.' });
    return;
  }

  try {
    const data = await autoFillScenesMedia({
      pautaTitle,
      editorial,
      kindPreference,
      maxPerScene,
      articleAssets,
      scenes,
    });
    res.json(data);
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : 'Erro ao executar busca automática de mídia por nomes citados.',
    });
  }
});

// ---------------------------------------------------------------------------
// Pacote por pauta (spec §4.12 e §10): cada pauta vira um diretório auditável
// ---------------------------------------------------------------------------

app.get('/api/projects', async (_req, res) => {
  try {
    res.json({ projects: await listProjects() });
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : 'Erro ao listar projetos.',
    });
  }
});

app.get('/api/projects/:id', async (req, res) => {
  const id = sanitizeProjectId(req.params['id'] ?? '');
  if (!id) {
    res.status(400).json({ error: 'Identificador de pauta inválido.' });
    return;
  }
  const project = await readProject(id);
  if (!project) {
    res.status(404).json({ error: 'Pauta não encontrada no disco.' });
    return;
  }
  res.json(project);
});

app.put('/api/projects/:id', async (req, res) => {
  const id = sanitizeProjectId(req.params['id'] ?? '');
  if (!id) {
    res.status(400).json({ error: 'Identificador de pauta inválido.' });
    return;
  }
  const body = req.body as PautaRecord | undefined;
  if (!body || typeof body !== 'object' || typeof body.title !== 'string') {
    res.status(400).json({ error: 'Corpo do projeto inválido.' });
    return;
  }
  try {
    // Guarda de id legado: uma aba aberta com a lista antiga tentaria recriar
    // `pauta-<timestamp>-<rand>`. Se já existe a mesma matéria com id legível,
    // gravamos nela em vez de duplicar a pasta.
    let destino = id;
    if (isLegacyProjectId(id)) {
      const lista = await listProjects();
      const titulo = body.title.trim().toLowerCase();
      const jaRenomeada = lista.find(
        (p) => !isLegacyProjectId(p.id) && p.title.trim().toLowerCase() === titulo,
      );
      if (jaRenomeada) destino = jaRenomeada.id;
    }
    await writeProject(destino, { ...body, id: destino });
    res.json({ ok: true, dir: projectDir(destino), id: destino });
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : 'Erro ao salvar o projeto.',
    });
  }
});

// IA: modelo de texto escolhido dentro do app (sem editar .env).
app.get('/api/ai/config', (_req, res) => {
  const config = readAiConfig();
  res.json({
    textModel: activeGeminiModel(),
    origem: origemDoModelo(),
    escolhidoNoApp: modeloConfigurado() || null,
    lastGoodModel: modeloBomConhecido() || null,
    models: MODELOS_IA_CONHECIDOS,
    geminiConfigured: Boolean(process.env['GEMINI_API_KEY']?.trim()),
    updatedAt: config.updatedAt ?? null,
  });
});

app.put('/api/ai/config', (req, res) => {
  const texto = typeof req.body?.textModel === 'string' ? req.body.textModel.trim() : '';
  if (!texto || !modeloValido(texto)) {
    res.status(400).json({ error: 'Nome de modelo inválido.' });
    return;
  }
  writeAiConfig({ textModel: texto });
  res.json({ ok: true, textModel: activeGeminiModel(), origem: origemDoModelo() });
});

app.post('/api/ai/test', async (req, res) => {
  const pedido = typeof req.body?.textModel === 'string' ? req.body.textModel.trim() : '';
  const modelo = pedido && modeloValido(pedido) ? pedido : activeGeminiModel();
  const resultado = await testarModeloGemini(modelo);
  res.json(resultado);
});

// Dossiê em Markdown com links + instruções para gerar o roteiro fora do app.
app.get('/api/projects/:id/dossier.md', async (req, res) => {
  const id = sanitizeProjectId(req.params['id'] ?? '');
  if (!id) {
    res.status(400).json({ error: 'Identificador de pauta invalido.' });
    return;
  }
  const project = await readProject(id);
  if (!project) {
    res.status(404).json({ error: 'Pauta nao encontrada.' });
    return;
  }
  const markdown = buildDossierMarkdown(project);
  res.setHeader('Content-Type', 'text/markdown; charset=utf-8');
  res.setHeader('Content-Disposition', `inline; filename="dossie-${id}.md"`);
  res.send(markdown);
});

// Só o bloco de instruções (para o botão "copiar prompt").
app.get('/api/projects/:id/dossier-instructions', (req, res) => {
  const id = sanitizeProjectId(req.params['id'] ?? '');
  if (!id) {
    res.status(400).json({ error: 'Identificador de pauta invalido.' });
    return;
  }
  res.json({ instructions: dossierInstructions() });
});

// Renomeia a pasta da pauta para o titulo da materia (facil localizacao).
app.post('/api/projects/:id/rename', async (req, res) => {
  const id = sanitizeProjectId(req.params['id'] ?? '');
  if (!id) {
    res.status(400).json({ error: 'Identificador de pauta invalido.' });
    return;
  }
  const novoId = await renameProjectToTitle(id, typeof req.body?.title === 'string' ? req.body.title : undefined);
  if (!novoId) {
    res.status(409).json({ error: 'Nao foi possivel renomear a pauta (titulo vazio ou pasta existente).' });
    return;
  }
  res.json({ ok: true, id: novoId });
});

app.delete('/api/projects/:id', async (req, res) => {
  const id = sanitizeProjectId(req.params['id'] ?? '');
  if (!id) {
    res.status(400).json({ error: 'Identificador de pauta inválido.' });
    return;
  }
  const removed = await deleteProject(id);
  res.json({ ok: removed });
});

// Vídeo com suporte a Range (o player consegue buscar/arrastar).
app.get('/api/projects/:id/video', (req, res) => {
  const id = sanitizeProjectId(req.params['id'] ?? '');
  const path = id ? filePath(id, 'video.mp4') : null;
  if (!id || !path) {
    res.status(400).json({ error: 'Identificador de pauta inválido.' });
    return;
  }
  res.sendFile(path, (err) => {
    if (err && !res.headersSent) res.status(404).json({ error: 'Vídeo ainda não renderizado.' });
  });
});

// Metadados do vídeo que já existe (para avisar antes de trocar de formato).
app.get('/api/projects/:id/video-info', async (req, res) => {
  const id = sanitizeProjectId(req.params['id'] ?? '');
  if (!id) {
    res.status(400).json({ error: 'Identificador de pauta inválido.' });
    return;
  }
  res.json(await videoInfo(id));
});

// Apaga o vídeo renderizado (vai para .trash) sem tocar no resto da pauta.
app.delete('/api/projects/:id/video', async (req, res) => {
  const id = sanitizeProjectId(req.params['id'] ?? '');
  if (!id) {
    res.status(400).json({ error: 'Identificador de pauta inválido.' });
    return;
  }
  const removed = await deleteRenderedVideo(id);
  res.json({ ok: removed, removed });
});

app.get('/api/projects/:id/thumbnail', (req, res) => {
  const id = sanitizeProjectId(req.params['id'] ?? '');
  const path = id ? filePath(id, 'thumbnail.jpg') : null;
  if (!id || !path) {
    res.status(400).json({ error: 'Identificador de pauta inválido.' });
    return;
  }
  res.sendFile(path, (err) => {
    if (err && !res.headersSent) res.status(404).json({ error: 'Capa não encontrada.' });
  });
});

// ---------------------------------------------------------------------------
// Midia local da pauta (arquivo que o usuario ja tem no PC)
// ---------------------------------------------------------------------------

// Upload binario: o cliente manda o arquivo cru e o nome no header x-file-name.
app.post(
  '/api/projects/:id/media',
  express.raw({ type: () => true, limit: LOCAL_MEDIA_MAX_BYTES }),
  async (req, res) => {
    const id = sanitizeProjectId(req.params['id'] ?? '');
    if (!id) {
      res.status(400).json({ error: 'Identificador de pauta invalido.' });
      return;
    }

    const rawName =
      req.query['name']?.toString() ||
      (req.headers['x-file-name'] ? decodeURIComponent(String(req.headers['x-file-name'])) : '');
    const originalName = rawName.trim();
    if (!originalName) {
      res.status(400).json({ error: 'Informe o nome do arquivo (header x-file-name ou ?name=).' });
      return;
    }

    const buffer = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
    try {
      const saved = await saveLocalMedia({
        pautaId: id,
        originalName,
        buffer,
        rightsConfirmed: req.query['rights'] !== '0',
      });
      res.status(201).json({ ok: true, asset: saved.asset });
    } catch (err) {
      const status = (err as { statusCode?: number }).statusCode ?? 500;
      res.status(status).json({
        error: err instanceof Error ? err.message : 'Falha ao salvar o arquivo.',
      });
    }
  },
);

app.get('/api/projects/:id/media', (req, res) => {
  const id = sanitizeProjectId(req.params['id'] ?? '');
  if (!id) {
    res.status(400).json({ error: 'Identificador de pauta invalido.' });
    return;
  }
  res.json({ items: listLocalMedia(id) });
});

app.get('/api/projects/:id/media/:name', (req, res) => {
  const id = sanitizeProjectId(req.params['id'] ?? '');
  const name = req.params['name'] ?? '';
  const path = id ? localMediaFilePath(id, name) : null;
  if (!id || !path) {
    res.status(400).json({ error: 'Arquivo nao permitido.' });
    return;
  }
  res.sendFile(path, (err) => {
    if (err && !res.headersSent) res.status(404).json({ error: 'Arquivo nao encontrado.' });
  });
});

app.delete('/api/projects/:id/media/:name', async (req, res) => {
  const id = sanitizeProjectId(req.params['id'] ?? '');
  const name = req.params['name'] ?? '';
  if (!id || !localMediaFilePath(id, name)) {
    res.status(400).json({ error: 'Arquivo nao permitido.' });
    return;
  }
  const removed = await deleteLocalMedia(id, name);
  res.json({ ok: removed, removed });
});

app.get('/api/projects/:id/file/:name', (req, res) => {
  const id = sanitizeProjectId(req.params['id'] ?? '');
  const name = req.params['name'] ?? '';
  const path = id ? filePath(id, name) : null;
  if (!id || !path) {
    res.status(400).json({ error: 'Arquivo não permitido.' });
    return;
  }
  res.sendFile(path, (err) => {
    if (err && !res.headersSent) res.status(404).json({ error: 'Arquivo não encontrado.' });
  });
});

// ---------------------------------------------------------------------------
// Render: montagem do pedido, gate de aprovação, execução e fila
// ---------------------------------------------------------------------------

interface RenderSpec {
  pautaId: string | null;
  mode: 'final' | 'preview';
  scenes: RenderSceneInput[];
  srtContent: string;
  audioBase64?: string;
  narration?: RenderNarrationOptions;
  dynamics?: 'alta' | 'normal';
  captions?: 'karaoke' | 'classica';
  headline?: string;
  closingText?: string;
  editorial?: string;
  /** Movimento da cena: 'none' (padrão) ou 'kenburns'. */
  motion?: 'none' | 'kenburns';
  videoMode?: 'fotos' | 'documento' | 'cards';
  sources?: RenderSourceInput[];
  artifacts: { manifestJson: string; scriptText: string; qcReport?: unknown };
}

function parseRenderRequest(body: Record<string, unknown> | undefined): {
  status?: number;
  error?: string;
  spec?: RenderSpec;
} {
  const rawScenes = Array.isArray(body?.['scenes']) ? (body?.['scenes'] as unknown[]) : [];
  const srtContent = typeof body?.['srtContent'] === 'string' ? body['srtContent'] : '';
  const audioBase64 = typeof body?.['audioBase64'] === 'string' ? body['audioBase64'] : undefined;

  const scenes: RenderSceneInput[] = rawScenes
    .filter((s: unknown): s is Record<string, unknown> => Boolean(s && typeof s === 'object'))
    .slice(0, 20)
    .map((s: Record<string, unknown>) => {
      const rawMode = s['avatarMode'];
      const avatarMode =
        rawMode === 'full' || rawMode === 'pip' || rawMode === 'hidden' ? rawMode : undefined;
      const rawExpression = s['avatarExpression'];
      const avatarExpression =
        rawExpression === 'neutral' ||
        rawExpression === 'alert' ||
        rawExpression === 'explaining' ||
        rawExpression === 'closing'
          ? rawExpression
          : undefined;

      return {
        durationSec: Math.max(2, Math.min(30, Number(s['durationSec']) || 6)),
        narration: typeof s['narration'] === 'string' ? s['narration'] : undefined,
        avatarMode,
        avatarExpression,
        mediaItems: Array.isArray(s['mediaItems'])
          ? s['mediaItems']
              .filter((m: unknown): m is Record<string, unknown> =>
                Boolean(m && typeof m === 'object'),
              )
              .map((m: Record<string, unknown>) => ({
                kind: m['kind'] === 'video' ? ('video' as const) : ('image' as const),
                mediaUrl: typeof m['mediaUrl'] === 'string' ? m['mediaUrl'] : '',
                thumbUrl: typeof m['thumbUrl'] === 'string' ? m['thumbUrl'] : '',
                // Arquivo local (upload do usuário / IA): sem isso a cena cai no cenário padrão.
                localPath: typeof m['localPath'] === 'string' ? m['localPath'] : undefined,
                width: Number(m['width']) || undefined,
                height: Number(m['height']) || undefined,
                hasText: m['hasText'] === true,
                continuous: m['continuous'] === true,
                continuousUntilSceneId:
                  typeof m['continuousUntilSceneId'] === 'string'
                    ? m['continuousUntilSceneId']
                    : undefined,
                trimStart: Number(m['trimStart']) || undefined,
                trimEnd: Number(m['trimEnd']) || undefined,
              }))
          : [],
      };
    });

  const narrationBody = body?.['narration'];
  const narration =
    narrationBody && typeof narrationBody === 'object'
      ? {
          enabled: (narrationBody as Record<string, unknown>)['enabled'] === true,
          // A voz do canal vale para todas as pautas; só uma pauta marcada com
          // useChannelVoice: false mantém a própria escolha.
          useChannelVoice: (narrationBody as Record<string, unknown>)['useChannelVoice'] !== false,
          engine: (() => {
            if ((narrationBody as Record<string, unknown>)['useChannelVoice'] !== false) return undefined;
            const rawEngine = (narrationBody as Record<string, unknown>)['engine'];
            return rawEngine === 'kokoro' || rawEngine === 'gemini' || rawEngine === 'edge'
              ? (rawEngine as 'kokoro' | 'gemini' | 'edge')
              : undefined;
          })(),
          voice:
            (narrationBody as Record<string, unknown>)['useChannelVoice'] !== false
              ? undefined
              : typeof (narrationBody as Record<string, unknown>)['voice'] === 'string'
                ? String((narrationBody as Record<string, unknown>)['voice'])
                : undefined,
          style:
            typeof (narrationBody as Record<string, unknown>)['style'] === 'string'
              ? String((narrationBody as Record<string, unknown>)['style'])
              : undefined,
          rate: Number((narrationBody as Record<string, unknown>)['rate']) || undefined,
          minSeconds: Number((narrationBody as Record<string, unknown>)['minSeconds']) || undefined,
          fallbackToEdge: (narrationBody as Record<string, unknown>)['fallbackToEdge'] !== false,
        }
      : undefined;

  if (!scenes.length || !srtContent.trim()) {
    return { status: 400, error: 'Roteiro e legendas são obrigatórios para renderizar o vídeo.' };
  }

  const rawPautaId = typeof body?.['pautaId'] === 'string' ? body['pautaId'] : '';
  const pautaId = rawPautaId ? sanitizeProjectId(rawPautaId) : null;
  const mode: 'final' | 'preview' = body?.['mode'] === 'preview' ? 'preview' : 'final';
  const motion: 'none' | 'kenburns' = body?.['motion'] === 'kenburns' ? 'kenburns' : 'none';

  if (rawPautaId && !pautaId) {
    return { status: 400, error: 'Identificador de pauta inválido.' };
  }

  const dynamics = body?.['dynamics'] === 'normal' ? 'normal' : 'alta';
  const captions = body?.['captions'] === 'classica' ? 'classica' : 'karaoke';
  const headline = typeof body?.['headline'] === 'string' ? String(body['headline']) : undefined;
  const closingText =
    typeof body?.['closingText'] === 'string' ? String(body['closingText']) : undefined;

  const rawVideoMode = body?.['videoMode'];
  const editorial = typeof body?.['editorial'] === 'string' ? String(body['editorial']).slice(0, 40) : undefined;
  const videoMode: 'fotos' | 'documento' | 'cards' =
    rawVideoMode === 'documento' ? 'documento' : rawVideoMode === 'cards' ? 'cards' : 'fotos';
  const rawSources = Array.isArray(body?.['sources']) ? (body['sources'] as unknown[]) : [];
  const sources: RenderSourceInput[] = rawSources
    .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
    .slice(0, 3)
    .map((item) => ({
      title: String(item['title'] ?? '').slice(0, 200),
      domain: String(item['domain'] ?? '').slice(0, 80),
      url: String(item['url'] ?? '').slice(0, 300),
      excerpt: String(item['excerpt'] ?? '').slice(0, 1200),
      publishedAt: typeof item['publishedAt'] === 'string' ? item['publishedAt'] : undefined,
    }))
    .filter((item) => item.title.trim().length > 0);

  const artifactsBody = body?.['artifacts'] as Record<string, unknown> | undefined;
  const artifacts = {
    manifestJson: typeof artifactsBody?.['manifestJson'] === 'string' ? String(artifactsBody['manifestJson']) : '{}',
    scriptText: typeof artifactsBody?.['scriptText'] === 'string' ? String(artifactsBody['scriptText']) : '',
    qcReport: artifactsBody?.['qcReport'] ?? undefined,
  };

  return {
    spec: {
      pautaId,
      mode,
      scenes,
      srtContent,
      audioBase64,
      narration,
      dynamics,
      captions,
      headline,
      closingText,
      editorial,
      motion,
      videoMode,
      sources,
      artifacts,
    },
  };
}

/**
 * Pacote final só sai com aprovação humana e QC limpo (spec §11, critérios 2 e
 * 8). Roda antes de enfileirar: recusar depois de 1 minuto de fila é pior.
 */
async function checkRenderGate(spec: RenderSpec): Promise<{ status?: number; error?: string }> {
  if (!spec.pautaId || spec.mode !== 'final') return {};

  const project = await readProject(spec.pautaId);
  if (!project) {
    return {
      status: 409,
      error:
        'Pauta ainda não salva no disco. Salve a pauta (ela é gravada automaticamente ao editar) e tente de novo.',
    };
  }
  if (project.qc?.hasBlockingErrors) {
    return {
      status: 409,
      error:
        'O QC tem itens bloqueantes (fontes, vínculo de afirmações ou licenças). Resolva antes de gerar o pacote final — ou use "Renderizar prévia".',
    };
  }
  if (project.stage !== 'APPROVED') {
    return {
      status: 409,
      error: `Aprovação humana obrigatória antes do pacote final (estágio atual: ${project.stage}). Use "Renderizar prévia" para revisar.`,
    };
  }
  return {};
}

async function executeRender(
  spec: RenderSpec,
  report?: (stage: string, pct: number, message?: string) => void,
): Promise<RenderJobResult> {
  const result = await renderVerticalShortMp4({
    scenes: spec.scenes,
    srtContent: spec.srtContent,
    audioBase64: spec.audioBase64,
    narration: spec.narration,
    dynamics: spec.dynamics,
    captions: spec.captions,
    headline: spec.headline,
    closingText: spec.closingText,
    editorial: spec.editorial,
    motion: spec.motion,
    videoMode: spec.videoMode,
    sources: spec.sources,
    onProgress: report,
  });

  if (!spec.pautaId) {
    // Sem pauta identificada não há pacote: o vídeo é descartado depois do envio.
    throw new Error('Render sem pauta identificada não gera pacote arquivado.');
  }

  report?.('arquivo', 96, 'Gravando o pacote da pauta…');
  const saved = await saveRenderArtifacts(spec.pautaId, {
    video: result.buffer,
    srtContent: spec.srtContent,
    vttContent: srtToVtt(spec.srtContent),
    scriptText: spec.artifacts.scriptText,
    manifestJson: spec.artifacts.manifestJson,
    qcReport: spec.artifacts.qcReport,
    durationSec: result.durationSec,
    narrationRate: result.narrationRate,
    tts: { engine: result.ttsEngine, voice: result.ttsVoice, model: result.ttsModel },
    dynamics: result.dynamics,
    cuts: result.cuts,
    avgShotSec: result.avgShotSec,
    firstCutSec: result.firstCutSec,
    videoMode: result.videoMode ?? spec.videoMode ?? 'fotos',
  });

  return {
    seconds: result.durationSec,
    narrationRate: result.narrationRate ?? 1,
    // ?v= força o player a baixar o vídeo novo (antes ele servia cache do antigo).
    videoUrl: `/api/projects/${spec.pautaId}/video?v=${Date.now()}`,
    thumbnailUrl: saved.thumbnailPath
      ? `/api/projects/${spec.pautaId}/thumbnail?v=${Date.now()}`
      : null,
    files: saved.files,
    dir: saved.dir,
    mode: spec.mode,
    ttsEngine: result.ttsEngine,
    ttsVoice: result.ttsVoice,
    ttsModel: result.ttsModel,
    ttsFallback: result.ttsFallback,
    videoMode: result.videoMode ?? spec.videoMode ?? 'fotos',
    cuts: result.cuts,
    avgShotSec: result.avgShotSec,
  };
}

// Fila de render: devolve o job na hora e a interface acompanha por SSE.
app.post('/api/render', async (req, res) => {
  const parsed = parseRenderRequest(req.body as Record<string, unknown> | undefined);
  if (!parsed.spec) {
    res.status(parsed.status ?? 400).json({ error: parsed.error });
    return;
  }
  if (!parsed.spec.pautaId) {
    res.status(400).json({ error: 'A fila exige o identificador da pauta.' });
    return;
  }

  const gate = await checkRenderGate(parsed.spec);
  if (gate.error) {
    res.status(gate.status ?? 409).json({ error: gate.error });
    return;
  }

  const spec = parsed.spec;
  const pautaId = spec.pautaId as string;

  // Rede de seguranca: cliente antigo manda so a URL de midia local. Nesse caso
  // o caminho no disco e deduzido de /api/projects/<id>/media/<arquivo>.
  for (const scene of spec.scenes) {
    for (const item of scene.mediaItems) {
      if (item.localPath) continue;
      const match = /^\/api\/projects\/([^/]+)\/media\/([^/?]+)/.exec(item.mediaUrl ?? '');
      if (match && match[1] === pautaId) {
        item.localPath = `${pautaId}/media/${decodeURIComponent(match[2])}`;
      }
    }
  }

  // Trocar de formato gera outro vídeo: sem confirmação explícita devolvemos o
  // que já existe (e nada é renderizado). Com confirmação, o antigo vai para a lixeira.
  const replaceExisting = (req.body as Record<string, unknown>)['replaceExisting'] === true;
  const existingVideo = await videoInfo(pautaId);
  if (existingVideo.exists) {
    if (!replaceExisting) {
      res.status(409).json({
        error: 'Já existe um vídeo renderizado nesta pauta.',
        requiresReplace: true,
        existing: existingVideo,
      });
      return;
    }
    await deleteRenderedVideo(pautaId);
  }

  const job = enqueueRender({
    label: spec.artifacts.scriptText.split('\n')[0]?.slice(0, 80) || 'render',
    pautaId: spec.pautaId,
    mode: spec.mode,
    run: (report) => executeRender(spec, report),
  });

  res.status(202).json({ job, statusUrl: `/api/jobs/${job.id}` });
});

app.get('/api/jobs', (_req, res) => {
  res.json({ jobs: listJobs() });
});

// SSE precisa vir ANTES de `/api/jobs/:id`, senão "events" casa como id.
app.get('/api/jobs/events', (req, res) => {
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders?.();

  subscribe(res);
  const heartbeat = setInterval(() => {
    try {
      res.write(': ping\n\n');
    } catch {
      clearInterval(heartbeat);
    }
  }, 15_000);

  req.on('close', () => {
    clearInterval(heartbeat);
    unsubscribe(res);
  });
});

app.get('/api/jobs/:id', (req, res) => {
  const job = getJob(req.params['id'] ?? '');
  if (!job) {
    res.status(404).json({ error: 'Job não encontrado.' });
    return;
  }
  res.json(job);
});

app.post('/api/jobs/:id/cancel', (req, res) => {
  const cancelled = cancelJob(req.params['id'] ?? '');
  res.json({ ok: cancelled });
});

// Renderização síncrona (compatibilidade e testes): mesma validação e gate.
app.post('/api/export/render-mp4', async (req, res) => {
  const parsed = parseRenderRequest(req.body as Record<string, unknown> | undefined);
  if (!parsed.spec) {
    res.status(parsed.status ?? 400).json({ error: parsed.error });
    return;
  }

  const gate = await checkRenderGate(parsed.spec);
  if (gate.error) {
    res.status(gate.status ?? 409).json({ error: gate.error });
    return;
  }

  try {
    if (!parsed.spec.pautaId) {
      const result = await renderVerticalShortMp4({
        scenes: parsed.spec.scenes,
        srtContent: parsed.spec.srtContent,
        audioBase64: parsed.spec.audioBase64,
        narration: parsed.spec.narration,
        dynamics: parsed.spec.dynamics,
        captions: parsed.spec.captions,
        headline: parsed.spec.headline,
        closingText: parsed.spec.closingText,
        editorial: parsed.spec.editorial,
        videoMode: parsed.spec.videoMode,
        sources: parsed.spec.sources,
      });
      res.setHeader('Content-Type', 'video/mp4');
      res.setHeader('Content-Disposition', 'attachment; filename="canal-dark-9x16.mp4"');
      res.setHeader('X-Video-Seconds', String(result.durationSec));
      res.setHeader('X-Narration-Rate', String(result.narrationRate ?? 1));
      res.setHeader('X-Narration-Seconds', String(result.narrationSeconds ?? 0));
      res.send(result.buffer);
      return;
    }

    const result = await executeRender(parsed.spec);
    res.json({ ok: true, pautaId: parsed.spec.pautaId, ...result });
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : 'Falha ao renderizar o vídeo MP4 no servidor.',
    });
  }
});

// ---------------------------------------------------------------------------
// Publicação: YouTube (completo), TikTok e Instagram (condicionados a auditoria)
// ---------------------------------------------------------------------------

function authPage(title: string, message: string, ok: boolean): string {
  return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>${title}</title>
<style>body{background:#0a0d12;color:#e6eaf0;font-family:system-ui,sans-serif;display:flex;align-items:center;justify-content:center;min-height:100vh;margin:0}
.card{max-width:560px;padding:32px;border:1px solid rgba(255,255,255,.12);border-radius:14px;background:#111620}
h1{font-size:18px;margin:0 0 8px;color:${ok ? '#6ee7b7' : '#fca5a5'}}p{line-height:1.6;color:#a8b3c4}</style></head>
<body><div class="card"><h1>${title}</h1><p>${message}</p></div></body></html>`;
}

app.get('/api/youtube/status', async (_req, res) => {
  try {
    res.json({
      youtube: { ...(await youtubeStatus()), redirectUri: youtubeRedirectUri() },
      tiktok: tiktokStatus(),
      instagram: instagramStatus(),
      quota: await checkYoutubeQuota(0),
    });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Erro ao ler status.' });
  }
});

/**
 * Salva Client ID/Secret no `.env` e aplica em memória: o usuário cola no
 * painel e conecta na hora, sem reiniciar servidor nem editar arquivo.
 */
app.post('/api/youtube/config', async (req, res) => {
  const body = (req.body ?? {}) as Record<string, unknown>;
  const clientId = typeof body['clientId'] === 'string' ? body['clientId'] : '';
  const clientSecret = typeof body['clientSecret'] === 'string' ? body['clientSecret'] : '';

  try {
    // Sem secret ainda: salva só o ID e pede o restante.
    if (clientId.trim() && !clientSecret.trim()) {
      await saveYoutubeClientId(clientId);
      res.json({
        ok: true,
        configured: false,
        needsSecret: true,
        clientId: clientId.trim(),
        redirectUri: youtubeRedirectUri(),
        status: await youtubeStatus(),
      });
      return;
    }

    await saveYoutubeCredentials({
      clientId,
      clientSecret,
      redirectUri: typeof body['redirectUri'] === 'string' ? body['redirectUri'] : undefined,
    });
    res.json({
      ok: true,
      configured: true,
      redirectUri: youtubeRedirectUri(),
      status: await youtubeStatus(),
    });
  } catch (err) {
    res.status(422).json({
      error: err instanceof Error ? err.message : 'Não foi possível salvar as credenciais.',
    });
  }
});

app.get('/api/youtube/auth/start', (_req, res) => {
  const url = buildConsentUrl(`canal-dark-${Date.now()}`);
  if (!url) {
    res.status(409).json({
      error:
        'Configure YOUTUBE_CLIENT_ID e YOUTUBE_CLIENT_SECRET no .env (Google Cloud > Credenciais) antes de conectar.',
    });
    return;
  }
  res.redirect(url);
});

app.get('/api/youtube/auth/callback', async (req, res) => {
  const code = typeof req.query['code'] === 'string' ? req.query['code'] : '';
  const denied = typeof req.query['error'] === 'string' ? req.query['error'] : '';

  if (denied) {
    res.status(400).send(authPage('Autorização recusada', `O Google retornou: ${denied}.`, false));
    return;
  }
  if (!code) {
    res.status(400).send(authPage('Código ausente', 'A URL de retorno não trouxe o código de autorização.', false));
    return;
  }

  try {
    const tokens = await exchangeCode(code);
    await writeStoredToken({
      refreshToken: tokens.refreshToken,
      scope: tokens.scope,
      obtainedAt: new Date().toISOString(),
    });
    const channel = await getChannelInfo(true);
    res.send(
      authPage(
        'YouTube conectado',
        `Canal: <strong>${channel?.title ?? '(verificando)'}</strong>. Pode fechar esta aba e voltar ao Canal Dark.`,
        true,
      ),
    );
  } catch (err) {
    res
      .status(500)
      .send(authPage('Falha ao conectar', err instanceof Error ? err.message : 'Erro desconhecido.', false));
  }
});

/**
 * Fixa o canal de publicação. Sem isso, o token da conta Google pode apontar
 * para o canal pessoal e o vídeo sai no lugar errado.
 */
app.post('/api/youtube/expected-channel', async (req, res) => {
  const body = (req.body ?? {}) as Record<string, unknown>;
  try {
    let channelId = typeof body['channelId'] === 'string' ? body['channelId'].trim() : '';

    if (!channelId) {
      const channel = await getChannelInfo(true);
      channelId = channel?.id ?? '';
    }

    if (!/^UC[A-Za-z0-9_-]{20,}$/.test(channelId)) {
      res.status(422).json({
        error: 'Canal inválido. Conecte o YouTube primeiro (o ID começa com UC) ou informe channelId.',
      });
      return;
    }

    await saveExpectedChannelId(channelId);
    res.json({ ok: true, status: await youtubeStatus() });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Erro ao fixar o canal.' });
  }
});

app.delete('/api/youtube/expected-channel', async (_req, res) => {
  await saveExpectedChannelId(null);
  res.json({ ok: true, status: await youtubeStatus() });
});

app.post('/api/youtube/disconnect', async (_req, res) => {
  await clearStoredToken();
  res.json({ ok: true });
});

/** Trocar de projeto/conta: apaga credenciais salvas e o token. */
app.delete('/api/youtube/config', async (_req, res) => {
  await clearStoredToken();
  await clearYoutubeCredentials();
  res.json({ ok: true, configured: false });
});

app.post('/api/publish/metadata', async (req, res) => {
  const pautaId = sanitizeProjectId(typeof req.body?.pautaId === 'string' ? req.body.pautaId : '');
  if (!pautaId) {
    res.status(400).json({ error: 'Identificador de pauta inválido.' });
    return;
  }
  const project = await readProject(pautaId);
  if (!project) {
    res.status(404).json({ error: 'Pauta não encontrada no disco.' });
    return;
  }

  try {
    const metadata = await buildPublishMetadata(project, {
      useGemini: req.body?.useGemini !== false,
    });
    res.json({
      metadata,
      problems: validateMetadata(metadata),
      hasThirdPartyMedia: hasThirdPartyMedia(project),
    });
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : 'Erro ao gerar metadados.',
    });
  }
});

app.post('/api/publish', async (req, res) => {
  const body = (req.body ?? {}) as Record<string, unknown>;
  const pautaId = sanitizeProjectId(typeof body['pautaId'] === 'string' ? body['pautaId'] : '');
  if (!pautaId) {
    res.status(400).json({ error: 'Identificador de pauta inválido.' });
    return;
  }

  const platforms = Array.isArray(body['platforms'])
    ? (body['platforms'] as unknown[])
        .filter((value): value is string => typeof value === 'string')
        .filter((value) => value === 'youtube' || value === 'tiktok' || value === 'instagram')
    : ['youtube'];

  const privacyRaw = body['privacyStatus'];
  const privacyStatus: PublishRequest['privacyStatus'] =
    privacyRaw === 'public' || privacyRaw === 'private' || privacyRaw === 'unlisted'
      ? privacyRaw
      : undefined;

  const rawMetadata = body['metadata'];
  const metadata: PublishRequest['metadata'] =
    rawMetadata && typeof rawMetadata === 'object' && typeof (rawMetadata as { title?: unknown }).title === 'string'
      ? (rawMetadata as PublishRequest['metadata'])
      : undefined;

  const request: PublishRequest = {
    pautaId,
    platforms: platforms as Array<'youtube' | 'tiktok' | 'instagram'>,
    metadata,
    privacyStatus,
    publishAt: typeof body['publishAt'] === 'string' ? body['publishAt'] : undefined,
    confirmRights: body['confirmRights'] === true,
    force: body['force'] === true,
  };

  try {
    await assertPublishable(request);
  } catch (err) {
    if (err instanceof PublishError) {
      res.status(err.status).json({ error: err.message });
      return;
    }
    throw err;
  }

  const job = enqueueJob({
    kind: 'publish',
    label: `Publicar ${pautaId}`,
    pautaId,
    mode: 'final',
    run: async (report): Promise<PublishJobResult> => {
      const result = await publishPauta(request, report);
      return {
        pautaId,
        youtubeUrl: result.youtube?.url,
            youtubeVideoId: result.youtube?.videoId,
        platforms: Array.from(
          new Set([
            ...(result.youtube ? ['youtube'] : []),
            ...(result.tiktok ? ['tiktok'] : []),
            ...(result.instagram ? ['instagram'] : []),
          ]),
        ),
        skipped: result.skipped,
        warnings: result.warnings,
        quotaUsed: result.quotaUsed,
      };
    },
  });

  res.status(202).json({ job });
});

app.get('/api/projects/:id/publish', async (req, res) => {
  const id = sanitizeProjectId(req.params['id'] ?? '');
  if (!id) {
    res.status(400).json({ error: 'Identificador de pauta inválido.' });
    return;
  }
  res.json({ publish: await readPublishRecord(id) });
});

app.get('/api/youtube/analytics', async (req, res) => {
  const pautaId = sanitizeProjectId(typeof req.query['pautaId'] === 'string' ? req.query['pautaId'] : '');
  if (!pautaId) {
    res.status(400).json({ error: 'Informe pautaId.' });
    return;
  }
  const project = await readProject(pautaId);
  const videoId = project?.youtube?.videoId;
  if (!project || !videoId) {
    res.status(409).json({ error: 'Esta pauta ainda não tem vídeo publicado no YouTube.' });
    return;
  }

  const analytics = await fetchVideoAnalytics({
    videoId,
    days: Number(req.query['days']) || 90,
  });

  if (!analytics) {
    res.status(409).json({
      error:
        'Sem dados de analytics. Reconecte a conta concedendo o escopo yt-analytics.readonly (ou aguarde as primeiras 24h de métricas).',
    });
    return;
  }

  // Preenche o campo que a spec previa (critério 14) e nunca era escrito.
  await writeProject(pautaId, {
    ...project,
    analyticsNotes: {
      engagedViews: analytics.views,
      avgViewDurationSec: analytics.averageViewDurationSec,
      avgPercentViewed: analytics.averageViewPercentage,
      stayedToWatchPct: analytics.averageViewPercentage,
      subscribersGained: analytics.subscribersGained,
    },
    updatedAt: new Date().toISOString(),
  });

  res.json({ analytics });
});

app.get('/api/youtube/comments', async (req, res) => {
  const pautaId = sanitizeProjectId(typeof req.query['pautaId'] === 'string' ? req.query['pautaId'] : '');
  const project = pautaId ? await readProject(pautaId) : null;
  const videoId = project?.youtube?.videoId;
  if (!videoId) {
    res.status(409).json({ error: 'Esta pauta ainda não tem vídeo publicado.' });
    return;
  }
  try {
    res.json(await listComments(videoId, Number(req.query['max']) || 25));
  } catch (err) {
    res.status(409).json({ error: err instanceof Error ? err.message : 'Erro ao ler comentários.' });
  }
});

app.post('/api/youtube/comments/reply', async (req, res) => {
  const parentId = typeof req.body?.parentId === 'string' ? req.body.parentId.trim() : '';
  const text = typeof req.body?.text === 'string' ? req.body.text.trim() : '';
  if (!parentId || text.length < 1) {
    res.status(400).json({ error: 'Informe parentId e text.' });
    return;
  }
  try {
    res.json(await replyToComment(parentId, text.slice(0, 2000)));
  } catch (err) {
    res.status(409).json({ error: err instanceof Error ? err.message : 'Falha ao responder.' });
  }
});

app.post('/api/youtube/comments/moderate', async (req, res) => {
  const commentId = typeof req.body?.commentId === 'string' ? req.body.commentId.trim() : '';
  const status = req.body?.status;
  const allowed = ['published', 'heldForReview', 'rejected'];
  if (!commentId || !allowed.includes(String(status))) {
    res.status(400).json({ error: 'Informe commentId e status (published|heldForReview|rejected).' });
    return;
  }
  try {
    await setCommentModeration(
      commentId,
      status as 'published' | 'heldForReview' | 'rejected',
    );
    res.json({ ok: true });
  } catch (err) {
    res.status(409).json({ error: err instanceof Error ? err.message : 'Falha ao moderar.' });
  }
});

app.post('/api/youtube/thumbnail', async (req, res) => {
  const pautaId = sanitizeProjectId(typeof req.body?.pautaId === 'string' ? req.body.pautaId : '');
  const project = pautaId ? await readProject(pautaId) : null;
  const videoId = project?.youtube?.videoId;
  if (!pautaId || !videoId) {
    res.status(409).json({ error: 'Publique o vídeo antes de trocar a capa.' });
    return;
  }
  const thumbnailPath = join(projectDir(pautaId), 'thumbnail.jpg');
  try {
    await setYoutubeThumbnail(videoId, thumbnailPath);
    res.json({ ok: true, note: 'Capa trocada. Para comparar de verdade, use Test & Compare no YouTube Studio (não existe API).' });
  } catch (err) {
    res.status(409).json({ error: err instanceof Error ? err.message : 'Falha ao trocar a capa.' });
  }
});

app.get('/api/schedule', async (_req, res) => {
  res.json({ schedule: await listSchedule(), autopilot: await readAutopilot() });
});

app.post('/api/schedule', async (req, res) => {
  const pautaId = sanitizeProjectId(typeof req.body?.pautaId === 'string' ? req.body.pautaId : '');
  const whenIso = typeof req.body?.whenIso === 'string' ? req.body.whenIso : '';
  if (!pautaId || !whenIso) {
    res.status(400).json({ error: 'Informe pautaId e whenIso.' });
    return;
  }
  if (!Number.isFinite(new Date(whenIso).getTime())) {
    res.status(400).json({ error: 'Data/hora inválida.' });
    return;
  }

  const project = await readProject(pautaId);
  if (!project) {
    res.status(404).json({ error: 'Pauta não encontrada.' });
    return;
  }

  const metadata = await buildPublishMetadata(project, { useGemini: false });
  const privacyRaw = req.body?.privacyStatus;
  const entry = await addSchedule({
    pautaId,
    platforms: Array.isArray(req.body?.platforms) ? req.body.platforms : ['youtube'],
    whenIso,
    privacyStatus:
      privacyRaw === 'public' || privacyRaw === 'private' ? privacyRaw : 'unlisted',
    metadata,
  });

  res.status(201).json({ entry });
});

app.post('/api/schedule/:id/cancel', async (req, res) => {
  res.json({ ok: await cancelSchedule(req.params['id'] ?? '') });
});

app.get('/api/autopilot', async (_req, res) => {
  res.json({
    autopilot: await readAutopilot(),
    publishedToday: await autopilotPublishedToday(),
  });
});

app.put('/api/autopilot', async (req, res) => {
  const patch = (req.body ?? {}) as Record<string, unknown>;
  const autopilot = await writeAutopilot({
    enabled: patch['enabled'] === true,
    maxPerDay: Number(patch['maxPerDay']) || undefined,
    platforms: Array.isArray(patch['platforms'])
      ? (patch['platforms'] as unknown[]).filter(
          (value): value is 'youtube' | 'tiktok' | 'instagram' =>
            value === 'youtube' || value === 'tiktok' || value === 'instagram',
        )
      : undefined,
  });
  res.json({ autopilot });
});

// Agendador: dispara publicações vencidas e o autopilot (que só publica pauta já aprovada).
startScheduler({
  runEntry: async (entry) => {
    try {
      const job = enqueueJob({
        kind: 'publish',
        label: `Agendado ${entry.pautaId}`,
        pautaId: entry.pautaId,
        mode: 'final',
        run: async (report): Promise<PublishJobResult> => {
          const result = await publishPauta(
            {
              pautaId: entry.pautaId,
              platforms: entry.platforms,
              metadata: entry.metadata,
              privacyStatus: entry.privacyStatus,
            },
            report,
          );
          return {
            pautaId: entry.pautaId,
            youtubeUrl: result.youtube?.url,
            youtubeVideoId: result.youtube?.videoId,
            platforms: entry.platforms,
            skipped: result.skipped,
            warnings: result.warnings,
            quotaUsed: result.quotaUsed,
          };
        },
      });
      await finishSchedule(entry.id, 'done', `job ${job.id}`);
    } catch (err) {
      await finishSchedule(entry.id, 'failed', err instanceof Error ? err.message : String(err));
    }
  },

  runAutopilot: async () => {
    const config = await readAutopilot();
    if (!config.enabled) return;
    if ((await autopilotPublishedToday()) >= config.maxPerDay) return;

    const busy = listJobs().some((job) => job.status === 'running' || job.status === 'queued');
    if (busy) return;

    for (const summary of await listProjects()) {
      // Somente pauta aprovada e com vídeo renderizado.
      if (summary.stage !== 'APPROVED' || !summary.hasVideo) continue;

      const record = await readPublishRecord(summary.id);
      if (record?.youtube?.videoId) continue;

      const project = await readProject(summary.id);
      if (!project || project.qc?.hasBlockingErrors) continue;

      const request = {
        pautaId: summary.id,
        platforms: config.platforms,
        privacyStatus: 'unlisted' as const,
      };
      try {
        await assertPublishable(request);
      } catch {
        continue;
      }

      enqueueJob({
        kind: 'publish',
        label: `Autopilot ${summary.id}`,
        pautaId: summary.id,
        mode: 'final',
        run: async (report): Promise<PublishJobResult> => {
          const result = await publishPauta(request, report);
          return {
            pautaId: summary.id,
            youtubeUrl: result.youtube?.url,
            youtubeVideoId: result.youtube?.videoId,
            platforms: config.platforms,
            skipped: result.skipped,
            warnings: result.warnings,
            quotaUsed: result.quotaUsed,
          };
        },
      });
      await noteAutopilotPublish();
      break;
    }
  },
});

// ---------------------------------------------------------------------------
// Console (Streamlit): renderiza direto de uma pauta salva
// ---------------------------------------------------------------------------

/** SRT simples: uma cue por cena, na duração planejada. */
function buildSrtFromScenes(
  scenes: Array<{ durationSec?: number; narration?: string }>,
): string {
  const fmt = (value: number): string => {
    const h = String(Math.floor(value / 3600)).padStart(2, '0');
    const m = String(Math.floor((value % 3600) / 60)).padStart(2, '0');
    const s = String(Math.floor(value % 60)).padStart(2, '0');
    const ms = String(Math.round((value - Math.floor(value)) * 1000)).padStart(3, '0');
    return `${h}:${m}:${s},${ms}`;
  };

  let cursor = 0;
  const blocks: string[] = [];
  scenes.forEach((scene, index) => {
    const duration = Math.max(1, Number(scene.durationSec) || 6);
    const text = (scene.narration ?? '').trim();
    if (text) {
      blocks.push(`${index + 1}\n${fmt(cursor)} --> ${fmt(cursor + duration - 0.2)}\n${text}\n`);
    }
    cursor += duration;
  });
  return `${blocks.join('\n')}\n`;
}

app.post('/api/studio/render/:id', async (req, res) => {
  const pautaId = sanitizeProjectId(req.params['id'] ?? '');
  if (!pautaId) {
    res.status(400).json({ error: 'Identificador de pauta inválido.' });
    return;
  }

  const project = await readProject(pautaId);
  const scriptScenes = project?.script?.scenes ?? [];
  if (!project || scriptScenes.length === 0) {
    res.status(409).json({ error: 'Pauta sem roteiro salvo no disco.' });
    return;
  }

  // O console pode forçar motor/voz (ex.: usar a voz do canal recém-salva).
  const payload = (req.body ?? {}) as Record<string, unknown>;

  // Trocar de formato gera outro vídeo: o anterior precisa sair do caminho.
  // Sem confirmação explícita, devolvemos o que existe e não renderizamos nada.
  const replaceExisting = payload['replaceExisting'] === true;
  const existingVideo = await videoInfo(pautaId);
  if (existingVideo.exists) {
    if (!replaceExisting) {
      res.status(409).json({
        error: 'Já existe um vídeo renderizado nesta pauta.',
        requiresReplace: true,
        existing: existingVideo,
      });
      return;
    }
    await deleteRenderedVideo(pautaId);
  }

  const requestedEngine = payload['engine'];
  const requestedVoice = payload['voice'];
  const engineOverride =
    requestedEngine === 'kokoro' || requestedEngine === 'gemini' || requestedEngine === 'edge'
      ? (requestedEngine as 'kokoro' | 'gemini' | 'edge')
      : undefined;
  const voiceOverride =
    typeof requestedVoice === 'string' && requestedVoice.trim()
      ? requestedVoice.trim()
      : undefined;
  const requestedMode = payload['videoMode'];
  const videoModeOverride =
    requestedMode === 'cards' || requestedMode === 'documento' || requestedMode === 'fotos'
      ? (requestedMode as 'cards' | 'documento' | 'fotos')
      : undefined;
  const requestedMotion = payload['motion'];
  const motionOverride: 'none' | 'kenburns' | undefined =
    requestedMotion === 'kenburns' || requestedMotion === 'none'
      ? (requestedMotion as 'none' | 'kenburns')
      : undefined;

  // Aprovada -> pacote final; caso contrário, prévia (não passa pelo gate).
  const isApproved = project.stage === 'APPROVED';
  const scenes: RenderSceneInput[] = scriptScenes.slice(0, 20).map((scene) => ({
    id: scene.id,
    durationSec: scene.durationSec,
    narration: scene.narration,
    avatarMode: scene.avatarMode,
    avatarExpression: scene.avatarExpression,
    mediaItems: (scene.mediaAssets ?? (scene.mediaAsset ? [scene.mediaAsset] : []))
      .slice(0, 4)
      .map((media) => ({
        kind: media.kind === 'video' ? ('video' as const) : ('image' as const),
        mediaUrl: media.mediaUrl,
        thumbUrl: media.thumbUrl,
        // Arquivo local (upload do usuário / IA): o render lê do disco.
        localPath: media.localPath,
        width: media.width,
        height: media.height,
        hasText: media.hasText === true,
        continuous: media.continuous === true,
        continuousUntilSceneId: media.continuousUntilSceneId,
        trimStart: media.trimStart,
        trimEnd: media.trimEnd,
      })),
  }));

  const spec: RenderSpec = {
    pautaId,
    mode: isApproved ? 'final' : 'preview',
    scenes,
    srtContent: buildSrtFromScenes(scriptScenes),
    narration: {
      enabled: true,
      engine: engineOverride ?? project.narration?.engine,
      voice: voiceOverride ?? project.narration?.voiceName,
      style: project.narration?.style,
      rate: project.narration?.rate,
      minSeconds: 0,
      fallbackToEdge: true,
    },
    dynamics: project.narration?.dynamics ?? 'alta',
    captions: project.narration?.captions ?? 'karaoke',
    videoMode: videoModeOverride ?? project.narration?.videoMode ?? 'fotos',
    motion: motionOverride ?? project.narration?.motion ?? 'none',
    headline: project.script?.hook || project.script?.suggestedTitle,
    closingText: project.script?.closing,
    editorial: project.editorial,
    sources: (project.dossier?.sources ?? []).slice(0, 3).map((source) => ({
      title: source.title,
      domain: source.domain,
      url: source.url,
      excerpt: source.excerpt,
      publishedAt: source.publishedAt,
    })),
    artifacts: {
      manifestJson: JSON.stringify({ pautaId, title: project.title }),
      scriptText: project.script?.hook ?? '',
      qcReport: project.qc ?? null,
    },
  };

  const job = enqueueRender({
    label: `Console ${pautaId}`,
    pautaId,
    mode: spec.mode,
    run: () => executeRender(spec),
  });

  res.status(202).json({ job, mode: spec.mode });
});

app.use(
  express.static(browserDistFolder, {
    maxAge: '1y',
    index: false,
    redirect: false,
  }),
);

// Angular SSR catch-all must be LAST
app.use((req, res, next) => {
  angularApp
    .handle(req)
    .then((response) => (response ? writeResponseToNodeResponse(response, res) : next()))
    .catch(next);
});

if (isMainModule(import.meta.url)) {
  const port = Number(process.env['PORT'] || 3000);
// App desktop (Electron) escuta só localhost; fora dele o padrão continua 0.0.0.0.
const host = (process.env['HOST'] || '0.0.0.0').trim() || '0.0.0.0';
  app.listen(port, host, () => {
    console.log(`Canal Dark server listening on http://${host}:${port}`);
  });
}

export const reqHandler = createNodeRequestHandler(app);
