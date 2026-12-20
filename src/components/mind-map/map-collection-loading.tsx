import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/lib/utils';
import type { MapCollectionView } from './map-collection-view';

export function MapCollectionCardSkeleton({ view }: { view: MapCollectionView }) {
  const gallery = view === 'gallery';

  return (
    <div aria-hidden="true" className={cn('flex min-w-0 overflow-hidden rounded-2xl border border-border bg-card', gallery ? 'flex-col' : 'min-h-28')}>
      <Skeleton className={cn('shrink-0 rounded-none', gallery ? 'aspect-video w-full' : 'w-[23%] sm:w-[28%]')} />
      <div className="flex min-w-0 flex-1 flex-col justify-between gap-3 p-3 sm:p-4">
        <div className="flex items-center justify-between gap-2">
          <Skeleton className="h-5 w-4/5 rounded-md" />
          <Skeleton className="size-6 shrink-0 rounded-md" />
        </div>
        <div className="flex items-center justify-between gap-2">
          <Skeleton className="h-4 w-20 max-w-[50%] rounded-md" />
          <Skeleton className="h-4 w-12 max-w-[25%] rounded-md" />
        </div>
      </div>
    </div>
  );
}

export function MapCollectionLoading({ label, view = 'compact' }: { label: string; view?: MapCollectionView }) {
  return (
    <div role="status" aria-label={label} className="mx-auto min-h-[calc(100dvh-var(--navbar-height))] w-full max-w-7xl px-4 pb-10 pt-10 sm:px-6 sm:pt-14">
      <div className="mx-auto mb-8 flex max-w-2xl flex-col items-center gap-3">
        <Skeleton className="h-10 w-3/4 sm:h-12" />
        <Skeleton className="h-4 w-2/3 rounded-lg" />
      </div>
      <div className="mb-6 flex flex-wrap gap-2.5 md:justify-between">
        <Skeleton className="h-11 w-full md:max-w-md" />
        <div className="flex gap-2.5">
          <Skeleton className="h-11 w-24 sm:w-36" />
          <Skeleton className="h-11 w-28 sm:w-40" />
        </div>
      </div>
      <div className={cn('grid grid-cols-1', view === 'gallery' ? 'gap-4 sm:grid-cols-2 xl:grid-cols-3' : 'gap-3 lg:grid-cols-2')}>
        {Array.from({ length: 6 }, (_, i) => <MapCollectionCardSkeleton key={i} view={view} />)}
      </div>
    </div>
  );
}
