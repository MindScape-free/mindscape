'use client';

import { useState, useMemo, useEffect, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import { motion, AnimatePresence, useReducedMotion } from 'framer-motion';
import { Search, Filter, Users, Sparkles, AlertCircle, RefreshCw } from 'lucide-react';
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
import { Skeleton } from '@/components/ui/skeleton';
import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';
import { FAQSection } from '@/components/faq-section';
import { COMMUNITY_FAQS } from '@/data/faq';

type SortOption = 'recent' | 'views';

export default function CommunityPage() {
    const router = useRouter();
    const supabase = getSupabaseClient();
    const shouldReduceMotion = useReducedMotion();

    const [searchQuery, setSearchQuery] = useState('');
    const [selectedCategories, setSelectedCategories] = useState<string[]>([]);
    const [sortOption, setSortOption] = useState<SortOption>('recent');
    const [publicMaps, setPublicMaps] = useState<any[]>([]);
    const [isLoading, setIsLoading] = useState(true);
    const [fetchError, setFetchError] = useState<string | null>(null);

    const loadPublicMaps = useCallback(async () => {
        setIsLoading(true);
        setFetchError(null);
        try {
            let query = supabase.from('public_mindmaps').select('*').eq('is_public', true);

            if (sortOption === 'recent') {
                query = query.order('updated_at', { ascending: false });
            } else {
                query = query.order('public_views', { ascending: false, nullsFirst: false });
            }

            const { data, error } = await query.limit(50);
            if (error) {
                console.error('Failed to fetch public maps:', error);
                setPublicMaps([]);
                setFetchError("We couldn't load community mind maps right now.");
            } else {
                setPublicMaps(mapPublicMindMapRows(data));
            }
        } catch {
            setPublicMaps([]);
            setFetchError("We couldn't load community mind maps right now.");
        } finally {
            setIsLoading(false);
        }
    }, [sortOption, supabase]);

    useEffect(() => {
        let active = true;
        async function fetchInitial() {
            let query = supabase.from('public_mindmaps').select('*').eq('is_public', true);
            if (sortOption === 'recent') {
                query = query.order('updated_at', { ascending: false });
            } else {
                query = query.order('public_views', { ascending: false, nullsFirst: false });
            }
            const { data, error } = await query.limit(50);
            if (!active) return;
            if (error) {
                console.error('Failed to fetch public maps:', error);
                setPublicMaps([]);
                setFetchError("We couldn't load community mind maps right now.");
            } else {
                setFetchError(null);
                setPublicMaps(mapPublicMindMapRows(data));
            }
            setIsLoading(false);
        }
        fetchInitial();
        return () => { active = false; };
    }, [sortOption, supabase]);

    const categories = useMemo(() => {
        const cats = new Set<string>(['All']);
        publicMaps?.forEach(map => {
            map.publicCategories?.forEach((cat: string) => cats.add(cat));
        });
        return Array.from(cats);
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
                map.summary?.toLowerCase().includes(lowerQuery)
            );
        }

        return maps;
    }, [publicMaps, selectedCategories, searchQuery]);

    const handleMapClick = (id: string) => {
        router.push(`/canvas?publicMapId=${id}`);
    };

    return (
        <div className="min-h-screen bg-background text-foreground">
            {/* Hero Section */}
            <div className="relative overflow-hidden pt-20 sm:pt-24 pb-12 sm:pb-16">
                <div className="container mx-auto px-4 relative z-10 text-center">
                    <Badge variant="outline" className="mb-4 border-primary/30 bg-primary/10 text-accent gap-1.5 py-1 px-3">
                        <Users className="h-3 w-3" aria-hidden="true" />
                        Community Hub
                    </Badge>
                    <h1 className="text-3xl sm:text-4xl font-bold tracking-tight mb-2">
                        Explore Community Mind Maps
                    </h1>
                    <p className="text-base sm:text-lg text-muted-foreground max-w-2xl mx-auto">
                        Browse and learn from public mind maps created by the MindScape community.
                    </p>
                </div>
            </div>

            <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8">
                {/* Search & Filters */}
                <div className="flex flex-col md:flex-row gap-4 mb-10 items-stretch md:items-center justify-between">
                    <div className="relative w-full md:max-w-md">
                        <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" aria-hidden="true" />
                        <label htmlFor="community-search" className="sr-only">Search community mind maps</label>
                        <input
                            id="community-search"
                            type="text"
                            placeholder="Search community mind maps..."
                            value={searchQuery}
                            onChange={(e) => setSearchQuery(e.target.value)}
                            className="w-full flex pl-10 pr-4 h-11 rounded-full clay-field text-foreground placeholder:text-muted-foreground font-medium"
                        />
                    </div>

                    <div className="flex flex-wrap items-center gap-3 w-full md:w-auto">
                        <DropdownMenu>
                            <DropdownMenuTrigger asChild>
                                <Button
                                    variant="outline"
                                    className="h-11 rounded-full clay-btn whitespace-nowrap px-4 font-medium transition-all text-xs"
                                >
                                    <Filter className="h-4 w-4 text-muted-foreground mr-2" aria-hidden="true" />
                                    Categories {selectedCategories.length > 0 && <span className="ml-1 text-accent">{`(${selectedCategories.length})`}</span>}
                                </Button>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent align="end" className="w-[200px] p-2 rounded-2xl max-h-[300px] overflow-y-auto z-50">
                                {categories.filter(c => c !== 'All').map(cat => (
                                    <DropdownMenuCheckboxItem
                                        key={cat}
                                        checked={selectedCategories.includes(cat)}
                                        onCheckedChange={(checked) => {
                                            setSelectedCategories(prev =>
                                                checked ? [...prev, cat] : prev.filter(c => c !== cat)
                                            );
                                        }}
                                        className="cursor-pointer py-2.5 px-3 mb-1 last:mb-0 rounded-xl border border-transparent focus:bg-white/5 data-[state=checked]:bg-primary/15 data-[state=checked]:border-primary/50 data-[state=checked]:text-accent text-xs font-medium transition-all"
                                    >
                                        {cat}
                                    </DropdownMenuCheckboxItem>
                                ))}
                            </DropdownMenuContent>
                        </DropdownMenu>

                        <Select
                            value={sortOption}
                            onValueChange={(v) => {
                                setIsLoading(true);
                                setSortOption(v as SortOption);
                            }}
                        >
                            <SelectTrigger aria-label="Sort community mind maps" className="w-[140px] h-11 rounded-full clay-btn transition-all">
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
                    </div>
                </div>

                {isLoading ? (
                    <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-6" role="status" aria-label="Loading community mind maps">
                        {[1, 2, 3, 4, 5, 6, 7, 8].map(i => (
                            <div key={i} className="space-y-4">
                                <Skeleton className="h-48 w-full rounded-2xl" />
                                <Skeleton className="h-4 w-3/4 bg-white/5" />
                                <Skeleton className="h-4 w-1/2 bg-white/5" />
                            </div>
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
                    <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-6">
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
                                        onClick={handleMapClick}
                                        onRemoved={(removedId) => setPublicMaps(prev => prev.filter(m => m.id !== removedId))}
                                    />
                                </motion.div>
                            ))}
                        </AnimatePresence>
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
