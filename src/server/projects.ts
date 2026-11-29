import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdir, readdir, readFile, rename, rm, stat, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { promisify } from 'node:util';
import type { PautaRecord } from '../app/models/studio.models';
import { buildProjectId } from '../app/models/project-id';
import { ffmpegBin, ffprobeBin } from './ffmpeg-bin';

const execFileAsync = promisify(execFile);

/**
 * Cada pauta vira um diretório com o pacote completo de entrega (spec §4.12):
 * vídeo, thumbnail, roteiro, legendas, manifesto de direitos e relatório de QC.
 *
 * Fica fora do banco de propósito: o pacote precisa sobreviver ao app, ser
 * copiável para o YouTube e auditável sem ferramenta nenhuma.
 */
export function projectsRoot(): string {
  return process.env['CANAL_DARK_PROJECTS_DIR']?.trim() || resolve(process.cwd(), 'projects');
}

/** Ids vêm do cliente: só aceitamos o formato gerado pelo app (sem path traversal). */
export function sanitizeProjectId(raw: string): string | null {
  const value = (raw ?? '').trim();
  if (!/^[A-Za-z0-9_-]{3,80}$/.test(value)) return null;
  return value;
}

export function projectDir(id: string): string {
  return join(projectsRoot(), id);
}

export interface ProjectSummary {
  id: string;
  title: string;
  stage: string;
  editorial: string;
  updatedAt: string;
  hasVideo: boolean;
  hasThumbnail: boolean;
  videoSeconds?: number;
}

export interface RenderArtifactsInput {
  video: Buffer;
  srtContent: string;
  vttContent: string;
  scriptText: string;
  manifestJson: string;
  qcReport?: unknown;
  durationSec: number;
  narrationRate?: number;
  /** Motor e voz usados na narração (Gemini TTS / Edge). */
  tts?: { engine?: string; voice?: string; model?: string };
  /** Ritmo visual do render (auditoria de retenção). */
  dynamics?: string;
  cuts?: number;
  avgShotSec?: number;
  firstCutSec?: number;
  videoMode?: string;
}

export interface RenderArtifactsResult {
  dir: string;
  videoPath: string;
  thumbnailPath: string | null;
  files: string[];
}

async function pathExists(path: string): Promise<boolean> {
  try {
    await stat(path);
    return true;
  } catch {
    return false;
  }
}

export async function readProject(id: string): Promise<PautaRecord | null> {
  try {
    const raw = await readFile(join(projectDir(id), 'project.json'), 'utf8');
    return JSON.parse(raw) as PautaRecord;
  } catch {
    return null;
  }
}

export async function writeProject(id: string, project: PautaRecord): Promise<void> {
  const dir = projectDir(id);
  await mkdir(dir, { recursive: true });
  await writeFile(join(dir, 'project.json'), JSON.stringify(project, null, 2), 'utf8');
}

/**
 * Excluir manda a pauta para `projects/.trash` em vez de apagar de vez.
 *
 * O botão de excluir é um clique só e o vídeo pode ter custado minutos de
 * render — sem lixeira, um clique errado (ou um clique acidental durante um
 * travamento da página) leva o pacote inteiro embora.
 */
export async function deleteProject(id: string): Promise<boolean> {
  const dir = projectDir(id);
  if (!existsSync(dir)) return false;

  const trash = join(projectsRoot(), '.trash');
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const target = join(trash, `${id}-${stamp}`);

  try {
    await mkdir(trash, { recursive: true });
    await rename(dir, target);
    return true;
  } catch {
    // Falhou mover (permissão/disco): apaga como antes, mas informa no log.
    console.warn('[projects] não foi possível mover para .trash; excluindo', id);
    await rm(dir, { recursive: true, force: true });
    return true;
  }
}

/**
 * Renomeia a pasta da pauta para o título da matéria.
 *
 * A pauta é localizada pelo nome da pasta (`projects/<id>`). Ids antigos eram
 * `pauta-<timestamp>-<rand>`; este renome deixa `<slug-do-titulo>-<sufixo>`.
 * Fluxo: renomeia a pasta e regrava o project.json com o id novo.
 */
export async function renameProjectToTitle(id: string, title?: string): Promise<string | null> {
  const project = await readProject(id);
  if (!project) return null;

  const titulo = (title ?? project.title ?? '').trim();
  let novoId = buildProjectId(titulo || project.title || 'pauta');
  let destino = projectDir(novoId);
  let tentativas = 0;
  while (existsSync(destino) && tentativas < 5) {
    novoId = `${novoId}-${Math.random().toString(36).slice(2, 4)}`;
    destino = projectDir(novoId);
    tentativas += 1;
  }
  if (existsSync(destino)) return null;

  try {
    await rename(projectDir(id), destino);
  } catch {
    return null;
  }

  await writeProject(novoId, { ...project, id: novoId });
  return novoId;
}

export interface RenderedVideoInfo {
  exists: boolean;
  sizeBytes: number;
  renderedAt: string | null;
  videoMode: string | null;
  durationSec: number | null;
}

/** O que já existe de vídeo renderizado nesta pauta (para avisar antes de trocar). */
export async function videoInfo(id: string): Promise<RenderedVideoInfo> {
  const dir = projectDir(id);
  const video = join(dir, 'video.mp4');
  if (!existsSync(video)) {
    return { exists: false, sizeBytes: 0, renderedAt: null, videoMode: null, durationSec: null };
  }

  let sizeBytes = 0;
  try {
    sizeBytes = (await stat(video)).size;
  } catch {
    sizeBytes = 0;
  }

  let renderedAt: string | null = null;
  let videoMode: string | null = null;
  let durationSec: number | null = null;
  try {
    const raw = await readFile(join(dir, 'render.json'), 'utf8');
    const meta = JSON.parse(raw) as { renderedAt?: string; videoMode?: string; durationSec?: number };
    renderedAt = meta.renderedAt ?? null;
    videoMode = meta.videoMode ?? null;
    durationSec = Number.isFinite(meta.durationSec) ? (meta.durationSec ?? null) : null;
  } catch {
    // Sem render.json: ainda assim há vídeo; a UI mostra o que sabe.
  }

  return { exists: true, sizeBytes, renderedAt, videoMode, durationSec };
}

/**
 * Remove o vídeo renderizado (e a miniatura) movendo para `.trash`.
 *
 * Trocar de formato gera outro vídeo; manter o antigo no lugar faz o player
 * servir cache velho e segura buffer na memória. Vai para a lixeira porque um
 * render custou minutos.
 */
export async function deleteRenderedVideo(id: string): Promise<boolean> {
  const dir = projectDir(id);
  const video = join(dir, 'video.mp4');
  if (!existsSync(video)) return false;

  const trash = join(projectsRoot(), '.trash');
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const target = join(trash, `${id}-video-${stamp}`);

  try {
    await mkdir(target, { recursive: true });
    await rename(video, join(target, 'video.mp4'));
    for (const extra of ['thumbnail.jpg', 'render.json']) {
      const from = join(dir, extra);
      if (existsSync(from)) {
        await rename(from, join(target, extra)).catch(() => undefined);
      }
    }
  } catch {
    console.warn('[projects] não foi possível mover o vídeo para .trash; excluindo', id);
    await rm(video, { force: true });
    await rm(join(dir, 'thumbnail.jpg'), { force: true });
  }

  // A pauta deixa de apontar para um vídeo que não existe mais.
  try {
    const project = await readProject(id);
    if (project?.render) {
      const { render: _omit, ...rest } = project;
      await writeProject(id, rest as PautaRecord);
    }
  } catch {
    // Sem project.json legível: o arquivo já saiu, a UI atualiza no próximo GET.
  }

  return true;
}

export async function listProjects(): Promise<ProjectSummary[]> {
  const root = projectsRoot();
  if (!existsSync(root)) return [];

  const entries = await readdir(root, { withFileTypes: true });
  const summaries: ProjectSummary[] = [];

  for (const entry of entries) {
    if (!entry.isDirectory()) continue;
    const id = sanitizeProjectId(entry.name);
    if (!id) continue;

    const project = await readProject(id);
    if (!project) continue;

    const dir = projectDir(id);
    const hasVideo = await pathExists(join(dir, 'video.mp4'));
    const hasThumbnail = await pathExists(join(dir, 'thumbnail.jpg'));
    let videoSeconds: number | undefined;

    if (hasVideo) {
      try {
        const meta = JSON.parse(await readFile(join(dir, 'render.json'), 'utf8')) as {
          durationSec?: number;
        };
        videoSeconds = meta.durationSec;
      } catch {
        videoSeconds = undefined;
      }
    }

    summaries.push({
      id,
      title: project.title,
      stage: project.stage,
      editorial: project.editorial,
      updatedAt: project.updatedAt,
      hasVideo,
      hasThumbnail,
      videoSeconds,
    });
  }

  summaries.sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());
  return summaries;
}

/** Gera a capa a partir do próprio vídeo (frame em ~1 s). */
async function extractThumbnail(videoPath: string, thumbnailPath: string): Promise<boolean> {
  try {
    await execFileAsync(
      ffmpegBin(),
      [
        '-y',
        '-v',
        'error',
        '-ss',
        '1',
        '-i',
        videoPath,
        '-frames:v',
        '1',
        '-vf',
        'scale=540:960',
        '-q:v',
        '3',
        thumbnailPath,
      ],
      { timeout: 30_000 },
    );
    return existsSync(thumbnailPath);
  } catch {
    return false;
  }
}

/**
 * Grava o pacote completo da pauta. O vídeo entra por último (arquivo grande):
 * se algo falhar antes, não fica um MP4 sem legendas nem manifesto.
 */
export async function saveRenderArtifacts(
  id: string,
  input: RenderArtifactsInput,
): Promise<RenderArtifactsResult> {
  const dir = projectDir(id);
  await mkdir(dir, { recursive: true });

  await writeFile(join(dir, 'legendas.srt'), input.srtContent.normalize('NFC'), 'utf8');
  await writeFile(join(dir, 'legendas.vtt'), input.vttContent.normalize('NFC'), 'utf8');
  await writeFile(join(dir, 'roteiro.txt'), input.scriptText.normalize('NFC'), 'utf8');
  await writeFile(join(dir, 'manifesto-direitos.json'), input.manifestJson, 'utf8');
  await writeFile(
    join(dir, 'render.json'),
    JSON.stringify(
      {
        durationSec: input.durationSec,
        narrationRate: input.narrationRate ?? null,
        tts: input.tts ?? null,
        dynamics: input.dynamics ?? null,
        cuts: input.cuts ?? null,
        avgShotSec: input.avgShotSec ?? null,
        firstCutSec: input.firstCutSec ?? null,
        videoMode: input.videoMode ?? null,
        renderedAt: new Date().toISOString(),
      },
      null,
      2,
    ),
    'utf8',
  );
  if (input.qcReport) {
    await writeFile(
      join(dir, 'qc-report.json'),
      JSON.stringify(input.qcReport, null, 2),
      'utf8',
    );
  }

  const videoPath = join(dir, 'video.mp4');
  await writeFile(videoPath, input.video);

  const thumbnailPath = join(dir, 'thumbnail.jpg');
  const thumbnailOk = await extractThumbnail(videoPath, thumbnailPath);

  return {
    dir,
    videoPath,
    thumbnailPath: thumbnailOk ? thumbnailPath : null,
    files: [
      'video.mp4',
      ...(thumbnailOk ? ['thumbnail.jpg'] : []),
      'legendas.srt',
      'legendas.vtt',
      'roteiro.txt',
      'manifesto-direitos.json',
      'render.json',
      ...(input.qcReport ? ['qc-report.json'] : []),
    ],
  };
}

/** Arquivos que podem ser servidos (evita expor o diretório inteiro). */
export const SERVABLE_FILES = new Set([
  'video.mp4',
  'thumbnail.jpg',
  'legendas.srt',
  'legendas.vtt',
  'roteiro.txt',
  'manifesto-direitos.json',
  'render.json',
  'qc-report.json',
  'publish.json',
  'project.json',
]);

export function filePath(id: string, name: string): string | null {
  if (!SERVABLE_FILES.has(name)) return null;
  return join(projectDir(id), name);
}
