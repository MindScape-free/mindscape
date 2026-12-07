'use client';

import { motion, useReducedMotion } from 'framer-motion';
import { Icons } from '@/components/icons';

/**
 * Global loading fallback for suspended routes.
 */
export default function Loading() {
  const shouldReduceMotion = useReducedMotion();

  return (
    <div
      role="status"
      aria-live="polite"
      className="flex flex-col items-center justify-center min-h-[calc(100dvh-var(--navbar-height))] gap-4 px-4"
    >
      <div className="relative">
        <motion.div
          animate={shouldReduceMotion ? undefined : { rotate: 360 }}
          transition={shouldReduceMotion ? undefined : { duration: 3, repeat: Infinity, ease: 'linear' }}
          className="h-16 w-16 rounded-full border-2 border-primary/25 border-t-primary"
        />

        <div className="absolute inset-0 flex items-center justify-center">
          <Icons.logo className="h-7 w-7 text-accent" />
        </div>
      </div>

      <div className="flex flex-col items-center gap-1">
        <span className="text-xs font-semibold uppercase tracking-[0.2em] text-muted-foreground font-orbitron">
          Loading MindScape...
        </span>
      </div>
    </div>
  );
}
