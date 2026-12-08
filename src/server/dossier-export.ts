import type { MediaAsset, PautaRecord, ScriptScene } from '../app/models/studio.models';

/**
 * Dossiê em Markdown para gerar o roteiro fora do app.
 *
 * Reúne tudo o que a IA interna usaria (fontes com links, trechos, contexto,
 * mídias e direitos) e fecha com **instruções prontas**: um prompt em pt-BR com
 * o formato do Short, as regras editoriais e o JSON de saída esperado. Serve
 * para o pior caso — Gemini fora do ar — sem perder a apuração.
 */

function fmtData(iso?: string): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}

function midiasDaPauta(pauta: PautaRecord): Array<{ cena: number; asset: MediaAsset }> {
  const lista: Array<{ cena: number; asset: MediaAsset }> = [];
  for (const cena of pauta.script?.scenes ?? []) {
    for (const asset of sceneAssets(cena)) lista.push({ cena: cena.order, asset });
  }
  return lista;
}

function sceneAssets(cena: ScriptScene): MediaAsset[] {
  if (Array.isArray(cena.mediaAssets) && cena.mediaAssets.length > 0) return cena.mediaAssets;
  return cena.mediaAsset ? [cena.mediaAsset] : [];
}

const PROMPT_EXTERNO = `Você é roteirista de um canal de notícias em vídeo curto (YouTube Shorts / TikTok / Reels).

TAREFA: escrever o roteiro de um vídeo de 9:16, em português do Brasil, usando EXCLUSIVAMENTE as fontes do dossiê acima.

FORMATO E RITMO
- Duração alvo: 40 a 60 segundos.
- De 5 a 7 cenas, cada uma com 6 a 8 segundos de narração.
- Gancho factual nos 2 primeiros segundos: um fato concreto (número, declaração, data), sem promessa vaga.
- Uma ideia por cena; frases curtas, de leitura fácil em voz alta.
- Fechamento com pergunta direta ao espectador (ex.: "Você concorda? Comente.").

REGRAS EDITORIAIS
- Não invente fatos, nomes, números nem citações: use apenas o que está nas fontes.
- Quando algo for incerto, diga que é incerto.
- Não emita opinião própria; atribua declarações a quem as fez.
- Não use sensacionalismo nem prometa o que o vídeo não entrega.
- Não cite marcas, URLs ou "link na bio" na narração.

SAÍDA
Responda APENAS com um JSON válido neste formato:
{
  "titulo": "título curto do vídeo",
  "gancho": "frase de abertura",
  "fechamento": "frase final com a pergunta",
  "cenas": [
    { "ordem": 1, "duracaoSeg": 7, "narracao": "texto falado", "fonte": "veículo ou URL da fonte usada" }
  ]
}`;

export function buildDossierMarkdown(pauta: PautaRecord): string {
  const linhas: string[] = [];
  const fontes = pauta.dossier?.sources ?? [];
  const midias = midiasDaPauta(pauta);
  const radar = pauta.radar;

  linhas.push(`# ${pauta.title} — dossiê de apuração`, '');
  linhas.push(`- **Editorial:** ${pauta.editorial}`);
  linhas.push(`- **Matéria original:** ${pauta.url || '(sem link)'}`);
  linhas.push(`- **Criada em:** ${fmtData(pauta.createdAt)}`);
  if (pauta.approvedAt) linhas.push(`- **Aprovada em:** ${fmtData(pauta.approvedAt)}`);
  if (radar?.formato || radar?.personalidade) {
    linhas.push(`- **Radar:** formato ${radar?.formato ?? '—'} · tom ${radar?.personalidade ?? '—'}${radar?.score ? ` · score ${radar.score}` : ''}`);
  }
  linhas.push('');

  const resumo = pauta.dossier?.geminiContext?.summary;
  if (resumo) {
    linhas.push('## Resumo', '', resumo, '');
  }

  linhas.push(`## Fontes (${fontes.length})`, '');
  if (!fontes.length) {
    linhas.push('_Nenhuma fonte registrada. Rode a pesquisa do dossiê antes de gerar o roteiro._', '');
  } else {
    fontes.forEach((fonte, i) => {
      linhas.push(`${i + 1}. **${fonte.title || '(sem título)'}** — ${fonte.domain || 'veículo não informado'}`);
      if (fonte.url) linhas.push(`   - Link: ${fonte.url}`);
      if (fonte.publishedAt) linhas.push(`   - Publicado: ${fmtData(fonte.publishedAt)}`);
      if (fonte.excerpt) {
        const trecho = fonte.excerpt.replace(/\s+/g, ' ').trim();
        const curto = trecho.length > 600 ? `${trecho.slice(0, 600)}…` : trecho;
        linhas.push(`   - Trecho: "${curto}"`);
      }
      linhas.push('');
    });
  }

  const gdelt = pauta.dossier?.gdeltArticles ?? [];
  if (gdelt.length) {
    linhas.push('## Cobertura internacional (GDELT)', '');
    for (const item of gdelt.slice(0, 12)) {
      const titulo = (item as { title?: string }).title ?? '(sem título)';
      const dominio = (item as { domain?: string }).domain ?? '';
      const url = (item as { url?: string }).url ?? '';
      const pais = (item as { sourceCountry?: string }).sourceCountry ?? '';
      linhas.push(`- ${titulo}${dominio ? ` — ${dominio}` : ''}${pais ? ` (${pais})` : ''}${url ? ` — ${url}` : ''}`);
    }
    linhas.push('');
  }

  if (radar?.analise) {
    const a = radar.analise;
    linhas.push('## Análise do radar', '');
    if (a.angulo) linhas.push(`- **Ângulo:** ${a.angulo}`);
    if (a.gancho) linhas.push(`- **Gancho sugerido:** ${a.gancho}`);
    if (a.porqueInteressa) linhas.push(`- **Por que interessa:** ${a.porqueInteressa}`);
    if (a.fatos?.length) {
      linhas.push('- **Fatos:**');
      a.fatos.forEach((f) => linhas.push(`  - ${f}`));
    }
    if (a.incertos?.length) {
      linhas.push('- **Pontos incertos:**');
      a.incertos.forEach((f) => linhas.push(`  - ${f}`));
    }
    linhas.push('');
  }

  if (midias.length) {
    linhas.push('## Mídia e direitos', '');
    for (const { cena, asset } of midias) {
      const licenca = asset.licenseName || 'licença não informada';
      const credito = asset.attributionText || asset.author || '';
      linhas.push(`- Cena ${cena}: ${asset.title} — ${licenca}${credito ? ` — ${credito}` : ''}`);
    }
    linhas.push('');
  }

  linhas.push('## Instruções para gerar o roteiro fora do app', '');
  linhas.push(
    'Copie **este arquivo inteiro** (ou o bloco abaixo) e cole em outra IA (Gemini, ChatGPT, Claude…).',
    'O bloco já contém o formato, as regras e a saída esperada — é só colar junto com as fontes acima.',
    '',
    '```text',
    PROMPT_EXTERNO,
    '```',
    '',
  );

  return linhas.join('\n');
}

/** Prompt isolado (para o botão "copiar instruções"). */
export function dossierInstructions(): string {
  return PROMPT_EXTERNO;
}
