'use client';

import { useState, useEffect, useRef } from 'react';
import { motion } from 'framer-motion';
import { usePrefersReducedMotion } from '@/components/ui/use-reduced-motion';

interface StatItem {
  value: number;
  label: string;
  suffix: string;
}

const COUNT_UP_MS = 1500;

function StatCard({ value, label, suffix }: StatItem) {
  const formatNumber = (num: number): string => {
    if (num >= 1000000) return `${(num / 1000000).toFixed(1)}M`;
    if (num >= 1000) return `${(num / 1000).toFixed(1)}K`;
    return num.toString();
  };

  return (
    <div className="clay-card p-6 md:p-7 rounded-[2rem] text-center group select-none transition-all">
      <div className="text-3xl md:text-4xl font-black text-white tabular-nums tracking-tight">
        <span className="bg-gradient-to-b from-white to-white/70 bg-clip-text text-transparent">
          {formatNumber(value)}
        </span>
        <span className="text-violet-400 drop-shadow-sm">{suffix}</span>
      </div>
      <p className="text-[11px] md:text-xs text-zinc-400 font-extrabold mt-2 uppercase tracking-wider">
        {label}
      </p>
    </div>
  );
}

function SkeletonCard() {
  return (
    <div className="clay-card p-6 md:p-7 rounded-[2rem] text-center motion-safe:animate-pulse" aria-hidden="true">
      <div className="flex justify-center">
        <div className="h-9 md:h-[2.25rem] w-24 rounded-xl shimmer bg-zinc-800/60" />
      </div>
      <div className="flex justify-center mt-2">
        <div className="h-[12px] w-28 rounded-lg shimmer bg-zinc-800/40" />
      </div>
    </div>
  );
}

export function StatsCounter() {
  const shouldReduceMotion = usePrefersReducedMotion();
  const [stats, setStats] = useState<StatItem[]>([
    { value: 0, label: 'Maps Generated', suffix: '+' },
    { value: 0, label: 'Users Joined', suffix: '+' },
    { value: 0, label: 'Total Nodes', suffix: '+' },
    { value: 0, label: 'Study Hours', suffix: '+' },
  ]);
  const [loading, setLoading] = useState(true);
  const [unavailable, setUnavailable] = useState(false);
  const sectionRef = useRef<HTMLElement>(null);
  const [visibleAt, setVisibleAt] = useState<number | null>(null);
  const [alreadyVisible, setAlreadyVisible] = useState(false);
  const [responseAt, setResponseAt] = useState<number | null>(null);
  const settledBeforeData = visibleAt !== null && responseAt !== null && responseAt - visibleAt >= COUNT_UP_MS;
  const [progress, setProgress] = useState(0);

  useEffect(() => {
    const section = sectionRef.current;
    if (!section || shouldReduceMotion) return;
    const rect = section.getBoundingClientRect();
    const inViewportOnLoad = rect.top < window.innerHeight && rect.bottom > 0;
    if (inViewportOnLoad || typeof IntersectionObserver === 'undefined') {
      const frame = requestAnimationFrame(() => setAlreadyVisible(true));
      return () => cancelAnimationFrame(frame);
    }
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry?.isIntersecting) return;
      setVisibleAt(performance.now());
      observer.disconnect();
    }, { threshold: 0.15 });
    observer.observe(section);
    return () => observer.disconnect();
  }, [shouldReduceMotion]);

  useEffect(() => {
    if (loading || shouldReduceMotion || alreadyVisible || visibleAt === null || settledBeforeData) return;
    const remaining = COUNT_UP_MS - (performance.now() - visibleAt);
    let frame = 0;
    const animate = (time: number) => {
      const fraction = Math.max(0, Math.min(1, (time - visibleAt) / COUNT_UP_MS));
      setProgress(1 - Math.pow(1 - fraction, 2));
      if (fraction < 1) frame = requestAnimationFrame(animate);
    };
    frame = requestAnimationFrame(animate);
    const deadline = window.setTimeout(() => {
      cancelAnimationFrame(frame);
      setProgress(1);
    }, Math.max(0, remaining));
    return () => {
      cancelAnimationFrame(frame);
      window.clearTimeout(deadline);
    };
  }, [loading, shouldReduceMotion, alreadyVisible, visibleAt, settledBeforeData]);


  useEffect(() => {
    let mounted = true;

    fetch('/api/stats/public')
      .then((res) => {
        if (!res.ok) throw new Error('Public stats unavailable');
        return res.json();
      })
      .then((data: { mapsCount: number; usersCount: number; nodesCount: number; studyHours: number }) => {
        if (!mounted) return;
        if (![data.mapsCount, data.usersCount, data.nodesCount, data.studyHours].every(Number.isFinite)) throw new Error('Invalid public stats');
        setResponseAt(performance.now());
        setStats([
          { value: data.mapsCount, label: 'Maps Generated', suffix: '+' },
          { value: data.usersCount, label: 'Users Joined', suffix: '+' },
          { value: data.nodesCount, label: 'Total Nodes', suffix: '+' },
          { value: data.studyHours, label: 'Study Hours', suffix: '+' },
        ]);
      })
      .catch(() => { if (mounted) setUnavailable(true); })
      .finally(() => {
        if (mounted) setLoading(false);
      });

    return () => { mounted = false; };
  }, []);

  return (
    <section ref={sectionRef} className="py-10 md:py-14 relative overflow-hidden">
      <style jsx>{`
        @media (prefers-reduced-motion: no-preference) {
          @keyframes shimmer {
            0% { background-position: -200% 0; }
            100% { background-position: 200% 0; }
          }
          .shimmer {
            background: linear-gradient(
              90deg,
              rgb(39 39 42) 25%,
              rgb(63 63 70) 50%,
              rgb(39 39 42) 75%
            );
            background-size: 200% 100%;
            animation: shimmer 1.5s ease-in-out infinite;
          }
        }
        @media (prefers-reduced-motion: reduce) {
          .shimmer {
            background: rgb(39 39 42);
          }
        }
      `}</style>
      <div className="absolute inset-0 bg-gradient-to-r from-primary/5 via-transparent to-purple-500/5" />
      <div className="mx-auto max-w-5xl px-6 relative">
        <div className="grid grid-cols-2 md:grid-cols-4 gap-6 md:gap-8">
          {loading ? (
            <>
              {[0, 1, 2, 3].map((i) => (
                <motion.div
                  key={i}
                  initial={shouldReduceMotion ? false : { opacity: 0, y: 20 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={shouldReduceMotion ? { duration: 0 } : { delay: i * 0.1 }}
                >
                  <SkeletonCard />
                </motion.div>
              ))}
            </>
          ) : unavailable ? (
            <p className="col-span-full text-center text-sm text-muted-foreground">Site stats are temporarily unavailable.</p>
          ) : (
            stats.map(stat => (
              <StatCard
                key={stat.label}
                {...stat}
                value={shouldReduceMotion || settledBeforeData || alreadyVisible ? stat.value : Math.floor(stat.value * progress)}
              />
            ))
          )}
        </div>
      </div>
    </section>
  );
}
