import { ChangeDetectionStrategy, Component, computed, effect, inject, output, signal } from '@angular/core';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { MatIconModule } from '@angular/material/icon';
import { HttpClient } from '@angular/common/http';
import type { MediaAsset, PautaRecord, ScriptScene } from '../models/studio.models';

type MediaProviderOption = {
  id: 'auto' | 'wikimedia' | 'internet_archive' | 'openverse' | 'nasa' | 'pexels';
  label: string;
  available: boolean;
};
import { KokoroVoiceStudio } from './kokoro-voice-studio';
import { NarrationVoicePicker } from './narration-voice-picker';
import { SpeechPreview } from '../services/speech-preview';
import { StudioStore, getSceneMediaList } from '../services/studio-store';

@Component({
  selector: 'app-media-voice-view',
  imports: [ReactiveFormsModule, MatIconModule, KokoroVoiceStudio, NarrationVoicePicker],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (store.activePauta(); as pauta) {
      <div class="space-y-6">
        <!-- Seleção de Mídia Licenciada por Cena -->
        <section class="rounded-xl border border-white/10 bg-[#111620] p-6">
          <div class="flex flex-wrap items-start justify-between gap-4 border-b border-white/10 pb-4">
            <div>
              <h1 class="text-xl font-semibold text-slate-50">Mídia licenciada e ficha de direitos</h1>
              <p class="mt-1 text-xs leading-relaxed text-slate-400">
                Adicione uma ou mais fotos e vídeos por cena. Ativos sem licença identificável ou com restrição ND são bloqueados.
              </p>
            </div>
            <button
              type="button"
              (click)="goToStudio.emit()"
              class="inline-flex items-center gap-1.5 rounded-lg bg-[#e59a38] px-4 py-2 text-xs font-semibold text-[#0a0d12] hover:bg-[#f0aa4b] whitespace-nowrap shrink-0"
            >
              <mat-icon class="text-[16px]">smart_display</mat-icon>
              <span>Abrir prévia 9:16 e QC</span>
            </button>
          </div>

          @if (pauta.script?.scenes?.length) {
            <!-- Barra de busca automática por nomes citados -->
            <div class="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-white/10 bg-[#0a0d12] p-3.5">
              <div class="min-w-[220px] flex-1">
                <div class="text-xs font-semibold text-slate-100">
                  Preenchimento automático por nomes citados
                </div>
                <p class="mt-0.5 text-[11px] text-slate-400">
                  Detecta pessoas, órgãos, empresas e locais citados nas cenas e no título para adicionar fotos e vídeos licenciados automaticamente.
                </p>
              </div>

              <div class="flex flex-wrap items-center gap-2 shrink-0">
                <select
                  aria-label="Mídias por cena"
                  [value]="autoMaxPerScene()"
                  (change)="onAutoMaxChange($event)"
                  class="rounded-lg border border-white/15 bg-[#111620] px-2.5 py-1.5 text-xs text-slate-200 focus:border-[#e59a38] focus:outline-none"
                >
                  <option value="1">1 mídia / cena</option>
                  <option value="2">2 mídias / cena</option>
                  <option value="3">3 mídias / cena</option>
                </select>

                <select
                  aria-label="Tipo de mídia automático"
                  [value]="autoKindPref()"
                  (change)="onAutoKindChange($event)"
                  class="rounded-lg border border-white/15 bg-[#111620] px-2.5 py-1.5 text-xs text-slate-200 focus:border-[#e59a38] focus:outline-none"
                >
                  <option value="both">Fotos e vídeos</option>
                  <option value="image">Somente fotos</option>
                  <option value="video">Somente vídeos</option>
                </select>

                <button
                  type="button"
                  (click)="runAutoFillAll(pauta.id)"
                  [disabled]="store.mediaBusy()"
                  class="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-500 disabled:opacity-45 whitespace-nowrap"
                >
                  <mat-icon class="text-[16px]">auto_fix_high</mat-icon>
                  <span>{{ store.mediaBusy() ? 'Buscando nomes...' : 'Buscar nomes citados e adicionar' }}</span>
                </button>

                <button
                  type="button"
                  (click)="refillAll(pauta.id)"
                  [disabled]="store.mediaBusy()"
                  class="inline-flex items-center gap-1.5 rounded-lg border border-white/15 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-white/10 disabled:opacity-45 whitespace-nowrap"
                  title="Descarta a mídia atual de todas as cenas e busca de novo com as regras atuais"
                >
                  <mat-icon class="text-[16px]">restart_alt</mat-icon>
                  <span>Refazer mídia das cenas</span>
                </button>
              </div>
            </div>

            <!-- Foto publicada pelo veículo: a imagem real do fato -->
            @if (articleMedia().length) {
              <div class="mt-4 rounded-lg border border-[#e59a38]/30 bg-[#e59a38]/[0.05] p-3.5">
                <div class="text-xs font-semibold text-slate-100">Foto da matéria</div>
                <p class="mt-0.5 text-[11px] leading-relaxed text-slate-400">
                  Imagem publicada pelo próprio veículo. É a foto real do fato, mas o direito de uso é do
                  veículo — o crédito e o link da matéria entram no manifesto de direitos.
                </p>
                <div class="mt-2 flex flex-wrap gap-2">
                  @for (asset of articleMedia(); track asset.id) {
                    <div class="flex items-center gap-2 rounded border border-white/10 bg-[#0a0d12] p-1.5">
                      <img
                        loading="lazy"
                        decoding="async"
                        [src]="asset.thumbUrl"
                        [alt]="asset.title"
                        referrerpolicy="no-referrer"
                        class="h-12 w-9 rounded object-cover shrink-0 bg-black"
                      />
                      <div class="min-w-0 max-w-[220px]">
                        <div class="truncate text-[11px] font-medium text-slate-200">{{ asset.title }}</div>
                        <div class="truncate text-[10px] text-slate-500 font-mono-tabular">
                          {{ asset.author }} · crédito no manifesto
                        </div>
                      </div>
                      <button
                        type="button"
                        (click)="attachToActiveScene(pauta.id, asset)"
                        class="shrink-0 rounded-md bg-white/10 px-2.5 py-1 text-[11px] font-medium text-slate-100 hover:bg-[#e59a38] hover:text-[#0a0d12]"
                      >
                        Adicionar à Cena {{ activeSceneOrder() }}
                      </button>
                    </div>
                  }
                </div>
              </div>
            }

            <div class="mt-5 grid grid-cols-1 gap-6 lg:grid-cols-12">              <!-- Lista de cenas para vincular múltiplas mídias -->
              <div class="lg:col-span-5 space-y-2.5">
                <div class="flex items-center justify-between text-xs font-medium text-slate-300">
                  <span>Cenas do roteiro</span>
                  <span class="text-[11px] text-slate-400 font-mono-tabular">
                    Cena {{ activeSceneOrder() }} selecionada
                  </span>
                </div>
                @for (scene of pauta.script!.scenes; track scene.id) {
                  @let assets = sceneAssets(scene);
                  <div
                    class="rounded-lg border p-3.5 transition-colors"
                    [class.border-[#e59a38]]="activeSceneId() === scene.id"
                    [class.bg-[#0a0d12]]="activeSceneId() === scene.id"
                    [class.border-white/10]="activeSceneId() !== scene.id"
                    [class.bg-[#0a0d12]/60]="activeSceneId() !== scene.id"
                  >
                    <button
                      type="button"
                      (click)="selectScene(scene.id, scene.detectedEntities?.[0] || scene.visualQueryPt || scene.visualQueryEn)"
                      class="w-full text-left"
                    >
                      <div class="flex items-center justify-between gap-2 text-xs font-mono-tabular">
                        <span class="font-semibold text-slate-100">Cena {{ scene.order }} · {{ scene.durationSec }}s</span>
                        <span
                          [class.text-emerald-400]="assets.length > 0"
                          [class.text-amber-300]="assets.length === 0"
                        >
                          {{ assets.length > 0 ? assets.length + (assets.length === 1 ? ' mídia' : ' mídias') : 'Sem mídia' }}
                        </span>
                      </div>
                      <p class="mt-1 line-clamp-2 text-xs text-slate-400">
                        {{ scene.narration || 'Sem narração' }}
                      </p>
                    </button>

                    @if (scene.detectedEntities?.length) {
                      <div class="mt-2.5 flex flex-wrap items-center gap-2">
                        <span class="text-[10px] text-slate-500">Ordem:</span>
                        @for (entity of scene.detectedEntities!; track entity) {
                          <div class="relative inline-flex items-center">
                            <button
                              type="button"
                              (click)="searchEntityName(scene.id, entity)"
                              class="rounded border border-white/10 bg-[#111620] pl-2 pr-3 py-0.5 text-[10px] text-slate-300 hover:border-[#e59a38] hover:text-[#e59a38]"
                            >
                              {{ entity }}
                            </button>
                            <button
                              type="button"
                              [attr.aria-label]="'Remover nome ' + entity"
                              title="Remover nome sugerido"
                              (click)="removeDetectedName($event, pauta.id, scene.id, entity)"
                              class="absolute -top-1.5 -right-1.5 flex h-3.5 w-3.5 items-center justify-center rounded-full border border-white/15 bg-[#1a2232] text-slate-300 hover:border-red-400 hover:bg-red-950 hover:text-red-200"
                            >
                              <mat-icon class="!h-[10px] !w-[10px] !text-[10px] !leading-[10px]">close</mat-icon>
                            </button>
                          </div>
                        }
                      </div>
                    }

                    @if (assets.length > 0) {
                      <div class="mt-2.5 space-y-1.5 border-t border-white/10 pt-2.5">
                        @for (asset of assets; track asset.id; let idx = $index; let first = $first; let last = $last) {
                          <div class="flex items-center gap-2 rounded border border-white/10 bg-[#111620] p-1.5">
                            <img
                              loading="lazy"
                              decoding="async"
                              [src]="asset.thumbUrl"
                              [alt]="asset.title"
                              referrerpolicy="no-referrer"
                              class="h-9 w-12 rounded object-cover shrink-0 bg-black"
                            />
                            <div class="min-w-0 flex-1">
                              <div class="truncate text-[11px] font-medium text-slate-200">
                                {{ idx + 1 }}. {{ asset.title }}
                              </div>
                              <div class="truncate text-[10px] text-slate-400 font-mono-tabular">
                                {{ asset.kind === 'video' ? 'Vídeo' : 'Foto' }} · {{ asset.licenseName }}
                              </div>
                              @if (asset.kind === 'video') {
                                <div class="mt-1 flex flex-wrap items-center gap-1 text-[10px] text-slate-400">
                                  <span title="Corte: segundo inicial e final dentro do vídeo">corte</span>
                                  <input
                                    type="number"
                                    min="0"
                                    step="0.5"
                                    [value]="asset.trimStart ?? 0"
                                    (change)="onTrimChange(pauta.id, scene.id, asset, 'inicio', $event)"
                                    class="w-14 rounded border border-white/10 bg-[#0a0d12] px-1 py-0.5 text-[10px] text-slate-200"
                                  />
                                  <span>–</span>
                                  <input
                                    type="number"
                                    min="0"
                                    step="0.5"
                                    [value]="asset.trimEnd ?? ''"
                                    [placeholder]="(asset.durationSec ?? 0) + 's'"
                                    (change)="onTrimChange(pauta.id, scene.id, asset, 'fim', $event)"
                                    class="w-14 rounded border border-white/10 bg-[#0a0d12] px-1 py-0.5 text-[10px] text-slate-200"
                                  />
                                  <span>/ {{ asset.durationSec ?? '?' }}s</span>
                                  @if (asset.trimStart || asset.trimEnd) {
                                    <button
                                      type="button"
                                      (click)="limparTrim(pauta.id, scene.id, asset)"
                                      class="text-sky-300 hover:underline"
                                    >
                                      usar inteiro
                                    </button>
                                  }
                                </div>
                              }
                              @if (asset.kind === 'video' && asset.continuous) {
                                <div class="mt-1 flex items-center gap-1 text-[10px] text-slate-400">
                                  <span>até</span>
                                  <select
                                    (change)="onContinuousUntilChange(pauta.id, scene.id, asset, $event)"
                                    [value]="asset.continuousUntilSceneId ?? ''"
                                    class="rounded border border-white/10 bg-[#0a0d12] px-1 py-0.5 text-[10px] text-slate-200"
                                  >
                                    <option value="">fim da pauta</option>
                                    @for (opcao of cenasParaLimite(pauta, scene.id); track opcao.id) {
                                      <option [value]="opcao.id">cena {{ opcao.order }}</option>
                                    }
                                  </select>
                                </div>
                              }
                            </div>
                            <div class="flex items-center gap-0.5 shrink-0">
                              @if (asset.kind === 'video') {
                                <button
                                  type="button"
                                  (click)="toggleAssetContinuous(pauta.id, scene.id, asset)"
                                  [title]="
                                    asset.continuous
                                      ? 'Contínuo: segue até a cena ' + continuousUntil(pauta, scene.id)
                                      : 'Ligar vídeo contínuo: continua nas próximas cenas em vez de reiniciar'
                                  "
                                  class="rounded px-1.5 py-0.5 text-[10px] font-semibold"
                                  [class.bg-[#e59a38]]="asset.continuous"
                                  [class.text-[#0a0d12]]="asset.continuous"
                                  [class.text-slate-400]="!asset.continuous"
                                >
                                  {{ asset.continuous ? 'contínuo → ' + continuousUntil(pauta, scene.id) : 'contínuo' }}
                                </button>
                              }
                              <button
                                type="button"
                                (click)="toggleAssetHasText(pauta.id, scene.id, asset)"
                                [title]="
                                  asset.hasText
                                    ? 'Tem texto: o render mantém a imagem parada (clique para permitir zoom)'
                                    : 'Sem texto: clique se a imagem tiver texto, para não aplicar zoom'
                                "
                                class="rounded p-1"
                                [class.text-[#f0aa4b]]="asset.hasText"
                                [class.text-slate-500]="!asset.hasText"
                                [class.hover:bg-white/10]="true"
                              >
                                <mat-icon class="text-[14px]">{{ asset.hasText ? 'visibility_lock' : 'text_fields' }}</mat-icon>
                              </button>
                              @if (!first) {
                                <button
                                  type="button"
                                  title="Mover para cima"
                                  (click)="moveAsset(pauta.id, scene.id, asset.id, -1)"
                                  class="rounded p-1 text-slate-400 hover:bg-white/10 hover:text-slate-100"
                                >
                                  <mat-icon class="text-[14px]">arrow_upward</mat-icon>
                                </button>
                              }
                              @if (!last) {
                                <button
                                  type="button"
                                  title="Mover para baixo"
                                  (click)="moveAsset(pauta.id, scene.id, asset.id, 1)"
                                  class="rounded p-1 text-slate-400 hover:bg-white/10 hover:text-slate-100"
                                >
                                  <mat-icon class="text-[14px]">arrow_downward</mat-icon>
                                </button>
                              }
                              <button
                                type="button"
                                title="Remover esta mídia"
                                (click)="removeAsset(pauta.id, scene.id, asset.id)"
                                class="rounded p-1 text-red-300 hover:bg-red-950/40"
                              >
                                <mat-icon class="text-[14px]">close</mat-icon>
                              </button>
                            </div>
                          </div>
                        }

                        <div class="flex flex-wrap items-center justify-between gap-2 pt-1 text-[11px]">
                          <button
                            type="button"
                            (click)="store.toggleSceneDocumentary(pauta.id, scene.id)"
                            class="text-slate-400 hover:text-slate-200 underline"
                          >
                            {{ scene.isDocumentaryMedia ? 'Marcado como registro do fato' : 'Marcado como ilustrativo' }}
                          </button>
                          <div class="flex items-center gap-2">
                            <button
                              type="button"
                              (click)="runAutoFillScene(pauta.id, scene.id)"
                              [disabled]="store.mediaBusy()"
                              class="text-emerald-400 hover:underline disabled:opacity-40"
                            >
                              + Auto-buscar nomes
                            </button>
                            <button
                              type="button"
                              (click)="pickLocalFiles(pauta.id, scene.id)"
                              [disabled]="store.mediaBusy()"
                              title="Enviar foto ou vídeo do seu PC para esta cena"
                              class="text-sky-300 hover:underline disabled:opacity-40"
                            >
                              + Enviar arquivo
                            </button>
                            <button
                              type="button"
                              (click)="generateSceneIllustration(pauta, scene.id)"
                              [disabled]="store.illustrationBusy()"
                              title="Gera uma imagem ilustrativa com IA local (não é foto do fato)"
                              class="text-[#f0aa4b] hover:underline disabled:opacity-40"
                            >
                              {{ store.illustrationBusy() ? 'Gerando…' : '+ Gerar imagem (IA)' }}
                            </button>
                            <button
                              type="button"
                              (click)="clearSceneMedia($event, pauta.id, scene.id)"
                              class="text-red-300 hover:underline"
                            >
                              Limpar cena
                            </button>
                          </div>
                        </div>
                      </div>
                    } @else {
                      <div class="mt-2 flex items-center justify-end border-t border-white/10 pt-2">
                        <button
                          type="button"
                          (click)="runAutoFillScene(pauta.id, scene.id)"
                          [disabled]="store.mediaBusy()"
                          class="text-[11px] font-medium text-emerald-400 hover:underline disabled:opacity-40"
                        >
                          + Buscar nomes desta cena
                        </button>
                      </div>
                    }
                  </div>
                }
              </div>

              <!-- Busca em Wikimedia Commons e Internet Archive (sem chave de API) -->
              <div class="lg:col-span-7 space-y-4">
                <div class="flex flex-wrap items-end gap-3">
                  <div class="min-w-[180px] flex-1">
                    <label for="media-query" class="block text-xs font-medium text-slate-300">
                      Termos de busca (nome citado, EN ou PT)
                    </label>
                    <input
                      id="media-query"
                      type="text"
                      [formControl]="mediaQueryControl"
                      placeholder="Ex.: Banco Central, Brasilia congress, newsroom..."
                      class="mt-1 w-full rounded-lg border border-white/10 bg-[#0a0d12] px-3 py-2 text-xs text-slate-100 focus:border-[#e59a38] focus:outline-none"
                    />
                  </div>
                  <div class="flex items-center gap-1 rounded-lg border border-white/10 bg-[#0a0d12] p-1">
                    @for (item of providerOptions(); track item.id) {
                      <button
                        type="button"
                        (click)="provider.set(item.id)"
                        [disabled]="!item.available"
                        [title]="item.available ? item.label : 'Requer PEXELS_API_KEY no .env'"
                        class="rounded px-2.5 py-1.5 text-xs font-medium whitespace-nowrap disabled:opacity-40"
                        [class.bg-white/15]="provider() === item.id"
                        [class.text-white]="provider() === item.id"
                        [class.text-slate-400]="provider() !== item.id"
                      >
                        {{ item.label }}
                      </button>
                    }
                  </div>
                  <div class="flex items-center gap-1 rounded-lg border border-white/10 bg-[#0a0d12] p-1">
                    <button
                      type="button"
                      (click)="mediaKind.set('image')"
                      class="rounded px-2.5 py-1.5 text-xs font-medium whitespace-nowrap"
                      [class.bg-[#e59a38]]="mediaKind() === 'image'"
                      [class.text-[#0a0d12]]="mediaKind() === 'image'"
                      [class.text-slate-400]="mediaKind() !== 'image'"
                    >
                      Imagens
                    </button>
                    <button
                      type="button"
                      (click)="mediaKind.set('video')"
                      class="rounded px-2.5 py-1.5 text-xs font-medium whitespace-nowrap"
                      [class.bg-[#e59a38]]="mediaKind() === 'video'"
                      [class.text-[#0a0d12]]="mediaKind() === 'video'"
                      [class.text-slate-400]="mediaKind() !== 'video'"
                    >
                      Vídeos
                    </button>
                  </div>
                  <button
                    type="button"
                    (click)="runMediaSearch()"
                    [disabled]="store.mediaBusy()"
                    class="inline-flex items-center gap-1.5 rounded-lg bg-[#e59a38] px-3.5 py-2 text-xs font-semibold text-[#0a0d12] hover:bg-[#f0aa4b] disabled:opacity-50 whitespace-nowrap shrink-0"
                  >
                    <mat-icon class="text-[16px]">image_search</mat-icon>
                    <span>{{ store.mediaBusy() ? 'Buscando...' : 'Buscar acervo' }}</span>
                  </button>
                </div>

                <p class="text-[11px] text-slate-400">
                  Clique em "+ Adicionar à cena" em quantas fotos ou vídeos desejar — os itens são acumulados na Cena {{ activeSceneOrder() }} na ordem exibida ao lado.
                </p>

                @if (mediaError()) {
                  <div class="rounded-lg border border-amber-500/30 bg-amber-950/20 px-3.5 py-2.5 text-xs text-amber-200">
                    {{ mediaError() }}
                    <button
                      type="button"
                      (click)="pickLocalFiles(pauta.id)"
                      [disabled]="store.mediaBusy()"
                      class="ml-2 rounded border border-[#e59a38]/60 px-2 py-1 text-[11px] font-semibold text-[#f0aa4b] hover:bg-[#e59a38]/10 disabled:opacity-50"
                    >
                      Não achou? Enviar foto do PC
                    </button>
                  </div>
                }

                <!-- Envio de arquivo do computador (foto/vídeo que você já tem) -->
                <input
                  id="local-media-input"
                  type="file"
                  multiple
                  accept="image/*,video/*"
                  class="hidden"
                  (change)="onLocalFilesSelected(pauta, $event)"
                />

                <div class="rounded-lg border border-white/10 bg-[#0a0d12] p-3">
                  <div class="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p class="text-xs font-medium text-slate-200">Mídias locais da pauta</p>
                      <p class="text-[11px] text-slate-400">
                        Fotos e vídeos do seu PC. Ficam dentro da pauta e entram no render.
                      </p>
                    </div>
                    <button
                      type="button"
                      (click)="pickLocalFiles(pauta.id)"
                      [disabled]="store.mediaBusy()"
                      class="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-white/10 px-3 py-2 text-xs font-medium text-slate-100 hover:bg-white/15 disabled:opacity-50"
                    >
                      <mat-icon class="text-[16px]">upload_file</mat-icon>
                      <span>Enviar arquivos</span>
                    </button>
                  </div>

                  @if (localMedia().length) {
                    <div class="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3">
                      @for (item of localMedia(); track item.name) {
                        <div class="overflow-hidden rounded border border-white/10 bg-black/30">
                          <img
                            loading="lazy"
                            decoding="async"
                            [src]="item.thumbUrl"
                            [alt]="item.name"
                            class="h-20 w-full object-cover"
                          />
                          <div class="space-y-1 p-2">
                            <p class="truncate text-[10px] text-slate-300" [title]="item.name">{{ item.name }}</p>
                            <p class="text-[10px] text-slate-500">
                              {{ item.kind === 'video' ? 'Vídeo' : 'Imagem' }} · {{ formatBytes(item.sizeBytes) }}
                            </p>
                            <div class="flex items-center gap-1">
                              <select
                                (change)="setLocalTarget($event)"
                                [value]="localSceneTarget()"
                                class="min-w-0 flex-1 rounded border border-white/10 bg-[#0a0d12] px-1 py-1 text-[10px] text-slate-200"
                              >
                                @for (sc of pauta.script?.scenes ?? []; track sc.id) {
                                  <option [value]="sc.id">Cena {{ sc.order }}</option>
                                }
                              </select>
                              <button
                                type="button"
                                (click)="attachLocalToScene(pauta, item)"
                                class="rounded bg-[#e59a38] px-2 py-1 text-[10px] font-semibold text-[#0a0d12] hover:bg-[#f0aa4b]"
                              >
                                Usar
                              </button>
                              <button
                                type="button"
                                (click)="removeLocal(pauta, item)"
                                title="Remover do acervo"
                                class="rounded border border-red-400/40 px-1.5 py-1 text-[10px] text-red-200 hover:bg-red-500/10"
                              >
                                ×
                              </button>
                            </div>
                          </div>
                        </div>
                      }
                    </div>
                  } @else {
                    <p class="mt-2 text-[11px] text-slate-500">
                      Nenhum arquivo enviado ainda. Se a busca não achar a imagem certa, envie a que você já baixou.
                    </p>
                  }
                </div>

                @if (searchResults().length === 0) {
                  <div class="rounded-lg border border-white/10 bg-[#0a0d12] p-8 text-center text-xs text-slate-400">
                    Use "Buscar nomes citados e adicionar" acima para preencher automaticamente, ou selecione uma cena à esquerda e clique em "Buscar acervo".
                    <div class="mt-3">
                      <button
                        type="button"
                        (click)="pickLocalFiles(pauta.id)"
                        [disabled]="store.mediaBusy()"
                        class="rounded-lg bg-[#e59a38] px-3.5 py-2 text-xs font-semibold text-[#0a0d12] hover:bg-[#f0aa4b] disabled:opacity-50"
                      >
                        Não achou? Enviar foto do PC
                      </button>
                    </div>
                  </div>
                } @else {
                  <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    @for (asset of searchResults(); track asset.id) {
                      @let alreadyAdded = isAssetInActiveScene(asset.id);
                      <div
                        class="rounded-lg border bg-[#0a0d12] overflow-hidden flex flex-col"
                        [class.border-emerald-500/50]="alreadyAdded"
                        [class.border-white/10]="!alreadyAdded"
                      >
                        <div class="relative aspect-video bg-black/40 overflow-hidden">
                          <img
                            loading="lazy"
                            decoding="async"
                            [src]="asset.thumbUrl"
                            [alt]="asset.title"
                            referrerpolicy="no-referrer"
                            class="h-full w-full object-cover"
                          />
                        </div>
                        <div class="p-3 flex-1 flex flex-col justify-between gap-2">
                          <div>
                            <div class="text-xs font-medium text-slate-100 line-clamp-1">{{ asset.title }}</div>
                            <div class="mt-1 text-[11px] text-slate-400 font-mono-tabular">
                              {{ asset.provider === 'internet_archive' ? 'Internet Archive' : 'Wikimedia' }} · {{ asset.kind === 'video' ? 'Vídeo' : 'Imagem' }} · {{ asset.width }}×{{ asset.height }}
                              @if (asset.durationSec) {
                                <span> · {{ asset.durationSec }}s</span>
                              }
                            </div>
                            <div class="mt-1 text-[11px] text-emerald-400">
                              Licença: {{ asset.licenseName }}
                            </div>
                            <a
                              [href]="asset.pageUrl"
                              target="_blank"
                              rel="noopener noreferrer"
                              class="mt-1 inline-block text-[11px] text-slate-400 underline hover:text-slate-200"
                            >
                              Página original e créditos ({{ asset.author }})
                            </a>
                          </div>
                          @if (alreadyAdded) {
                            <button
                              type="button"
                              (click)="removeAsset(pauta.id, activeSceneId(), asset.id)"
                              class="mt-2 inline-flex w-full items-center justify-center gap-1.5 rounded-md border border-emerald-500/40 bg-emerald-950/30 py-1.5 text-xs font-medium text-emerald-200 hover:bg-red-950/40 hover:border-red-500/40 hover:text-red-200 transition-colors"
                            >
                              <mat-icon class="text-[15px]">check_circle</mat-icon>
                              <span>Na Cena {{ activeSceneOrder() }} (remover)</span>
                            </button>
                          } @else {
                            <button
                              type="button"
                              (click)="attachToActiveScene(pauta.id, asset)"
                              class="mt-2 inline-flex w-full items-center justify-center gap-1.5 rounded-md bg-white/10 py-1.5 text-xs font-medium text-slate-100 hover:bg-[#e59a38] hover:text-[#0a0d12] transition-colors"
                            >
                              <mat-icon class="text-[15px]">add_photo_alternate</mat-icon>
                              <span>Adicionar à Cena {{ activeSceneOrder() }}</span>
                            </button>
                          }
                        </div>
                      </div>
                    }
                  </div>
                }
              </div>
            </div>
          } @else {
            <p class="mt-4 text-xs text-slate-400">
              Gere ou crie um roteiro na aba Roteiro antes de vincular imagens ou vídeos por cena.
            </p>
          }
        </section>

        <!-- Narração pt-BR: Prévia SpeechSynthesis & Fluxo Assistido Clipchamp -->
        <section class="rounded-xl border border-white/10 bg-[#111620] p-6">
          <div class="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 pb-4">
            <div>
              <h2 class="text-lg font-semibold text-slate-100">Narração em português do Brasil (pt-BR)</h2>
              <p class="mt-0.5 text-xs text-slate-400">
                Use a voz local do navegador/Windows (como Microsoft Daniel) para validação rápida ou importe o WAV/MP3 exportado do Clipchamp para a montagem final.
              </p>
            </div>
            <div class="flex items-center gap-1 rounded-lg border border-white/10 bg-[#0a0d12] p-1">
              <button
                type="button"
                (click)="setNarrationMode(pauta.id, 'tts')"
                class="rounded px-3 py-1.5 text-xs font-medium whitespace-nowrap"
                [class.bg-[#e59a38]]="pauta.narration.mode === 'tts'"
                [class.text-[#0a0d12]]="pauta.narration.mode === 'tts'"
                [class.text-slate-300]="pauta.narration.mode !== 'tts'"
              >
                Voz do sistema (pt-BR)
              </button>
              <button
                type="button"
                (click)="setNarrationMode(pauta.id, 'clipchamp')"
                class="rounded px-3 py-1.5 text-xs font-medium whitespace-nowrap"
                [class.bg-[#e59a38]]="pauta.narration.mode === 'clipchamp'"
                [class.text-[#0a0d12]]="pauta.narration.mode === 'clipchamp'"
                [class.text-slate-300]="pauta.narration.mode !== 'clipchamp'"
              >
                Fluxo assistido Clipchamp
              </button>
            </div>
          </div>

          @if (pauta.narration.mode === 'tts') {
            <div class="mt-4 rounded-lg border border-white/10 bg-[#0a0d12] p-3.5">
              <app-narration-voice-picker />
            </div>
            <div class="mt-4">
              <p class="mt-2 text-[11px] text-slate-500">
                Esta é a voz que vai para o MP4 renderizado no servidor. A prévia do navegador
                (SpeechSynthesis) não é usada no arquivo final.
              </p>
            </div>
            <div class="mt-4">
              <app-kokoro-voice-studio />
            </div>
            @if (speech.lastAudioError()) {
              <p class="mt-2 text-xs text-red-300">{{ speech.lastAudioError() }}</p>
            }
          } @else {
            <div class="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-2">
              <div class="rounded-lg border border-white/10 bg-[#0a0d12] p-4 space-y-2.5">
                <div class="text-xs font-semibold text-slate-200">1. Copiar texto para o Clipchamp Windows</div>
                <p class="text-xs text-slate-400">
                  Abra o Microsoft Clipchamp → Gravar e criar → Texto para fala (Português - Brasil), cole o roteiro abaixo e exporte o áudio WAV ou MP3.
                </p>
                <button
                  type="button"
                  (click)="copyNarrationText()"
                  class="inline-flex items-center gap-1.5 rounded-lg border border-white/15 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-white/5"
                >
                  <mat-icon class="text-[15px]">content_copy</mat-icon>
                  <span>{{ copiedScript() ? 'Texto copiado' : 'Copiar narração completa' }}</span>
                </button>
              </div>

              <div class="rounded-lg border border-white/10 bg-[#0a0d12] p-4 space-y-2.5">
                <div class="text-xs font-semibold text-slate-200">2. Importar áudio exportado (WAV/MP3)</div>
                <input
                  type="file"
                  accept="audio/wav,audio/mpeg,audio/mp3,audio/*"
                  (change)="onClipchampAudioSelected(pauta.id, $event)"
                  class="block w-full text-xs text-slate-300 file:mr-3 file:rounded-md file:border-0 file:bg-white/10 file:px-3 file:py-1.5 file:text-xs file:font-medium file:text-slate-100 hover:file:bg-white/20"
                />
                @if (speech.importedAudioName()) {
                  <p class="text-xs text-emerald-400 font-mono-tabular">
                    Carregado: {{ speech.importedAudioName() }} ({{ speech.importedAudioDuration() }}s)
                  </p>
                }
                @if (speech.lastAudioError()) {
                  <p class="text-xs text-red-300">{{ speech.lastAudioError() }}</p>
                }
              </div>
            </div>
          }
        </section>
      </div>
    } @else {
      <div class="rounded-xl border border-white/10 bg-[#111620] p-12 text-center">
        <p class="text-sm text-slate-300">Selecione uma pauta para configurar mídia e narração.</p>
      </div>
    }
  `,
})
export class MediaVoiceView {
  private readonly http = inject(HttpClient);
  readonly store = inject(StudioStore);
  readonly speech = inject(SpeechPreview);
  readonly goToStudio = output<void>();

  readonly provider = signal<MediaProviderOption['id']>('auto');
  readonly providerOptions = signal<MediaProviderOption[]>([
    { id: 'auto', label: 'Todas as fontes', available: true },
    { id: 'wikimedia', label: 'Wikimedia', available: true },
    { id: 'openverse', label: 'Openverse', available: true },
    { id: 'nasa', label: 'NASA', available: true },
    { id: 'internet_archive', label: 'Archive', available: true },
    { id: 'pexels', label: 'Pexels', available: false },
  ]);
  readonly mediaKind = signal<'image' | 'video'>('image');

  constructor() {
    // Carrega o acervo local (arquivos do PC) ao abrir ou trocar de pauta.
    effect(() => {
      const pauta = this.store.activePauta();
      if (pauta) void this.refreshLocalMedia(pauta.id);
    });

    this.http
      .get<{ providers: Array<{ id: string; label: string; available: boolean }> }>('/api/media/providers')
      .subscribe((res: { providers: Array<{ id: string; label: string; available: boolean }> }) => {
        const mapa = new Map<string, boolean>(
          res.providers.map((p) => [p.id, p.available] as [string, boolean]),
        );
        this.providerOptions.update((list) =>
          list.map((item) => ({
            ...item,
            available: item.id === 'auto' ? true : mapa.get(item.id) ?? item.available,
          })),
        );
      });
  }
  readonly autoMaxPerScene = signal<number>(1);
  readonly autoKindPref = signal<'both' | 'image' | 'video'>('both');
  readonly selectedSceneId = signal<string>('');
  readonly searchResults = signal<MediaAsset[]>([]);
  readonly mediaError = signal<string | null>(null);
  readonly copiedScript = signal(false);

  readonly mediaQueryControl = new FormControl('', { nonNullable: true });

  readonly activeSceneId = computed(() => {
    const scenes = this.store.activePauta()?.script?.scenes ?? [];
    const current = this.selectedSceneId();
    if (current && scenes.some((s) => s.id === current)) return current;
    return scenes[0]?.id ?? '';
  });

  readonly activeScene = computed(() => {
    const scenes = this.store.activePauta()?.script?.scenes ?? [];
    return scenes.find((s) => s.id === this.activeSceneId()) ?? null;
  });

  readonly activeSceneOrder = computed(() => this.activeScene()?.order ?? 1);

  readonly articleMedia = computed<MediaAsset[]>(
    () => this.store.activePauta()?.dossier.articleMedia ?? [],
  );

  /** Liga/desliga o vídeo contínuo (segue nas próximas cenas). */
  toggleAssetContinuous(pautaId: string, sceneId: string, asset: MediaAsset): void {
    this.store.toggleAssetContinuous(pautaId, sceneId, asset);
  }

  /** Corte do vídeo: início/fim em segundos dentro do arquivo. */
  onTrimChange(
    pautaId: string,
    sceneId: string,
    asset: MediaAsset,
    campo: 'inicio' | 'fim',
    event: Event,
  ): void {
    const valor = Number((event.target as HTMLInputElement).value);
    const duracao = asset.durationSec ?? 0;
    let inicio = campo === 'inicio' ? valor : (asset.trimStart ?? 0);
    let fim = campo === 'fim' ? valor : (asset.trimEnd ?? 0);

    if (inicio < 0) inicio = 0;
    if (duracao && fim > duracao) fim = duracao;
    if (fim > 0 && inicio >= fim - 0.3) {
      if (campo === 'inicio') inicio = Math.max(0, fim - 0.5);
      else fim = Math.min(duracao || inicio + 0.5, inicio + 0.5);
    }

    this.store.setAssetTrim(pautaId, sceneId, asset.id, inicio || null, fim || null);
  }

  limparTrim(pautaId: string, sceneId: string, asset: MediaAsset): void {
    this.store.setAssetTrim(pautaId, sceneId, asset.id, null, null);
  }

  /** Cenas seguintes a esta (para o limite "até a cena X"). */
  cenasParaLimite(pauta: PautaRecord, sceneId: string): Array<{ id: string; order: number }> {
    const scenes = pauta.script?.scenes ?? [];
    const inicio = scenes.findIndex((s) => s.id === sceneId);
    if (inicio < 0) return [];
    return scenes.slice(inicio + 1).map((s) => ({ id: s.id, order: s.order }));
  }

  onContinuousUntilChange(pautaId: string, sceneId: string, asset: MediaAsset, event: Event): void {
    const valor = (event.target as HTMLSelectElement).value || null;
    this.store.setAssetContinuousUntil(pautaId, sceneId, asset.id, valor);
  }

  /**
   * Até qual cena o vídeo contínuo segue: para quando a próxima cena tem mídia.
   * Devolve o número da última cena coberta (1-based), para mostrar no card.
   */
  continuousUntil(pauta: PautaRecord, sceneId: string): number {
    const scenes = pauta.script?.scenes ?? [];
    const inicio = scenes.findIndex((s) => s.id === sceneId);
    if (inicio < 0) return 0;
    let fim = inicio;
    for (let i = inicio + 1; i < scenes.length; i += 1) {
      if (getSceneMediaList(scenes[i]).length > 0) break;
      fim = i;
    }
    return scenes[fim]?.order ?? inicio + 1;
  }

  /** Liga/desliga "tem texto" na mídia: o render mantém a imagem parada. */
  toggleAssetHasText(pautaId: string, sceneId: string, asset: MediaAsset): void {
    this.store.toggleAssetHasText(pautaId, sceneId, asset);
  }

  sceneAssets(scene: ScriptScene): MediaAsset[] {
    return getSceneMediaList(scene);
  }

  isAssetInActiveScene(assetId: string): boolean {
    return getSceneMediaList(this.activeScene()).some((a) => a.id === assetId);
  }

  selectScene(sceneId: string, suggestedQuery: string): void {
    this.selectedSceneId.set(sceneId);
    if (suggestedQuery) {
      this.mediaQueryControl.setValue(suggestedQuery);
    }
  }

  onAutoMaxChange(ev: Event): void {
    const val = Number((ev.target as HTMLSelectElement).value);
    this.autoMaxPerScene.set(val >= 1 && val <= 4 ? val : 2);
  }

  onAutoKindChange(ev: Event): void {
    const val = (ev.target as HTMLSelectElement).value;
    if (val === 'image' || val === 'video' || val === 'both') {
      this.autoKindPref.set(val);
    }
  }

  async runAutoFillAll(pautaId: string): Promise<void> {
    await this.store.autoFillMediaFromNames(pautaId, {
      maxPerScene: this.autoMaxPerScene(),
      kindPreference: this.autoKindPref(),
    });
  }

  /** Descarta a mídia de todas as cenas e busca de novo. */
  async refillAll(pautaId: string): Promise<void> {
    await this.store.refillAllScenesMedia(pautaId, {
      maxPerScene: this.autoMaxPerScene(),
      kindPreference: this.autoKindPref(),
    });
    this.selectedSceneId.set('');
    this.searchResults.set([]);
  }

  /** "Mídia da cena": busca foto real primeiro; IA nunca é chamada aqui. */
  async runSceneLibrary(pauta: PautaRecord, sceneId: string): Promise<void> {
    await this.store.fillSceneFromLibrary(pauta.id, sceneId);
  }

  /** Botão "Gerar imagem (IA)": ilustração local, marcada como ilustrativa. */
  async generateSceneIllustration(pauta: PautaRecord, sceneId: string): Promise<void> {
    await this.store.generateSceneIllustration(pauta.id, sceneId);
  }

  async runAutoFillScene(pautaId: string, sceneId: string): Promise<void> {
    this.selectedSceneId.set(sceneId);
    await this.store.autoFillMediaFromNames(pautaId, {
      sceneId,
      maxPerScene: this.autoMaxPerScene(),
      kindPreference: this.autoKindPref(),
    });
  }

  async searchEntityName(sceneId: string, entityName: string): Promise<void> {
    this.selectedSceneId.set(sceneId);
    this.mediaQueryControl.setValue(entityName);
    await this.runMediaSearch();
  }

  /** Acervo local da pauta (arquivos enviados do PC). */
  readonly localMedia = signal<
    Array<{ name: string; sizeBytes: number; url: string; thumbUrl: string; kind: 'image' | 'video' }>
  >([]);
  readonly localSceneTarget = signal<string>('');
  private pendingLocalScene: string | null = null;

  async refreshLocalMedia(pautaId: string): Promise<void> {
    this.localMedia.set(await this.store.listLocalMedia(pautaId));
    if (!this.localSceneTarget()) {
      const first = this.store.activePauta()?.script?.scenes[0]?.id;
      if (first) this.localSceneTarget.set(first);
    }
  }

  /** Abre o seletor de arquivos; `sceneId` define se anexa direto na cena. */
  pickLocalFiles(pautaId: string, sceneId?: string): void {
    this.pendingLocalScene = sceneId ?? null;
    const input = document.getElementById('local-media-input') as HTMLInputElement | null;
    input?.click();
  }

  async onLocalFilesSelected(pauta: PautaRecord, event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const files = Array.from(input.files ?? []);
    input.value = '';
    if (!files.length) return;

    for (const file of files) {
      await this.store.uploadLocalMedia(pauta.id, file, this.pendingLocalScene ?? undefined);
    }
    this.pendingLocalScene = null;
    await this.refreshLocalMedia(pauta.id);
  }

  attachLocalToScene(
    pauta: PautaRecord,
    item: { name: string; url: string; thumbUrl: string; kind: 'image' | 'video' },
  ): void {
    const sceneId = this.localSceneTarget() || pauta.script?.scenes[0]?.id;
    if (!sceneId) return;
    this.store.attachLocalMedia(pauta.id, sceneId, {
      id: `local-${item.name}`,
      provider: 'local',
      kind: item.kind,
      title: item.name,
      pageUrl: '',
      mediaUrl: item.url,
      thumbUrl: item.thumbUrl,
      author: 'Acervo do canal',
      licenseName: 'Arquivo próprio do canal',
      licenseUrl: '',
      attributionText: 'Acervo do canal (arquivo local)',
      capturedAt: new Date().toISOString(),
      isIllustrative: false,
      width: 0,
      height: 0,
      orientation: 'vertical',
      localPath: `${pauta.id}/media/${item.name}`,
    });
  }

  async removeLocal(
    pauta: PautaRecord,
    item: { name: string },
  ): Promise<void> {
    await this.store.removeLocalMedia(pauta.id, item.name);
    await this.refreshLocalMedia(pauta.id);
  }

  setLocalTarget(event: Event): void {
    this.localSceneTarget.set((event.target as HTMLSelectElement).value);
  }

  formatBytes(bytes: number): string {
    if (!bytes) return '0 KB';
    if (bytes >= 1024 * 1024) return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
    return `${Math.round(bytes / 1024)} KB`;
  }

  async runMediaSearch(): Promise<void> {
    const q =
      this.mediaQueryControl.value.trim() ||
      this.store.activePauta()?.script?.scenes[0]?.visualQueryEn ||
      this.store.activePauta()?.title ||
      '';
    if (!q) return;

    this.mediaError.set(null);
    const res = await this.store.searchMedia(q, this.provider(), this.mediaKind());
    this.searchResults.set(res.assets);
    if (res.error) {
      this.mediaError.set(res.error);
    } else if (!res.assets.length) {
      this.mediaError.set('Nenhum ativo com licença compatível encontrado para esses termos.');
    }
  }

  attachToActiveScene(pautaId: string, asset: MediaAsset): void {
    const sceneId = this.activeSceneId();
    if (!sceneId) return;
    this.store.addSceneMedia(pautaId, sceneId, asset);
  }

  removeAsset(pautaId: string, sceneId: string, assetId: string): void {
    this.store.removeSceneMediaAsset(pautaId, sceneId, assetId);
  }

  removeDetectedName(ev: Event, pautaId: string, sceneId: string, entity: string): void {
    ev.stopPropagation();
    this.store.removeSceneDetectedEntity(pautaId, sceneId, entity);
  }

  moveAsset(pautaId: string, sceneId: string, assetId: string, delta: -1 | 1): void {
    this.store.moveSceneMediaAsset(pautaId, sceneId, assetId, delta);
  }

  clearSceneMedia(ev: Event, pautaId: string, sceneId: string): void {
    ev.stopPropagation();
    this.store.clearAllSceneMedia(pautaId, sceneId);
  }

  setNarrationMode(pautaId: string, mode: 'tts' | 'clipchamp'): void {
    this.store.updateNarrationState(pautaId, {
      mode,
      audioReady: mode === 'tts' ? true : Boolean(this.speech.importedAudioName()),
    });
  }

  onVoiceChange(pautaId: string, ev: Event): void {
    const voiceName = (ev.target as HTMLSelectElement).value;
    this.speech.selectedVoiceName.set(voiceName);
    this.store.updateNarrationState(pautaId, { voiceName, audioReady: true });
  }

  testVoice(pautaId: string): void {
    const scenes = this.store.activePauta()?.script?.scenes ?? [];
    if (!scenes.length) return;
    this.store.updateNarrationState(pautaId, {
      mode: 'tts',
      voiceName: this.speech.selectedVoiceName(),
      audioReady: true,
    });
    this.speech.playScenesTts(scenes, 0, 1.0);
  }

  async copyNarrationText(): Promise<void> {
    const scenes = this.store.activePauta()?.script?.scenes ?? [];
    const text = scenes
      .map((s) => s.narration.normalize('NFC').trim())
      .filter(Boolean)
      .join('\n\n');
    if (!text) return;
    await navigator.clipboard.writeText(text);
    this.copiedScript.set(true);
    setTimeout(() => this.copiedScript.set(false), 2000);
  }

  async onClipchampAudioSelected(pautaId: string, ev: Event): Promise<void> {
    const input = ev.target as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;
    try {
      const info = await this.speech.loadLocalAudioFile(file);
      this.store.updateNarrationState(pautaId, {
        mode: 'clipchamp',
        audioFileName: info.name,
        audioDurationSec: info.durationSec,
        audioReady: true,
      });
    } catch {
      // Error surfaced via speech.lastAudioError
    }
  }
}
