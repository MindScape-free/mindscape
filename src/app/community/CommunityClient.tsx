
'use client';

import { useState, useMemo, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { motion, AnimatePresence } from 'framer-motion';
import { Search, Filter, Users, Sparkles } from 'lucide-react';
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
} from "@/components/ui/dropdown-menu";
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

    const [searchQuery, setSearchQuery] = useState('');
    const [selectedCategories, setSelectedCategories] = useState<string[]>([]);
    const [sortOption, setSortOption] = useState<SortOption>('recent');
    const [publicMaps, setPublicMaps] = useState<any[]>([]);
    const [isLoading, setIsLoading] = useState(true);

    useEffect(() => {
        async function fetchPublicMaps() {
            setIsLoading(true);
            let query = supabase.from('public_mindmaps').select('*').eq('is_public', true);
            
            if (sortOption === 'recent') {
                query = query.order('updated_at', { ascending: false });
            } else {
                // increment_public_map_views() bumps public_views (the RLS-safe
                // counter for non-author viewers) — sort Trending on that column.
                // nullsFirst:false keeps never-viewed (NULL) maps at the bottom.
                query = query.order('public_views', { ascending: false, nullsFirst: false });
            }
            
            const { data, error } = await query.limit(50);
            if (error) {
                console.error('Failed to fetch public maps:', error);
                setPublicMaps([]);
            } else {
                setPublicMaps(mapPublicMindMapRows(data));
            }
            setIsLoading(false);
        }
        
        fetchPublicMaps();
    }, [sortOption, supabase]);

    // Categories extraction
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
        <div className="min-h-screen text-white">
            {/* Hero Section */}
            <div className="relative overflow-hidden pt-24 pb-16">
                <div className="container mx-auto px-4 relative z-10 text-center">
                    <Badge variant="outline" className="mb-4 border-purple-500/30 bg-purple-500/10 text-purple-400 gap-1.5 py-1 px-3">
                        <Users className="h-3 w-3" />
                        Community Hub
                    </Badge>
                    <h1 className="text-4xl font-bold tracking-tight mb-2">
                        Explore Community MindMaps
                    </h1>
                    <p className="text-lg text-muted-foreground max-w-2xl mx-auto">
                        Discover and learn from the collective knowledge of the MindScape community.
                    </p>
                </div>
            </div>

            <div className="max-w-7xl mx-auto px-6 py-8">
                {/* Search & Filters */}
                <div className="flex flex-col md:flex-row gap-4 mb-10 items-center justify-between">
                    <div className="relative w-full md:max-w-md">
                        <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-500" />
                        <input
                            type="text"
                            placeholder="Search community mindmaps..."
                            value={searchQuery}
                            onChange={(e) => setSearchQuery(e.target.value)}
                            className="w-full flex pl-10 h-11 rounded-full clay-field text-zinc-100 focus:ring-0 placeholder:text-zinc-600 font-medium"
                        />
                    </div>

                    <div className="flex items-center gap-3 w-full md:w-auto overflow-x-auto pb-2 md:pb-0 scrollbar-hide">
                        <DropdownMenu>
                            <DropdownMenuTrigger asChild>
                                <Button
                                    variant="outline"
                                    className="h-11 rounded-full clay-btn focus:ring-0 whitespace-nowrap px-4 font-normal transition-all text-[12px]"
                                >
                                    <Filter className="h-4 w-4 text-gray-500 mr-2" />
                                    Categories {selectedCategories.length > 0 && <span className="ml-1 text-primary">{`(${selectedCategories.length})`}</span>}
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
                                            )
                                        }}
                                        className="cursor-pointer py-2.5 px-3 mb-1 last:mb-0 rounded-xl border border-transparent focus:bg-white/5 data-[state=checked]:bg-primary/10 data-[state=checked]:border-primary/50 data-[state=checked]:text-primary data-[state=checked]:shadow-[0_0_15px_rgba(139,92,246,0.15)] text-[12px] font-medium transition-all"
                                    >
                                        {cat}
                                    </DropdownMenuCheckboxItem>
                                ))}
                            </DropdownMenuContent>
                        </DropdownMenu>

                        <Select value={sortOption} onValueChange={(v) => setSortOption(v as SortOption)}>
                            <SelectTrigger className="w-[140px] h-11 rounded-full clay-btn focus:ring-0 focus:ring-offset-0 transition-all">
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
                                        className="w-full cursor-pointer py-2.5 px-3 mb-1 last:mb-0 rounded-xl border border-transparent focus:bg-white/5 data-[state=checked]:bg-purple-600/10 data-[state=checked]:border-purple-500/50 data-[state=checked]:shadow-[0_0_15px_rgba(168,85,247,0.15)] text-[11px] font-bold uppercase tracking-wider transition-all"
                                    >
                                        <div className="flex items-center gap-2 w-full">
                                            <span className={cn("inline-flex w-1.5 h-1.5 rounded-full transition-all", sortOption === option.value ? "bg-purple-500 shadow-[0_0_8px_rgba(168,85,247,0.6)]" : "bg-zinc-600")} />
                                            {option.label}
                                        </div>
                                    </SelectItem>
                                ))}
                            </SelectContent>
                        </Select>
                    </div>
                </div>

                {isLoading ? (
                    <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-6">
                        {[1, 2, 3, 4, 5, 6, 7, 8].map(i => (
                            <div key={i} className="space-y-4">
                                <Skeleton className="h-48 w-full rounded-2xl" />
                                <Skeleton className="h-4 w-3/4 bg-white/5" />
                                <Skeleton className="h-4 w-1/2 bg-white/5" />
                            </div>
                        ))}
                    </div>
                ) : filteredMaps.length > 0 ? (
                    <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-6">
                        <AnimatePresence mode="popLayout">
                            {filteredMaps.map((map, index) => (
                                <motion.div
                                    key={map.id}
                                    initial={{ opacity: 0, y: 20 }}
                                    animate={{ opacity: 1, y: 0 }}
                                    exit={{ opacity: 0, scale: 0.95 }}
                                    transition={{ duration: 0.4, delay: index * 0.05 }}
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
                    <div className="text-center py-20 clay-card rounded-3xl border-dashed border-white/10">
                        <Sparkles className="h-12 w-12 text-gray-700 mx-auto mb-4" />
                        <h3 className="text-xl font-bold text-gray-300">No MindMaps Found</h3>
                        <p className="text-gray-500 mt-2">Try adjusting your filters or search terms.</p>
                        <Button
                            variant="link"
                            className="mt-4 text-purple-400"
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
