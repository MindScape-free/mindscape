'use client';

import { useState } from 'react';
import { 
  Globe, 
  Video, 
  FileText, 
  Sparkles, 
  Paperclip, 
  Plus, 
  ArrowRight,
  Loader2,
  
} from 'lucide-react';
import { Button } from '@/components/ui/button';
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

interface MultiSourceInputProps {
  onAdd: (value: string) => void;
  onAttachFile: () => void;
  onGenerate: () => void;
  isGenerating: boolean;
  canGenerate: boolean;
  sourceCount: number;
}

export function MultiSourceInput({
  onAdd,
  onAttachFile,
  onGenerate,
  isGenerating,
  canGenerate
}: MultiSourceInputProps) {
  const { config, updateConfig } = useAIConfig();
  const [value, setValue] = useState('');
  const detectedType: SourceType = !value.trim() ? 'text' : detectInputType(value);

  const handleAdd = () => {
    if (!value.trim()) return;
    onAdd(value);
    setValue('');
  };

  const getIcon = () => {
    if (!value.trim()) return <Sparkles className="w-5 h-5 text-zinc-600" />;
    switch (detectedType) {
      case 'youtube': return <Video className="w-4 h-4 text-red-500" />;
      case 'website': return <Globe className="w-4 h-4 text-blue-400" />;
      default: return <FileText className="w-4 h-4 text-green-400" />;
    }
  };

  const getPlaceholder = () => {
    if (!value.trim()) return "Paste a URL, YouTube link, or type a note...";
    if (detectedType === 'youtube') return "Add YouTube video...";
    if (detectedType === 'website') return "Add website link...";
    return "Add text note...";
  };

  return (
    <div className="relative flex items-center gap-2">
      <div className="relative flex-1 group/input flex flex-row">
        <div className="relative flex-1">
          {/* Provider Selector on the Left */}
          <div className="absolute left-3 top-1/2 -translate-y-1/2 z-10 flex items-center">
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                {(() => {
                  const meta = getProviderMeta(config.provider);
                  return (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className={cn(
                        "h-9 px-2.5 rounded-full text-xs font-bold gap-1.5 transition-all border border-white/5 shadow-none select-none",
                        meta.badgeClass
                      )}
                      title={`Active Provider: ${meta.label}. Click to switch.`}
                    >
                      <div className={cn("w-1.5 h-1.5 rounded-full animate-pulse", meta.dotClass)} />
                      <span>{meta.shortCode}</span>
                    </Button>
                  );
                })()}
              </DropdownMenuTrigger>
              <DropdownMenuContent align="start" className="w-40 z-[110]">
                {AI_PROVIDER_ORDER.map((providerId) => {
                  const meta = AI_PROVIDER_META[providerId];
                  const isActive = config.provider === providerId;
                  return (
                    <DropdownMenuItem
                      key={providerId}
                      onClick={() => updateConfig({ provider: providerId })}
                      className={cn(
                        "text-xs font-bold font-orbitron uppercase tracking-wider gap-2 px-3 py-2 cursor-pointer",
                        isActive ? meta.menuActiveClass : "text-zinc-400"
                      )}
                    >
                      <div className={cn("w-1.5 h-1.5 rounded-full", meta.dotClass)} />
                      {meta.label}
                    </DropdownMenuItem>
                  );
                })}
              </DropdownMenuContent>
            </DropdownMenu>
          </div>

          {/* Smart Icon Badge */}
          <div className="hidden sm:block absolute left-20 top-1/2 -translate-y-1/2 z-10 pointer-events-none">
            {getIcon()}
          </div>

          <input
            aria-label="Add a URL, YouTube link, or note"
            placeholder={getPlaceholder()}
            value={value}
            onChange={(e) => setValue(e.target.value)}
            className="w-full h-16 rounded-3xl bg-black/40 pl-20 sm:pl-28 pr-28 sm:pr-44 text-zinc-100 outline-none placeholder:text-zinc-400 border border-white/10 focus:border-primary/50 focus:bg-black/60 focus-visible:ring-2 focus-visible:ring-ring transition-all text-sm sm:text-lg font-medium"
            disabled={isGenerating}
            onKeyDown={(e) => {
              if (e.key === 'Enter') handleAdd();
            }}
          />

          <div className="absolute right-2 sm:right-3 top-1/2 -translate-y-1/2 flex items-center gap-1 sm:gap-2">
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label="Attach file"
              onClick={onAttachFile}
              disabled={isGenerating}
              className="rounded-xl text-zinc-400 hover:text-zinc-100 hover:bg-white/10 transition-all duration-300 h-10 w-10"
            >
              <Paperclip className="h-5 w-5" />
            </Button>

            <Button
              type="button"
              onClick={handleAdd}
              disabled={!value.trim() || isGenerating}
              className="h-10 px-3 sm:px-4 rounded-xl bg-white/5 border border-white/10 text-zinc-200 hover:bg-white/10 hover:text-white transition-all text-[10px] font-black uppercase tracking-widest"
            >
              <Plus className="w-3.5 h-3.5 sm:mr-2" />
              <span className="hidden sm:inline">Add</span>
            </Button>
          </div>
        </div>
      </div>

      <Button
        type="button"
        aria-label="Generate mind map"
        onClick={onGenerate}
        disabled={isGenerating || !canGenerate}
        className={cn(
          "h-16 w-14 sm:w-16 shrink-0 rounded-3xl bg-primary text-white hover:brightness-110 hover:scale-105 active:scale-95 transition-all font-bold shadow-lg shadow-primary/30 flex items-center justify-center p-0",
          !canGenerate && "opacity-50 grayscale cursor-not-allowed"
        )}
      >
        {isGenerating ? (
          <Loader2 className="w-6 h-6 animate-spin" />
        ) : (
          <ArrowRight className="w-7 h-7" />
        )}
      </Button>
    </div>
  );
}
