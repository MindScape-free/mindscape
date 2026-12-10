'use client';

import { motion, AnimatePresence } from 'framer-motion';
import { 
  Globe, 
  Video, 
  FileText, 
  FileIcon as PdfIcon, 
  FileText as DocIcon,
  Image as ImageIcon, 
  X, 
  Loader2,
  AlertCircle
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { VIDEO_UNREADABLE } from '@/lib/video-link';
import { INSTAGRAM_REEL_UNREADABLE } from '@/lib/instagram-reel';
import { SourceItem } from '@/types/multi-source';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip';

interface SourcePillListProps {
  sources: SourceItem[];
  onRemove: (id: string) => void;
  onClearAll: () => void;
  contextUsage: number;
}

export function SourcePillList({ sources, onRemove, onClearAll, contextUsage }: SourcePillListProps) {
  if (sources.length === 0) return null;

  const getTypeIcon = (type: SourceItem['type']) => {
    switch (type) {
      case 'youtube': return <Video className="w-3 h-3 text-red-500" />;
      case 'website': return <Globe className="w-3 h-3 text-blue-400" />;
      case 'pdf': return <PdfIcon className="w-3 h-3 text-orange-400" />;
      case 'doc': return <DocIcon className="w-3 h-3 text-blue-500" />;
      case 'image': return <ImageIcon className="w-3 h-3 text-pink-400" />;
      default: return <FileText className="w-3 h-3 text-green-400" />;
    }
  };

  return (
    <motion.div
      initial={{ opacity: 0, height: 0 }}
      animate={{ opacity: 1, height: 'auto' }}
      exit={{ opacity: 0, height: 0 }}
      className="overflow-hidden"
    >
      <div className="mt-1 flex items-center justify-between border-t border-white/[0.06] px-0.5 pt-3 pb-1">
        <span className="text-[11px] font-medium text-muted-foreground">{sources.length} source{sources.length === 1 ? '' : 's'} added</span>
        <button
          onClick={onClearAll}
          className="text-[11px] font-medium px-2 py-1 rounded-md text-muted-foreground hover:text-foreground hover:bg-white/[0.06] transition-colors"
        >
          Clear all
        </button>
      </div>

      <div className="flex flex-wrap gap-1.5 px-0.5 pb-1">
        <AnimatePresence mode="popLayout" initial={false}>
          {sources.map((source) => (
            <motion.div
              key={source.id}
              initial={{ opacity: 0, x: -10 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: 10 }}
              transition={{ duration: 0.2, ease: "easeOut" }}
              className={cn(
                "group relative flex items-center gap-1.5 px-2.5 rounded-lg border transition-colors h-8 max-w-[200px]",
                source.status === 'loading' 
                  ? "bg-primary/10 border-primary/20 text-violet-100"
                  : source.status === 'error'
                  ? "bg-red-500/10 border-red-500/20 text-red-400"
                  : "bg-white/[0.03] border-white/[0.06] text-muted-foreground"
              )}
            >
              {getTypeIcon(source.type)}
              
              <span className="text-[11px] font-semibold truncate">
                {source.label}
              </span>

              {source.status === 'loading' ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin text-primary" />
              ) : source.status === 'ready' ? (
                <div className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
              ) : (
                <TooltipProvider>
                  <Tooltip>
                    <TooltipTrigger>
                      <AlertCircle className="w-3 h-3 text-red-500" />
                    </TooltipTrigger>
                    <TooltipContent className="bg-zinc-900 border-white/10 text-red-400 text-[10px]">
                      {source.error || 'Failed to process'}
                    </TooltipContent>
                  </Tooltip>
                </TooltipProvider>
              )}

              <button
                type="button" aria-label={'Remove ' + source.label}
                onClick={() => onRemove(source.id)}
                className="ml-1 shrink-0 rounded-full p-1 text-muted-foreground hover:bg-white/10 hover:text-red-400 focus-visible:outline-primary"
              >
                <X className="w-3 h-3" />
              </button>
            </motion.div>
          ))}
        </AnimatePresence>
      </div>

      {sources.some(source => source.status === 'error' && (source.error === VIDEO_UNREADABLE || source.error === INSTAGRAM_REEL_UNREADABLE)) && (
        <p role="status" className="px-0.5 pt-2 text-left text-xs text-amber-300">
          An unreadable video will be skipped. You can still generate a map from your other sources.
        </p>
      )}

      {sources.length >= 3 && (
        <div className="px-4 pb-4">
          <div className="flex items-center gap-2">
            <div className="flex-1 h-[2px] bg-white/5 rounded-full overflow-hidden">
              <motion.div
                initial={{ width: 0 }}
                animate={{ width: `${contextUsage}%` }}
                className={cn(
                  "h-full transition-all duration-500",
                  contextUsage > 90 ? "bg-red-500 shadow-[0_0_10px_rgba(239,68,68,0.5)]" :
                  contextUsage > 70 ? "bg-amber-500 shadow-[0_0_10px_rgba(245,158,11,0.5)]" :
                  "bg-primary shadow-[0_0_10px_rgba(139,92,246,0.5)]"
                )}
              />
            </div>
            <span className={cn(
              "text-[10px] font-black tabular-nums w-8 text-right",
              contextUsage > 90 ? "text-red-400" :
              contextUsage > 70 ? "text-amber-400" :
              "text-zinc-500"
            )}>{Math.round(contextUsage)}%</span>
          </div>
        </div>
      )}
    </motion.div>
  );
}
