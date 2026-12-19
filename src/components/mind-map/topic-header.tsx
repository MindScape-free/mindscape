import React from 'react';
import {
    ChevronRight,
    Sparkles,
    Bot,
    UserRound,
    Zap,
    Palette,
    Brain,
    RefreshCw,
    List,
} from 'lucide-react';
import { cn, truncateText } from '@/lib/utils';
import { CanvasActionIcon } from './canvas-action-icons';
import { HeroMetrics } from './hero-metrics';
import type { MindMapData, NestedExpansionItem, SubTopic } from '@/types/mind-map';

type AssetCount = { count: number; open?: () => void };
type OverviewExtras = { subMaps?: AssetCount; images?: AssetCount };
type MapStructureStatsProps = OverviewExtras & { subTopics: readonly SubTopic[]; className?: string; showEmpty?: boolean; pending?: boolean };

export function MapStructureStats({ subTopics, className, subMaps, images, showEmpty, pending }: MapStructureStatsProps) {
    let categories = 0;
    let concepts = 0;
    for (const branch of subTopics) {
        categories += branch.categories?.length ?? 0;
        for (const category of branch.categories ?? []) concepts += category.subCategories?.length ?? 0;
    }
    const metrics = [
        { id: 'subtopics', label: 'Sub-topics', count: pending ? null : subTopics.length },
        { id: 'categories', label: 'Categories', count: pending ? null : categories },
        { id: 'concepts', label: 'Concepts', count: pending ? null : concepts },
    ] as const;
    const extras = [
        { label: 'Direct sub-maps', action: 'Open Nested Maps', icon: CanvasActionIcon.NestedMaps, metric: subMaps },
        { label: 'Images', action: 'Open Image Gallery', icon: CanvasActionIcon.Gallery, metric: images },
    ];
    const hasExtras = extras.some(({ metric }) => (metric?.count ?? 0) > 0);
    if (!showEmpty && !subTopics.length && !hasExtras) return null;
    return (
        <HeroMetrics title="Map at a glance" metrics={metrics} className={className}>
            {hasExtras && <div className="mt-2 grid grid-cols-1 gap-1.5 min-[380px]:grid-cols-2">
                {extras.map(({ label, action, metric, icon: Icon }) => {
                    if (!metric?.count) return null;
                    const content = <><Icon className="size-3.5 shrink-0 text-violet-300" aria-hidden /><span><strong className="font-semibold tabular-nums text-zinc-100">{metric.count.toLocaleString()}</strong> {label}</span></>;
                    const base = "flex min-w-0 items-center gap-1.5 rounded-lg px-2 py-2 text-left text-xs text-zinc-300";
                    return metric.open ? (
                        <button key={label} type="button" aria-label={action + ": " + metric.count + " " + label.toLowerCase()} onClick={metric.open}
                            className={cn(base, "border border-transparent transition-colors hover:border-white/10 hover:bg-white/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring")}>
                            {content}<ChevronRight className="ml-auto size-3 shrink-0 text-zinc-400" aria-hidden />
                        </button>
                    ) : <p key={label} className={base}>{content}</p>;
                })}
            </div>}
        </HeroMetrics>
    );
}

interface TopicHeaderProps {
    mindMap: MindMapData;
    mindMapStack: MindMapData[];
    activeStackIndex: number;
    onStackSelect?: (index: number) => void;
    onMapSelect?: (id: string) => void;
    description?: string;
    showBadge?: boolean;
    persona?: string;
    depth?: 'low' | 'medium' | 'deep';
    isMinimal?: boolean;
    rootMap?: { id: string; topic: string; icon?: string } | null;
    allSubMaps?: NestedExpansionItem[];
    overview?: OverviewExtras;
    sourceContext?: React.ReactNode;
    showLiveStats?: boolean;
    statsPending?: boolean;
    centered?: boolean;
}

/**
 * TopicHeader component for MindScape
 */
export const TopicHeader = ({
    mindMap,
    mindMapStack,
    activeStackIndex,
    onStackSelect,
    onMapSelect,
    description,
    showBadge,
    persona,
    depth,
    isMinimal = false,
    rootMap,
    allSubMaps,
    overview,
    sourceContext,
    showLiveStats,
    statsPending,
    centered = false
}: TopicHeaderProps) => {
    // Compute true hierarchical path based on rootMap and allSubMaps
    const hierarchicalPath = React.useMemo(() => {
        if (!rootMap || !allSubMaps) {
            const currentStack = mindMapStack.slice(0, activeStackIndex + 1);
            if (currentStack.length === 0) return [];

            const path = [];
            let currentMap: MindMapData | undefined = currentStack[currentStack.length - 1];
            let safeCount = 0;

            while (currentMap && safeCount < 10) {
                safeCount++;
                const parentId: string | undefined = (currentMap as any).parentMapId || (currentMap as any).parent_map_id;
                
                path.unshift({
                    id: currentMap.id,
                    topic: currentMap.shortTitle || currentMap.topic,
                    depth: 0, 
                    isStackFallback: true,
                    stackIndex: currentStack.findIndex(m => m.id === currentMap?.id)
                });

                if (parentId) {
                    currentMap = currentStack.find(m => m.id === parentId);
                } else {
                    currentMap = undefined;
                }
            }

            // Assign depths based on resolved hierarchy
            return path.map((item, idx) => ({ ...item, depth: idx }));
        }

        const path = [];
        let currentId: string | undefined = mindMap.id;
        let safeCount = 0;

        while (currentId && safeCount < 10) {
            safeCount++;
            if (currentId === rootMap.id) {
                path.unshift({
                    id: rootMap.id,
                    topic: rootMap.topic,
                    depth: 0
                });
                break;
            }

            const subMap = allSubMaps.find(m => m.id === currentId);
            if (subMap) {
                path.unshift({
                    id: subMap.id,
                    topic: subMap.topic || subMap.fullData?.shortTitle || mindMap.topic,
                    depth: subMap.depth
                });
                currentId = subMap.parentMapId || subMap.fullData?.parentMapId;
            } else {
                if (currentId === mindMap.id) {
                    const parentId = (mindMap as any).parentMapId;
                    const parentDepth = parentId ? (allSubMaps.find(m => m.id === parentId)?.depth || 0) : 0;
                    path.unshift({
                        id: mindMap.id,
                        topic: mindMap.shortTitle || mindMap.topic,
                        depth: parentDepth + 1
                    });
                    currentId = parentId;
                } else {
                    break;
                }
            }
        }
        return path;
    }, [mindMap, rootMap, allSubMaps, mindMapStack, activeStackIndex]);

    const handlePathClick = (item: any) => {
        if (item.isStackFallback && item.stackIndex !== undefined) {
            onStackSelect?.(item.stackIndex);
            return;
        }
        if (item.id) {
            const stackIdx = mindMapStack.findIndex(m => m.id === item.id);
            if (stackIdx !== -1) {
                onStackSelect?.(stackIdx);
            } else {
                onMapSelect?.(item.id);
            }
        }
    };

    const titleText = mindMap.shortTitle || mindMap.topic;
    const titleSize = titleText.length > 85 ? "text-2xl sm:text-3xl" : titleText.length > 45 ? "text-3xl sm:text-4xl" : "text-3xl sm:text-5xl";
    const isNested = Boolean(mindMap.mode !== "compare" && (mindMap.parentMapId || mindMap.isSubMap)) || hierarchicalPath.length > 1;
    const ancestors = hierarchicalPath.slice(0, -1);
    const PersonaIcon = ({ Teacher: UserRound, Concise: Zap, Creative: Palette, Sage: Brain })[persona as "Teacher" | "Concise" | "Creative" | "Sage"] ?? Bot;
    const DepthIcon = depth === "low" ? RefreshCw : depth === "deep" ? Sparkles : List;

    return (
        <header className={cn("relative isolate overflow-hidden", isMinimal ? "mt-4" : "mb-6 mt-6 rounded-2xl border border-white/10 bg-zinc-950 shadow-xl sm:rounded-3xl")}>
            {!isMinimal && <div aria-hidden className="pointer-events-none absolute inset-0 -z-10 bg-[radial-gradient(ellipse_at_top_left,rgba(139,92,246,0.19),transparent_64%)]" />}
            <div className={cn("grid min-w-0 items-center gap-4 p-4 sm:gap-6 sm:p-6 lg:px-8", !isMinimal && "lg:grid-cols-[minmax(0,1fr)_minmax(0,24rem)]", centered && "text-center")}>
                <div className="min-w-0">
                    <nav aria-label="Map ancestry" className={cn("mb-2.5 flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-1 text-xs", centered && "justify-center")}>
                        {ancestors.map((ancestor, index) => (
                            <React.Fragment key={ancestor.id ?? index}>
                                <button type="button" onClick={() => handlePathClick(ancestor)} title={ancestor.topic}
                                    className="max-w-full truncate rounded px-1 py-1 text-zinc-300 hover:text-white hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                                    {truncateText(ancestor.topic, 52)}
                                </button>
                                <ChevronRight className="size-3 shrink-0 text-zinc-500" aria-hidden />
                            </React.Fragment>
                        ))}
                        <span className="inline-flex items-center gap-1.5 rounded-md bg-violet-500/15 px-2 py-1 font-medium text-violet-200">
                            {isNested ? <CanvasActionIcon.SubMap className="size-3" aria-hidden /> : <CanvasActionIcon.CreateMap className="size-3" aria-hidden />}
                            {isNested ? "Sub-map" : "Mind map"}
                        </span>
                    </nav>
                    <h1 className={cn("break-words text-balance font-bold leading-[1.09] tracking-tight text-white", titleSize)}>{titleText}</h1>
                    {description && <p className="mt-2 max-w-prose text-sm leading-relaxed text-zinc-300">{description}</p>}
                    {showBadge && <div className={cn("mt-3 flex flex-wrap items-center gap-2 text-xs text-zinc-300", centered && "justify-center")}>
                        <span className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-white/[0.04] px-2.5 py-1"><PersonaIcon className="size-3.5 text-sky-300" aria-hidden /> {persona || "Teacher"}</span>
                        <span className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-white/[0.04] px-2.5 py-1"><DepthIcon className="size-3.5 text-violet-300" aria-hidden /> {depth === "low" ? "Quick" : depth === "deep" ? "Detailed" : "Balanced"}</span>
                    </div>}
                    {sourceContext}
                </div>
                {mindMap.mode !== "compare" && <MapStructureStats subTopics={mindMap.subTopics ?? []} showEmpty={showLiveStats} pending={statsPending} {...overview} />}
            </div>
        </header>
    );
};
