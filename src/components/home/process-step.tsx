'use client';

import React from 'react';
import { LucideIcon, ArrowRight } from 'lucide-react';
import { cn } from '@/lib/utils';

export interface ProcessStepProps {
  stepNumber: number;
  title: string;
  explanation: string;
  microDetail?: string;
  tag?: string;
  icon: LucideIcon;
  isLast?: boolean;
  clayClass?: string;
  bubbleBg?: string;
  bubbleColor?: string;
  glowColor?: string;
  beadBg?: string;
  accentColor?: string;
  floatClass?: string;
}

export function ProcessStep({
  stepNumber,
  title,
  explanation,
  microDetail,
  tag,
  icon: Icon,
  isLast = false,
  clayClass = 'clay-card-violet',
  bubbleBg = 'bg-violet-500/20 border-violet-400/30 text-violet-300',
  bubbleColor = 'shadow-[0_8px_20px_-4px_rgba(139,92,246,0.4)]',
  glowColor = 'bg-violet-500/20',
  beadBg = 'bg-gradient-to-br from-violet-500 to-purple-700',
  accentColor = 'text-violet-400',
  floatClass = 'animate-clay-float-1',
}: ProcessStepProps) {
  return (
    <div className={cn("relative group h-full flex flex-col select-none", floatClass)}>
      {/* Soft ambient colored glow shadow under the floating clay card */}
      <div
        className={cn(
          "absolute -inset-1 rounded-[2.2rem] opacity-35 group-hover:opacity-85 blur-xl transition-all duration-500 pointer-events-none -z-10",
          glowColor
        )}
      />

      {/* Desktop connecting pipeline conduit to the next card */}
      {!isLast && (
        <div className="hidden lg:flex items-center absolute top-12 -right-4 lg:-right-8 w-8 z-30 pointer-events-none">
          <div className="w-full h-[2px] bg-gradient-to-r from-white/30 via-white/15 to-transparent relative">
            <div className="absolute right-0 -top-1.5 w-3 h-3 text-white/40">
              <ArrowRight className="w-3 h-3" />
            </div>
          </div>
        </div>
      )}

      {/* Tactile 3D Clay Body */}
      <div
        className={cn(
          "clay-card relative w-full h-full flex flex-col justify-between text-left p-6 sm:p-7 rounded-[2rem]",
          "cursor-default overflow-hidden transition-all duration-300",
          "hover:-translate-y-1.5 hover:shadow-2xl hover:shadow-black/60",
          "normal-case tracking-normal [font-family:var(--font-space-grotesk),sans-serif]",
          clayClass
        )}
      >
        {/* Top Header Row: 3D Molded Clay Icon Socket & Step Bead */}
        <div>
          <div className="flex items-center justify-between gap-3 mb-5">
            {/* 3D Molded Clay Icon Socket with Step Bead */}
            <div className="relative">
              <div
                className={cn(
                  "clay-icon-bubble w-14 h-14 rounded-[1.25rem] border flex items-center justify-center transition-transform duration-300 group-hover:scale-110 group-hover:-rotate-3",
                  bubbleBg,
                  bubbleColor
                )}
              >
                <Icon className="w-6 h-6 drop-shadow-sm" />
              </div>

              {/* Floating 3D Clay Step Bead */}
              <div
                className={cn(
                  "absolute -top-2.5 -right-2.5 w-7 h-7 rounded-full flex items-center justify-center text-xs font-black text-white shadow-md border border-white/30",
                  beadBg
                )}
              >
                {stepNumber}
              </div>
            </div>

            {/* Step Tag Pill */}
            {tag && (
              <span
                className={cn(
                  "clay-pill text-[9px] font-mono font-bold uppercase tracking-wider px-2.5 py-1 text-zinc-300 shadow-sm",
                  accentColor
                )}
              >
                {tag}
              </span>
            )}
          </div>

          {/* Step Title */}
          <div className="text-base sm:text-lg font-extrabold text-white tracking-tight [font-family:var(--font-space-grotesk),sans-serif] group-hover:text-zinc-100 transition-colors mb-2 normal-case">
            {title}
          </div>

          {/* Step Explanation */}
          <p className="text-xs sm:text-sm text-zinc-300 [font-family:var(--font-space-grotesk),sans-serif] leading-relaxed mb-4 normal-case font-normal">
            {explanation}
          </p>
        </div>

        {/* Bottom Micro-Detail Badge */}
        {microDetail && (
          <div className="pt-3 border-t border-white/5 w-full">
            <div
              className={cn(
                "inline-flex items-center clay-pill px-3 py-1 text-[10px] font-bold tracking-wider uppercase shadow-sm",
                accentColor
              )}
            >
              {microDetail}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
