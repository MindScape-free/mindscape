'use client';

import React from 'react';
import { motion } from 'framer-motion';
import {
  FileText,
  Video,
  Globe,
  Image as ImageIcon,
  PenLine,
  Layers,
  Sparkles,
  Upload,
  Link2,
  Type,
  ArrowRight,
  ShieldCheck,
  Zap,
} from 'lucide-react';
import { cn } from '@/lib/utils';

interface SourceTypeCard {
  id: string;
  icon: React.ComponentType<{ className?: string }>;
  title: string;
  tag: string;
  subtitle: string;
  features: string;
  action: string;
  actionIcon: React.ComponentType<{ className?: string }>;
  accentColor: string;
  clayClass: string;
  bubbleBg: string;
  bubbleColor: string;
  glowColor: string;
  floatClass: string;
}

const SOURCE_TYPES: SourceTypeCard[] = [
  {
    id: 'pdf',
    icon: FileText,
    title: 'PDF Document',
    tag: '.PDF',
    subtitle: 'Upload research papers, academic textbooks, or reports.',
    features: 'Auto-extracts chapters & formulas',
    action: 'Upload PDF',
    actionIcon: Upload,
    accentColor: 'text-emerald-400',
    clayClass: 'clay-card-emerald',
    bubbleBg: 'bg-emerald-500/20 border-emerald-400/30 text-emerald-300',
    bubbleColor: 'shadow-[0_8px_20px_-4px_rgba(16,185,129,0.5)]',
    glowColor: 'bg-emerald-500/20',
    floatClass: 'animate-clay-float-1',
  },
  {
    id: 'youtube',
    icon: Video,
    title: 'YouTube Video',
    tag: 'VIDEO',
    subtitle: 'Paste any lecture or podcast link to summarize.',
    features: 'Auto-captures video transcripts',
    action: 'Paste Link',
    actionIcon: Link2,
    accentColor: 'text-rose-400',
    clayClass: 'clay-card-ruby',
    bubbleBg: 'bg-rose-500/20 border-rose-400/30 text-rose-300',
    bubbleColor: 'shadow-[0_8px_20px_-4px_rgba(244,63,94,0.5)]',
    glowColor: 'bg-rose-500/20',
    floatClass: 'animate-clay-float-2',
  },
  {
    id: 'website',
    icon: Globe,
    title: 'Web Article',
    tag: 'URL',
    subtitle: 'Enter any documentation page, blog, or news link.',
    features: 'Clean reader-mode scraping',
    action: 'Enter URL',
    actionIcon: Link2,
    accentColor: 'text-sky-400',
    clayClass: 'clay-card-cyan',
    bubbleBg: 'bg-sky-500/20 border-sky-400/30 text-sky-300',
    bubbleColor: 'shadow-[0_8px_20px_-4px_rgba(14,165,233,0.5)]',
    glowColor: 'bg-sky-500/20',
    floatClass: 'animate-clay-float-3',
  },
  {
    id: 'image',
    icon: ImageIcon,
    title: 'Diagram & Image',
    tag: 'OCR',
    subtitle: 'Upload flowcharts, whiteboard snapshots, or slides.',
    features: 'Vision AI reads diagrams & text',
    action: 'Upload Image',
    actionIcon: Upload,
    accentColor: 'text-pink-400',
    clayClass: 'clay-card-pink',
    bubbleBg: 'bg-pink-500/20 border-pink-400/30 text-pink-300',
    bubbleColor: 'shadow-[0_8px_20px_-4px_rgba(236,72,153,0.5)]',
    glowColor: 'bg-pink-500/20',
    floatClass: 'animate-clay-float-1',
  },
  {
    id: 'text',
    icon: PenLine,
    title: 'Raw Notes & Text',
    tag: 'NOTES',
    subtitle: 'Type or paste quick brainstorm notes & thoughts.',
    features: 'Structures freeform ideas instantly',
    action: 'Type Notes',
    actionIcon: Type,
    accentColor: 'text-violet-400',
    clayClass: 'clay-card-violet',
    bubbleBg: 'bg-violet-500/20 border-violet-400/30 text-violet-300',
    bubbleColor: 'shadow-[0_8px_20px_-4px_rgba(139,92,246,0.5)]',
    glowColor: 'bg-violet-500/20',
    floatClass: 'animate-clay-float-2',
  },
  {
    id: 'multi',
    icon: Layers,
    title: 'Combine Sources',
    tag: 'BUNDLE',
    subtitle: 'Combine PDFs, URLs, and notes into one synthesis.',
    features: 'Cross-document concept bridging',
    action: 'Combine All',
    actionIcon: Zap,
    accentColor: 'text-amber-400',
    clayClass: 'clay-card-amber',
    bubbleBg: 'bg-amber-500/20 border-amber-400/30 text-amber-300',
    bubbleColor: 'shadow-[0_8px_20px_-4px_rgba(245,158,11,0.5)]',
    glowColor: 'bg-amber-500/20',
    floatClass: 'animate-clay-float-3',
  },
];

interface SourceTypeCardsProps {
  onSourceSelect?: (type: string) => void;
  onScrollToInput?: () => void;
}

export function SourceTypeCards({ onSourceSelect, onScrollToInput }: SourceTypeCardsProps) {
  const handleClick = (type: string) => {
    if (onSourceSelect) onSourceSelect(type);
    if (onScrollToInput) onScrollToInput();
  };

  return (
    <section className="relative py-20 md:py-28 overflow-hidden select-none">
      {/* Background ambient lighting */}
      <div className="absolute inset-0 pointer-events-none -z-10">
        <div className="absolute top-1/3 left-1/4 w-[28rem] h-[28rem] bg-violet-600/10 rounded-full blur-[140px]" />
        <div className="absolute bottom-1/4 right-1/4 w-[30rem] h-[30rem] bg-cyan-600/10 rounded-full blur-[150px]" />
      </div>

      <div className="relative mx-auto max-w-7xl px-4 sm:px-6">
        {/* Section Header */}
        <div className="text-center mb-12 md:mb-16">
          <motion.div
            initial={{ opacity: 0, y: 10 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true }}
            transition={{ duration: 0.4 }}
          >
            <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full clay-pill text-zinc-300 text-xs font-mono tracking-wider uppercase mb-5 backdrop-blur-md shadow-sm">
              <Sparkles className="w-3.5 h-3.5 text-violet-400 animate-pulse" />
              <span>6 Interactive Source Formats</span>
            </div>
          </motion.div>

          <motion.h2
            initial={{ opacity: 0, y: 12 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true }}
            transition={{ duration: 0.45, delay: 0.08 }}
            className="text-3xl sm:text-4xl md:text-5xl font-black tracking-tight text-white font-sans"
          >
            Start from{' '}
            <span className="text-transparent bg-clip-text bg-gradient-to-r from-violet-400 via-fuchsia-400 to-cyan-400">
              any source
            </span>
          </motion.h2>

          <motion.p
            initial={{ opacity: 0, y: 12 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true }}
            transition={{ duration: 0.45, delay: 0.14 }}
            className="text-zinc-400 text-sm md:text-base mt-3.5 max-w-xl mx-auto leading-relaxed font-sans"
          >
            MindScape synthesizes research papers, lecture videos, websites, diagrams, and notes into unified, navigable knowledge.
          </motion.p>
        </div>

        {/* 3D Floating Claymation Cards Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-4 sm:gap-4.5 max-w-7xl mx-auto items-stretch [perspective:1000px]">
          {SOURCE_TYPES.map((type) => {
            const Icon = type.icon;
            const ActionIcon = type.actionIcon;

            return (
              <div key={type.id} className={cn("relative group h-full flex", type.floatClass)}>
                {/* Soft ambient colored glow shadow under the floating clay card */}
                <div
                  className={cn(
                    "absolute -inset-1 rounded-[2.2rem] opacity-35 group-hover:opacity-85 blur-xl transition-all duration-500 pointer-events-none -z-10",
                    type.glowColor
                  )}
                />

                {/* Tactile 3D Clay Body */}
                <div
                  role="button"
                  tabIndex={0}
                  onClick={() => handleClick(type.id)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      handleClick(type.id);
                    }
                  }}
                  className={cn(
                    "clay-card relative w-full h-full flex flex-col justify-between text-left p-5 rounded-[2rem]",
                    "cursor-pointer overflow-hidden select-none",
                    "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-400 focus-visible:ring-offset-2 focus-visible:ring-offset-black",
                    "normal-case tracking-normal [font-family:var(--font-space-grotesk),sans-serif]",
                    type.clayClass
                  )}
                >
                  {/* Top Block: 3D Molded Clay Icon & Clay Pill Tag */}
                  <div>
                    <div className="flex items-center justify-between gap-2 mb-4">
                      {/* 3D Molded Clay Icon Bubble */}
                      <div
                        className={cn(
                          "clay-icon-bubble w-13 h-13 md:w-14 md:h-14 flex items-center justify-center shrink-0",
                          "border transition-transform duration-300 group-hover:scale-110 group-hover:-rotate-3",
                          type.bubbleBg,
                          type.bubbleColor
                        )}
                      >
                        <Icon className="w-6 h-6 drop-shadow-sm" />
                      </div>

                      {/* Tactile 3D Clay Pill Tag */}
                      <span
                        className={cn(
                          "clay-pill text-[10px] font-mono font-bold tracking-wider px-2.5 py-1 text-zinc-300 shadow-sm",
                          type.accentColor
                        )}
                      >
                        {type.tag}
                      </span>
                    </div>

                    {/* Card Title */}
                    <div className="text-base md:text-lg font-extrabold text-white tracking-tight [font-family:var(--font-space-grotesk),sans-serif] group-hover:text-zinc-100 transition-colors mb-1.5 normal-case">
                      {type.title}
                    </div>

                    {/* Card Description */}
                    <p className="text-xs text-zinc-300 [font-family:var(--font-space-grotesk),sans-serif] leading-relaxed mb-3 normal-case font-normal">
                      {type.subtitle}
                    </p>

                    {/* Feature Highlight */}
                    <p className="text-[11px] text-zinc-400 [font-family:var(--font-space-grotesk),sans-serif] leading-snug line-clamp-2 normal-case font-normal">
                      {type.features}
                    </p>
                  </div>

                  {/* Bottom Action CTA Pill (Full width, Tactile 3D Clay Button, No truncation) */}
                  <div className="mt-5 pt-3 border-t border-white/5 w-full">
                    <div
                      className={cn(
                        "clay-btn w-full flex items-center justify-between py-2.5 px-3.5 rounded-2xl",
                        "text-xs font-bold text-zinc-200 group-hover:text-white [font-family:var(--font-space-grotesk),sans-serif] normal-case tracking-normal transition-all duration-200"
                      )}
                    >
                      <div className="flex items-center gap-2">
                        <ActionIcon className={cn("w-3.5 h-3.5", type.accentColor)} />
                        <span>{type.action}</span>
                      </div>
                      <ArrowRight className="w-3.5 h-3.5 text-zinc-400 transition-transform duration-200 group-hover:translate-x-1 group-hover:text-white" />
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        {/* Bottom privacy & guarantee badge */}
        <motion.div
          initial={{ opacity: 0 }}
          whileInView={{ opacity: 1 }}
          viewport={{ once: true }}
          transition={{ duration: 0.45, delay: 0.25 }}
          className="text-center text-zinc-400 text-xs mt-12 flex items-center justify-center gap-2 font-sans"
        >
          <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" />
          <span>Some sources are read in your browser. Relevant content is sent to an AI provider to build your map. Avoid uploading sensitive files.</span>
        </motion.div>
      </div>
    </section>
  );
}
