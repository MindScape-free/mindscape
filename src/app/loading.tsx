import { Skeleton } from '@/components/ui/skeleton';

export default function Loading() {
  return (
    <div role="status" aria-label="Loading page" className="mx-auto min-h-[calc(100dvh-var(--navbar-height))] w-full max-w-4xl space-y-4 px-4 py-14 sm:px-6">
      <Skeleton className="h-9 w-2/3 max-w-sm" />
      <Skeleton className="h-4 w-4/5 max-w-lg rounded-md" />
      <Skeleton className="h-32 w-full rounded-2xl" />
    </div>
  );
}
