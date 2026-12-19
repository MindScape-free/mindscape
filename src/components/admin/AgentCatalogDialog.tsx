'use client';

import { useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import type { AgentCapability, AgentCatalog } from '@/lib/agent-workspace';
import { slugifyStyleValue } from '@/lib/image-agent-config';

interface AgentCatalogDialogProps {
  isOpen: boolean;
  initialTab?: 'styles' | 'models' | 'presets';
  catalog: AgentCatalog;
  connectedProviders: { cloudflare: boolean; pollinations: boolean; openrouter: boolean };
  onClose: () => void;
  onSave: (next: AgentCatalog) => Promise<void>;
}

const field =
  'h-9 w-full rounded-lg border border-input bg-background px-2.5 text-sm text-foreground placeholder:text-zinc-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';

export function AgentCatalogDialog({
  isOpen,
  initialTab = 'styles',
  catalog,
  connectedProviders,
  onClose,
  onSave,
}: AgentCatalogDialogProps) {
  const [tab, setTab] = useState<'styles' | 'models' | 'presets'>(initialTab);
  const [draft, setDraft] = useState<AgentCatalog>(catalog);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const [styleLabel, setStyleLabel] = useState('');
  const [styleHint, setStyleHint] = useState('');

  const [modelCap, setModelCap] = useState<AgentCapability>('image_studio');
  const [modelId, setModelId] = useState('');
  const [modelLabel, setModelLabel] = useState('');

  const [chipLabel, setChipLabel] = useState('');
  const [chipText, setChipText] = useState('');

  function addStyle() {
    const label = styleLabel.trim().slice(0, 32);
    const value = slugifyStyleValue(label);
    if (!label || !value) return;
    if (draft.styles.some(s => s.value.toLowerCase() === value.toLowerCase())) {
      setError(`Style "${label}" already exists.`);
      return;
    }
    setError('');
    setDraft(prev => ({
      ...prev,
      styles: [
        ...prev.styles,
        styleHint.trim() ? { value, label, promptHint: styleHint.trim().slice(0, 240) } : { value, label },
      ],
    }));
    setStyleLabel('');
    setStyleHint('');
  }

  function addModel() {
    const id = modelId.trim().slice(0, 120);
    const label = modelLabel.trim().slice(0, 80);
    if (!id || !label) return;
    const provider = 'cloudflare-workers-ai' as const;
    const connected = connectedProviders.cloudflare;
    if (!connected) {
      setError(`Provider "${provider}" is not connected on this server.`);
      return;
    }
    if (draft.models.some(m => m.capability === modelCap && m.provider === provider && m.id === id)) {
      setError('That model is already in the catalog.');
      return;
    }
    setError('');
    setDraft(prev => ({
      ...prev,
      models: [...prev.models, { id, label, provider, capability: modelCap, freeOnly: true }],
    }));
    setModelId('');
    setModelLabel('');
  }

  function addChip() {
    const label = chipLabel.trim().slice(0, 32);
    const text = chipText.trim().slice(0, 120);
    if (!label || !text) return;
    setError('');
    setDraft(prev => ({
      ...prev,
      presets: {
        ...prev.presets,
        quickChips: [...prev.presets.quickChips, { label, text }],
      },
    }));
    setChipLabel('');
    setChipText('');
  }

  async function handleSave() {
    setSaving(true);
    setError('');
    try {
      await onSave(draft);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save catalog.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog open={isOpen} onOpenChange={open => { if (!open) onClose(); }}>
      <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Shared Agent Catalog</DialogTitle>
          <DialogDescription>
            Manage Styles, free-tier Models, and Presets. Adding an option makes it available in Settings without changing live defaults.
          </DialogDescription>
        </DialogHeader>

        <div className="flex gap-1 rounded-lg border border-border bg-muted/20 p-1">
          {(['styles', 'models', 'presets'] as const).map(t => (
            <button
              key={t}
              type="button"
              aria-pressed={tab === t}
              onClick={() => setTab(t)}
              className={`flex-1 rounded-md px-3 py-1.5 text-xs font-medium capitalize transition-colors ${
                tab === t ? 'bg-violet-500/20 text-foreground' : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              {t}
            </button>
          ))}
        </div>

        {error && (
          <p role="alert" className="rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-200">
            {error}
          </p>
        )}

        {tab === 'styles' && (
          <div className="space-y-3">
            <div className="grid max-h-56 gap-2 overflow-y-auto sm:grid-cols-2">
              {draft.styles.map(s => (
                <div key={s.value} className="flex items-start justify-between gap-2 rounded-lg border border-border bg-muted/15 p-2 text-xs">
                  <div className="min-w-0">
                    <div className="font-medium text-foreground">{s.label}</div>
                    <div className="truncate text-[11px] text-muted-foreground">{s.value}</div>
                  </div>
                  {s.value !== 'none' && (
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      className="h-6 px-1.5"
                      aria-label={`Remove style ${s.label}`}
                      onClick={() => setDraft(p => ({ ...p, styles: p.styles.filter(x => x.value !== s.value) }))}
                    >
                      <Trash2 className="size-3.5" aria-hidden="true" />
                    </Button>
                  )}
                </div>
              ))}
            </div>
            <div className="grid gap-2 sm:grid-cols-[1fr_1.4fr_auto]">
              <input className={field} placeholder="Style label (e.g. Blueprint)" value={styleLabel} onChange={e => setStyleLabel(e.target.value)} />
              <input className={field} placeholder="Prompt hint (optional)" value={styleHint} onChange={e => setStyleHint(e.target.value)} />
              <Button type="button" size="sm" variant="outline" disabled={!styleLabel.trim()} onClick={addStyle}>
                <Plus className="mr-1 size-3.5" aria-hidden="true" /> Add
              </Button>
            </div>
          </div>
        )}

        {tab === 'models' && (
          <div className="space-y-3">
            <div className="max-h-56 space-y-1.5 overflow-y-auto">
              {draft.models.map(m => (
                <div key={`${m.capability}:${m.provider}:${m.id}`} className="flex items-center justify-between gap-2 rounded-lg border border-border bg-muted/15 px-3 py-2 text-xs">
                  <div className="min-w-0">
                    <span className="font-medium text-foreground">{m.label}</span>
                    <span className="ml-2 text-muted-foreground">{m.capability} · {m.provider} · Free-only</span>
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    className="h-6 px-1.5"
                    aria-label={`Remove model ${m.label}`}
                    onClick={() =>
                      setDraft(p => ({
                        ...p,
                        models: p.models.filter(x => !(x.capability === m.capability && x.provider === m.provider && x.id === m.id)),
                      }))
                    }
                  >
                    <Trash2 className="size-3.5" aria-hidden="true" />
                  </Button>
                </div>
              ))}
            </div>
            <div className="grid gap-2 sm:grid-cols-2">
              <select className={field} aria-label="Model capability" value={modelCap} onChange={e => setModelCap(e.target.value as AgentCapability)}>
                <option value="image_studio">Image Studio</option>
              </select>
              <select
                className={field}
                aria-label="Connected provider"
                value="cloudflare-workers-ai"
                disabled
              >
                <option value="cloudflare-workers-ai">Cloudflare Workers AI {connectedProviders.cloudflare ? '(Connected)' : '(Not connected)'}</option>
              </select>
              <input className={field} placeholder="Model ID (e.g. mistral)" value={modelId} onChange={e => setModelId(e.target.value)} />
              <div className="flex gap-2">
                <input className={field} placeholder="Display label" value={modelLabel} onChange={e => setModelLabel(e.target.value)} />
                <Button type="button" size="sm" variant="outline" disabled={!modelId.trim() || !modelLabel.trim()} onClick={addModel}>
                  <Plus className="mr-1 size-3.5" aria-hidden="true" /> Add
                </Button>
              </div>
            </div>
          </div>
        )}

        {tab === 'presets' && (
          <div className="space-y-3">
            <div className="flex flex-wrap gap-1.5">
              {draft.presets.quickChips.map(c => (
                <span key={c.label} className="inline-flex items-center gap-1 rounded-full border border-border bg-muted/20 px-2.5 py-1 text-xs">
                  <span>{c.label}</span>
                  <button
                    type="button"
                    aria-label={`Remove chip ${c.label}`}
                    onClick={() =>
                      setDraft(p => ({
                        ...p,
                        presets: { ...p.presets, quickChips: p.presets.quickChips.filter(x => x.label !== c.label) },
                      }))
                    }
                  >
                    <Trash2 className="size-3 text-muted-foreground hover:text-destructive" aria-hidden="true" />
                  </button>
                </span>
              ))}
            </div>
            <div className="grid gap-2 sm:grid-cols-[1fr_1.4fr_auto]">
              <input className={field} placeholder="Chip label (e.g. + Isometric)" value={chipLabel} onChange={e => setChipLabel(e.target.value)} />
              <input className={field} placeholder="Inserted prompt text" value={chipText} onChange={e => setChipText(e.target.value)} />
              <Button type="button" size="sm" variant="outline" disabled={!chipLabel.trim() || !chipText.trim()} onClick={addChip}>
                <Plus className="mr-1 size-3.5" aria-hidden="true" /> Add
              </Button>
            </div>
          </div>
        )}

        <div className="flex justify-end gap-2 border-t border-border pt-3">
          <Button type="button" variant="ghost" onClick={onClose}>Cancel</Button>
          <Button type="button" disabled={saving} onClick={() => void handleSave()}>
            {saving ? 'Saving…' : 'Save catalog'}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
