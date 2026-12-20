import { z } from 'zod';
import { hasAgentIcon, isValidAgentIcon } from '@/lib/agent-icons';
import { AGENT_AUTO_CATEGORIES, AGENT_PROVIDERS } from '@/types/agents';

const agentFields = z.object({
  name: z.string().trim().min(1).max(120),
  icon: z.string().trim().max(80).optional(),
  description: z.string().trim().max(600).optional(),
  systemPrompt: z.string().trim().max(8_000).optional(),
  temperature: z.number().min(0).max(1).nullable().optional(),
  category: z.enum(AGENT_AUTO_CATEGORIES).optional(),
  categories: z.array(z.enum(AGENT_AUTO_CATEGORIES)).min(1).transform(values => [...new Set(values)]).optional(),
  provider: z.enum(AGENT_PROVIDERS),
  isActive: z.boolean().optional(),
}).strict();

export const agentDraftInput = agentFields.extend({
  icon: z.string().trim().max(80).refine(isValidAgentIcon),
  provider: z.enum(AGENT_PROVIDERS).default('pollinations'),
}).refine(data => Boolean(data.categories?.length || data.category), {
  message: 'Select at least one job.',
  path: ['categories'],
});

export const agentUpdateInput = agentFields.partial();

export function validateAgentIdentity(
  changes: z.infer<typeof agentUpdateInput>,
  current: { name: string; icon?: string | null },
): string | null {
  // Retiring a record must not require completing its identity.
  if (changes.isActive === false && Object.keys(changes).length === 1) return null;
  const name = changes.name ?? current.name;
  if (!name.trim()) return 'Enter an agent name before saving or activating.';
  const existingIcon = current.icon?.trim();
  const icon = changes.icon ?? existingIcon;
  if (!isValidAgentIcon(icon) && !(icon === existingIcon && hasAgentIcon(existingIcon))) return 'Enter a single emoji or short text icon before saving or activating.';
  return null;
}

export function isAutoAgentCategory(category: unknown): category is (typeof AGENT_AUTO_CATEGORIES)[number] {
  return AGENT_AUTO_CATEGORIES.some(value => value === category);
}

