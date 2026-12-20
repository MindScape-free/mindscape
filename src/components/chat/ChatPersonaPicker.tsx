'use client';

import { useEffect, useRef, useState, type RefObject } from 'react';
import { Check, ChevronDown, MessageCircle, Search } from 'lucide-react';
import { AgentIcon } from '@/components/agents/agent-icon';
import { Button } from '@/components/ui/button';
import { DropdownMenu, DropdownMenuContent, DropdownMenuRadioGroup, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { RadioItem } from '@radix-ui/react-dropdown-menu';
import { cn } from '@/lib/utils';

export const STANDARD_CHAT_AGENT = 'standard';

export interface ChatAgentOption {
  id: string;
  name: string;
  category: 'chat';
  icon?: string;
  description?: string;
}

interface ChatPersonaPickerProps {
  agents: ChatAgentOption[];
  selectedId: string | null;
  onSelect: (value: string) => void;
  catalogStatus: 'loading' | 'ready' | 'unavailable';
  disabled?: boolean;
  panelRef: RefObject<HTMLElement | null>;
}

export function ChatPersonaPicker({ agents, selectedId, onSelect, catalogStatus, disabled, panelRef }: ChatPersonaPickerProps) {
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const [panel, setPanel] = useState<HTMLElement | null>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const selected = agents.find(agent => agent.id === selectedId);
  const selectedName = selected?.name ?? (selectedId ? 'Unavailable persona' : 'Standard Chat');
  const term = query.trim().toLowerCase();
  const filtered = agents.filter(({ name, description }) =>
    !term || name.toLowerCase().includes(term) || description?.toLowerCase().includes(term)
  );

  useEffect(() => {
    if (!open || !panel) return;

    function closeOnEscape(event: KeyboardEvent) {
      if (event.key !== 'Escape' || !(event.target instanceof Node) || !panel?.contains(event.target)) return;
      // Handle Escape before the parent Sheet's document listener can close Chat.
      event.preventDefault();
      event.stopPropagation();
      setOpen(false);
      setQuery('');
    }

    window.addEventListener('keydown', closeOnEscape, true);
    return () => window.removeEventListener('keydown', closeOnEscape, true);
  }, [open, panel]);

  return (
    <DropdownMenu modal={false} open={open} onOpenChange={nextOpen => {
      setOpen(nextOpen);
      if (nextOpen) setPanel(panelRef.current);
      else setQuery('');
    }}>
      <DropdownMenuTrigger asChild>
        <Button
          type="button"
          variant="outline"
          disabled={disabled}
          aria-label={`Chat persona: ${selectedName}`}
          title={selectedName}
          className="h-11 min-w-0 max-w-[min(8.25rem,41vw)] shrink-0 justify-start gap-1.5 rounded-lg bg-muted/40 px-2.5 text-xs sm:h-8 sm:max-w-36"
        >
          {selectedId ? <AgentIcon icon={selected?.icon} className="size-3.5 shrink-0 text-primary" />
            : <MessageCircle className="size-3.5 shrink-0 text-primary" aria-hidden />}
          <span className="min-w-0 truncate">{selectedName}</span>
          <ChevronDown className="size-3 shrink-0 text-muted-foreground" aria-hidden />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        ref={menuRef}
        portalContainer={panel}
        collisionBoundary={panel ?? undefined}
        collisionPadding={8}
        side="bottom"
        align="end"
        sideOffset={6}
        aria-label="Chat personas"
        className="z-50 flex max-h-[min(25rem,var(--radix-dropdown-menu-content-available-height,25rem))] w-[min(21rem,var(--radix-dropdown-menu-content-available-width,calc(100vw-1rem)))] min-w-0 flex-col gap-0 overflow-hidden rounded-xl border-border bg-popover p-0 shadow-xl"
        onKeyDown={event => {
          if (event.key === 'Tab' && event.shiftKey && event.target !== searchRef.current) {
            event.preventDefault();
            searchRef.current?.focus();
          }
        }}
      >
        <div className="shrink-0 px-3 pb-2 pt-3">
          <p className="text-sm font-semibold">Chat persona</p>
          <label className="mt-3 flex min-h-10 items-center gap-2 rounded-lg border border-border bg-muted/40 px-3 focus-within:ring-2 focus-within:ring-ring">
            <Search className="size-4 shrink-0 text-muted-foreground" aria-hidden />
            <span className="sr-only">Search personas</span>
            <input ref={searchRef} type="search" value={query} onChange={event => setQuery(event.target.value)}
              onKeyDown={event => {
                if (event.key === 'Escape') return;
                if (event.key === 'Tab' && event.shiftKey) {
                  event.stopPropagation();
                  event.preventDefault();
                  menuRef.current?.focus();
                  return;
                }
                if (event.key === 'ArrowDown' || event.key === 'Tab') {
                  event.preventDefault();
                  menuRef.current?.querySelector<HTMLElement>('[role="menuitemradio"]')?.focus();
                }
                // Keep spaces and letters in the filter, not in the menu's typeahead.
                event.stopPropagation();
              }}
              placeholder="Search personas" className="min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-muted-foreground sm:text-sm" />
          </label>
        </div>

        <DropdownMenuRadioGroup
          value={selectedId ?? STANDARD_CHAT_AGENT}
          onValueChange={onSelect}
          className="flex min-h-0 flex-col gap-1 overflow-y-auto overscroll-contain px-2 pb-2"
        >
          <PersonaRow value={STANDARD_CHAT_AGENT} name="Standard Chat" description="Uses your AI Lab settings" selected={!selectedId} />
          {catalogStatus === 'loading' && <p role="status" className="px-2 py-2 text-xs text-muted-foreground">Loading personas…</p>}
          {catalogStatus === 'unavailable' && <p role="status" className="px-2 py-2 text-xs text-muted-foreground">Couldn’t load personas. Standard Chat is still available.</p>}
          {catalogStatus === 'ready' && selectedId && !selected && (
            <p role="status" className="px-2 py-2 text-xs text-muted-foreground">Your saved persona is no longer available. Choose another persona or Standard Chat.</p>
          )}
          {catalogStatus === 'ready' && filtered.length === 0 && (
            <p role="status" className="px-2 py-2 text-xs text-muted-foreground">
              {term ? 'No personas match your search.' : 'No personas available.'}
            </p>
          )}
          {catalogStatus === 'ready' && filtered.map(agent => (
            <PersonaRow key={agent.id} value={agent.id} name={agent.name} description={agent.description} icon={agent.icon} custom
              selected={agent.id === selectedId} />
          ))}
        </DropdownMenuRadioGroup>

        {selected && catalogStatus === 'ready' && (
          <p className="shrink-0 border-t border-border px-4 py-3 text-xs text-muted-foreground">
            Uses your AI Lab connection first, with a Pollinations Quest-only backup.
          </p>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function PersonaRow({ value, name, description, icon, custom, selected }: {
  name: string;
  description?: string;
  icon?: string;
  custom?: boolean;
  selected: boolean;
  value: string;
}) {
  return (
      <RadioItem
        value={value}
        textValue={name}
        title={description}
        className={cn(
          'flex min-h-11 shrink-0 items-center gap-3 rounded-lg border px-2.5 py-1.5 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring',
          selected ? 'border-primary/25 bg-primary/10' : 'border-transparent hover:bg-muted/70'
        )}
      >
        <span className="flex size-8 shrink-0 items-center justify-center rounded-md bg-primary/10 text-primary">
          {custom ? <AgentIcon icon={icon} className="size-4" />
            : <MessageCircle className="size-4" aria-hidden />}
        </span>
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="truncate text-sm font-medium">{name}</span>
          {description && <span className="truncate text-xs text-muted-foreground">{description}</span>}
        </span>
        {selected && <Check className="size-4 shrink-0 text-primary" aria-hidden />}
      </RadioItem>
  );
}
