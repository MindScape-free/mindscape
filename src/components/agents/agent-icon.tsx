import { GraduationCap, BookOpen, Zap, Map, Sparkles, Bot, BrainCircuit, Compass, Shield, Heart, type LucideIcon } from 'lucide-react';
import { getAgentIconDisplay, isAgentIconChoice, type AgentIconId } from '@/lib/agent-icons';
import { cn } from '@/lib/utils';

export { AGENT_ICON_CHOICES, isAgentIconChoice } from '@/lib/agent-icons';

const icons: Record<AgentIconId, LucideIcon> = {
  'lucide:graduation-cap': GraduationCap,
  'lucide:book-open': BookOpen,
  'lucide:zap': Zap,
  'lucide:map': Map,
  'lucide:sparkles': Sparkles,
  'lucide:bot': Bot,
  'lucide:brain-circuit': BrainCircuit,
  'lucide:compass': Compass,
  'lucide:shield': Shield,
  'lucide:heart': Heart,
};

export function AgentIcon({ icon, className }: { icon?: string | null; className?: string }) {
  const value = getAgentIconDisplay(icon);
  if (isAgentIconChoice(value)) {
    const Icon = icons[value];
    return <Icon className={cn('size-4 shrink-0', className)} aria-hidden="true" />;
  }
  if (value) {
    return <span className={cn('inline-flex size-4 shrink-0 items-center justify-center leading-none', className)} aria-hidden="true">{value}</span>;
  }
  return <Bot className={cn('size-4 shrink-0', className)} aria-hidden="true" />;
}
