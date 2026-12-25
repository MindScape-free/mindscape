'use client';

import { useState, type ReactNode } from 'react';
import { 
  Globe,
  Bot,
  Video, 
  FileText, 
  Sparkles, 
  Paperclip, 
  Plus, 
  ArrowRight,
  Loader2,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { AnimatedComposerInput } from '@/components/mind-map/animated-composer-input';
import { cn } from '@/lib/utils';
import { detectInputType, SourceType } from '@/lib/detect-source-type';
import { useAIConfig } from '@/contexts/ai-config-context';
import { AI_PROVIDER_META, AI_PROVIDER_ORDER, getProviderMeta } from '@/lib/ai-provider-helpers';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
  COMPOSER_CONTROL_CLASS,
  COMPOSER_CTA_CLASS,
  COMPOSER_FIELD_CLASS,
} from '@/components/mind-map/composer-styles';

const MOBILE_SOURCE_EXAMPLES = ['Paste a link or type a topic', 'Try: How do stars form?', 'Paste a note or video link'] as const;
const SOURCE_EXAMPLES = ['Start with a topic or paste a link', 'Try: How do stars form?', 'Paste notes or a YouTube lecture'] as const;

interface MultiSourceInputProps {
  onAdd: (value: string) => void;
  onAttachFile: () => void;
  onGenerate: (draft: string) => Promise<boolean | void>;
  isGenerating: boolean;
  readyCount: number;
  sourceCount: number;
  isProcessing: boolean;
  hasErrors: boolean;
  mobileSettingsControl?: ReactNode;
  agentManaged?: boolean;
}

export function MultiSourceInput({
  onAdd,
  onAttachFile,
  onGenerate,
  isGenerating,
  readyCount, sourceCount, isProcessing, hasErrors, mobileSettingsControl, agentManaged,
}: MultiSourceInputProps) {
  const { config, updateConfig } = useAIConfig();
  const [value, setValue] = useState('');
  const detectedType: SourceType = !value.trim() ? 'text' : detectInputType(value);

  const handleAdd = () => {
    if (!value.trim() || isGenerating) return;
    onAdd(value);
    setValue('');
  };

  const canGenerate = !isGenerating && !isProcessing && !hasErrors && (readyCount > 0 || Boolean(value.trim()));
  const status = isProcessing ? 'Reading sources…' : hasErrors ? 'Remove any failed source before generating.'
    : sourceCount ? readyCount + (readyCount === 1 ? ' source ready' : ' sources ready')
    : 'One source is enough. Add more any time before generating.';

  const getIcon = () => {
    if (!value.trim()) return <Sparkles className="h-4 w-4 text-muted-foreground" aria-hidden="true" />;
    switch (detectedType) {
      case 'youtube': return <Video className="h-4 w-4 text-red-400" aria-hidden="true" />;
      case 'website': return <Globe className="h-4 w-4 text-blue-400" aria-hidden="true" />;
      default: return <FileText className="h-4 w-4 text-emerald-400" aria-hidden="true" />;
    }
  };

  return (
    <div>
      <div className="mb-2 flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 px-0.5 text-left">
        <label htmlFor="unified-source-input" className="text-sm font-semibold">Start with a topic or source</label>
        <p role="status" className={cn("text-xs", hasErrors ? "text-amber-300" : "text-muted-foreground")}>{status}</p>
      </div>
      <div className="relative">
        <span className="pointer-events-none absolute left-3 top-1/2 z-10 -translate-y-1/2">
          {getIcon()}
        </span>
        <AnimatedComposerInput
          id="unified-source-input"
          aria-label="Add a topic, URL, YouTube link, or note"
          examples={SOURCE_EXAMPLES}
          mobileExamples={MOBILE_SOURCE_EXAMPLES}
          exampleClassName="left-[37px]"
          value={value}
          onPaste={event => {
            const notes = event.clipboardData.getData('text/plain').trim();
            if (isGenerating || value.trim() || !notes.includes('\n')) return;
            event.preventDefault();
            onAdd(notes);
          }}
          onChange={(e) => setValue(e.target.value)}
          className={cn(COMPOSER_FIELD_CLASS, value.trim() ? 'pl-9 pr-20' : 'pl-9 pr-20 max-sm:pr-3')}
          disabled={isGenerating}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.nativeEvent.isComposing) { e.preventDefault(); handleAdd(); }
          }}
        />
        {value.trim() !== '' && (
          <button
            type="button"
            onClick={handleAdd}
            disabled={isGenerating}
            aria-label="Add this source"
            title="Add this source"
            className="absolute right-1.5 top-1/2 -translate-y-1/2 inline-flex h-8 max-sm:h-11 items-center gap-1 rounded-lg border border-primary/30 bg-primary/20 px-2.5 text-[11px] font-semibold text-violet-100 transition-colors hover:bg-primary/30 disabled:opacity-40 disabled:cursor-not-allowed"
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            Add
          </button>
        )}
      </div>

      <div className="mt-2 flex flex-wrap items-center gap-1.5 max-sm:gap-y-1.5">
        <div className="flex min-w-0 items-center gap-1.5 max-sm:w-full max-sm:flex-nowrap max-sm:gap-1 sm:contents">
          <div className="flex min-w-0 items-center gap-1.5 max-sm:flex-1 max-sm:gap-1 max-sm:overflow-x-auto max-sm:[scrollbar-width:none] max-sm:[&::-webkit-scrollbar]:hidden sm:contents">
            <button
              type="button"
              onClick={onAttachFile}
              disabled={isGenerating}
              title="Attach a PDF, DOCX, image, or text file"
              className={COMPOSER_CONTROL_CLASS}
            >
              <Paperclip className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              Add file
            </button>

            {!agentManaged && <DropdownMenu>
              <DropdownMenuTrigger asChild>
                {(() => {
                  const meta = getProviderMeta(config.provider);
                  return (
                    <button
                      type="button"
                      className={COMPOSER_CONTROL_CLASS}
                      aria-label={`Active AI provider: ${meta.label}. Click to switch.`}
                      title={`Active provider: ${meta.label}. Click to switch.`}
                    >
                      <Bot className="size-3.5 shrink-0 text-violet-300" aria-hidden="true" />
                      <span className="truncate">{meta.label}</span>
                    </button>
                  );
                })()}
              </DropdownMenuTrigger>
              <DropdownMenuContent align="start" className="w-44 z-[110]">
                {AI_PROVIDER_ORDER.map((providerId) => {
                  const meta = AI_PROVIDER_META[providerId];
                  const isActive = config.provider === providerId;
                  return (
                    <DropdownMenuItem
                      key={providerId}
                      onClick={() => updateConfig({ provider: providerId })}
                      className={cn(
                        "text-xs font-medium gap-2 px-3 py-2.5 cursor-pointer",
                        isActive ? meta.menuActiveClass : "text-muted-foreground"
                      )}
                    >
                      <div className={cn("h-1.5 w-1.5 rounded-full", meta.dotClass)} aria-hidden="true" />
                      {meta.label}
                    </DropdownMenuItem>
                  );
                })}
              </DropdownMenuContent>
            </DropdownMenu>}
          </div>
          {mobileSettingsControl}
        </div>

        <div className="ml-auto flex w-full items-center gap-1.5 sm:w-auto">
          <Button
            type="button"
            aria-label="Generate mind map"
            onClick={async () => { if (await onGenerate(value)) setValue(''); }}
            disabled={!canGenerate}
            className={cn(COMPOSER_CTA_CLASS, "flex-1 sm:flex-none")}
          >
            {isGenerating ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                <span>Generating...</span>
              </>
            ) : (
              <>
                <span>Generate</span>
                <ArrowRight className="h-4 w-4 text-white" aria-hidden="true" />
              </>
            )}
          </Button>
        </div>
      </div>
    </div>
  );
}
