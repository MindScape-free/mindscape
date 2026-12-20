import { AsyncLocalStorage } from 'node:async_hooks';
import type { AgentCategory, AgentProvider } from './model-catalog';

export type AgentPersonalConnection = {
  provider: 'pollinations' | 'openrouter' | 'nvidia' | 'freellmapi';
  apiKey: string;
  baseUrl?: string;
};

type AgentExecution = {
  // Undefined preserves the separate, admin-only draft tool. Null is a user agent without a personal key.
  personalConnection?: AgentPersonalConnection | null;
  provider: AgentProvider;
  category: AgentCategory;
  style: string;
  temperature?: number;
  started: boolean;
  guestMap?: true;
};

const active = new AsyncLocalStorage<AgentExecution>();

export function withAgentExecution<T>(provider: AgentProvider, category: AgentCategory, style: string, run: () => T, personalConnection?: AgentPersonalConnection | null, temperature?: number | null): T {
  return active.run({ provider, category, style: style.trim(), started: false, personalConnection, temperature: temperature ?? undefined }, run);
}

/** Call only after the independent guest quota admits the request. */
export function withGuestMapExecution<T>(run: () => T): T {
  if (!process.env.POLLINATIONS_QUEST_API_KEY?.trim()) throw new Error('Guest Pollinations key unavailable.');
  return active.run({ provider: 'pollinations', category: 'mindmap', style: '', started: false, guestMap: true }, run);
}

export function getAgentExecution() {
  return active.getStore();
}
