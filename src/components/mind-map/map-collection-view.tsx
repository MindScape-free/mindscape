'use client';

import { useSyncExternalStore, type ReactNode } from 'react';
import { useLocalStorage } from '@/hooks/use-local-storage';
import { LayoutGrid, PanelsTopLeft } from 'lucide-react';
import { Select, SelectContent, SelectItem, SelectTrigger } from '@/components/ui/select';
import { cn } from '@/lib/utils';

const MAP_COLLECTION_VIEWS = [
  { value: 'gallery', label: 'Gallery', icon: LayoutGrid, grid: 'gap-4 sm:grid-cols-2 xl:grid-cols-3', skeleton: 'h-60' },
  { value: 'compact', label: 'Compact', icon: PanelsTopLeft, grid: 'gap-3 lg:grid-cols-2', skeleton: 'h-28' },
] as const;
export type MapCollectionView = (typeof MAP_COLLECTION_VIEWS)[number]['value'];

export const MAP_COLLECTION_TOOLBAR = 'sticky top-[var(--navbar-height)] z-40 -mx-2 mb-6 flex flex-col items-stretch justify-between gap-2.5 rounded-b-2xl bg-background px-2 py-2.5 shadow-[0_8px_16px_-12px_rgba(0,0,0,0.9)] md:mb-8 md:flex-row md:items-center md:gap-4 md:px-3';

export function getMapCollectionView(view: unknown) {
  return MAP_COLLECTION_VIEWS.find(option => option.value === view) ?? MAP_COLLECTION_VIEWS[1];
}

// The server and first hydration render always agree; browser preferences apply afterward.
const subscribeToHydration = () => () => {};
const isClient = () => true;
const isServer = () => false;

export function useMapCollectionView(storageKey: string) {
  const [preference, setPreference] = useLocalStorage<MapCollectionView>(storageKey, 'compact');
  const hydrated = useSyncExternalStore(subscribeToHydration, isClient, isServer);
  return [getMapCollectionView(hydrated ? preference : 'compact'), setPreference] as const;
}

export function mapCollectionCardClasses(view: MapCollectionView) {
  return cn('group relative flex h-full min-w-0 overflow-hidden rounded-2xl border border-border bg-card transition-colors hover:border-accent/35', view === 'gallery' ? 'flex-col' : 'min-h-28 items-stretch');
}

export function mapCollectionCoverClasses(view: MapCollectionView) {
  return cn('group/image relative shrink-0 overflow-hidden', view === 'gallery' ? 'aspect-[16/9] w-full' : 'w-[23%] sm:w-[28%]');
}

export function mapCollectionImageClasses(view: MapCollectionView) {
  return cn('object-cover motion-safe:transition-transform motion-safe:duration-300 motion-safe:group-hover/image:scale-[1.03]', view === 'gallery' && '[mask-image:linear-gradient(to_bottom,#000_52%,transparent_97%)]', view === 'compact' && '[mask-image:linear-gradient(to_right,#000_50%,transparent_96%)]');
}

type MapCollectionCardBodyProps = {
  view: MapCollectionView;
  title: ReactNode;
  metadata: ReactNode;
  indicator?: ReactNode;
  actions?: ReactNode;
};

export function MapCollectionCardBody({ view, title, metadata, indicator, actions }: MapCollectionCardBodyProps) {
  const metadataClass = 'flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground';

  if (view === 'gallery') {
    return (
      <div className="flex min-w-0 flex-1 items-center gap-1.5 px-4 pb-3 pt-0.5 sm:gap-2">
        <div className="min-w-0 flex-1">
          {title}
          <div className={cn('mt-1', metadataClass)}>{metadata}{indicator}</div>
        </div>
        {actions}
      </div>
    );
  }

  return (
    <div className="grid min-w-0 flex-1 grid-cols-[minmax(0,1fr)_auto] content-between items-center gap-x-2 gap-y-2 py-3 pl-1 pr-2 sm:gap-x-3 sm:px-4 sm:py-4">
      <div className="col-start-1 row-start-1 min-w-0">{title}</div>
      {actions && <div className="col-start-2 row-start-1 justify-self-end">{actions}</div>}
      <div className={cn('col-start-1 row-start-2', metadataClass)}>{metadata}</div>
      {indicator && <div className="col-start-2 row-start-2 justify-self-end text-muted-foreground">{indicator}</div>}
    </div>
  );
}

export function MapCollectionViewPicker({ label, view, onChange }: { label: string; view: MapCollectionView; onChange: (view: MapCollectionView) => void }) {
  const selectedView = getMapCollectionView(view);
  return (
    <>
      <div role="group" aria-label={label} className="hidden items-center gap-0.5 rounded-xl border border-border bg-secondary p-0.5 md:flex">
        {MAP_COLLECTION_VIEWS.map(({ value, label, icon: Icon }) => (
          <button
            key={value}
            type="button"
            aria-pressed={view === value}
            onClick={() => onChange(value)}
            className={cn(
              'inline-flex h-10 items-center gap-1.5 rounded-[9px] border border-transparent px-2.5 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring',
              view === value ? 'border-violet-300/25 bg-violet-500/25 text-violet-100' : 'text-muted-foreground hover:bg-white/5 hover:text-foreground',
            )}
          >
            <Icon className="size-3.5" aria-hidden="true" />{label}
          </button>
        ))}
      </div>
      <Select value={view} onValueChange={(value) => {
        const option = MAP_COLLECTION_VIEWS.find(item => item.value === value);
        if (option) onChange(option.value);
      }}>
        <SelectTrigger aria-label={label + ': ' + selectedView.label} className="h-11 w-auto shrink-0 gap-2 rounded-xl clay-btn md:hidden">
          <span className="inline-flex items-center gap-1.5">
            <selectedView.icon className="size-3.5 text-violet-300" aria-hidden="true" />
            View: {selectedView.label}
          </span>
        </SelectTrigger>
        <SelectContent align="end">
          {MAP_COLLECTION_VIEWS.map(({ value, label, icon: Icon }) => (
            <SelectItem key={value} value={value}>
              <span className="inline-flex items-center gap-2"><Icon className="size-3.5" aria-hidden="true" />{label}</span>
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </>
  );
}
