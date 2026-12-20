import { Skeleton } from '@/components/ui/skeleton';

export default function FAQLoading() {
  return (
    <div
      role="status"
      aria-live="polite"
      aria-label="Loading FAQ"
      className="mx-auto min-h-[calc(100dvh-var(--navbar-height))] w-full max-w-4xl px-4 pb-16 pt-12 sm:px-6 sm:pt-16"
    >
      <div className="mx-auto mb-10 flex max-w-xl flex-col items-center gap-3 text-center">
        <Skeleton className="h-10 w-3/4 rounded-xl sm:h-12" />
        <Skeleton className="h-4 w-2/3 rounded-lg" />
      </div>
      <div className="mx-auto mb-8 max-w-md">
        <Skeleton className="h-11 w-full rounded-full" />
      </div>
      <div className="mx-auto max-w-3xl space-y-4">
        {Array.from({ length: 6 }).map((_, i) => (
          <div key={i} className="rounded-2xl border border-border bg-card p-4 sm:p-5">
            <Skeleton className="h-5 w-2/5 rounded-md" />
          </div>
        ))}
      </div>
    </div>
  );
}
