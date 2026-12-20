'use client';

import { useEffect, useState } from 'react';
import { Bot } from 'lucide-react';
import { AgentIcon } from '@/components/agents/agent-icon';
import { Select, SelectContent, SelectItem, SelectTrigger } from '@/components/ui/select';
import { cn } from '@/lib/utils';

export interface PublicAgentOption {
  id: string;
  name: string;
  icon?: string;
  description?: string;
  category: string;
  categories?: string[];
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
  onChange: (agentId: string | undefined, agentName?: string) => void;
  className?: string;
}

const STANDARD_VALUE = '__standard__';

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
        if (!controller.signal.aborted) {
          setCatalog({
            category,
            agents: data.agents.filter((agent: PublicAgentOption) =>
              (agent?.category === category || agent?.categories?.includes(category)) && agent.id && agent.name
            ),
            failed: false,
          });
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) setCatalog({ category, agents: [], failed: true });
      });
    return () => controller.abort();
  }, [category]);

  const agents = catalog?.category === category ? catalog.agents : [];
  const selectedAgent = value ? agents.find(agent => agent.id === value) : undefined;
  const label = selectedAgent?.name || (value ? 'Agent · unavailable' : 'Standard');
  const selectedDescription = selectedAgent?.description?.trim()
    || (value ? 'This agent is currently unavailable.' : 'Uses MindScape’s default teaching style.');
  const status = catalog?.category !== category ? 'Loading…' : catalog.failed ? 'Unavailable' : '';

  return (
    <Select
      value={value || STANDARD_VALUE}
      onValueChange={(next) => {
        if (next === STANDARD_VALUE) {
          onChange(undefined, undefined);
          return;
        }
        const match = agents.find(agent => agent.id === next);
        onChange(next, match?.name);
      }}
    >
      <SelectTrigger
        aria-label={`Select ${category} persona agent`}
        title={selectedDescription}
        className={cn(
          'w-auto max-w-full h-10 sm:h-8 pointer-coarse:min-h-11 gap-1.5 border-0 bg-transparent text-[11px] font-semibold text-muted-foreground rounded-lg hover:bg-white/[0.06] hover:text-foreground px-2 transition-colors focus:ring-1 focus:ring-primary/50 max-sm:h-11 max-sm:w-full max-sm:border max-sm:border-white/10 max-sm:bg-white/[0.035] max-sm:text-foreground max-sm:[&>svg:first-child]:hidden max-sm:[&>span]:min-w-0 max-sm:[&>span]:flex-1 max-sm:[&>span]:text-left',
          className,
        )}
      >
        {selectedAgent?.icon ? (
          <AgentIcon icon={selectedAgent.icon} className="w-3.5 h-3.5 mr-1.5 shrink-0" />
        ) : (
          <Bot className="w-3.5 h-3.5 mr-2 shrink-0 text-muted-foreground" aria-hidden="true" />
        )}
        <span className="truncate">{status && !selectedAgent ? status : label}</span>
      </SelectTrigger>
      <SelectContent data-home-setting-options>
        <SelectItem
          value={STANDARD_VALUE}
          title="Uses MindScape’s default teaching style."
          className="text-xs font-medium py-2.5"
        >
          Standard
        </SelectItem>
        {value && !selectedAgent && (
          <SelectItem value={value} className="text-xs font-medium py-2.5">
            Selected Agent · unavailable
          </SelectItem>
        )}
        {agents.map(agent => (
          <SelectItem
            key={agent.id}
            value={agent.id}
            title={agent.description?.trim() || agent.name}
            className="text-xs font-medium py-2.5"
          >
            <span className="inline-flex items-center gap-2">
              {agent.icon ? <AgentIcon icon={agent.icon} className="size-3.5 shrink-0" /> : null}
              <span>{agent.name}</span>
            </span>
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
