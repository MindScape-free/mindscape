'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useAuth } from '@/lib/auth-context';
import {
  Bot,
  Cpu,
  Plus,
  Pencil,
  Trash2,
  ArrowLeft,
  Check,
  X,
  KeyRound,
  RefreshCw,
} from 'lucide-react';
import {
  AGENT_CATEGORIES,
  MODEL_PROVIDERS,
  MODEL_TYPES,
  type AgentRecord,
  type ModelRecord,
  type ModelType,
} from '@/types/agents';

type ActiveTab = 'agents' | 'models';

interface AgentFormState {
  id?: string;
  name: string;
  icon: string;
  description: string;
  category: string;
  modelId: string;
  systemPrompt: string;
  isActive: boolean;
  metadataText: string;
}

interface ModelFormState {
  id?: string;
  name: string;
  model: string;
  url: string;
  apiKey: string;
  provider: string;
  type: ModelType;
  isActive: boolean;
  metadataText: string;
}

const EMPTY_AGENT_FORM: AgentFormState = {
  name: '',
  icon: '',
  description: '',
  category: 'general',
  modelId: '',
  systemPrompt: '',
  isActive: true,
  metadataText: '{}',
};

const EMPTY_MODEL_FORM: ModelFormState = {
  name: '',
  model: '',
  url: '',
  apiKey: '',
  provider: 'openai-compatible',
  type: 'text',
  isActive: true,
  metadataText: '{}',
};

export default function AdminAgentsPage() {
  const { session } = useAuth();
  const [tab, setTab] = useState<ActiveTab>('agents');
  const [agents, setAgents] = useState<AgentRecord[]>([]);
  const [models, setModels] = useState<ModelRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [agentForm, setAgentForm] = useState<AgentFormState | null>(null);
  const [modelForm, setModelForm] = useState<ModelFormState | null>(null);

  const loadAll = useCallback(async () => {
    const token = session?.access_token;
    if (!token) return;
    setLoading(true);
    setError(null);
    try {
      const headers = { Authorization: `Bearer ${token}` };
      const [agentsRes, modelsRes] = await Promise.all([
        fetch('/api/admin/agents', { cache: 'no-store', headers }),
        fetch('/api/admin/models', { cache: 'no-store', headers }),
      ]);

      if (!agentsRes.ok) {
        const data = await agentsRes.json().catch(() => ({}));
        throw new Error(data.error || `Failed to load agents (${agentsRes.status})`);
      }
      if (!modelsRes.ok) {
        const data = await modelsRes.json().catch(() => ({}));
        throw new Error(data.error || `Failed to load models (${modelsRes.status})`);
      }

      const agentsData = await agentsRes.json();
      const modelsData = await modelsRes.json();
      setAgents(Array.isArray(agentsData.agents) ? agentsData.agents : []);
      setModels(Array.isArray(modelsData.models) ? modelsData.models : []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load data');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const handleSaveAgent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!agentForm) return;
    setSaving(true);
    setError(null);

    try {
      let metadata: Record<string, unknown> = {};
      if (agentForm.metadataText.trim()) {
        metadata = JSON.parse(agentForm.metadataText);
      }

      const payload = {
        name: agentForm.name,
        icon: agentForm.icon,
        description: agentForm.description,
        category: agentForm.category,
        modelId: agentForm.modelId || null,
        systemPrompt: agentForm.systemPrompt,
        isActive: agentForm.isActive,
        metadata,
      };

      const res = await fetch(
        agentForm.id ? `/api/admin/agents/${agentForm.id}` : '/api/admin/agents',
        {
          method: agentForm.id ? 'PATCH' : 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...(session?.access_token ? { Authorization: `Bearer ${session.access_token}` } : {}),
          },
          body: JSON.stringify(payload),
        }
      );

      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || 'Failed to save agent');
      }

      setAgentForm(null);
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save agent');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteAgent = async (id: string) => {
    if (!confirm('Delete this agent?')) return;
    setError(null);
    try {
      const res = await fetch(`/api/admin/agents/${id}`, {
        method: 'DELETE',
        headers: session?.access_token ? { Authorization: `Bearer ${session.access_token}` } : {},
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || 'Failed to delete agent');
      }
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete agent');
    }
  };

  const handleSaveModel = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!modelForm) return;
    setSaving(true);
    setError(null);

    try {
      let metadata: Record<string, unknown> = {};
      if (modelForm.metadataText.trim()) {
        metadata = JSON.parse(modelForm.metadataText);
      }

      const payload = {
        name: modelForm.name,
        model: modelForm.model,
        url: modelForm.url,
        apiKey: modelForm.apiKey,
        provider: modelForm.provider,
        type: modelForm.type,
        isActive: modelForm.isActive,
        metadata,
      };

      const res = await fetch(
        modelForm.id ? `/api/admin/models/${modelForm.id}` : '/api/admin/models',
        {
          method: modelForm.id ? 'PATCH' : 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...(session?.access_token ? { Authorization: `Bearer ${session.access_token}` } : {}),
          },
          body: JSON.stringify(payload),
        }
      );

      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || 'Failed to save model');
      }

      setModelForm(null);
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save model');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteModel = async (id: string) => {
    if (!confirm('Delete this model? Agents using it will have their model cleared.')) return;
    setError(null);
    try {
      const res = await fetch(`/api/admin/models/${id}`, {
        method: 'DELETE',
        headers: session?.access_token ? { Authorization: `Bearer ${session.access_token}` } : {},
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || 'Failed to delete model');
      }
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete model');
    }
  };

  return (
    <div className="min-h-screen bg-background text-foreground p-6 max-w-6xl mx-auto">
      <div className="flex flex-wrap items-center justify-between gap-4 mb-6">
        <div className="flex items-center gap-3">
          <Link
            href="/admin"
            className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground"
          >
            <ArrowLeft className="h-4 w-4" />
            Admin
          </Link>
          <h1 className="text-2xl font-semibold flex items-center gap-2">
            <Bot className="h-6 w-6" />
            Agents
          </h1>
        </div>

        <div className="flex items-center gap-2">
          <Link
            href="/admin/models"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-border text-sm hover:bg-muted"
          >
            <Cpu className="h-4 w-4" />
            Models
          </Link>
          <button
            type="button"
            onClick={() => void loadAll()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-border text-sm hover:bg-muted"
          >
            <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
          {tab === 'agents' ? (
            <button
              type="button"
              onClick={() => setAgentForm({ ...EMPTY_AGENT_FORM })}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-primary text-primary-foreground text-sm font-medium hover:opacity-90"
            >
              <Plus className="h-4 w-4" />
              New Agent
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setModelForm({ ...EMPTY_MODEL_FORM })}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-primary text-primary-foreground text-sm font-medium hover:opacity-90"
            >
              <Plus className="h-4 w-4" />
              New Model
            </button>
          )}
        </div>
      </div>

      {error && (
        <div className="mb-4 rounded-md border border-destructive/40 bg-destructive/10 px-4 py-2.5 text-sm text-destructive">
          {error}
        </div>
      )}

      {/* Tabs */}
      <div className="flex items-center gap-2 border-b border-border mb-6">
        <button
          type="button"
          onClick={() => setTab('agents')}
          className={`inline-flex items-center gap-2 px-4 py-2 text-sm font-medium border-b-2 -mb-px transition-colors ${
            tab === 'agents'
              ? 'border-primary text-foreground'
              : 'border-transparent text-muted-foreground hover:text-foreground'
          }`}
        >
          <Bot className="h-4 w-4" />
          Agents ({agents.length})
        </button>
        <button
          type="button"
          onClick={() => setTab('models')}
          className={`inline-flex items-center gap-2 px-4 py-2 text-sm font-medium border-b-2 -mb-px transition-colors ${
            tab === 'models'
              ? 'border-primary text-foreground'
              : 'border-transparent text-muted-foreground hover:text-foreground'
          }`}
        >
          <Cpu className="h-4 w-4" />
          Models ({models.length})
        </button>
      </div>

      {/* Agents Tab */}
      {tab === 'agents' && (
        <div className="space-y-3">
          {loading ? (
            <p className="text-sm text-muted-foreground">Loading agents...</p>
          ) : agents.length === 0 ? (
            <div className="rounded-lg border border-dashed border-border p-8 text-center text-sm text-muted-foreground">
              No agents configured yet. Click &ldquo;New Agent&rdquo; to create one.
            </div>
          ) : (
            agents.map((agent) => (
              <div
                key={agent.id}
                className="rounded-lg border border-border bg-card p-4 flex flex-wrap items-start justify-between gap-4"
              >
                <div className="space-y-1 min-w-0 flex-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    {agent.icon && <span className="text-base">{agent.icon}</span>}
                    <span className="font-medium">{agent.name}</span>
                    <span className="text-xs px-2 py-0.5 rounded-full bg-muted text-muted-foreground">
                      {agent.category}
                    </span>
                    <span
                      className={`text-xs px-2 py-0.5 rounded-full ${
                        agent.isActive
                          ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                          : 'bg-muted text-muted-foreground'
                      }`}
                    >
                      {agent.isActive ? 'Active' : 'Inactive'}
                    </span>
                  </div>
                  <p className="text-xs text-muted-foreground">
                    Model:{' '}
                    {agent.model ? `${agent.model.name} (${agent.model.model})` : 'Unassigned'}
                  </p>
                  {agent.description && (
                    <p className="text-xs text-muted-foreground line-clamp-2 mt-1">
                      {agent.description}
                    </p>
                  )}
                  {agent.systemPrompt && (
                    <p className="text-xs text-muted-foreground line-clamp-2 mt-1">
                      {agent.systemPrompt}
                    </p>
                  )}
                </div>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() =>
                      setAgentForm({
                        id: agent.id,
                        name: agent.name,
                        icon: agent.icon || '',
                        description: agent.description || '',
                        category: agent.category,
                        modelId: agent.modelId || '',
                        systemPrompt: agent.systemPrompt,
                        isActive: agent.isActive,
                        metadataText: JSON.stringify(agent.metadata || {}, null, 2),
                      })
                    }
                    className="p-2 rounded-md hover:bg-muted text-muted-foreground hover:text-foreground"
                    title="Edit agent"
                  >
                    <Pencil className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleDeleteAgent(agent.id)}
                    className="p-2 rounded-md hover:bg-destructive/10 text-muted-foreground hover:text-destructive"
                    title="Delete agent"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* Models Tab */}
      {tab === 'models' && (
        <div className="space-y-3">
          {loading ? (
            <p className="text-sm text-muted-foreground">Loading models...</p>
          ) : models.length === 0 ? (
            <div className="rounded-lg border border-dashed border-border p-8 text-center text-sm text-muted-foreground">
              No models configured yet. Click &ldquo;New Model&rdquo; to add one.
            </div>
          ) : (
            models.map((m) => (
              <div
                key={m.id}
                className="rounded-lg border border-border bg-card p-4 flex flex-wrap items-start justify-between gap-4"
              >
                <div className="space-y-1 min-w-0 flex-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-medium">{m.name}</span>
                    <code className="text-xs px-2 py-0.5 rounded bg-muted">{m.model}</code>
                    <span className="text-xs px-2 py-0.5 rounded-full bg-muted text-muted-foreground">
                      {m.provider}
                    </span>
                    <span className="text-xs px-2 py-0.5 rounded-full bg-muted text-muted-foreground">
                      {m.type}
                    </span>
                    <span
                      className={`text-xs px-2 py-0.5 rounded-full ${
                        m.isActive
                          ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                          : 'bg-muted text-muted-foreground'
                      }`}
                    >
                      {m.isActive ? 'Active' : 'Inactive'}
                    </span>
                  </div>
                  <div className="flex items-center gap-4 text-xs text-muted-foreground flex-wrap">
                    <span>URL: {m.url || '—'}</span>
                    <span className="inline-flex items-center gap-1">
                      <KeyRound className="h-3 w-3" />
                      {m.hasApiKey ? m.apiKeyMasked : 'No API key'}
                    </span>
                  </div>
                </div>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() =>
                      setModelForm({
                        id: m.id,
                        name: m.name,
                        model: m.model,
                        url: m.url,
                        apiKey: m.apiKeyMasked,
                        provider: m.provider,
                        type: m.type,
                        isActive: m.isActive,
                        metadataText: JSON.stringify(m.metadata || {}, null, 2),
                      })
                    }
                    className="p-2 rounded-md hover:bg-muted text-muted-foreground hover:text-foreground"
                    title="Edit model"
                  >
                    <Pencil className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleDeleteModel(m.id)}
                    className="p-2 rounded-md hover:bg-destructive/10 text-muted-foreground hover:text-destructive"
                    title="Delete model"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* Agent Modal */}
      {agentForm && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveAgent}
            className="w-full max-w-lg rounded-lg border border-border bg-card p-6 space-y-4 max-h-[90vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-semibold">
                {agentForm.id ? 'Edit Agent' : 'New Agent'}
              </h2>
              <button
                type="button"
                onClick={() => setAgentForm(null)}
                className="p-1 rounded hover:bg-muted"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-1">
              <label className="text-xs font-medium">Name</label>
              <input
                required
                value={agentForm.name}
                onChange={(e) => setAgentForm({ ...agentForm, name: e.target.value })}
                placeholder="e.g. Mindmap Tutor"
                className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="text-xs font-medium">Icon (optional)</label>
                <input
                  value={agentForm.icon}
                  onChange={(e) => setAgentForm({ ...agentForm, icon: e.target.value })}
                  placeholder="e.g. 🤖 or icon name"
                  className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm"
                />
              </div>

              <div className="space-y-1">
                <label className="text-xs font-medium">Description (optional)</label>
                <input
                  value={agentForm.description}
                  onChange={(e) => setAgentForm({ ...agentForm, description: e.target.value })}
                  placeholder="Short description..."
                  className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="text-xs font-medium">Category</label>
                <select
                  value={agentForm.category}
                  onChange={(e) => setAgentForm({ ...agentForm, category: e.target.value })}
                  className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm"
                >
                  {AGENT_CATEGORIES.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1">
                <label className="text-xs font-medium">Model</label>
                <select
                  value={agentForm.modelId}
                  onChange={(e) => setAgentForm({ ...agentForm, modelId: e.target.value })}
                  className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm"
                >
                  <option value="">Unassigned</option>
                  {models.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name} ({m.model})
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="space-y-1">
              <label className="text-xs font-medium">System Prompt</label>
              <textarea
                rows={4}
                value={agentForm.systemPrompt}
                onChange={(e) => setAgentForm({ ...agentForm, systemPrompt: e.target.value })}
                placeholder="System instructions for this agent..."
                className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm"
              />
            </div>

            <div className="space-y-1">
              <label className="text-xs font-medium">Metadata (JSON)</label>
              <textarea
                rows={3}
                value={agentForm.metadataText}
                onChange={(e) => setAgentForm({ ...agentForm, metadataText: e.target.value })}
                className="w-full rounded-md border border-border bg-background px-3 py-2 text-xs font-mono"
              />
            </div>

            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={agentForm.isActive}
                onChange={(e) => setAgentForm({ ...agentForm, isActive: e.target.checked })}
              />
              Active
            </label>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setAgentForm(null)}
                className="px-3 py-1.5 rounded-md border border-border text-sm hover:bg-muted"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-primary text-primary-foreground text-sm font-medium hover:opacity-90 disabled:opacity-50"
              >
                <Check className="h-4 w-4" />
                {saving ? 'Saving...' : 'Save'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Model Modal */}
      {modelForm && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveModel}
            className="w-full max-w-lg rounded-lg border border-border bg-card p-6 space-y-4 max-h-[90vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-semibold">
                {modelForm.id ? 'Edit Model' : 'New Model'}
              </h2>
              <button
                type="button"
                onClick={() => setModelForm(null)}
                className="p-1 rounded hover:bg-muted"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="text-xs font-medium">Name</label>
                <input
                  required
                  value={modelForm.name}
                  onChange={(e) => setModelForm({ ...modelForm, name: e.target.value })}
                  placeholder="e.g. GPT-4o Mini"
                  className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm"
                />
              </div>

              <div className="space-y-1">
                <label className="text-xs font-medium">Model ID</label>
                <input
                  required
                  value={modelForm.model}
                  onChange={(e) => setModelForm({ ...modelForm, model: e.target.value })}
                  placeholder="e.g. openai/gpt-4o-mini"
                  className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="text-xs font-medium">Provider</label>
                <select
                  value={modelForm.provider}
                  onChange={(e) => setModelForm({ ...modelForm, provider: e.target.value })}
                  className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm"
                >
                  {MODEL_PROVIDERS.map((p) => (
                    <option key={p} value={p}>
                      {p}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1">
                <label className="text-xs font-medium">Type</label>
                <select
                  value={modelForm.type}
                  onChange={(e) =>
                    setModelForm({ ...modelForm, type: e.target.value as ModelType })
                  }
                  className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm"
                >
                  {MODEL_TYPES.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="space-y-1">
              <label className="text-xs font-medium">Base URL</label>
              <input
                value={modelForm.url}
                onChange={(e) => setModelForm({ ...modelForm, url: e.target.value })}
                placeholder="https://openrouter.ai/api/v1"
                className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm"
              />
            </div>

            <div className="space-y-1">
              <label className="text-xs font-medium">
                API Key {modelForm.id ? '(leave masked to keep existing)' : ''}
              </label>
              <input
                type="password"
                value={modelForm.apiKey}
                onChange={(e) => setModelForm({ ...modelForm, apiKey: e.target.value })}
                placeholder="sk-..."
                className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm"
              />
            </div>

            <div className="space-y-1">
              <label className="text-xs font-medium">Metadata (JSON)</label>
              <textarea
                rows={3}
                value={modelForm.metadataText}
                onChange={(e) => setModelForm({ ...modelForm, metadataText: e.target.value })}
                className="w-full rounded-md border border-border bg-background px-3 py-2 text-xs font-mono"
              />
            </div>

            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={modelForm.isActive}
                onChange={(e) => setModelForm({ ...modelForm, isActive: e.target.checked })}
              />
              Active
            </label>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setModelForm(null)}
                className="px-3 py-1.5 rounded-md border border-border text-sm hover:bg-muted"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-primary text-primary-foreground text-sm font-medium hover:opacity-90 disabled:opacity-50"
              >
                <Check className="h-4 w-4" />
                {saving ? 'Saving...' : 'Save'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
