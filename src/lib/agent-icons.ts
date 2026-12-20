export const AGENT_ICON_CHOICES = [
  { id: 'lucide:graduation-cap', label: 'Graduation cap' },
  { id: 'lucide:book-open', label: 'Open book' },
  { id: 'lucide:zap', label: 'Lightning' },
  { id: 'lucide:map', label: 'Map' },
  { id: 'lucide:sparkles', label: 'Sparkles' },
  { id: 'lucide:bot', label: 'Robot' },
  { id: 'lucide:brain-circuit', label: 'Brain circuit' },
  { id: 'lucide:compass', label: 'Compass' },
  { id: 'lucide:shield', label: 'Shield' },
  { id: 'lucide:heart', label: 'Heart' },
] as const;

export type AgentIconId = (typeof AGENT_ICON_CHOICES)[number]['id'];

export function isAgentIconChoice(value: unknown): value is AgentIconId {
  return AGENT_ICON_CHOICES.some(({ id }) => id === value);
}

const segmenter = new Intl.Segmenter(undefined, { granularity: 'grapheme' });
const emoji = /^(?:[\p{Regional_Indicator}]{2}|[0-9#*]\uFE0F?\u20E3|\p{Extended_Pictographic}\uFE0F?\p{Emoji_Modifier}?(?:\u200D\p{Extended_Pictographic}\uFE0F?\p{Emoji_Modifier}?)*(?:[\u{E0020}-\u{E007E}]+\u{E007F})?)$/u;

function getNamedIcon(value: string): AgentIconId | undefined {
  const named = value.startsWith('lucide:') ? value : `lucide:${value.toLowerCase()}`;
  if (isAgentIconChoice(named)) return named;
}

export function isValidAgentIcon(icon: unknown): boolean {
  if (typeof icon !== 'string') return false;
  const value = icon.trim();
  return Boolean(getNamedIcon(value))
    || /^[\p{L}\p{N}]{1,3}$/u.test(value)
    || (/^\p{S}$/u.test(value) && !/[<>&\p{Emoji_Component}]/u.test(value))
    || (value.length <= 80 && emoji.test(value) && [...segmenter.segment(value)].length === 1);
}

// Display existing text icons as stored, including previously accepted emoji sequences.
export function getAgentIconDisplay(icon: unknown): string | undefined {
  if (typeof icon !== 'string') return;
  const value = icon.trim();
  const named = getNamedIcon(value);
  if (named) return named;
  if (isValidAgentIcon(value)) return value;
  if (value.length <= 20 && /^(?:[\p{Extended_Pictographic}\p{Emoji_Modifier}\p{Regional_Indicator}\uFE0F\u200D])+$/u.test(value)) return value;
}

export function hasAgentIcon(value: unknown): boolean {
  return Boolean(getAgentIconDisplay(value));
}
