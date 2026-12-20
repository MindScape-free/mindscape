import { BookOpen, GraduationCap, MessageCircle } from 'lucide-react';
import { AgentIcon } from '@/components/agents/agent-icon';

export function ThinkingStatus({
  label = 'Preparing a reply',
  agentIcon,
  context = 'chat',
}: {
  label?: string;
  agentIcon?: string;
  context?: 'chat' | 'source' | 'quiz';
}) {
  const Icon = context === 'source' ? BookOpen : context === 'quiz' ? GraduationCap : MessageCircle;
  return (
    <span role="status" className="inline-flex min-h-8 w-fit items-center gap-2.5 rounded-full border border-primary/15 bg-muted px-3 text-primary">
      <span className="sr-only">{label}</span>
      {agentIcon ? <AgentIcon icon={agentIcon} /> : <Icon aria-hidden="true" className="size-4 shrink-0" />}
      <span className="flex items-center gap-1 text-muted-foreground" aria-hidden="true">
        <span className="size-1.5 rounded-full bg-current opacity-60 motion-safe:animate-pulse" />
        <span className="size-1.5 rounded-full bg-current opacity-60 motion-safe:animate-pulse [animation-delay:160ms]" />
        <span className="size-1.5 rounded-full bg-current opacity-60 motion-safe:animate-pulse [animation-delay:320ms]" />
      </span>
    </span>
  );
}
