import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

/**
 * Modelo de IA escolhido **dentro do app** (sem editar o `.env`).
 *
 * Fica em `ai.json` na pasta de configuração (a mesma do `.env` no portátil,
 * `CanalDarkData`). `activeGeminiModel()` lê daqui primeiro, depois do ambiente.
 */
export interface AiConfig {
  textModel?: string;
  /** Último modelo que respondeu bem: entra na frente da cadeia de fallback. */
  lastGoodModel?: string;
  updatedAt?: string;
}

/** Modelos conhecidos, oferecidos no seletor (o campo livre aceita outros). */
export const MODELOS_IA_CONHECIDOS = [
  'gemini-flash-lite-latest',
  'gemini-3.5-flash-lite',
  'gemini-flash-latest',
  'gemini-2.5-flash',
];

const NOME_VALIDO = /^[a-zA-Z0-9][a-zA-Z0-9._:-]{1,80}$/;

export function modeloValido(nome: string): boolean {
  return NOME_VALIDO.test(nome.trim());
}

export function aiConfigPath(): string {
  const base = (process.env['CANAL_DARK_CONFIG_DIR'] ?? '').trim() || process.cwd();
  return join(base, 'ai.json');
}

let cache: { mtimeMs: number; data: AiConfig } | null = null;

export function readAiConfig(): AiConfig {
  const caminho = aiConfigPath();
  try {
    if (!existsSync(caminho)) {
      cache = null;
      return {};
    }
    const mtimeMs = statSync(caminho).mtimeMs;
    if (cache && cache.mtimeMs === mtimeMs) return cache.data;
    const data = JSON.parse(readFileSync(caminho, 'utf8')) as AiConfig;
    cache = { mtimeMs, data };
    return data;
  } catch {
    // Arquivo corrompido: ignora e volta para o ambiente.
    cache = null;
    return {};
  }
}

export function writeAiConfig(patch: Partial<AiConfig>): AiConfig {
  const atual = readAiConfig();
  const proximo: AiConfig = {
    ...atual,
    ...patch,
    updatedAt: new Date().toISOString(),
  };
  const caminho = aiConfigPath();
  try {
    mkdirSync(dirname(caminho), { recursive: true });
    writeFileSync(caminho, JSON.stringify(proximo, null, 2), 'utf8');
    cache = null;
  } catch {
    // Sem permissão de escrita: o app segue com o ambiente.
  }
  return proximo;
}

/** Modelo escolhido no app (vazio se nunca escolheu). */
export function modeloConfigurado(): string {
  const salvo = (readAiConfig().textModel ?? '').trim();
  return salvo && modeloValido(salvo) ? salvo : '';
}

/** Modelo que respondeu por último (usado como primeira opção na cadeia). */
export function modeloBomConhecido(): string {
  const salvo = (readAiConfig().lastGoodModel ?? '').trim();
  return salvo && modeloValido(salvo) ? salvo : '';
}

export function registrarModeloBom(model: string): void {
  const atual = modeloBomConhecido();
  if (!modeloValido(model) || atual === model) return;
  writeAiConfig({ lastGoodModel: model });
}

/** De onde veio o modelo em uso — útil para mostrar na tela. */
export function origemDoModelo(): 'app' | 'env' | 'padrao' {
  if (modeloConfigurado()) return 'app';
  if ((process.env['GEMINI_MODEL'] ?? '').trim()) return 'env';
  return 'padrao';
}
