'use client';

import { Skeleton } from '@/components/ui/skeleton';

export function StatCardSkeleton({ className }: { className?: string }) {
  return (
    <div className={`rounded-3xl bg-card border border-border p-6 ${className || ''}`}>
      <div className="flex items-center gap-3 mb-4">
        <Skeleton className="h-10 w-10 rounded-2xl" />
        <Skeleton className="h-4 w-20 rounded-lg" />
      </div>
      <Skeleton className="h-8 w-24 rounded-xl" />
    </div>
  );
}

export function HealthScoreSkeleton() {
  return (
    <div className="rounded-3xl bg-card border border-border p-6 flex flex-col items-center justify-center">
      <Skeleton className="w-16 h-16 rounded-full mb-3" />
      <Skeleton className="h-3 w-16 rounded-lg mb-2" />
      <Skeleton className="h-6 w-20 rounded-full" />
    </div>
  );
}

export function AnalyticsCardSkeleton({ variant }: { variant?: 'mode' | 'depth' | 'source' | 'submaps' | 'public' | 'persona' | 'contributors' }) {
  const containerStyle = "min-w-0 overflow-hidden rounded-2xl border border-border bg-card p-4 sm:p-6";
  
  if (variant === 'mode' || variant === 'depth') {
    return (
      <div className={containerStyle}>
        <div className="flex items-center gap-3 mb-6">
          <Skeleton className="h-10 w-10 rounded-2xl" />
          <Skeleton className="h-5 w-32 rounded-xl" />
        </div>
        <div className="grid grid-cols-3 gap-2 sm:gap-3">
          {[1, 2, 3].map((i) => (
            <div key={i} className="min-w-0 p-2 sm:p-3 rounded-xl border border-border">
              <div className="flex items-center gap-2 mb-3">
                <Skeleton className="h-6 w-6 rounded-lg" />
                <Skeleton className="h-3 w-16 max-w-full" />
              </div>
              <Skeleton className="h-8 w-20 max-w-full" />
            </div>
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className={containerStyle}>
      <div className="flex items-center gap-3 mb-6">
        <Skeleton className="h-10 w-10 rounded-2xl" />
        <div className="space-y-2">
          <Skeleton className="h-5 w-40 rounded-xl" />
          <Skeleton className="h-3 w-32 rounded-lg" />
        </div>
      </div>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {[1, 2, 3, 4].map((i) => (
          <Skeleton key={i} className="h-24 rounded-2xl border" />
        ))}
      </div>
    </div>
  );
}

export function HeatmapSkeleton() {
  return (
    <div className="rounded-[2.5rem] bg-card border border-border p-8 relative overflow-hidden">
      <div className="mb-8 flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-2">
          <Skeleton className="h-6 w-48 rounded-xl" />
          <Skeleton className="h-4 w-64 rounded-lg" />
        </div>
        <div className="flex gap-3">
          <Skeleton className="h-10 w-10 rounded-xl" />
          <Skeleton className="h-10 w-32 rounded-xl" />
          <Skeleton className="h-10 w-10 rounded-xl" />
        </div>
      </div>
      <div className="grid grid-cols-7 gap-1.5">
        {Array.from({ length: 35 }).map((_, i) => (
          <Skeleton key={i} className="h-10 rounded-lg" />
        ))}
      </div>
    </div>
  );
}

export function TopContributorsSkeleton() {
  return (
    <div className="rounded-[2.5rem] bg-card border border-border p-8">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-2">
          <Skeleton className="h-6 w-40 rounded-xl" />
          <Skeleton className="h-4 w-52 rounded-lg" />
        </div>
        <div className="flex gap-2 p-1.5 bg-card rounded-2xl border border-border">
          {[1, 2].map(i => <Skeleton key={i} className="h-8 w-20 rounded-xl" />)}
        </div>
      </div>
      <div className="space-y-3">
        {Array.from({ length: 5 }).map((_, i) => (
          <div key={i} className="flex items-center gap-4 p-4 rounded-2xl bg-card border border-border">
            <Skeleton className="h-10 w-10 rounded-full" />
            <div className="flex-1 space-y-2">
              <Skeleton className="h-4 w-32 rounded" />
              <Skeleton className="h-3 w-20 rounded" />
            </div>
            <Skeleton className="h-6 w-16 rounded-lg" />
          </div>
        ))}
      </div>
    </div>
  );
}
