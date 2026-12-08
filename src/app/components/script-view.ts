import { ChangeDetectionStrategy, Component, computed, inject, output, signal } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import type { ScriptScene, ScriptVersionMode } from '../models/studio.models';
import { StudioStore, extractOrderedEntityNames } from '../services/studio-store';

@Component({
  selector: 'app-script-view',
  imports: [MatIconModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (store.activePauta(); as pauta) {
      <div class="space-y-6">
        <!-- Análise da pauta: formato, tom, fatos e ângulo (Motor de Retenção) -->
        <section class="rounded-xl border border-white/10 bg-[#111620] p-6">
          <div class="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 class="text-lg font-semibold text-slate-100">Análise da pauta</h2>
              <p class="mt-1 text-xs text-slate-400">
                A IA investiga a pauta e decide o formato narrativo e o tom antes do roteiro.
                Tudo o que aparece aqui é usado na geração.
              </p>
            </div>
            <button
              type="button"
              (click)="store.analyzePautaWithAi(pauta.id)"
              [disabled]="store.rerunAnalysisBusy() || store.scriptBusy()"
              class="inline-flex items-center gap-1.5 rounded-lg border border-white/15 px-3 py-2 text-xs text-slate-200 hover:bg-white/5 disabled:opacity-40"
            >
              <mat-icon class="text-[16px]">{{ store.rerunAnalysisBusy() ? 'hourglass_top' : 'travel_explore' }}</mat-icon>
              <span>{{ store.rerunAnalysisBusy() ? 'Analisando…' : (pauta.radar?.analise ? 'Reanalisar' : 'Analisar pauta') }}</span>
            </button>
          </div>

          @if (pauta.radar?.analise; as analise) {
            <div class="mt-3 flex flex-wrap items-center gap-2 text-[11px]">
              @if (pauta.radar?.formato) {
                <span class="rounded border border-white/15 px-1.5 py-0.5 text-slate-300">
                  formato: {{ formatLabel(pauta.radar!.formato!) }}
                </span>
              }
              @if (pauta.radar?.personalidade) {
                <span class="rounded border border-white/15 px-1.5 py-0.5 text-slate-300">
                  tom: {{ personalityLabel(pauta.radar!.personalidade!) }}
                </span>
              }
              @for (tecnica of pauta.radar?.tecnicas ?? []; track tecnica) {
                <span class="rounded bg-white/5 px-1.5 py-0.5 text-slate-400">{{ tecnica }}</span>
              }
            </div>

            @if (analise.angulo) {
              <p class="mt-3 text-sm leading-relaxed text-slate-200">
                <span class="text-[#e59a38]">Ângulo:</span> {{ analise.angulo }}
              </p>
            }
            @if (analise.gancho) {
              <p class="mt-1 text-sm leading-relaxed text-slate-300">
                <span class="text-[#e59a38]">Gancho sugerido:</span> {{ analise.gancho }}
              </p>
            }

            <div class="mt-3 grid gap-3 md:grid-cols-2">
              @if (analise.fatos?.length) {
                <div class="rounded-lg border border-emerald-500/20 bg-emerald-500/5 p-3">
                  <p class="text-[11px] font-semibold text-emerald-300">Fatos sustentados</p>
                  <ul class="mt-1 space-y-1 text-[11px] leading-relaxed text-slate-300">
                    @for (fato of analise.fatos; track fato) {
                      <li>• {{ fato }}</li>
                    }
                  </ul>
                </div>
              }
              @if (analise.incertos?.length) {
                <div class="rounded-lg border border-amber-500/20 bg-amber-500/5 p-3">
                  <p class="text-[11px] font-semibold text-amber-300">Em aberto (não afirmar)</p>
                  <ul class="mt-1 space-y-1 text-[11px] leading-relaxed text-slate-300">
                    @for (item of analise.incertos; track item) {
                      <li>• {{ item }}</li>
                    }
                  </ul>
                </div>
              }
            </div>
          } @else {
            <p class="mt-3 text-xs text-slate-500">
              Sem análise ainda. Clique em <strong>Analisar pauta</strong> depois de reunir fontes no
              dossiê — é isso que define formato, tom e ângulo do roteiro.
            </p>
          }
        </section>

        <!-- Barra de Geração Gemini e Controle de Cota Gratuita -->
        <section class="rounded-xl border border-white/10 bg-[#111620] p-6">
          <div class="flex flex-wrap items-start justify-between gap-4 border-b border-white/10 pb-4">
            <div>
              <h1 class="text-xl font-semibold text-slate-50">Roteiro em cenas com vínculo de fontes</h1>
              <p class="mt-1 text-xs leading-relaxed text-slate-400">
                Antes de gerar, o trecho da matéria e as evidências do dossiê são enviados exclusivamente ao Gemini ({{ store.configStatus().activeModel }}). O roteiro permanece editável e nunca é publicado automaticamente.
              </p>
            </div>

            <div class="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                (click)="store.toggleGeminiProvider()"
                class="inline-flex items-center gap-1.5 rounded-lg border border-white/15 px-3 py-2 text-xs font-medium text-slate-300 hover:bg-white/5 whitespace-nowrap shrink-0"
              >
                <mat-icon class="text-[16px]">{{ store.geminiDisabledByUser() ? 'toggle_off' : 'toggle_on' }}</mat-icon>
                <span>{{ store.geminiDisabledByUser() ? 'Gemini pausado' : 'Gemini ativo (faixa gratuita)' }}</span>
              </button>
            </div>
          </div>

          @if (store.aiConfig(); as ia) {
            <div class="mt-3 flex flex-wrap items-center gap-2 rounded-lg border border-white/10 bg-[#0a0d12] px-3 py-2 text-[11px] text-slate-300">
              <span class="font-semibold text-slate-200">IA</span>
              <select
                (change)="onModeloIaChange($event)"
                [value]="ia.textModel"
                class="rounded border border-white/10 bg-[#111620] px-2 py-1 text-[11px] text-slate-200"
                title="Modelo de texto usado no roteiro e nas análises"
              >
                @for (modelo of ia.models; track modelo) {
                  <option [value]="modelo">{{ modelo }}</option>
                }
                @if (!ia.models.includes(ia.textModel)) {
                  <option [value]="ia.textModel">{{ ia.textModel }}</option>
                }
              </select>
              <input
                #modeloLivre
                type="text"
                placeholder="outro modelo"
                class="w-40 rounded border border-white/10 bg-[#111620] px-2 py-1 text-[11px] text-slate-200 placeholder:text-slate-500"
              />
              <button
                type="button"
                (click)="store.salvarModeloIa(modeloLivre.value || ia.textModel)"
                class="rounded border border-white/15 px-2 py-1 font-semibold text-slate-200 hover:bg-white/10"
              >
                Salvar
              </button>
              <button
                type="button"
                (click)="store.testarModeloIa(modeloLivre.value || ia.textModel)"
                [disabled]="store.aiTestBusy()"
                class="rounded border border-white/15 px-2 py-1 font-semibold text-slate-200 hover:bg-white/10 disabled:opacity-50"
              >
                {{ store.aiTestBusy() ? 'Testando…' : 'Testar' }}
              </button>
              @if (store.aiTestResult(); as teste) {
                <span [class.text-emerald-300]="teste.ok" [class.text-red-300]="!teste.ok">
                  {{ teste.ok ? 'ok · ' + teste.latencyMs + ' ms' : (teste.message || 'falhou') }}
                </span>
              }
              <span class="ml-auto text-slate-500">
                modelo: {{ ia.textModel }} · origem: {{ ia.origem }}
                @if (ia.lastGoodModel) {
                  · último bom: {{ ia.lastGoodModel }}
                }
              </span>
            </div>
          }

          <div class="mt-4 flex flex-wrap items-center justify-between gap-4">
            <!-- Seletor de versão: rápido (retém), curto ou expandido -->
            <div class="flex items-center gap-1 rounded-lg bg-[#0a0d12] p-1 border border-white/10">
              <button
                type="button"
                (click)="selectedMode.set('rapido')"
                class="rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0"
                [class.bg-[#e59a38]]="selectedMode() === 'rapido'"
                [class.text-[#0a0d12]]="selectedMode() === 'rapido'"
                [class.text-slate-300]="selectedMode() !== 'rapido'"
                title="4 cenas, 100–125 palavras, ~40 s: melhor retenção"
              >
                Rápido (38–48 s)
              </button>
              <button
                type="button"
                (click)="selectedMode.set('short')"
                class="rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0"
                [class.bg-[#e59a38]]="selectedMode() === 'short'"
                [class.text-[#0a0d12]]="selectedMode() === 'short'"
                [class.text-slate-300]="selectedMode() !== 'short'"
              >
                Curto (45–58 s)
              </button>
              <button
                type="button"
                (click)="selectedMode.set('expanded')"
                class="rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0"
                [class.bg-[#e59a38]]="selectedMode() === 'expanded'"
                [class.text-[#0a0d12]]="selectedMode() === 'expanded'"
                [class.text-slate-300]="selectedMode() !== 'expanded'"
              >
                Monetizável (60–75 s)
              </button>
            </div>

            <div class="flex flex-wrap items-center gap-2.5 shrink-0">
              <button
                type="button"
                (click)="store.createBlankManualScript(pauta.id, selectedMode())"
                class="inline-flex items-center gap-1.5 rounded-lg border border-white/15 px-3.5 py-2 text-xs font-medium text-slate-200 hover:bg-white/5 whitespace-nowrap shrink-0"
              >
                <mat-icon class="text-[16px]">note_add</mat-icon>
                <span>Criar roteiro manual</span>
              </button>
              <button
                type="button"
                (click)="store.buildDraftFromDossier(pauta.id, selectedMode())"
                class="inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold whitespace-nowrap shrink-0 transition-colors"
                [class.bg-[#e59a38]]="!store.configStatus().geminiConfigured || store.geminiDisabledByUser()"
                [class.text-[#0a0d12]]="!store.configStatus().geminiConfigured || store.geminiDisabledByUser()"
                [class.hover:bg-[#f0aa4b]]="!store.configStatus().geminiConfigured || store.geminiDisabledByUser()"
                [class.border]="store.configStatus().geminiConfigured && !store.geminiDisabledByUser()"
                [class.border-white/15]="store.configStatus().geminiConfigured && !store.geminiDisabledByUser()"
                [class.text-slate-200]="store.configStatus().geminiConfigured && !store.geminiDisabledByUser()"
                [class.hover:bg-white/5]="store.configStatus().geminiConfigured && !store.geminiDisabledByUser()"
              >
                <mat-icon class="text-[16px]">playlist_add_check</mat-icon>
                <span>Montar rascunho do dossiê</span>
              </button>
              @if (store.configStatus().geminiConfigured) {
                <button
                  type="button"
                  (click)="store.generateScriptWithGemini(pauta.id, selectedMode())"
                  [disabled]="store.scriptBusy() || store.geminiDisabledByUser()"
                  class="inline-flex items-center gap-1.5 rounded-lg bg-[#e59a38] px-4 py-2 text-xs font-semibold text-[#0a0d12] hover:bg-[#f0aa4b] disabled:opacity-45 whitespace-nowrap shrink-0"
                >
                  <mat-icon class="text-[16px]">auto_stories</mat-icon>
                  <span>{{ store.scriptBusy() ? (store.scriptAttempt() > 0 ? 'Tentativa ' + store.scriptAttempt() + ' de 6...' : 'Gerando com Gemini...') : 'Gerar roteiro com Gemini' }}</span>
                </button>
              }
            </div>

            @if (store.scriptBusy() && store.scriptAttempt() > 0) {
              <div class="mt-3 flex flex-wrap items-center gap-3 rounded-lg border border-white/10 bg-[#0a0d12] px-4 py-2.5 text-xs text-slate-300">
                <span class="font-semibold text-slate-100">Tentativa {{ store.scriptAttempt() }} de 6</span>
                @if (store.scriptRetryIn() > 0) {
                  <span>· o Gemini não respondeu, nova tentativa em {{ store.scriptRetryIn() }}s</span>
                } @else {
                  <span>· aguardando resposta do Gemini…</span>
                }
                <button
                  type="button"
                  (click)="store.cancelScriptGeneration()"
                  class="ml-auto rounded border border-red-500/40 px-3 py-1 text-[11px] font-semibold text-red-300 hover:bg-red-950/40"
                >
                  Cancelar
                </button>
              </div>
            }

            @if (store.scriptEsgotado()) {
              <div class="mt-3 rounded-lg border border-amber-500/30 bg-amber-950/20 px-4 py-3 text-xs text-amber-100">
                <p class="mb-2">
                  O Gemini não respondeu depois de 6 tentativas. O dossiê abaixo já vem com
                  <strong>links das fontes e instruções prontas</strong> para gerar o roteiro em outra IA.
                </p>
                <div class="flex flex-wrap gap-2">
                  <button
                    type="button"
                    (click)="store.gerarExternamente(pauta.id)"
                    class="inline-flex items-center gap-1.5 rounded-lg bg-[#e59a38] px-3 py-1.5 text-[11px] font-semibold text-[#0a0d12] hover:bg-[#f0aa4b]"
                  >
                    <mat-icon class="text-[14px]">download</mat-icon>
                    Gerar externamente
                  </button>
                  <button
                    type="button"
                    (click)="store.copiarDossie(pauta.id)"
                    class="inline-flex items-center gap-1.5 rounded-lg border border-white/15 px-3 py-1.5 text-[11px] font-semibold text-slate-200 hover:bg-white/5"
                  >
                    <mat-icon class="text-[14px]">content_copy</mat-icon>
                    Copiar dossiê
                  </button>
                </div>
              </div>
            }
          </div>

          @if (!store.configStatus().geminiConfigured) {
            <div class="mt-4 rounded-lg border border-white/10 bg-[#0a0d12] px-4 py-3 text-xs text-slate-300">
              Geração automática por IA Gemini indisponível neste servidor no momento. Use <strong>Montar rascunho do dossiê</strong> para estruturar as cenas diretamente a partir das fontes apuradas, ou edite manualmente e teste a prévia 9:16.
            </div>
          }
          @if (store.configStatus().geminiQuotaPaused) {
            <div class="mt-4 rounded-lg border border-amber-500/30 bg-amber-950/20 px-4 py-3 text-xs text-amber-200">
              Chamadas Gemini em pausa temporária após limite 429 para respeitar a cota gratuita. Use "Montar rascunho do dossiê" ou edite manualmente enquanto aguarda.
            </div>
          }
        </section>

        @if (pauta.script; as script) {
          <!-- Métricas de leitura e ações -->
          <section class="rounded-xl border border-white/10 bg-[#111620] p-6 space-y-5">
            <div class="flex flex-wrap items-center justify-between gap-4 border-b border-white/10 pb-4">
              <div class="flex flex-wrap items-center gap-4 text-xs text-slate-300 font-mono-tabular">
                <span>{{ totalWords() }} palavras</span>
                <span aria-hidden="true">·</span>
                <span>~{{ estimatedSeconds() }}s a 130 pal/min</span>
                <span aria-hidden="true">·</span>
                <span>{{ script.scenes.length }} cenas</span>
                <span aria-hidden="true">·</span>
                <span class="text-slate-400">Modelo: {{ script.modelUsed }}</span>
              </div>

              @if (script.format || script.personality || script.retention) {
                <div class="mt-2 flex flex-wrap items-center gap-2 text-[11px]">
                  @if (script.format) {
                    <span class="rounded border border-white/15 px-1.5 py-0.5 text-slate-300">
                      formato: {{ formatLabel(script.format) }}
                    </span>
                  }
                  @if (script.personality) {
                    <span class="rounded border border-white/15 px-1.5 py-0.5 text-slate-300">
                      tom: {{ personalityLabel(script.personality) }}
                    </span>
                  }
                  @if (script.retention; as retention) {
                    <span
                      class="rounded px-1.5 py-0.5"
                      [class.bg-emerald-500/15]="retention.aprovado"
                      [class.text-emerald-300]="retention.aprovado"
                      [class.bg-amber-500/15]="!retention.aprovado"
                      [class.text-amber-200]="!retention.aprovado"
                      [title]="retention.problemas.join(' · ')"
                    >
                      {{ retention.aprovado ? 'retenção aprovada' : 'retenção: revisar' }}
                      @if (retention.reescrito) { · reescrito }
                    </span>
                  }
                </div>
              }

              <div class="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  (click)="addScene(pauta.id)"
                  class="inline-flex items-center gap-1.5 rounded-lg border border-white/15 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-white/5 whitespace-nowrap shrink-0"
                >
                  <mat-icon class="text-[16px]">add</mat-icon>
                  <span>Adicionar cena</span>
                </button>
                <button
                  type="button"
                  (click)="goToMedia.emit()"
                  class="inline-flex items-center gap-1.5 rounded-lg bg-[#e59a38] px-4 py-1.5 text-xs font-semibold text-[#0a0d12] hover:bg-[#f0aa4b] whitespace-nowrap shrink-0"
                >
                  <mat-icon class="text-[16px]">perm_media</mat-icon>
                  <span>Selecionar mídia e voz</span>
                </button>
              </div>
            </div>

            <!-- Campos gerais do roteiro -->
            <div class="grid grid-cols-1 gap-4 md:grid-cols-2">
              <div>
                <label class="block text-xs font-medium text-slate-300">Título sugerido do Short</label>
                <input
                  type="text"
                  [value]="script.suggestedTitle"
                  (input)="updateTopField(pauta.id, 'suggestedTitle', $event)"
                  class="mt-1 w-full rounded-lg border border-white/10 bg-[#0a0d12] px-3 py-2 text-sm text-slate-100 focus:border-[#e59a38] focus:outline-none"
                />
              </div>
              <div>
                <label class="block text-xs font-medium text-slate-300">Ressalva de incerteza / apuração</label>
                <input
                  type="text"
                  [value]="script.uncertaintyNote"
                  (input)="updateTopField(pauta.id, 'uncertaintyNote', $event)"
                  placeholder="Registre limites ou pontos sem confirmação..."
                  class="mt-1 w-full rounded-lg border border-white/10 bg-[#0a0d12] px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500 focus:border-[#e59a38] focus:outline-none"
                />
              </div>
            </div>

            <!-- Lista de cenas editáveis -->
            <div class="space-y-4">
              @for (scene of script.scenes; track scene.id) {
                <div class="rounded-lg border border-white/10 bg-[#0a0d12] p-4 space-y-3">
                  <div class="flex flex-wrap items-center justify-between gap-3">
                    <div class="flex items-center gap-3 text-xs font-mono-tabular">
                      <span class="font-semibold text-[#e59a38]">Cena {{ scene.order }}</span>
                      <label class="inline-flex items-center gap-1.5 text-slate-400">
                        <span>Duração (s):</span>
                        <input
                          type="number"
                          min="3"
                          max="25"
                          [value]="scene.durationSec"
                          (input)="updateSceneNumber(pauta.id, scene.id, 'durationSec', $event)"
                          class="w-16 rounded border border-white/10 bg-[#111620] px-2 py-1 text-xs text-slate-100 font-mono-tabular focus:border-[#e59a38] focus:outline-none"
                        />
                      </label>
                      <label class="inline-flex items-center gap-1.5 text-slate-400">
                        <span>Avatar:</span>
                        <select
                          [value]="scene.avatarMode"
                          (change)="updateSceneSelect(pauta.id, scene.id, 'avatarMode', $event)"
                          class="rounded border border-white/10 bg-[#111620] px-2 py-1 text-xs text-slate-100 focus:border-[#e59a38] focus:outline-none"
                        >
                          <option value="full">Tela cheia</option>
                          <option value="pip">PiP sobre mídia</option>
                          <option value="hidden">Oculto (B-roll)</option>
                        </select>
                      </label>
                      <label class="inline-flex items-center gap-1.5 text-slate-400">
                        <span>Expressão:</span>
                        <select
                          [value]="scene.avatarExpression"
                          (change)="updateSceneSelect(pauta.id, scene.id, 'avatarExpression', $event)"
                          class="rounded border border-white/10 bg-[#111620] px-2 py-1 text-xs text-slate-100 focus:border-[#e59a38] focus:outline-none"
                        >
                          <option value="neutral">Neutra</option>
                          <option value="explaining">Explicativa</option>
                          <option value="alert">Alerta</option>
                          <option value="closing">Encerramento</option>
                        </select>
                      </label>
                    </div>

                    <button
                      type="button"
                      (click)="removeScene(pauta.id, scene.id)"
                      [disabled]="script.scenes.length <= 1"
                      class="inline-flex items-center gap-1 rounded px-2 py-1 text-xs text-slate-400 hover:bg-red-950/40 hover:text-red-300 disabled:opacity-30"
                    >
                      <mat-icon class="text-[15px]">delete_outline</mat-icon>
                      <span>Remover</span>
                    </button>
                  </div>

                  <div>
                    <label class="block text-xs text-slate-400">Texto da narração (pt-BR)</label>
                    <textarea
                      rows="2"
                      [value]="scene.narration"
                      (input)="updateSceneText(pauta.id, scene.id, 'narration', $event)"
                      class="mt-1 w-full rounded-lg border border-white/10 bg-[#111620] px-3 py-2 text-sm leading-relaxed text-slate-100 focus:border-[#e59a38] focus:outline-none"
                    ></textarea>
                  </div>

                  <div class="grid grid-cols-1 gap-3 md:grid-cols-3">
                    <div>
                      <label class="block text-xs text-slate-400">Busca visual (PT)</label>
                      <input
                        type="text"
                        [value]="scene.visualQueryPt"
                        (input)="updateSceneText(pauta.id, scene.id, 'visualQueryPt', $event)"
                        class="mt-1 w-full rounded border border-white/10 bg-[#111620] px-2.5 py-1.5 text-xs text-slate-200 focus:border-[#e59a38] focus:outline-none"
                      />
                    </div>
                    <div>
                      <label class="block text-xs text-slate-400">Busca visual (EN)</label>
                      <input
                        type="text"
                        [value]="scene.visualQueryEn"
                        (input)="updateSceneText(pauta.id, scene.id, 'visualQueryEn', $event)"
                        class="mt-1 w-full rounded border border-white/10 bg-[#111620] px-2.5 py-1.5 text-xs text-slate-200 focus:border-[#e59a38] focus:outline-none"
                      />
                    </div>
                    <div>
                      <label class="block text-xs text-slate-400">Notas de pronúncia</label>
                      <input
                        type="text"
                        [value]="scene.pronunciationNotes"
                        (input)="updateSceneText(pauta.id, scene.id, 'pronunciationNotes', $event)"
                        placeholder="Siglas, nomes próprios..."
                        class="mt-1 w-full rounded border border-white/10 bg-[#111620] px-2.5 py-1.5 text-xs text-slate-200 placeholder:text-slate-600 focus:border-[#e59a38] focus:outline-none"
                      />
                    </div>
                  </div>

                  @if (scene.detectedEntities?.length) {
                    <div class="flex flex-wrap items-center gap-2 pt-0.5">
                      <span class="text-[11px] text-slate-400">Nomes na ordem do roteiro:</span>
                      @for (entity of scene.detectedEntities!; track entity) {
                        <div class="relative inline-flex items-center">
                          <span class="rounded border border-white/10 bg-[#111620] pl-2.5 pr-3.5 py-0.5 text-[11px] text-slate-200">
                            {{ entity }}
                          </span>
                          <button
                            type="button"
                            [attr.aria-label]="'Remover nome ' + entity"
                            title="Remover nome sugerido"
                            (click)="store.removeSceneDetectedEntity(pauta.id, scene.id, entity)"
                            class="absolute -top-1.5 -right-1.5 flex h-3.5 w-3.5 items-center justify-center rounded-full border border-white/15 bg-[#1a2232] text-slate-300 hover:border-red-400 hover:bg-red-950 hover:text-red-200"
                          >
                            <mat-icon class="!h-[10px] !w-[10px] !text-[10px] !leading-[10px]">close</mat-icon>
                          </button>
                        </div>
                      }
                    </div>
                  }

                  <!-- Vínculo obrigatório de fontes do dossiê -->
                  <div class="pt-1">
                    <div class="text-xs text-slate-400 mb-1.5">
                      Fontes vinculadas nesta cena ({{ scene.sourceIds.length }} selecionadas):
                    </div>
                    @if (pauta.dossier.sources.length === 0) {
                      <p class="text-xs text-red-300">
                        Nenhuma fonte disponível no dossiê para vincular.
                      </p>
                    } @else {
                      <div class="flex flex-wrap gap-1.5">
                        @for (src of pauta.dossier.sources; track src.id) {
                          <button
                            type="button"
                            (click)="toggleSceneSource(pauta.id, scene.id, src.id)"
                            [title]="src.title"
                            class="rounded-md border px-2.5 py-1 text-xs font-mono-tabular transition-colors whitespace-nowrap shrink-0"
                            [class.border-[#e59a38]]="scene.sourceIds.includes(src.id)"
                            [class.bg-[#e59a38]/15]="scene.sourceIds.includes(src.id)"
                            [class.text-[#f5c273]]="scene.sourceIds.includes(src.id)"
                            [class.border-white/10]="!scene.sourceIds.includes(src.id)"
                            [class.text-slate-400]="!scene.sourceIds.includes(src.id)"
                          >
                            {{ src.id }} · {{ src.domain }}
                          </button>
                        }
                      </div>
                    }
                  </div>
                </div>
              }
            </div>
          </section>
        } @else {
          <div class="rounded-xl border border-white/10 bg-[#111620] p-10 text-center">
            <p class="text-sm text-slate-300">Nenhum roteiro criado para esta pauta ainda.</p>
            <p class="mt-1 text-xs text-slate-400">
              Use "Montar rascunho do dossiê"{{ store.configStatus().geminiConfigured ? ', "Gerar roteiro com Gemini"' : '' }} ou "Criar roteiro manual" acima.
            </p>
          </div>
        }
      </div>
    } @else {
      <div class="rounded-xl border border-white/10 bg-[#111620] p-12 text-center">
        <p class="text-sm text-slate-300">Selecione uma pauta na fila ou cadastre uma nova URL.</p>
      </div>
    }
  `,
})
export class ScriptView {
  readonly store = inject(StudioStore);
  readonly goToMedia = output<void>();
  readonly selectedMode = signal<ScriptVersionMode>('rapido');

  /** Troca o modelo de IA direto no seletor (salva em ai.json e aplica na hora). */
  onModeloIaChange(event: Event): void {
    const valor = (event.target as HTMLSelectElement).value;
    void this.store.salvarModeloIa(valor);
  }


  readonly totalWords = computed(() => {
    const scenes = this.store.activePauta()?.script?.scenes ?? [];
    return scenes
      .map((s) => s.narration.trim())
      .join(' ')
      .split(/\s+/)
      .filter(Boolean).length;
  });

  readonly estimatedSeconds = computed(() => Math.round((this.totalWords() / 130) * 60));

  updateTopField(pautaId: string, field: 'suggestedTitle' | 'uncertaintyNote', ev: Event): void {
    const val = (ev.target as HTMLInputElement).value;
    this.store.updateScript(pautaId, (sc) => ({ ...sc, [field]: val }));
  }

  updateSceneText(
    pautaId: string,
    sceneId: string,
    field: 'narration' | 'visualQueryPt' | 'visualQueryEn' | 'pronunciationNotes',
    ev: Event,
  ): void {
    const val = (ev.target as HTMLInputElement | HTMLTextAreaElement).value;
    const pautaTitle = this.store.activePauta()?.title ?? '';
    this.store.updateScript(pautaId, (sc) => ({
      ...sc,
      scenes: sc.scenes.map((item) => {
        if (item.id !== sceneId) return item;
        if (field !== 'narration') {
          return { ...item, [field]: val };
        }
        const ignored = new Set((item.ignoredEntities ?? []).map((x) => x.trim().toLowerCase()));
        const ordered = extractOrderedEntityNames(val, pautaTitle).filter(
          (name) => !ignored.has(name.trim().toLowerCase()),
        );
        return {
          ...item,
          narration: val,
          detectedEntities: ordered,
        };
      }),
    }));
  }

  updateSceneNumber(pautaId: string, sceneId: string, field: 'durationSec', ev: Event): void {
    const parsed = Number((ev.target as HTMLInputElement).value);
    const val = Number.isFinite(parsed) ? Math.max(3, Math.min(30, parsed)) : 6;
    this.store.updateScript(pautaId, (sc) => ({
      ...sc,
      scenes: sc.scenes.map((item) => (item.id === sceneId ? { ...item, [field]: val } : item)),
    }));
  }

  updateSceneSelect(
    pautaId: string,
    sceneId: string,
    field: 'avatarMode' | 'avatarExpression',
    ev: Event,
  ): void {
    const val = (ev.target as HTMLSelectElement).value;
    this.store.updateScript(pautaId, (sc) => ({
      ...sc,
      scenes: sc.scenes.map((item) =>
        item.id === sceneId
          ? {
              ...item,
              [field]: val as ScriptScene['avatarMode'] & ScriptScene['avatarExpression'],
            }
          : item,
      ),
    }));
  }

  toggleSceneSource(pautaId: string, sceneId: string, sourceId: string): void {
    this.store.updateScript(pautaId, (sc) => ({
      ...sc,
      scenes: sc.scenes.map((item) => {
        if (item.id !== sceneId) return item;
        const exists = item.sourceIds.includes(sourceId);
        return {
          ...item,
          sourceIds: exists
            ? item.sourceIds.filter((id) => id !== sourceId)
            : [...item.sourceIds, sourceId],
        };
      }),
    }));
  }

  addScene(pautaId: string): void {
    this.store.updateScript(pautaId, (sc) => {
      const nextOrder = sc.scenes.length + 1;
      const newScene: ScriptScene = {
        id: `scene-${Date.now()}-${nextOrder}`,
        order: nextOrder,
        durationSec: 6,
        narration: '',
        pronunciationNotes: '',
        visualQueryPt: sc.scenes[0]?.visualQueryPt ?? 'notícia Brasil',
        visualQueryEn: sc.scenes[0]?.visualQueryEn ?? 'news editorial',
        avatarMode: 'pip',
        avatarExpression: 'explaining',
        sourceIds: sc.scenes[0]?.sourceIds ?? [],
        isDocumentaryMedia: false,
      };
      return { ...sc, scenes: [...sc.scenes, newScene] };
    });
  }

  removeScene(pautaId: string, sceneId: string): void {
    this.store.updateScript(pautaId, (sc) => {
      const remaining = sc.scenes
        .filter((item) => item.id !== sceneId)
        .map((item, idx) => ({ ...item, order: idx + 1 }));
      return { ...sc, scenes: remaining };
    });
  }

  /** Rótulos do Motor de Retenção (formato e tom). */
  formatLabel(format: string): string {
    const labels: Record<string, string> = {
      noticia: 'notícia',
      minidocumentario: 'minidocumentário',
      curiosidade: 'curiosidade explicativa',
      investigativa: 'história investigativa',
      descoberta: 'narrativa de descoberta',
    };
    return labels[format] ?? format;
  }

  personalityLabel(personality: string): string {
    const labels: Record<string, string> = {
      documentario: 'documentário',
      misterioso: 'misterioso',
      impactante: 'impactante',
      explicativo: 'explicativo',
      jornalistico: 'jornalístico',
    };
    return labels[personality] ?? personality;
  }
}
