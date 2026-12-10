'use client';

import { CanvasActionIcon, CanvasActionLabel } from '@/components/mind-map/canvas-action-icons';

import { motion } from 'framer-motion';
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import { EntityAction } from './entity-action-menu';

interface TextSelectionMenuProps {
  text: string;
  position: { x: number; y: number };
  onAction: (action: EntityAction, text: string) => void;
  onClose: () => void;
}

export function TextSelectionMenu({ text, position, onAction, onClose }: TextSelectionMenuProps) {
  const actions = [
    { id: 'ask' as const, icon: CanvasActionIcon.DeepDive, label: CanvasActionLabel.DeepDive },
    { id: 'explore' as const, icon: CanvasActionIcon.SubMap, label: CanvasActionLabel.SubMap },
    { id: 'explain' as const, icon: CanvasActionIcon.QuickExplain, label: CanvasActionLabel.QuickExplain },
  ];

  return (
    <TooltipProvider delayDuration={200}>
      <motion.div
        initial={{ opacity: 0, scale: 0.9, y: 5, x: '-50%' }}
        animate={{ opacity: 1, scale: 1, y: 0, x: '-50%' }}
        exit={{ opacity: 0, scale: 0.9, y: 5, x: '-50%' }}
        transition={{ duration: 0.15 }}
        style={{
          position: 'absolute',
          top: `${position.y - 48}px`, // position above the selection
          left: `${position.x}px`,
          zIndex: 500,
        }}
        onMouseDown={(e) => {
          // Prevent selection from collapsing when clicking elements inside the menu
          // Use stopPropagation instead of preventDefault to avoid breaking button click events
          e.stopPropagation();
        }}
        className="text-selection-menu rounded-xl bg-zinc-900/95 backdrop-blur-2xl border border-white/10 shadow-2xl p-1 flex items-center gap-1"
      >
        <span className="px-2 py-1 text-[10px] font-semibold text-zinc-300 max-w-[100px] truncate border-r border-white/10 mr-1 select-none">
          &ldquo;{text}&rdquo;
        </span>

        {actions.map((act) => {
          const Icon = act.icon;
          return (
            <Tooltip key={act.id}>
              <TooltipTrigger asChild>
                <button
                  type="button"
                  aria-label={act.label}
                  onClick={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    onAction(act.id, text);
                    onClose();
                  }}
                  className="w-7 h-7 rounded-lg flex items-center justify-center text-zinc-400 hover:text-white hover:bg-white/10 active:scale-90 transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <Icon className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              </TooltipTrigger>
              <TooltipContent side="top" className="bg-zinc-950 border border-white/10 text-[10px] font-medium px-2 py-1 rounded-lg">
                {act.label}
              </TooltipContent>
            </Tooltip>
          );
        })}
      </motion.div>
    </TooltipProvider>
  );
}
