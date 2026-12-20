'use client';

import { useEffect, useState } from 'react';
import { Bot } from 'lucide-react';

export interface PublicAgentOption {
  id: string;
  name: string;
  icon?: string;
  description?: string;
  category: string;
  provider?: string | null;
  metadata: Record<string, unknown>;
  model: {
    id: string;
    name: string;
    model: string;
    provider: string;
    type: string;
  } | null;
}

interface CategoryAgentPickerProps {
  category: string;
  value?: string;
  onChange: (agentId: string | undefined) => void;
  className?: string;
}

export function CategoryAgentPicker({
  category,
  value,
  onChange,
  className = '',
}: CategoryAgentPickerProps) {
  const [catalog, setCatalog] = useState<{ category: string; agents: PublicAgentOption[]; failed: boolean }>();
  useEffect(() => {
    const controller = new AbortController();
    fetch('/api/agents?category=' + encodeURIComponent(category), { signal: controller.signal })
      .then(async response => {
        if (!response.ok) throw new Error('Could not load agents');
        const data = await response.json();
        if (!Array.isArray(data.agents)) throw new Error('Invalid agent list');
        if (!controller.signal.aborted) setCatalog({ category, agents: data.agents.filter((agent: PublicAgentOption) => agent?.category === category && agent.id && agent.name), failed: false });
      })
      .catch(() => {
        if (!controller.signal.aborted) setCatalog({ category, agents: [], failed: true });
      });
    return () => controller.abort();
  }, [category]);

  const agents = catalog?.category === category ? catalog.agents : [];
  const status = catalog?.category !== category ? 'Loading Agents…' : catalog.failed ? 'Agents unavailable' : agents.length ? '' : 'No published Agents';
  return (
    <div className={`inline-flex min-w-0 items-center gap-1.5 ${className}`}>
      <Bot className="h-3.5 w-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
      <select
        value={value || ''}
        onChange={(e) => onChange(e.target.value || undefined)}
        aria-label={`Select ${category} agent`}
        className="min-h-10 min-w-0 rounded-lg border border-border bg-background px-2 py-1 text-xs text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <option value="">Standard · no Agent</option>
        {value && !agents.some(agent => agent.id === value) && <option value={value}>Selected Agent · unavailable</option>}
        {agents.map(agent => <option key={agent.id} value={agent.id}>{agent.name}</option>)}
      </select>
      {status && <span className="text-xs text-muted-foreground" role="status">{status}</span>}
    </div>
  );
}
