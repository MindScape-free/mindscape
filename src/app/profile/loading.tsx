import { Skeleton } from '@/components/ui/skeleton';

export default function ProfileLoading() {
  return (
    <div role="status" aria-label="Loading your profile" className="flex min-h-[calc(100dvh-var(--navbar-height))] bg-background">
      <div aria-hidden="true" className="hidden w-80 shrink-0 border-r border-border p-6 lg:block xl:p-8">
        <div className="mb-10 space-y-5 rounded-3xl border border-border bg-card p-5">
          <div className="flex items-center gap-4">
            <Skeleton className="size-16 shrink-0 rounded-2xl" />
            <div className="min-w-0 flex-1 space-y-2">
              <Skeleton className="h-5 w-4/5 rounded-md" />
              <Skeleton className="h-3.5 w-full rounded-md" />
            </div>
          </div>
          <Skeleton className="h-12 w-full" />
        </div>
        <div className="space-y-3">
          {Array.from({ length: 4 }, (_, index) => <Skeleton key={index} className="h-12 w-full rounded-2xl" />)}
        </div>
      </div>

      <div aria-hidden="true" className="mx-auto w-full min-w-0 max-w-6xl px-4 py-6 sm:px-6 sm:py-8 lg:px-10">
        <div className="mb-6 flex flex-wrap gap-2 lg:hidden">
          {Array.from({ length: 4 }, (_, index) => <Skeleton key={index} className="h-8 w-24 rounded-full" />)}
        </div>
        <div className="mb-8 flex flex-wrap items-end justify-between gap-4 sm:mb-10">
          <div className="w-64 max-w-full space-y-3">
            <Skeleton className="h-9 w-4/5 rounded-lg sm:h-12" />
            <Skeleton className="h-4 w-full rounded-md" />
          </div>
          <Skeleton className="h-10 w-28" />
        </div>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 2xl:grid-cols-8">
          {Array.from({ length: 8 }, (_, index) => (
            <div key={index} className="min-w-0 space-y-3 rounded-2xl border border-border bg-card p-3 sm:p-4">
              <Skeleton className="size-8 rounded-lg" />
              <Skeleton className="h-5 w-2/3 rounded-md" />
              <Skeleton className="h-3 w-4/5 rounded-md" />
            </div>
          ))}
        </div>
        <div className="mt-8 space-y-4 rounded-2xl border border-border bg-card p-5 sm:p-6">
          <Skeleton className="h-5 w-36 max-w-full rounded-md" />
          <Skeleton className="h-28 w-full rounded-lg sm:h-40" />
        </div>
      </div>
    </div>
  );
}
