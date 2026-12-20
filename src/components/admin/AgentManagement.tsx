'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { Bot, Cpu, ArrowRight } from 'lucide-react';
import { useAuth } from '@/lib/auth-context';

export default function AgentManagement() {
  const { session } = useAuth();
  const [agentCount, setAgentCount] = useState<number | null>(null);
  const [modelCount, setModelCount] = useState<number | null>(null);

  useEffect(() => {
    const token = session?.access_token;
    if (!token) return;
    let active = true;
    const headers = { Authorization: `Bearer ${token}` };
    Promise.all([
      fetch('/api/admin/agents', { cache: 'no-store', headers }).then((r) => (r.ok ? r.json() : null)),
      fetch('/api/admin/models', { cache: 'no-store', headers }).then((r) => (r.ok ? r.json() : null)),
    ])
      .then(([agentsData, modelsData]) => {
        if (!active) return;
        if (Array.isArray(agentsData?.agents)) setAgentCount(agentsData.agents.length);
        if (Array.isArray(modelsData?.models)) setModelCount(modelsData.models.length);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [session?.access_token]);

  return (
    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
      <Link
        href="/admin/agents"
        className="group rounded-xl border border-border bg-card p-6 hover:border-primary/50 transition-colors flex items-start justify-between gap-4"
      >
        <div className="space-y-2">
          <div className="inline-flex items-center gap-2 text-sm font-medium text-muted-foreground">
            <Bot className="h-4 w-4 text-primary" />
            Agents
          </div>
          <h3 className="text-lg font-semibold">Agent List</h3>
          <p className="text-sm text-muted-foreground">
            Manage Persona instructions, job categories, and automatic model routing through trusted providers.
          </p>
          {agentCount !== null && (
            <p className="text-xs text-muted-foreground pt-1">{agentCount} configured</p>
          )}
        </div>
        <ArrowRight className="h-5 w-5 text-muted-foreground group-hover:text-foreground transition-colors shrink-0" />
      </Link>

      <Link
        href="/admin/models"
        className="group rounded-xl border border-border bg-card p-6 hover:border-primary/50 transition-colors flex items-start justify-between gap-4"
      >
        <div className="space-y-2">
          <div className="inline-flex items-center gap-2 text-sm font-medium text-muted-foreground">
            <Cpu className="h-4 w-4 text-primary" />
            Models
          </div>
          <h3 className="text-lg font-semibold">Model List</h3>
          <p className="text-sm text-muted-foreground">
            Manage AI models, providers, endpoint URLs, masked API keys, and metadata.
          </p>
          {modelCount !== null && (
            <p className="text-xs text-muted-foreground pt-1">{modelCount} configured</p>
          )}
        </div>
        <ArrowRight className="h-5 w-5 text-muted-foreground group-hover:text-foreground transition-colors shrink-0" />
      </Link>
    </div>
  );
}
