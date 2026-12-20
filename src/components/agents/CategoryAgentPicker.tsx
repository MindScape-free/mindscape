'use client';

import React, { useEffect, useState } from 'react';
import { Bot } from 'lucide-react';

export interface PublicAgentOption {
  id: string;
  name: string;
  icon?: string;
  description?: string;
  category: string;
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
  const [agents, setAgents] = useState<PublicAgentOption[]>([]);

  useEffect(() => {
    let active = true;
    fetch(`/api/agents?category=${encodeURIComponent(category)}`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!active || !Array.isArray(data?.agents)) return;
        setAgents(data.agents);
        if (!value && data.agents.length > 0) {
          onChange(data.agents[0].id);
        }
      })
      .catch(() => {});

    return () => {
      active = false;
    };
  }, [category]); // eslint-disable-line react-hooks/exhaustive-deps

  if (agents.length === 0) return null;

  return (
    <div className={`inline-flex items-center gap-1.5 ${className}`}>
      <Bot className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
      <select
        value={value || ''}
        onChange={(e) => onChange(e.target.value || undefined)}
        aria-label={`Select ${category} agent`}
        className="rounded-md border border-border bg-background px-2 py-1 text-xs text-foreground focus:outline-none focus:ring-1 focus:ring-primary"
      >
        {agents.map((agent) => (
          <option key={agent.id} value={agent.id}>
            {agent.name}
            {agent.model ? ` (${agent.model.name})` : ''}
          </option>
        ))}
      </select>
    </div>
  );
}
