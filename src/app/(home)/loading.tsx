import { Skeleton } from '@/components/ui/skeleton';

/**
 * Home route skeleton fallback (hero + generator input card + quick-start tiles).
 */
export default function Loading() {
  return (
    <div
      role="status"
      aria-live="polite"
      aria-label="Loading Home"
      className="mx-auto min-h-[calc(100dvh-var(--navbar-height))] w-full max-w-4xl px-4 pb-16 pt-14 sm:px-6 sm:pt-20"
    >
      {/* Hero heading skeleton */}
      <div className="mx-auto mb-8 flex max-w-2xl flex-col items-center gap-3 text-center">
        <Skeleton className="h-11 w-4/5 rounded-xl sm:h-14" />
        <Skeleton className="h-5 w-2/3 rounded-lg" />
      </div>

      {/* Main generator input card skeleton */}
      <div className="mx-auto mb-6 rounded-2xl border border-border bg-card p-4 sm:p-5 space-y-4">
        <Skeleton className="h-16 w-full rounded-xl" />
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex items-center gap-2">
            <Skeleton className="h-9 w-24 rounded-xl" />
            <Skeleton className="h-9 w-24 rounded-xl" />
          </div>
          <Skeleton className="h-10 w-36 rounded-xl" />
        </div>
      </div>

      {/* Source strip / quick-start chips skeleton */}
      <div className="mx-auto flex flex-wrap items-center justify-center gap-2">
        {Array.from({ length: 6 }).map((_, i) => (
          <Skeleton key={i} className="h-9 w-28 rounded-xl" />
        ))}
      </div>
    </div>
  );
}
