/**
 * Identificador legível da pauta: o nome da notícia vira o nome da pasta.
 *
 * `projects/<slug-do-titulo>-<sufixo>/` localiza a pauta no Explorer sem abrir
 * o app. O sufixo curto evita colisão entre matérias de título parecido.
 */

const MAX_SLUG = 60;

export function slugifyTitle(title: string): string {
  const completo = (title ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');

  if (completo.length <= MAX_SLUG) return completo;

  // Corta no limite de palavra para não terminar com sílaba solta ("...-e-d").
  const cortado = completo.slice(0, MAX_SLUG);
  const ultimoHifen = cortado.lastIndexOf('-');
  return (ultimoHifen > 20 ? cortado.slice(0, ultimoHifen) : cortado).replace(/-+$/g, '');
}

/** Id novo: slug + sufixo (timestamp em base36) — ex.: `ozone-hole-lq3k9`. */
export function buildProjectId(title: string): string {
  const slug = slugifyTitle(title) || 'pauta';
  const sufixo = Date.now().toString(36).slice(-5);
  return `${slug}-${sufixo}`;
}

/** Ids antigos (`pauta-1795962499480-vfkq`) ainda precisam de migração. */
export function isLegacyProjectId(id: string): boolean {
  return /^pauta-\d{10,}-[a-z0-9]{3,6}$/i.test(id ?? '');
}
