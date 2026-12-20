'use client';

import { CanvasActionIcon, CanvasActionLabel } from '@/components/mind-map/canvas-action-icons';

import React, { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import { cn } from '@/lib/utils';

export type EntityAction = 'ask' | 'explore' | 'explain';

interface ActionItem {
  id: EntityAction;
  icon: React.ComponentType<{ className?: string }>;
  label: string;
}

const ACTIONS: ActionItem[] = [
  {
    id: 'ask',
    icon: CanvasActionIcon.DeepDive,
    label: CanvasActionLabel.DeepDive,
  },
  {
    id: 'explore',
    icon: CanvasActionIcon.SubMap,
    label: CanvasActionLabel.SubMap,
  },
  {
    id: 'explain',
    icon: CanvasActionIcon.QuickExplain,
    label: CanvasActionLabel.QuickExplain,
  },
];

interface EntityActionMenuProps {
  topic: string;
  children: React.ReactNode;
  onAction: (action: EntityAction, topic: string) => void;
}

export function EntityActionMenu({ topic, children, onAction }: EntityActionMenuProps) {
  const [isOpen, setIsOpen] = useState(false);

  const handleAction = (action: EntityAction) => {
    setIsOpen(false);
    onAction(action, topic);
  };

  return (
    <TooltipProvider delayDuration={200}>
      <span className="relative inline group">
        <Tooltip>
          <TooltipTrigger asChild>
            <button
              type="button"
              onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
                setIsOpen(!isOpen);
              }}
              className={cn(
                "inline rounded px-0.5 -mx-0.5 transition-colors duration-150",
                "text-zinc-100 font-semibold underline underline-offset-4 decoration-dotted decoration-violet-400/50",
                "hover:text-violet-200 hover:decoration-violet-300 hover:bg-violet-500/10",
                isOpen && "text-violet-200 decoration-violet-300 bg-violet-500/15"
              )}
            >
              {children}
            </button>
          </TooltipTrigger>
          {!isOpen && (
            <TooltipContent
              side="top"
              className="bg-zinc-900/95 backdrop-blur-xl border border-white/10 text-zinc-400 text-[10px] font-medium px-2.5 py-1.5 rounded-lg shadow-xl"
            >
              Click for actions
            </TooltipContent>
          )}
        </Tooltip>

        {/* Compact Action Bar */}
        <AnimatePresence>
          {isOpen && (
            <>
              {/* Backdrop */}
              <span
                className="fixed inset-0 z-40 block"
                onClick={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  setIsOpen(false);
                }}
              />

              {/* Compact Menu */}
              <motion.span
                initial={{ opacity: 0, scale: 0.9, y: -2 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.9, y: -2 }}
                transition={{ duration: 0.12, ease: 'easeOut' }}
                className={cn(
                  "absolute left-1/2 -translate-x-1/2 top-full mt-1 z-50 block",
                  "rounded-xl overflow-hidden",
                  "bg-zinc-900/95 backdrop-blur-2xl border border-white/10",
                  "shadow-2xl shadow-black/50"
                )}
                onClick={(e) => e.stopPropagation()}
              >
                {/* Topic + Actions in one compact row */}
                <span className="flex items-center gap-1 p-1">
                  {/* Topic pill */}
                  <span className="px-2.5 py-1.5 text-[10px] font-semibold text-zinc-300 truncate max-w-[120px] flex-shrink-0 flex items-center gap-1.5">
                    <span className="w-1 h-1 rounded-full bg-primary inline-block flex-shrink-0" />
                    <span className="truncate">{topic}</span>
                  </span>

                  {/* Divider */}
                  <span className="w-px h-5 bg-white/10 flex-shrink-0 inline-block" />

                  {/* Action icon buttons */}
                  {ACTIONS.map((action) => {
                    const Icon = action.icon;
                    return (
                      <Tooltip key={action.id}>
                        <TooltipTrigger asChild>
                          <button
                            type="button"
                            aria-label={action.label}
                            onClick={(e) => {
                              e.preventDefault();
                              e.stopPropagation();
                              handleAction(action.id);
                            }}
                            className={cn(
                              "w-8 h-8 rounded-lg flex items-center justify-center flex-shrink-0",
                              "transition-all duration-150",
                              "text-zinc-500 hover:text-white hover:bg-white/10 active:scale-90"
                            )}
                          >
                            <Icon className="w-3.5 h-3.5" aria-hidden="true" />
                          </button>
                        </TooltipTrigger>
                        <TooltipContent
                          side="bottom"
                          className="bg-zinc-950 border border-white/10 text-[10px] font-medium px-2 py-1 rounded-lg shadow-xl"
                        >
                          {action.label}
                        </TooltipContent>
                      </Tooltip>
                    );
                  })}
                </span>
              </motion.span>
            </>
          )}
        </AnimatePresence>
      </span>
    </TooltipProvider>
  );
}
