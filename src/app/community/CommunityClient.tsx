'use client';

import { useState, useMemo, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { motion, AnimatePresence, useReducedMotion } from 'framer-motion';
import { Search, Filter, Sparkles, AlertCircle, RefreshCw, LayoutGrid, PanelsTopLeft } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from '@/components/ui/select';
import {
    DropdownMenu,
    DropdownMenuCheckboxItem,
    DropdownMenuContent,
    DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { getSupabaseClient } from '@/lib/supabase-db';
import { mapPublicMindMapRows } from '@/lib/map-mappers';
import { CommunityCard } from '@/components/community/community-card';
import { MapCollectionCardSkeleton } from '@/components/mind-map/map-collection-loading';
import { cn } from '@/lib/utils';
import { FAQSection } from '@/components/faq-section';
import { COMMUNITY_FAQS } from '@/data/faq';
import { useMapCollectionView } from '@/components/mind-map/map-collection-view';

type SortOption = 'recent' | 'views';

export default function CommunityPage() {
    const router = useRouter();
    const supabase = getSupabaseClient();
    const shouldReduceMotion = useReducedMotion();

    const [searchQuery, setSearchQuery] = useState('');
    const [selectedCategories, setSelectedCategories] = useState<string[]>([]);
    const [sortOption, setSortOption] = useState<SortOption>('recent');
    const [selectedView, setPreferredView] = useMapCollectionView('mindscape-community-view');
    const gridClass = cn('grid grid-cols-1', selectedView.grid);
    const [publicMaps, setPublicMaps] = useState<any[]>([]);
    const [isLoading, setIsLoading] = useState(true);
    const [isStreamingMoreMaps, setIsStreamingMoreMaps] = useState(false);
    const [fetchError, setFetchError] = useState<string | null>(null);

    const [reload, setReload] = useState(0);
    const loadPublicMaps = () => {
        setIsLoading(true);
        setIsStreamingMoreMaps(false);
        setFetchError(null);
        setReload(value => value + 1);
    };

    useEffect(() => {
        const controller = new AbortController();
        const { signal } = controller;
        // Cleanup aborts the previous sort or retry before it can change the visible result.
        let active = true;
        async function fetchMaps() {
            const rowsById = new Map<string, any>();
            let offset = 0;

            try {
                while (active && !signal.aborted) {
                    const size = offset === 0 ? 12 : 24;
                    let query = supabase.from('public_mindmaps').select('*').eq('is_public', true);
                    query = sortOption === 'recent'
                        ? query.order('updated_at', { ascending: false, nullsFirst: false })
                        : query.order('public_views', { ascending: false, nullsFirst: false });
                    const { data, error } = await query.order('id').range(offset, offset + size - 1).abortSignal(signal);

                    if (error) throw error;
                    if (!active || signal.aborted) return;

                    if (!data?.length) {
                        if (offset === 0) {
                            setPublicMaps([]);
                        }
                        setIsStreamingMoreMaps(false);
                        break;
                    }

                    for (const row of data) {
                        rowsById.set(String(row.id), row);
                    }

                    const hasMore = data.length === size;
                    setPublicMaps(mapPublicMindMapRows(Array.from(rowsById.values())));
                    if (offset === 0) {
                        setIsLoading(false);
                    }
                    setIsStreamingMoreMaps(hasMore);

                    if (!hasMore) {
                        break;
                    }
                    offset += data.length;
                }
            } catch {
                if (active && !signal.aborted) {
                    setPublicMaps([]);
                    setFetchError("We couldn't load community mind maps right now.");
                }
            } finally {
                if (active && !signal.aborted) {
                    setIsLoading(false);
                    setIsStreamingMoreMaps(false);
                }
            }
        }
        void fetchMaps();
        return () => { active = false; controller.abort(); };
    }, [sortOption, supabase, reload]);

    const { categories, categoryCounts } = useMemo(() => {
        const counts = new Map<string, number>();
        publicMaps?.forEach(map => {
            map.publicCategories?.forEach((cat: string) => {
                counts.set(cat, (counts.get(cat) ?? 0) + 1);
            });
        });
        const sorted = Array.from(counts.keys()).sort((a, b) => {
            const countDiff = (counts.get(b) ?? 0) - (counts.get(a) ?? 0);
            return countDiff !== 0 ? countDiff : a.localeCompare(b);
        });
        return { categories: sorted, categoryCounts: counts };
    }, [publicMaps]);

    const filteredMaps = useMemo(() => {
        let maps = publicMaps || [];

        if (selectedCategories.length > 0) {
            maps = maps.filter(map =>
                selectedCategories.some(cat => map.publicCategories?.includes(cat))
            );
        }

        if (searchQuery) {
            const lowerQuery = searchQuery.toLowerCase();
            maps = maps.filter(map =>
                map.topic.toLowerCase().includes(lowerQuery) ||
                map.shortTitle?.toLowerCase().includes(lowerQuery) ||
                map.summary?.toLowerCase().includes(lowerQuery) ||
                map.authorName?.toLowerCase().includes(lowerQuery) ||
                map.publicCategories?.some((c: string) => c.toLowerCase().includes(lowerQuery))
            );
        }

        return maps;
    }, [publicMaps, selectedCategories, searchQuery]);

    const totalCount = publicMaps.length;
    const filteredCount = filteredMaps.length;
    const isFiltering = searchQuery.length > 0 || selectedCategories.length > 0;
    const showCount = !isLoading && !fetchError;
    const countAriaLabel = isFiltering
        ? `${filteredCount} of ${totalCount}${isStreamingMoreMaps ? '+' : ''} ${totalCount === 1 ? 'map' : 'maps'}${isStreamingMoreMaps ? ', loading' : ''}`
        : `${totalCount}${isStreamingMoreMaps ? '+' : ''} ${totalCount === 1 ? 'map' : 'maps'}${isStreamingMoreMaps ? ', loading' : ''}`;

    const handleMapClick = (id: string) => {
        router.push(`/canvas?publicMapId=${id}`);
    };

    return (
        <div className="min-h-screen bg-background text-foreground">
            {/* Hero Section */}
            <div className="relative overflow-hidden pt-10 pb-5 sm:pt-14 sm:pb-7">
                <div className="container mx-auto px-4 relative z-10 text-center">
                    <h1 className="text-3xl sm:text-4xl font-bold tracking-tight mb-2">
                        Community Mind Maps
                    </h1>
                    <p className="text-base sm:text-lg text-muted-foreground max-w-2xl mx-auto">
                        Discover and explore public maps shared by MindScape learners.
                    </p>
                </div>
            </div>

            <div className="max-w-7xl mx-auto px-4 sm:px-6 pb-10 pt-4">
                {/* Search & Filters */}
                <div role="group" aria-label="Community controls" className="sticky top-[4.75rem] z-30 -mx-4 px-4 py-3 sm:-mx-6 sm:px-6 bg-background/90 backdrop-blur-md border-b border-white/[0.06] flex flex-col md:flex-row gap-3 mb-8 items-stretch md:items-center justify-between">
                    <div className="relative w-full md:max-w-md">
                        <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 size-4 text-zinc-500" aria-hidden="true" />
                        <label htmlFor="community-search" className="sr-only">Search community mind maps</label>
                        <input
                            id="community-search"
                            type="text"
                            placeholder="Search community mind maps..."
                            value={searchQuery}
                            onChange={(e) => setSearchQuery(e.target.value)}
                            className={cn(
                                "h-10 w-full rounded-xl bg-[#0f111c]/90 border border-white/[0.08] pl-10 text-sm font-normal text-zinc-100 placeholder:text-zinc-500 transition-colors hover:border-white/[0.14] focus-visible:outline-none focus-visible:border-violet-400/45 focus-visible:ring-2 focus-visible:ring-violet-500/15",
                                showCount ? "pr-24" : "pr-4"
                            )}
                        />
                        {showCount && (
                            <span
                                role="status"
                                aria-live="polite"
                                aria-label={countAriaLabel}
                                className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 inline-flex items-center gap-1.5 text-xs font-medium tabular-nums text-zinc-500 select-none"
                            >
                                {isStreamingMoreMaps && (
                                    <span className="size-1.5 rounded-full bg-violet-400 motion-safe:animate-pulse" aria-hidden="true" />
                                )}
                                {isFiltering ? (
                                    <>
                                        <span className="text-zinc-300">{filteredCount}</span>
                                        <span className="text-zinc-600">/ {totalCount}{isStreamingMoreMaps ? '+' : ''}</span>
                                    </>
                                ) : (
                                    <>
                                        <span className="text-zinc-300">{totalCount}{isStreamingMoreMaps ? '+' : ''}</span>
                                        <span className="text-zinc-600">{totalCount === 1 ? 'map' : 'maps'}</span>
                                    </>
                                )}
                            </span>
                        )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2.5">
                        <DropdownMenu>
                            <DropdownMenuTrigger asChild>
                                <button
                                    type="button"
                                    aria-label="Filter community maps by category"
                                    className={cn(
                                        "h-10 rounded-xl bg-[#0f111c]/90 border border-white/[0.08] px-3.5 text-sm font-medium text-zinc-200 transition-colors hover:border-white/[0.14] hover:bg-[#131624] inline-flex items-center gap-2 whitespace-nowrap focus-visible:outline-none focus-visible:border-violet-400/45 focus-visible:ring-2 focus-visible:ring-violet-500/15",
                                        selectedCategories.length > 0 && "border-violet-400/35 bg-violet-500/10 text-violet-200 hover:border-violet-400/45 hover:bg-violet-500/15"
                                    )}
                                >
                                    <Filter className={cn("size-3.5", selectedCategories.length > 0 ? "text-violet-300" : "text-zinc-400")} aria-hidden="true" />
                                    <span>Categories</span>
                                    {selectedCategories.length > 0 && (
                                        <span className="tabular-nums text-xs text-violet-200">{`(${selectedCategories.length})`}</span>
                                    )}
                                </button>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent align="end" className="w-[232px] p-1.5 rounded-xl bg-[#111420] border border-white/[0.1] shadow-2xl shadow-black/60 max-h-[320px] overflow-y-auto z-50">
                                <div className="flex items-center justify-between px-2.5 py-1.5 border-b border-white/[0.06] mb-1">
                                    <span className="text-xs font-medium text-zinc-400">Categories</span>
                                    {selectedCategories.length > 0 && (
                                        <button
                                            type="button"
                                            onClick={() => setSelectedCategories([])}
                                            className="text-xs font-medium text-violet-300 hover:text-violet-200 transition-colors focus-visible:outline-none focus-visible:underline"
                                        >
                                            Clear
                                        </button>
                                    )}
                                </div>
                                {categories.map(cat => (
                                    <DropdownMenuCheckboxItem
                                        key={cat}
                                        checked={selectedCategories.includes(cat)}
                                        onSelect={(e) => e.preventDefault()}
                                        onCheckedChange={(checked) => {
                                            setSelectedCategories(prev =>
                                                checked ? [...prev, cat] : prev.filter(c => c !== cat)
                                            );
                                        }}
                                        className="cursor-pointer pl-8 pr-2.5 py-2 mb-0.5 last:mb-0 rounded-lg text-[13px] font-medium text-zinc-300 transition-colors focus:bg-white/[0.06] focus:text-zinc-100 data-[state=checked]:bg-violet-500/15 data-[state=checked]:text-violet-100"
                                    >
                                        <span className="truncate">{cat}</span>
                                        <span className="ml-auto text-xs tabular-nums text-zinc-500">
                                            {categoryCounts.get(cat) ?? 0}
                                        </span>
                                    </DropdownMenuCheckboxItem>
                                ))}
                            </DropdownMenuContent>
                        </DropdownMenu>

                        <Select
                            value={sortOption}
                            onValueChange={(v) => {
                                if (v === sortOption) return;
                                setIsLoading(true);
                                setIsStreamingMoreMaps(false);
                                setFetchError(null);
                                setSortOption(v as SortOption);
                            }}
                        >
                            <SelectTrigger aria-label="Sort community mind maps" className="h-10 w-full sm:w-[152px] rounded-xl bg-[#0f111c]/90 border border-white/[0.08] px-3 text-sm font-medium text-zinc-200 transition-colors hover:border-white/[0.14] focus-visible:ring-2 focus-visible:ring-violet-500/15">
                                <SelectValue placeholder="Sort" />
                            </SelectTrigger>
                            <SelectContent className="rounded-xl">
                                {[
                                    { value: 'recent', label: 'Latest' },
                                    { value: 'views', label: 'Trending' }
                                ].map((option) => (
                                    <SelectItem
                                        key={option.value}
                                        value={option.value}
                                        hideIndicator
                                        className="w-full cursor-pointer py-2.5 px-3 mb-1 last:mb-0 rounded-xl border border-transparent focus:bg-white/5 data-[state=checked]:bg-primary/15 data-[state=checked]:border-primary/50 text-xs font-bold uppercase tracking-wider transition-all"
                                    >
                                        <div className="flex items-center gap-2 w-full">
                                            <span className={cn("inline-flex w-1.5 h-1.5 rounded-full transition-all", sortOption === option.value ? "bg-accent" : "bg-muted-foreground")} />
                                            {option.label}
                                        </div>
                                    </SelectItem>
                                ))}
                            </SelectContent>
                        </Select>

                        <div role="group" aria-label="Community view" className="inline-flex h-10 items-center rounded-xl bg-[#0f111c]/90 border border-white/[0.08] p-1 gap-0.5">
                            {[
                                { value: 'gallery' as const, label: 'Gallery', icon: LayoutGrid },
                                { value: 'compact' as const, label: 'Compact', icon: PanelsTopLeft },
                            ].map(({ value, label, icon: Icon }) => {
                                const isActive = selectedView.value === value;
                                return (
                                    <button
                                        key={value}
                                        type="button"
                                        aria-pressed={isActive}
                                        onClick={() => setPreferredView(value)}
                                        className={cn(
                                            "inline-flex h-8 items-center gap-1.5 rounded-lg px-3 text-xs font-medium transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-500/15",
                                            isActive
                                                ? "bg-violet-500/20 text-violet-200 border border-violet-400/25"
                                                : "border border-transparent text-zinc-400 hover:text-zinc-200 hover:bg-white/[0.04]"
                                        )}
                                    >
                                        <Icon className="size-3.5" aria-hidden="true" />
                                        {label}
                                    </button>
                                );
                            })}
                        </div>
                    </div>
                </div>

                {isLoading ? (
                    <div className={gridClass} role="status" aria-label="Loading community mind maps">
                        {[1, 2, 3, 4, 5, 6, 7, 8].map(i => (
                            <MapCollectionCardSkeleton key={i} view={selectedView.value} />
                        ))}
                    </div>
                ) : fetchError ? (
                    <div className="text-center py-16 px-4 clay-card rounded-3xl border-destructive/30">
                        <AlertCircle className="h-10 w-10 text-destructive mx-auto mb-3" aria-hidden="true" />
                        <h2 className="text-xl font-bold text-foreground">{fetchError}</h2>
                        <p className="text-muted-foreground mt-2 text-sm">Please check your connection and try again.</p>
                        <Button
                            variant="outline"
                            className="mt-5 gap-2"
                            onClick={loadPublicMaps}
                        >
                            <RefreshCw className="h-4 w-4" aria-hidden="true" />
                            Try again
                        </Button>
                    </div>
                ) : filteredMaps.length > 0 ? (
                    <div className={gridClass}>
                        <AnimatePresence mode="popLayout">
                            {filteredMaps.map((map, index) => (
                                <motion.div
                                    key={map.id}
                                    initial={shouldReduceMotion ? false : { opacity: 0, y: 16 }}
                                    animate={{ opacity: 1, y: 0 }}
                                    exit={shouldReduceMotion ? undefined : { opacity: 0, scale: 0.96 }}
                                    transition={{ duration: 0.3, delay: shouldReduceMotion ? 0 : Math.min(index * 0.04, 0.3) }}
                                >
                                    <CommunityCard
                                        map={map}
                                        view={selectedView.value}
                                        onClick={handleMapClick}
                                        onRemoved={(removedId) => setPublicMaps(prev => prev.filter(m => m.id !== removedId))}
                                    />
                                </motion.div>
                            ))}
                        </AnimatePresence>
                        {isStreamingMoreMaps && [1, 2, 3, 4].map(i => (
                            <MapCollectionCardSkeleton key={`streaming-skeleton-${i}`} view={selectedView.value} />
                        ))}
                    </div>
                ) : (
                    <div className="text-center py-20 px-4 clay-card rounded-3xl border-dashed border-border">
                        <Sparkles className="h-12 w-12 text-muted-foreground mx-auto mb-4" aria-hidden="true" />
                        <h2 className="text-xl font-bold text-foreground">No Mind Maps Found</h2>
                        <p className="text-muted-foreground mt-2">Try a different search word or clear your filters.</p>
                        <Button
                            variant="link"
                            className="mt-4 text-accent"
                            onClick={() => {
                                setSearchQuery('');
                                setSelectedCategories([]);
                                setSortOption('recent');
                            }}
                        >
                            Reset all filters
                        </Button>
                    </div>
                )}
            </div>

            <FAQSection
                title="Community FAQ"
                subtitle="Learn how to publish, discover, and manage community mind maps."
                items={COMMUNITY_FAQS}
                showSearch={true}
            />
        </div>
    );
}
