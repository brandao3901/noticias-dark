/**
 * Salvar arquivo escolhendo o destino.
 *
 * O download por `<a download>` cai sempre na pasta padrão do navegador — nesta
 * máquina `C:\Users\<user>\Videos`, que o Windows bloqueia ("Você não tem
 * permissão para salvar neste local"). Quando o navegador suporta o
 * File System Access API, abrimos o diálogo "Salvar como" e gravamos direto no
 * local escolhido (Área de Trabalho, Downloads, pen drive…).
 */

type SaveFileHandle = {
  createWritable(): Promise<{ write(data: Blob): Promise<void>; close(): Promise<void> }>;
};

type SaveFilePicker = (options?: {
  suggestedName?: string;
  types?: Array<{ description?: string; accept: Record<string, string[]> }>;
}) => Promise<SaveFileHandle>;

export type SaveResult = 'saved' | 'cancelled' | 'fallback';

function extensao(nome: string): string {
  const partes = nome.split('.');
  return partes.length > 1 ? `.${partes.pop()}` : '';
}

export async function saveBlobAs(blob: Blob, suggestedName: string): Promise<SaveResult> {
  const picker = (window as unknown as { showSaveFilePicker?: SaveFilePicker }).showSaveFilePicker;

  if (typeof picker === 'function') {
    try {
      const ext = extensao(suggestedName);
      const handle = await picker({
        suggestedName,
        types: ext
          ? [{ description: 'Arquivo', accept: { [blob.type || 'application/octet-stream']: [ext] } }]
          : undefined,
      });
      const writable = await handle.createWritable();
      await writable.write(blob);
      await writable.close();
      return 'saved';
    } catch (err) {
      // Usuário cancelou o diálogo: não cai no download automático.
      if ((err as DOMException | undefined)?.name === 'AbortError') return 'cancelled';
      // Qualquer outra falha: tenta o caminho antigo.
    }
  }

  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = suggestedName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return 'fallback';
}
