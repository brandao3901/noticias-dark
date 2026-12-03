import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, statSync } from 'node:fs';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { basename, extname, join, resolve } from 'node:path';
import { promisify } from 'node:util';
import type { MediaAsset, PautaRecord } from '../app/models/studio.models';
import { ffmpegBin, ffprobeBin } from './ffmpeg-bin';
import { projectDir, projectsRoot, readProject, writeProject } from './projects';

const execFileAsync = promisify(execFile);

/**
 * Mídia local da pauta: fotos e vídeos que o usuário já tem no PC.
 *
 * Fica em `projects/<pautaId>/media/` para viajar junto com o pacote. O
 * `localPath` gravado no asset é **relativo à raiz de projetos**, então mover a
 * pasta (ou usar o portátil) não quebra o render.
 */

const IMAGE_EXT = new Set(['jpg', 'jpeg', 'png', 'webp', 'gif', 'avif']);
/**
 * Formatos que o render não abre com `-loop 1` (ou abre de forma instável).
 * São reconvertidos para JPG/PNG no upload — senão a cena cai no cenário padrão.
 */
const FORMATOS_PARA_NORMALIZAR = new Set(['avif', 'webp', 'gif', 'bmp', 'tif', 'tiff', 'heic', 'heif']);
const VIDEO_EXT = new Set(['mp4', 'webm', 'mov', 'm4v']);

export const LOCAL_MEDIA_MAX_BYTES = 300 * 1024 * 1024;

export function mediaDir(pautaId: string): string {
  return join(projectDir(pautaId), 'media');
}

function slugify(name: string): string {
  const base = basename(name, extname(name))
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);
  return base || 'midia';
}

export function kindForExtension(name: string): 'image' | 'video' | null {
  const ext = extname(name).replace('.', '').toLowerCase();
  if (IMAGE_EXT.has(ext)) return 'image';
  if (VIDEO_EXT.has(ext)) return 'video';
  return null;
}

/** Caminho absoluto do arquivo, garantindo que não sai da pasta da pauta. */
export function localMediaFilePath(pautaId: string, name: string): string | null {
  const safe = basename(name ?? '');
  if (!safe || safe !== name) return null;
  if (!/^[a-z0-9][a-z0-9._-]*$/i.test(safe)) return null;
  if (!kindForExtension(safe)) return null;
  const full = resolve(mediaDir(pautaId), safe);
  const root = resolve(mediaDir(pautaId));
  return full.startsWith(root) ? full : null;
}

/** Resolve o `localPath` do asset (relativo à raiz de projetos, ou absoluto legado). */
export function resolveLocalMediaPath(localPath: string | undefined | null): string | null {
  const raw = (localPath ?? '').trim();
  if (!raw) return null;
  if (/^[a-zA-Z]:[\\/]/.test(raw) || raw.startsWith('\\\\') || raw.startsWith('/')) {
    return existsSync(raw) ? raw : null;
  }
  const full = resolve(projectsRoot(), raw);
  return existsSync(full) ? full : null;
}

function relativeToRoot(absolute: string): string {
  return absolute.startsWith(projectsRoot())
    ? absolute.slice(projectsRoot().length).replace(/^[\\/]/, '')
    : absolute;
}

interface ProbeInfo {
  width: number;
  height: number;
  durationSec: number | null;
}

async function probeMedia(path: string): Promise<ProbeInfo> {
  try {
    const { stdout } = await execFileAsync(
      ffprobeBin(),
      [
        '-v',
        'error',
        '-select_streams',
        'v:0',
        '-show_entries',
        'stream=width,height:format=duration',
        '-of',
        'json',
        path,
      ],
      { timeout: 30_000, windowsHide: true },
    );
    const parsed = JSON.parse(stdout) as {
      streams?: Array<{ width?: number; height?: number }>;
      format?: { duration?: string };
    };
    const stream = parsed.streams?.[0];
    const duration = Number(parsed.format?.duration);
    return {
      width: Number(stream?.width) || 0,
      height: Number(stream?.height) || 0,
      durationSec: Number.isFinite(duration) && duration > 0 ? Math.round(duration) : null,
    };
  } catch {
    return { width: 0, height: 0, durationSec: null };
  }
}

/** Miniatura: imagem reduzida ou frame do vídeo em 1 s. */
async function makeThumbnail(pautaId: string, filePath: string, kind: 'image' | 'video', thumbName: string): Promise<void> {
  const out = join(mediaDir(pautaId), thumbName);
  const args =
    kind === 'image'
      ? ['-y', '-v', 'error', '-i', filePath, '-vf', 'scale=480:-2', '-frames:v', '1', out]
      : ['-y', '-v', 'error', '-ss', '1', '-i', filePath, '-vf', 'scale=480:-2', '-frames:v', '1', out];
  try {
    await execFileAsync(ffmpegBin(), args, { timeout: 60_000, windowsHide: true });
  } catch {
    // Sem miniatura o asset ainda funciona (a UI usa o próprio arquivo).
  }
}

/** Converte a imagem para JPG/PNG (mantém PNG quando há transparência). */
async function normalizarImagem(
  pautaId: string,
  filePath: string,
  nomeArquivo: string,
): Promise<{ filePath: string; nome: string }> {
  const ext = extname(filePath).replace('.', '').toLowerCase();
  if (!FORMATOS_PARA_NORMALIZAR.has(ext)) return { filePath, nome: nomeArquivo };

  let alfa = false;
  try {
    const { stdout } = await execFileAsync(
      ffprobeBin(),
      ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=pix_fmt', '-of', 'csv=p=0', filePath],
      { timeout: 15_000, windowsHide: true },
    );
    const pixFmt = stdout.trim().toLowerCase();
    alfa = pixFmt.includes('a') || ext === 'gif' || ext === 'png';
  } catch {
    alfa = false;
  }

  const novoNome = nomeArquivo.replace(/\.[a-z0-9]+$/i, alfa ? '.png' : '.jpg');
  const destino = join(mediaDir(pautaId), novoNome);

  try {
    await execFileAsync(
      ffmpegBin(),
      [
        '-y',
        '-v',
        'error',
        '-i',
        filePath,
        '-frames:v',
        '1',
        ...(alfa ? [] : ['-q:v', '2']),
        destino,
      ],
      { timeout: 60_000, windowsHide: true },
    );
    if (existsSync(destino) && existsSync(filePath) && destino !== filePath) {
      await rm(filePath, { force: true });
    }
    return { filePath: destino, nome: novoNome };
  } catch {
    return { filePath, nome: nomeArquivo };
  }
}

export interface SavedLocalMedia {
  asset: MediaAsset;
  filePath: string;
}

/** Grava o arquivo, gera miniatura e devolve o `MediaAsset` pronto para a cena. */
export async function saveLocalMedia(params: {
  pautaId: string;
  originalName: string;
  buffer: Buffer;
  rightsConfirmed?: boolean;
}): Promise<SavedLocalMedia> {
  const kind = kindForExtension(params.originalName);
  if (!kind) {
    throw Object.assign(new Error('Formato não aceito. Use JPG, PNG, WEBP, GIF, AVIF, MP4, WEBM, MOV ou M4V.'), {
      statusCode: 415,
    });
  }
  if (!params.buffer.length) {
    throw Object.assign(new Error('Arquivo vazio.'), { statusCode: 400 });
  }
  if (params.buffer.length > LOCAL_MEDIA_MAX_BYTES) {
    throw Object.assign(
      new Error(`Arquivo acima de ${Math.round(LOCAL_MEDIA_MAX_BYTES / 1024 / 1024)} MB.`),
      { statusCode: 413 },
    );
  }

  const dir = mediaDir(params.pautaId);
  await mkdir(dir, { recursive: true });

  const ext = extname(params.originalName).replace('.', '').toLowerCase();
  const hash = createHash('sha1').update(params.buffer).digest('hex').slice(0, 8);
  const nomeBase = `${slugify(params.originalName)}-${hash}`;
  const fileName = `${nomeBase}.${ext}`;
  const filePath = join(dir, fileName);
  await writeFile(filePath, params.buffer);

  // AVIF/WEBP/GIF não abrem no FFmpeg do render com `-loop 1`: normaliza agora.
  const normalizado =
    kind === 'image'
      ? await normalizarImagem(params.pautaId, filePath, fileName)
      : { filePath, nome: fileName };
  const arquivoFinal = normalizado.filePath;
  const nomeFinal = normalizado.nome;

  const thumbName = `thumb-${slugify(params.originalName)}-${hash}.jpg`;
  await makeThumbnail(params.pautaId, arquivoFinal, kind, thumbName);
  const hasThumb = existsSync(join(dir, thumbName));

  const probe = await probeMedia(arquivoFinal);
  const now = new Date().toISOString();
  const publicUrl = `/api/projects/${params.pautaId}/media/${nomeFinal}`;
  const baixaResolucao =
    kind === 'image' && probe.width > 0 && Math.min(probe.width, probe.height) < 800;

  const asset: MediaAsset = {
    id: `local-${hash}`,
    provider: 'local',
    kind,
    title: basename(params.originalName),
    pageUrl: '',
    mediaUrl: publicUrl,
    thumbUrl: hasThumb ? `/api/projects/${params.pautaId}/media/${thumbName}` : publicUrl,
    description: 'Arquivo enviado pelo usuário',
    author: 'Acervo do canal',
    licenseName: 'Arquivo próprio do canal',
    licenseUrl: '',
    attributionText: 'Acervo do canal (arquivo local)',
    capturedAt: now,
    isIllustrative: false,
    width: probe.width,
    height: probe.height,
    orientation:
      probe.width && probe.height
        ? probe.height > probe.width * 1.05
          ? 'vertical'
          : probe.width > probe.height * 1.05
            ? 'horizontal'
            : 'square'
        : 'vertical',
    durationSec: probe.durationSec ?? undefined,
    localPath: relativeToRoot(arquivoFinal),
    lowResolution: baixaResolucao || undefined,
    hasText: /(screenshot|print|printscreen|captura|tela|whatsapp)/i.test(params.originalName) || undefined,
  };

  if (params.rightsConfirmed !== false) {
    (asset as MediaAsset & { rightsConfirmedAt?: string }).rightsConfirmedAt = now;
  }

  return { asset, filePath };
}

export interface LocalMediaListItem {
  name: string;
  sizeBytes: number;
  url: string;
  thumbUrl: string;
  kind: 'image' | 'video';
}

export function listLocalMedia(pautaId: string): LocalMediaListItem[] {
  const dir = mediaDir(pautaId);
  if (!existsSync(dir)) return [];

  return readdirSync(dir)
    .filter((name) => !name.startsWith('thumb-') && kindForExtension(name))
    .map((name) => {
      const kind = kindForExtension(name) as 'image' | 'video';
      const thumb = `thumb-${name.replace(extname(name), '.jpg')}`;
      const hasThumb = existsSync(join(dir, thumb));
      return {
        name,
        sizeBytes: statSync(join(dir, name)).size,
        url: `/api/projects/${pautaId}/media/${name}`,
        thumbUrl: hasThumb ? `/api/projects/${pautaId}/media/${thumb}` : `/api/projects/${pautaId}/media/${name}`,
        kind,
      };
    })
    .sort((a, b) => a.name.localeCompare(b.name));
}

/** Remove o arquivo (e a miniatura) e limpa referências nas cenas. */
export async function deleteLocalMedia(pautaId: string, name: string): Promise<boolean> {
  const filePath = localMediaFilePath(pautaId, name);
  if (!filePath || !existsSync(filePath)) return false;

  const thumb = join(mediaDir(pautaId), `thumb-${name.replace(extname(name), '.jpg')}`);
  await rm(filePath, { force: true });
  await rm(thumb, { force: true });

  const project = await readProject(pautaId);
  if (project?.script) {
    const url = `/api/projects/${pautaId}/media/${name}`;
    let changed = false;
    const scenes = project.script.scenes.map((scene) => {
      const list = (scene.mediaAssets ?? (scene.mediaAsset ? [scene.mediaAsset] : [])).filter(
        (asset) => asset.mediaUrl !== url && !(asset.localPath ?? '').endsWith(`/${name}`),
      );
      const before = scene.mediaAssets?.length ?? (scene.mediaAsset ? 1 : 0);
      if (list.length === before) return scene;
      changed = true;
      return { ...scene, mediaAssets: list, mediaAsset: list[0] ?? null };
    });
    if (changed) {
      await writeProject(pautaId, {
        ...(project as PautaRecord),
        script: { ...project.script, scenes },
      });
    }
  }

  return true;
}

/** Lê o arquivo para serving/preview. */
export async function readLocalMedia(pautaId: string, name: string): Promise<Buffer | null> {
  const filePath = localMediaFilePath(pautaId, name);
  if (!filePath || !existsSync(filePath)) return null;
  return readFile(filePath);
}
