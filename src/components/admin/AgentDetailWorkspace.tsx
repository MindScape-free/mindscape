'use client';

import { useState } from 'react';
import { ArrowLeft, CheckCircle2, History, Play, Plus, RotateCcw, Save, Settings2, SlidersHorizontal, UploadCloud } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  CAPABILITY_META,
  validateAgentDraft,
  type AgentCatalog,
  type AgentRoutingConfig,
  type AnyAgentConfig,
  type AppAgentHistoryEntry,
  type AppAgentRecord,
  type ImageStudioAgentConfig,
} from '@/lib/agent-workspace';

export type DetailTab = 'overview' | 'settings' | 'test' | 'history';

interface AgentDetailWorkspaceProps {
  agent: AppAgentRecord;
  history: AppAgentHistoryEntry[];
  catalog: AgentCatalog;
  persisted: boolean;
  busy: boolean;
  activeTab: DetailTab;
  errorMsg: string;
  statusMsg: string;
  onTabChange: (tab: DetailTab) => void;
  onBackMobile: () => void;
  onOpenCatalog: (tab: 'styles' | 'models' | 'presets') => void;
  onSaveDraft: (draftConfig: AnyAgentConfig, routing: AgentRoutingConfig, name: string) => Promise<void>;
  onTestDraft: (sampleInput: string) => Promise<void>;
  onPublish: () => Promise<void>;
  onTogglePause: () => Promise<void>;
  onRollback: (historyId: string) => Promise<void>;
  onDirtyChange: (dirty: boolean) => void;
}

const field =
  'mt-1 w-full rounded-lg border border-input bg-background px-3 py-2 text-sm text-foreground placeholder:text-zinc-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';

const statusBadgeClass: Record<AppAgentRecord['status'], string> = {
  live: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
  draft: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
  paused: 'bg-zinc-500/20 text-zinc-300 border-zinc-500/30',
};

export function AgentDetailWorkspace({
  agent,
  history,
  catalog,
  persisted,
  busy,
  activeTab,
  errorMsg,
  statusMsg,
  onTabChange,
  onBackMobile,
  onOpenCatalog,
  onSaveDraft,
  onTestDraft,
  onPublish,
  onTogglePause,
  onRollback,
  onDirtyChange,
}: AgentDetailWorkspaceProps) {
  const meta = CAPABILITY_META[agent.capability];
  const [name, setName] = useState(agent.name);
  const [draft, setDraft] = useState<AnyAgentConfig>(agent.draftConfig);
  const [routing, setRouting] = useState<AgentRoutingConfig>(agent.routing);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [dirty, setDirty] = useState(false);
  const [sampleInput, setSampleInput] = useState(meta.defaultTestInput);

  const compatibleModels = catalog.models.filter(m => m.capability === agent.capability);
  const isDraftTested = !dirty && agent.lastTestedRevision === agent.draftRevision && agent.lastTestSummary?.ok !== false;

  function patchDraft(patch: Record<string, unknown>) {
    setDraft(prev => ({ ...prev, ...patch } as AnyAgentConfig));
    setDirty(true);
    onDirtyChange(true);
    setFieldErrors({});
  }

  function patchRouting(patch: Partial<AgentRoutingConfig>) {
    setRouting(prev => ({ ...prev, ...patch }));
    setDirty(true);
    onDirtyChange(true);
  }

  async function handleSave() {
    const errs = validateAgentDraft(agent.capability, draft as unknown as Record<string, unknown>);
    if (Object.keys(errs).length > 0) {
      setFieldErrors(errs);
      onTabChange('settings');
      return;
    }
    await onSaveDraft(draft, routing, name);
    setDirty(false);
    onDirtyChange(false);
  }

  return (
    <div className="min-w-0 space-y-4 rounded-2xl border border-border bg-card p-4 sm:p-5">
      {/* Mobile back button */}
      <div className="lg:hidden">
        <Button type="button" variant="ghost" size="sm" onClick={onBackMobile}>
          <ArrowLeft className="mr-1.5 size-4" aria-hidden="true" />
          Back to agents
        </Button>
      </div>

      {/* Header */}
      <header className="flex flex-wrap items-start justify-between gap-3 border-b border-border pb-4">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="truncate text-lg font-semibold text-foreground">{agent.name}</h2>
            <span className={`rounded-full border px-2.5 py-0.5 text-xs font-medium capitalize ${statusBadgeClass[agent.status]}`}>
              {agent.status}
            </span>
            <span className="rounded-full border border-border bg-muted/40 px-2.5 py-0.5 text-xs text-muted-foreground">
              {meta.label}
            </span>
            {dirty && (
              <span className="rounded-full border border-amber-400/40 bg-amber-400/10 px-2.5 py-0.5 text-xs text-amber-200">
                Unsaved changes
              </span>
            )}
          </div>
          <p className="mt-1 text-xs text-muted-foreground">
            Draft rev {agent.draftRevision}
            {agent.publishedRevision ? ` · Live rev ${agent.publishedRevision}` : ' · Not published yet'}
            {!persisted && ' · Local defaults (database migration pending)'}
          </p>
        </div>

        {/* Consistent Action Bar */}
        <div className="flex flex-wrap items-center gap-2">
          <Button type="button" size="sm" variant="outline" disabled={busy || !dirty || !persisted} onClick={() => void handleSave()}>
            <Save className="mr-1.5 size-3.5" aria-hidden="true" />
            Save draft
          </Button>
          <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => onTabChange('test')}>
            <Play className="mr-1.5 size-3.5" aria-hidden="true" />
            Test draft
          </Button>
          <Button
            type="button"
            size="sm"
            disabled={busy || !isDraftTested || !persisted}
            title={!isDraftTested ? 'Save and pass a test on this exact draft revision before publishing' : undefined}
            onClick={() => void onPublish()}
          >
            <UploadCloud className="mr-1.5 size-3.5" aria-hidden="true" />
            Publish
          </Button>
          {agent.publishedConfig && (
            <Button type="button" size="sm" variant="ghost" disabled={busy || !persisted} onClick={() => void onTogglePause()}>
              {agent.status === 'paused' ? 'Resume' : 'Pause'}
            </Button>
          )}
        </div>
      </header>

      {errorMsg && (
        <div role="alert" className="rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-200">
          {errorMsg}
        </div>
      )}
      {statusMsg && (
        <div role="status" className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-200">
          {statusMsg}
        </div>
      )}

      {/* Workspace Tabs */}
      <nav aria-label="Agent workspace tabs" className="grid grid-cols-4 gap-1 rounded-xl border border-border bg-muted/20 p-1">
        {(
          [
            { id: 'overview', label: 'Overview', Icon: CheckCircle2 },
            { id: 'settings', label: 'Settings', Icon: Settings2 },
            { id: 'test', label: 'Test', Icon: Play },
            { id: 'history', label: 'History', Icon: History },
          ] as const
        ).map(({ id, label, Icon }) => (
          <button
            key={id}
            type="button"
            aria-pressed={activeTab === id}
            onClick={() => onTabChange(id)}
            className={`flex items-center justify-center gap-1.5 rounded-lg px-2.5 py-2 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
              activeTab === id ? 'bg-violet-500/20 text-foreground' : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            <Icon className="size-3.5 shrink-0" aria-hidden="true" />
            <span>{label}</span>
          </button>
        ))}
      </nav>

      {/* Tab 1: Overview */}
      {activeTab === 'overview' && (
        <div className="space-y-4 text-sm">
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="rounded-xl border border-border bg-muted/15 p-3">
              <div className="text-xs text-muted-foreground">Live Status</div>
              <div className="mt-1 font-medium capitalize text-foreground">{agent.status}</div>
              <div className="mt-0.5 text-xs text-muted-foreground">
                {agent.publishedRevision ? `Published rev ${agent.publishedRevision}` : 'No published version'}
              </div>
            </div>
            <div className="rounded-xl border border-border bg-muted/15 p-3">
              <div className="text-xs text-muted-foreground">Draft Verification</div>
              <div className="mt-1 font-medium text-foreground">
                {isDraftTested ? 'Tested & ready' : dirty ? 'Unsaved edits' : 'Needs test before publish'}
              </div>
              <div className="mt-0.5 text-xs text-muted-foreground">
                {agent.lastTestedAt ? `Last tested ${new Date(agent.lastTestedAt).toLocaleString()}` : 'Not tested on this revision'}
              </div>
            </div>
            <div className="rounded-xl border border-border bg-muted/15 p-3">
              <div className="text-xs text-muted-foreground">Active Destinations</div>
              <div className="mt-1 font-medium text-foreground">
                {routing.destinations.length > 0 ? routing.destinations.length : 'None assigned'}
              </div>
              <div className="mt-0.5 truncate text-xs text-muted-foreground">
                {routing.destinations.join(', ') || 'Configure in Settings'}
              </div>
            </div>
          </div>

          <div className="rounded-xl border border-border bg-muted/10 p-4">
            <h3 className="text-sm font-medium text-foreground">Next recommended action</h3>
            <p className="mt-1 text-xs text-muted-foreground">
              {dirty
                ? 'Save your draft changes, then run a test on the saved revision before publishing.'
                : !isDraftTested
                  ? 'Run a live test in the Test tab to verify this draft revision before publishing.'
                  : agent.status === 'draft'
                    ? 'This draft passed testing and is ready to Publish.'
                    : 'This agent is live. Edit fields in Settings to create a new draft revision.'}
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              <Button type="button" size="sm" variant="outline" onClick={() => onTabChange('settings')}>
                Edit settings
              </Button>
              <Button type="button" size="sm" variant="outline" onClick={() => onTabChange('test')}>
                Open test runner
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Tab 2: Settings (Typed Capability Form + Routing + Advanced) */}
      {activeTab === 'settings' && (
        <div className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block text-xs font-medium text-foreground">
              Agent name
              <input
                type="text"
                className={field}
                value={name}
                onChange={e => {
                  setName(e.target.value);
                  setDirty(true);
                  onDirtyChange(true);
                }}
              />
            </label>

            <div>
              <div className="flex items-center justify-between text-xs font-medium text-foreground">
                <span>Primary model (free-tier)</span>
                <button
                  type="button"
                  className="inline-flex items-center gap-0.5 text-primary hover:underline"
                  onClick={() => onOpenCatalog('models')}
                >
                  <Plus className="size-3" aria-hidden="true" /> Add
                </button>
              </div>
              <select
                className={field}
                aria-label="Primary model"
                value={String((draft as { model?: string }).model || '')}
                onChange={e => patchDraft({ model: e.target.value })}
              >
                {compatibleModels.map(m => (
                  <option key={`${m.provider}:${m.id}`} value={m.id}>
                    {m.label} · {m.provider}
                  </option>
                ))}
              </select>
              {fieldErrors.model && <p className="mt-1 text-xs text-red-300">{fieldErrors.model}</p>}
            </div>
          </div>

          {/* Capability-specific typed fields */}
          {agent.capability === 'image_studio' && (() => {
            const img = draft as ImageStudioAgentConfig;
            return (
              <div className="space-y-4">
                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <div className="flex items-center justify-between text-xs font-medium text-foreground">
                      <span>Default style</span>
                      <button
                        type="button"
                        className="inline-flex items-center gap-0.5 text-primary hover:underline"
                        onClick={() => onOpenCatalog('styles')}
                      >
                        <Plus className="size-3" aria-hidden="true" /> Add
                      </button>
                    </div>
                    <select
                      className={field}
                      aria-label="Default style"
                      value={img.defaultStyle}
                      onChange={e => patchDraft({ defaultStyle: e.target.value })}
                    >
                      {catalog.styles.map(s => (
                        <option key={s.value} value={s.value}>{s.label}</option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <div className="flex items-center justify-between text-xs font-medium text-foreground">
                      <span>Default aspect ratio</span>
                      <button
                        type="button"
                        className="inline-flex items-center gap-0.5 text-primary hover:underline"
                        onClick={() => onOpenCatalog('presets')}
                      >
                        <Plus className="size-3" aria-hidden="true" /> Presets
                      </button>
                    </div>
                    <select
                      className={field}
                      aria-label="Default aspect ratio"
                      value={img.defaultAspectRatio}
                      onChange={e => patchDraft({ defaultAspectRatio: e.target.value })}
                    >
                      {catalog.presets.aspectRatios.filter(r => r.enabled).map(r => (
                        <option key={r.value} value={r.value}>{r.label} ({r.value})</option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="flex flex-wrap gap-4">
                  <label className="flex items-center gap-2 text-xs text-foreground">
                    <input
                      type="checkbox"
                      checked={img.enableConceptIdeation}
                      onChange={e => patchDraft({ enableConceptIdeation: e.target.checked })}
                    />
                    3-Concept Ideation
                  </label>
                  <label className="flex items-center gap-2 text-xs text-foreground">
                    <input
                      type="checkbox"
                      checked={img.enableSafetyPreflight}
                      onChange={e => patchDraft({ enableSafetyPreflight: e.target.checked })}
                    />
                    Safety Preflight
                  </label>
                  <label className="flex items-center gap-2 text-xs text-foreground">
                    <input
                      type="checkbox"
                      checked={img.enableAutoStyleSuggestion}
                      onChange={e => patchDraft({ enableAutoStyleSuggestion: e.target.checked })}
                    />
                    Auto-Style Agent
                  </label>
                </div>

                <details className="rounded-xl border border-border bg-muted/10 p-3">
                  <summary className="flex cursor-pointer items-center gap-2 text-xs font-medium text-foreground">
                    <SlidersHorizontal className="size-3.5 text-primary" aria-hidden="true" />
                    Advanced (word limits & custom instructions)
                  </summary>
                  <div className="mt-3 grid gap-3 sm:grid-cols-2">
                    <label className="block text-xs text-foreground">
                      Max prompt words (25–120)
                      <input
                        type="number"
                        min={25}
                        max={120}
                        className={field}
                        value={img.maxPromptWords}
                        onChange={e => patchDraft({ maxPromptWords: Number(e.target.value) })}
                      />
                      {fieldErrors.maxPromptWords && <span className="mt-1 block text-red-300">{fieldErrors.maxPromptWords}</span>}
                    </label>
                    <label className="block text-xs text-foreground">
                      Fallback model
                      <select className={field} value={img.fallbackModel} onChange={e => patchDraft({ fallbackModel: e.target.value })}>
                        <option value="none">None (free-only strict)</option>
                        {compatibleModels.map(m => (
                          <option key={m.id} value={m.id}>{m.label}</option>
                        ))}
                      </select>
                    </label>
                    <label className="block text-xs text-foreground sm:col-span-2">
                      Art direction instructions
                      <textarea rows={2} className={field} value={img.customInstruction} onChange={e => patchDraft({ customInstruction: e.target.value })} />
                    </label>
                    <label className="block text-xs text-foreground sm:col-span-2">
                      Concept ideation instructions
                      <textarea rows={2} className={field} value={img.ideationInstruction} onChange={e => patchDraft({ ideationInstruction: e.target.value })} />
                    </label>
                  </div>
                </details>
              </div>
            );
          })()}

          {/* Routing in Settings */}
          <div className="space-y-2 border-t border-border pt-4">
            <h3 className="text-xs font-medium text-foreground">Routing & Destinations</h3>
            <div className="flex flex-wrap gap-4">
              {meta.destinations.map(dest => {
                const checked = routing.destinations.includes(dest.id);
                return (
                  <label key={dest.id} className="flex items-center gap-2 text-xs text-foreground">
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={e =>
                        patchRouting({
                          destinations: e.target.checked
                            ? [...routing.destinations, dest.id]
                            : routing.destinations.filter(d => d !== dest.id),
                        })
                      }
                    />
                    {dest.label}
                  </label>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Tab 3: Test */}
      {activeTab === 'test' && (
        <div className="space-y-4">
          {dirty && (
            <p className="rounded-lg border border-amber-400/30 bg-amber-400/10 px-3 py-2 text-xs text-amber-200">
              You have unsaved changes. Save draft first so the test verifies the exact revision you plan to publish.
            </p>
          )}
          <label className="block text-xs font-medium text-foreground">
            Sample input
            <textarea
              rows={3}
              className={field}
              placeholder={meta.samplePromptPlaceholder}
              value={sampleInput}
              onChange={e => setSampleInput(e.target.value)}
            />
          </label>
          <Button type="button" size="sm" disabled={busy || dirty || !sampleInput.trim() || !persisted} onClick={() => void onTestDraft(sampleInput)}>
            <Play className="mr-1.5 size-3.5" aria-hidden="true" />
            Run test on rev {agent.draftRevision}
          </Button>

          {agent.lastTestSummary && (
            <div className={`space-y-2 rounded-xl border p-3 text-xs ${agent.lastTestSummary.ok ? 'border-emerald-500/30 bg-emerald-500/5' : 'border-red-500/30 bg-red-500/5'}`}>
              <div className="font-medium text-foreground">{agent.lastTestSummary.summary}</div>
              {agent.lastTestSummary.error && <p className="text-red-300">{agent.lastTestSummary.error}</p>}
              {agent.lastTestSummary.imageUrl && (
                <>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={agent.lastTestSummary.imageUrl} alt="Draft test output" className="max-h-64 rounded-lg border border-border object-contain" />
                </>
              )}
              {agent.lastTestSummary.outputPreview && (
                <pre className="max-h-64 overflow-auto whitespace-pre-wrap rounded-lg bg-background/70 p-2.5 text-xs text-zinc-200">
                  {agent.lastTestSummary.outputPreview}
                </pre>
              )}
            </div>
          )}
        </div>
      )}

      {/* Tab 4: History */}
      {activeTab === 'history' && (
        <div className="space-y-2">
          {history.length === 0 ? (
            <p className="text-xs text-muted-foreground">No published or rolled-back revisions recorded yet.</p>
          ) : (
            history.map(entry => (
              <div key={entry.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-muted/10 px-3 py-2.5 text-xs">
                <div>
                  <span className="font-medium capitalize text-foreground">{entry.action.replace('_', ' ')}</span>
                  <span className="ml-2 text-muted-foreground">Rev {entry.revision}</span>
                  <span className="ml-2 text-muted-foreground">{new Date(entry.createdAt).toLocaleString()}</span>
                </div>
                {(entry.action === 'published' || entry.action === 'rolled_back') && (
                  <Button type="button" size="sm" variant="outline" disabled={busy || !persisted} onClick={() => void onRollback(entry.id)}>
                    <RotateCcw className="mr-1 size-3" aria-hidden="true" />
                    Roll back
                  </Button>
                )}
              </div>
            ))
          )}
        </div>
      )}
    </div>
  );
}
