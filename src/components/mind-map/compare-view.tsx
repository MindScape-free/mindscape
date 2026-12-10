'use client';

import React from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { resolveMapIcon } from './map-icons';
import { CheckCircle2, ExternalLink, Copy, Loader2, CheckIcon, Scale, Compass, Plus, Pencil, Trash2, X, Save, Eye, Layers3, ChevronDown } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import {
    Tooltip,
    TooltipContent,
    TooltipProvider,
    TooltipTrigger,
} from '@/components/ui/tooltip';
import {
    CompareMindMapData,
    ComparisonDimension,
    CompareNode,
    CompareAudience,
    MindMapData,
    NestedExpansionItem,
    SubCategory
} from '@/types/mind-map';
import { cn } from '@/lib/utils';
import {
    getCompareDimensionKey,
    getComparePanelKeys,
    isCompareAllExpanded,
} from '@/lib/mind-map-expansion';
import { useToast } from '@/hooks/use-toast';
import { saveComparison } from '@/lib/comparison-history';
import { motion, AnimatePresence } from 'framer-motion';
import { ComparisonHistoryDialog } from './comparison-history-dialog';
import { buildPracticeScope, type PracticeScope } from '@/lib/practice-scope';
import { CanvasActionIcon, CanvasActionLabel, buildExplainPrompt } from './canvas-action-icons';
import { ViewDetailsMenu } from './view-details-menu';
import { HeroMetrics } from './hero-metrics';
import type { ExplanationMode } from '@/types/mind-map';

interface CompareViewProps {
    data: CompareMindMapData;
    preview?: boolean;
    onGenerateNewMap?: (topic: string, nodeId: string, contextPath: string, mode?: 'foreground' | 'background') => void;
    onExplainInChat?: (message: string) => void;
    onSubCategoryClick?: (node: CompareNode, mode?: ExplanationMode, trigger?: HTMLElement | null) => void;
    onOpenMap?: (mapData: MindMapData, id: string) => void;
    onGenerateImage?: (node: SubCategory) => void;
    generatingNode?: string | null;
    nestedExpansions?: NestedExpansionItem[];
    isGlobalBusy?: boolean;
    // New Action Callbacks
    onStartDebate?: (topicA: string, topicB: string) => void;
    onGenerateHybrid?: () => void;
    onStartContrastQuiz?: () => void;
    onDrillDown?: (dimensionName: string) => void;

    onShowTimeline?: () => void;
    onStartQuiz?: (topic: string) => void;
    onPracticeClick?: (scope: PracticeScope) => void;
    onAudienceChange?: (audience: CompareAudience) => void;
    expandActionsRef?: React.MutableRefObject<{ expandAll: () => void; collapseAll: () => void } | null>;
    onAllExpandedChange?: (isAllExpanded: boolean) => void;
}

export const CompareView = ({
    data,
    preview = false,
    onGenerateNewMap,
    onExplainInChat,
    onSubCategoryClick,
    onOpenMap,
    onGenerateImage,
    generatingNode,
    nestedExpansions = [],
    isGlobalBusy = false,
    onStartDebate,
    onGenerateHybrid,
    onStartContrastQuiz,
    onDrillDown,

    onShowTimeline,
    onStartQuiz,
    onPracticeClick,
    onAudienceChange,
    expandActionsRef,
    onAllExpandedChange,
}: CompareViewProps) => {
    const { compareData } = data;
    const router = useRouter();
    const { toast } = useToast();

    // ── State must be declared before any early returns (Rules of Hooks) ──
    const [copiedNodeId, setCopiedNodeId] = React.useState<string | null>(null);
    const [swapped, setSwapped] = React.useState(false);
    const [audience, setAudience] = React.useState<CompareAudience>(
        compareData?.root?.audience || 'general'
    );
    const [customDimensions, setCustomDimensions] = React.useState<ComparisonDimension[]>(() => {
        if (preview || typeof window === 'undefined') return [];
        try {
            // Use topicA-topicB as key to match CanvasClient.tsx localStorage key
            const topicA = data.compareData?.root?.topicA || '';
            const topicB = data.compareData?.root?.topicB || '';
            const mapKey = topicA && topicB ? `${topicA}-${topicB}` : data.topic;
            const stored = localStorage.getItem(`compare-custom-dims-${mapKey}`);
            const parsed: unknown = stored ? JSON.parse(stored) : [];
            return Array.isArray(parsed) ? parsed.filter(item => typeof item?.name === 'string') as ComparisonDimension[] : [];
        } catch {
            return [];
        }
    });
    const [editingDimension, setEditingDimension] = React.useState<number | null>(null);
    const [editName, setEditName] = React.useState('');
    const [editDescription, setEditDescription] = React.useState('');
    const [showAddForm, setShowAddForm] = React.useState(false);
    const [newDimName, setNewDimName] = React.useState('');
    const [newDimDescription, setNewDimDescription] = React.useState('');
    const [historyOpen, setHistoryOpen] = React.useState(false);
    const [isSaving, setIsSaving] = React.useState(false);

    const compareResetKey = `${data.id || ''}|${data.createdAt || ''}|${data.topic || ''}`;
    const [expandedState, setExpandedState] = React.useState<{
        key: string;
        panels: Set<string>;
    }>(() => ({ key: compareResetKey, panels: new Set() }));

    const expandedPanels = React.useMemo(
        () => (expandedState.key === compareResetKey ? expandedState.panels : new Set<string>()),
        [expandedState, compareResetKey]
    );

    const togglePanel = React.useCallback((panelKey: string) => {
        setExpandedState(prev => {
            const base = prev.key === compareResetKey ? prev.panels : new Set<string>();
            const next = new Set(base);
            if (next.has(panelKey)) next.delete(panelKey);
            else next.add(panelKey);
            return { key: compareResetKey, panels: next };
        });
    }, [compareResetKey]);

    const expandAllPanels = React.useCallback(() => {
        setExpandedState({
            key: compareResetKey,
            panels: new Set(getComparePanelKeys(compareData?.dimensions || [], customDimensions)),
        });
    }, [compareResetKey, compareData?.dimensions, customDimensions]);

    const collapseAllPanels = React.useCallback(() => {
        setExpandedState({
            key: compareResetKey,
            panels: new Set(),
        });
    }, [compareResetKey]);

    React.useEffect(() => {
        if (!expandActionsRef) return;
        expandActionsRef.current = {
            expandAll: expandAllPanels,
            collapseAll: collapseAllPanels,
        };
        return () => {
            expandActionsRef.current = null;
        };
    }, [expandActionsRef, expandAllPanels, collapseAllPanels]);

    const allPanelsExpanded = React.useMemo(
        () => isCompareAllExpanded(compareData?.dimensions || [], customDimensions, expandedPanels),
        [compareData?.dimensions, customDimensions, expandedPanels]
    );

    React.useEffect(() => {
        onAllExpandedChange?.(allPanelsExpanded);
    }, [allPanelsExpanded, onAllExpandedChange]);

    const handleSaveComparison = () => {
        setIsSaving(true);
        try {
            const topicA = compareData?.root?.topicA || data.topic.split(/\s+vs\s+/i)[0] || 'Topic A';
            const topicB = compareData?.root?.topicB || data.topic.split(/\s+vs\s+/i)[1] || 'Topic B';
            saveComparison({
                topicA,
                topicB,
                depth: data.depth,
                audience,
                data,
            });
            toast({ title: 'Saved', description: 'Comparison saved to history' });
        } catch (error) {
            console.error('Failed to save comparison:', error);
            toast({ title: 'Error', description: 'Failed to save comparison', variant: 'destructive' });
        } finally {
            setIsSaving(false);
        }
    };

    const handleLoadComparison = (entryId: string) => {
        setHistoryOpen(false);
        router.push('/canvas?compareHistoryId=' + encodeURIComponent(entryId));
    };

    // Persist custom dimensions to localStorage for AI integration
    React.useEffect(() => {
        if (preview || typeof window === 'undefined') return;
        try {
            // Use topicA-topicB as key to match CanvasClient.tsx localStorage key
            const topicA = data.compareData?.root?.topicA || '';
            const topicB = data.compareData?.root?.topicB || '';
            const mapKey = topicA && topicB ? `${topicA}-${topicB}` : data.topic;
            if (customDimensions.length > 0) {
                localStorage.setItem(`compare-custom-dims-${mapKey}`, JSON.stringify(customDimensions));
            } else {
                localStorage.removeItem(`compare-custom-dims-${mapKey}`);
            }
        } catch {
            // Silently ignore localStorage errors
        }
    }, [preview, customDimensions, data.compareData?.root?.topicA, data.compareData?.root?.topicB, data.topic]);

    // Safety fallback: If compareData is missing, it's likely a legacy format or a generation error.
    if (!compareData || (!compareData.unityNexus && !compareData.dimensions)) {
        return (
            <div className="mx-auto max-w-xl space-y-4 rounded-2xl border border-border p-6 text-center">
                <div className="w-20 h-20 rounded-3xl bg-zinc-900 border border-white/5 flex items-center justify-center shadow-2xl">
                    <Compass className="w-10 h-10 text-zinc-700 animate-spin-slow" />
                </div>
                <div className="space-y-2">
                    <h3 className="text-2xl font-bold text-white tracking-tight">Comparison data unavailable</h3>
                    <p className="text-sm text-zinc-500 max-w-sm mx-auto leading-relaxed">
                        This saved map does not contain the data needed for a side-by-side comparison. Your original map has not been changed.
                    </p>
                </div>
                <Button
                    asChild
                    variant="outline"
                    className="rounded-full border-white/10 hover:bg-white/5 text-[10px] font-black uppercase tracking-widest px-8"
                >
                    <Link href="/">Create a new map</Link>
                        </Button>
                    </div>
        );
    }

    const topicA = compareData.root?.topicA?.trim() || data.topic.split(/\s+vs\s+/i)[0]?.trim() || 'Topic A';
    const topicB = compareData.root?.topicB?.trim() || data.topic.split(/\s+vs\s+/i)[1]?.trim() || 'Topic B';
    const topics = [...new Set([topicA, topicB, ...(compareData.root?.topics ?? [])].map(topic => topic.trim()).filter(Boolean))];
    const displayTopics = swapped ? [topics[1] ?? topicA, topics[0], ...topics.slice(2)] : topics;
    const [displayTopicA, displayTopicB = topicB] = displayTopics;
    const shared = compareData.unityNexus ?? [];
    const criteria = [
        ...(compareData.dimensions ?? []).map((dimension, i) => ({ dimension, id: getCompareDimensionKey(i, false) })),
        ...customDimensions.map((dimension, i) => ({ dimension, id: getCompareDimensionKey(i, true) })),
    ];
    const horizon = compareData.synthesisHorizon;
    const expertVerdict = horizon?.expertVerdict?.trim();
    const rootSynthesis = compareData.root?.description?.trim();
    const furtherReading = (compareData.relevantLinks ?? []).filter(link => webLink(link.url));

    // Custom dimension handlers
    const handleAddCustomDimension = () => {
        if (!newDimName.trim()) return;
        const newDim: ComparisonDimension = {
            name: newDimName.trim(),
            icon: 'layers',
            topicAInsight: 'No finding for this side yet.',
            topicBInsight: 'No finding for this side yet.',
            neutralSynthesis: newDimDescription.trim() || 'Custom criterion. Open Drill down to investigate it.',
            isCustom: true
        };
        setCustomDimensions([...customDimensions, newDim]);
        setNewDimName('');
        setNewDimDescription('');
        setShowAddForm(false);
    };

    const handleEditDimension = (index: number) => {
        const dim = customDimensions[index];
        setEditingDimension(index);
        setEditName(dim.name);
        setEditDescription(dim.neutralSynthesis);
    };

    const handleSaveEdit = () => {
        if (editingDimension === null) return;
        if (!editName.trim()) return;
        const updated = [...customDimensions];
        updated[editingDimension] = {
            ...updated[editingDimension],
            name: editName.trim(),
            neutralSynthesis: editDescription
        };
        setCustomDimensions(updated);
        setEditingDimension(null);
    };

    const handleDeleteDimension = (index: number) => {
        setCustomDimensions(customDimensions.filter((_, i) => i !== index));
    };

    return (

        <div className="mx-auto min-w-0 space-y-8 pb-12">
            <header className="relative isolate overflow-hidden rounded-2xl border border-white/10 bg-zinc-950 p-4 shadow-xl sm:rounded-3xl sm:p-6 lg:px-8">
                <div aria-hidden className="pointer-events-none absolute inset-0 -z-10 bg-[radial-gradient(ellipse_at_top_left,rgba(139,92,246,0.19),transparent_64%)]" />
                <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_19rem]">
                    <div className="min-w-0">
                        <p className="inline-flex items-center gap-2 rounded-full border border-primary/25 bg-primary/10 px-3 py-1 text-xs font-semibold text-violet-200"><Scale className="size-3.5" aria-hidden />Compare Topics</p>
                        <h1 className="mt-3 break-words text-3xl font-bold tracking-tight sm:text-5xl">{displayTopics.map((topic, index) => <React.Fragment key={topic + index}>{index > 0 && <span className="text-muted-foreground"> vs </span>}<span>{topic}</span></React.Fragment>)}</h1>
                        {(expertVerdict || rootSynthesis) && <div className="mt-4 max-w-3xl border-l-2 border-primary/60 pl-3">
                            <h2 className="text-xs font-semibold uppercase tracking-wider text-violet-200">Key takeaway</h2>
                            <p className="mt-1 break-words text-sm leading-relaxed text-zinc-200 sm:text-base">{expertVerdict || rootSynthesis}</p>
                        </div>}
                    </div>
                    <HeroMetrics title="Comparison at a glance" metrics={[
                        { id: 'topics', label: 'Topics', count: displayTopics.length },
                        { id: 'criteria', label: 'Criteria', count: criteria.length },
                        { id: 'similarities', label: 'Similarities', count: shared.length },
                    ]} />
                </div>
                <div className="mt-5 flex flex-wrap items-center gap-1.5 border-t border-white/[0.08] pt-3" aria-label="Comparison actions">
                    <Button type="button" size="sm" variant="outline" onClick={() => setSwapped(value => !value)} aria-pressed={swapped} className="gap-2">
                        <CanvasActionIcon.SwapTopics className="size-4 text-violet-300" aria-hidden />{CanvasActionLabel.SwapTopics}
                    </Button>
                    {onStartContrastQuiz && <Button type="button" size="sm" variant="outline" className="gap-2" onClick={onStartContrastQuiz}><CanvasActionIcon.Quiz className="size-4 text-sky-300" aria-hidden />{CanvasActionLabel.Quiz}</Button>}
                    {!preview && <><Button type="button" size="sm" variant="ghost" onClick={handleSaveComparison} disabled={isSaving} className="gap-2 text-muted-foreground">
                        <CanvasActionIcon.SaveComparison className="size-4" aria-hidden />{CanvasActionLabel.SaveComparison}
                    </Button>
                    <Button type="button" size="sm" variant="ghost" onClick={() => setHistoryOpen(true)} className="gap-2 text-muted-foreground">
                        <CanvasActionIcon.ComparisonHistory className="size-4" aria-hidden />{CanvasActionLabel.ComparisonHistory}
                    </Button></>}
                </div>
            </header>
            <section aria-labelledby="compare-differences" className="space-y-3">
                <div className="flex flex-wrap items-end justify-between gap-3">
                    <div>
                        <h2 id="compare-differences" className="text-xl font-semibold tracking-tight sm:text-2xl">Differences</h2>
                        <p className="mt-1 text-sm text-muted-foreground">One criterion at a time, with the same question on both sides.</p>
                    </div>
                    <nav aria-label="Jump within comparison" className="flex flex-wrap items-center gap-2">
                        {criteria.length > 1 && <select value="" aria-label="Jump to criterion" className="h-9 max-w-56 rounded-lg border border-white/10 bg-card px-2 text-sm" onChange={event => {
                            document.getElementById(event.target.value)?.scrollIntoView({ block: 'start' });
                            document.getElementById(event.target.value + '-title')?.focus({ preventScroll: true });
                        }}>
                            <option value="" disabled>Jump to criterion</option>
                            {criteria.map(({ dimension, id }) => <option key={id} value={id}>{dimension.name}</option>)}
                        </select>}
                        {shared.length > 0 && <Button asChild size="sm" variant="ghost"><a href="#compare-similarities">Similarities <ChevronDown className="ml-1 size-4" aria-hidden /></a></Button>}
                    </nav>
                </div>
                {criteria.length === 0 && <p className="rounded-xl border border-white/10 bg-card p-4 text-sm text-muted-foreground">No criteria are available for this comparison.</p>}
                {criteria.map(({ dimension, id }) => (
                    <ComparisonRow key={compareResetKey + ':' + id} id={id} dimension={dimension} topics={displayTopics}
                        insights={displayTopics.map(topic => {
                            const match = dimension.topicInsights?.find(entry => entry.topic.trim().toLowerCase() === topic.toLowerCase());
                            return match?.insight?.trim() || (topic === topicA ? dimension.topicAInsight?.trim() : topic === topicB ? dimension.topicBInsight?.trim() : '') || MISSING_FINDING;
                        })}
                        onDrillDown={onDrillDown} onGenerateImage={onGenerateImage} onStartQuiz={onStartQuiz}
                        onPracticeClick={onPracticeClick} mapTopic={data.topic}
                        onExplainInChat={onExplainInChat} onSubCategoryClick={onSubCategoryClick} isGlobalBusy={isGlobalBusy}
                        showInsight={expandedPanels.has('insight:' + id)} onToggleInsight={() => togglePanel('insight:' + id)}
                        showSources={expandedPanels.has('sources:' + id)} onToggleSources={() => togglePanel('sources:' + id)}
                    />
                ))}
            </section>
            {shared.length > 0 && (
            <section id="compare-similarities" aria-labelledby="compare-similarities-heading" className="scroll-mt-44 space-y-3">
                <div>
                    <h2 id="compare-similarities-heading" className="text-xl font-semibold tracking-tight sm:text-2xl">Similarities</h2>
                    <p className="mt-1 text-sm text-muted-foreground">The ideas and features these topics share.</p>
                </div>

                {/* Leaf node card grid — mirrors single mode exactly */}
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                    {shared.map((node, i) => {
                        const Icon = resolveMapIcon(node.icon || 'FileText', CheckCircle2);
                        const nodeId = `nexus-${i}`;
                        const isCopied = copiedNodeId === nodeId;
                        const existingExpansion = nestedExpansions?.find(e => e.topic === node.title);
                        const isGeneratingMap = generatingNode === nodeId;

                        const handleCopy = (e: React.MouseEvent) => {
                            e.stopPropagation();
                            if (!navigator.clipboard) return;
                            void navigator.clipboard.writeText(`${node.title}: ${node.description || ""}`).catch(() => toast({ title: "Could not copy", variant: "destructive" }));
                            setCopiedNodeId(nodeId);
                            setTimeout(() => setCopiedNodeId(null), 2000);
                        };

                        return (
                            <div
                                key={i}
                                className="relative flex h-full flex-col rounded-2xl border border-white/10 bg-card"
                            >
                                <div className="flex h-full flex-col p-4 sm:p-5">
                                    {/* Header */}
                                    <div className="flex items-start gap-4 mb-4">
                                        <div className="flex-shrink-0 w-10 h-10 flex items-center justify-center rounded-xl border bg-primary/10 border-primary/25 text-violet-300">
                                            <Icon className="h-5 w-5" />
                                        </div>
                                        <div className="flex-1 min-w-0">
                                            <h4 className="text-base font-semibold text-zinc-100 leading-snug group-hover/item:text-white transition-colors">
                                                {onSubCategoryClick ? <button type="button" className="rounded text-left hover:text-violet-300 focus-visible:outline-primary" onClick={() => onSubCategoryClick(node)}>{node.title}</button> : node.title}
                                            </h4>
                                            {existingExpansion && (
                                                <span className="inline-block mt-1 text-[10px] font-medium text-emerald-400 border border-primary/25 bg-emerald-500/5 rounded px-1.5 py-0.5 uppercase tracking-wider">Expanded</span>
                                            )}
                                        </div>
                                    </div>

                                    {/* Description */}
                                    <p className="text-sm text-zinc-400 leading-relaxed mb-6 flex-grow group-hover/item:text-zinc-300 transition-colors">
                                        {node.description}
                                    </p>

                                    {/* Action strip */}
                                    {!preview && (onGenerateNewMap || onOpenMap || onGenerateImage || onStartQuiz || onPracticeClick || onExplainInChat || onSubCategoryClick) && (
                                    <div className="flex flex-wrap items-center justify-between gap-2 mt-auto pt-3 border-t border-white/5">
                                        <div className="flex items-center gap-0.5">
                                            <TooltipProvider>
                                                {(onGenerateNewMap || (existingExpansion?.fullData && onOpenMap)) && <Tooltip>
                                                    <TooltipTrigger asChild>
                                                        <Button
                                                            variant="ghost" size="icon"
                                                            aria-label={(existingExpansion?.fullData && onOpenMap ? CanvasActionLabel.OpenSubMap : CanvasActionLabel.SubMap) + ' for ' + node.title}
                                                            className={cn('h-8 w-8 rounded-lg transition-all', existingExpansion ? 'text-emerald-400 bg-emerald-500/10' : 'text-zinc-500 hover:text-primary hover:bg-primary/10')}
                                                            onClick={(e) => {
                                                                e.stopPropagation();
                                                                if (existingExpansion?.fullData && onOpenMap) {
                                                                    onOpenMap(existingExpansion.fullData, existingExpansion.id);
                                                                } else {
                                                                    onGenerateNewMap?.(node.title, nodeId, `${data.topic} > Shared Foundation > ${node.title}`, 'background');
                                                                }
                                                            }}
                                                            disabled={isGeneratingMap || isGlobalBusy}
                                                        >
                                                            {isGeneratingMap ? <Loader2 className="h-4 w-4 animate-spin" /> : existingExpansion?.fullData && onOpenMap ? <CanvasActionIcon.OpenSubMap className="h-4 w-4" /> : <CanvasActionIcon.SubMap className="h-4 w-4" />}
                                                        </Button>
                                                    </TooltipTrigger>
                                                    <TooltipContent><p>{existingExpansion?.fullData && onOpenMap ? CanvasActionLabel.OpenSubMap : CanvasActionLabel.SubMap}</p></TooltipContent>
                                                </Tooltip>}
                                                {onGenerateImage && (<Tooltip>
                                                    <TooltipTrigger asChild>
                                                        <Button variant="ghost" size="icon" aria-label={CanvasActionLabel.GenerateImage + ' for ' + node.title} className="h-8 w-8 rounded-lg text-zinc-500 hover:text-pink-400 hover:bg-pink-400/10 transition-all" onClick={(e) => { e.stopPropagation(); onGenerateImage({ name: node.title, description: node.description || '', icon: node.icon }); }}>
                                                            <CanvasActionIcon.GenerateImage className="h-4 w-4" />
                                                        </Button>
                                                    </TooltipTrigger>
                                                    <TooltipContent><p>{CanvasActionLabel.GenerateImage}</p></TooltipContent>
                                                </Tooltip>)}
                                                {onPracticeClick && <Tooltip>
                                                    <TooltipTrigger asChild>
                                                        <Button variant="ghost" size="icon" aria-label={CanvasActionLabel.Practice + ' for ' + node.title} className="h-8 w-8 rounded-lg text-zinc-500 hover:text-violet-300 hover:bg-primary/10" onClick={() => onPracticeClick(buildPracticeScope('Concept', { name: node.title, description: node.description }, [data.topic, 'Similarities']))}>
                                                            <CanvasActionIcon.Practice className="size-4" aria-hidden />
                                                        </Button>
                                                    </TooltipTrigger>
                                                    <TooltipContent>{CanvasActionLabel.Practice}</TooltipContent>
                                                </Tooltip>}
                                                {onStartQuiz && <Tooltip>
                                                    <TooltipTrigger asChild>
                                                        <Button variant="ghost" size="icon" aria-label={CanvasActionLabel.Quiz + ' for ' + node.title} className="h-8 w-8 rounded-lg text-zinc-500 hover:text-emerald-400 hover:bg-emerald-400/10 transition-all" onClick={(e) => { e.stopPropagation(); onStartQuiz?.(node.title); }}>
                                                            <CanvasActionIcon.Quiz className="h-4 w-4" />
                                                        </Button>
                                                    </TooltipTrigger>
                                                    <TooltipContent><p>{CanvasActionLabel.Quiz}</p></TooltipContent>
                                                </Tooltip>}
                                                {onExplainInChat && <Tooltip>
                                                    <TooltipTrigger asChild>
                                                        <Button variant="ghost" size="icon" aria-label={CanvasActionLabel.ExplainInChat + ' about ' + node.title} className="h-8 w-8 rounded-lg text-zinc-500 hover:text-blue-400 hover:bg-blue-400/10 transition-all" onClick={(e) => { e.stopPropagation(); onExplainInChat?.(buildExplainPrompt(`"${node.title}" in the context of the map "${data.topic}"`)); }}>
                                                            <CanvasActionIcon.Explain className="h-4 w-4" />
                                                        </Button>
                                                    </TooltipTrigger>
                                                    <TooltipContent><p>{CanvasActionLabel.ExplainInChat}</p></TooltipContent>
                                                </Tooltip>}
                                                <Tooltip>
                                                    <TooltipTrigger asChild>
                                                        <Button variant="ghost" size="icon" aria-label={"Copy context for " + node.title} className="h-8 w-8 rounded-lg text-zinc-500 hover:text-amber-400 hover:bg-amber-400/10 transition-all" onClick={handleCopy}>
                                                            {isCopied ? <CheckIcon className="h-4 w-4 text-emerald-400" /> : <Copy className="h-4 w-4" />}
                                                        </Button>
                                                    </TooltipTrigger>
                                                    <TooltipContent><p>{isCopied ? 'Copied!' : 'Copy Context'}</p></TooltipContent>
                                                </Tooltip>
                                            </TooltipProvider>
                                        </div>
                                        {onSubCategoryClick && <ViewDetailsMenu onSelect={(mode, trigger) => onSubCategoryClick(node, mode, trigger)} />}
                                    </div>
                                    )}
                                </div>
                            </div>
                        );
                    })}
                </div>
            </section>
            )}

            {furtherReading.length > 0 && (
                <section aria-labelledby="compare-reading" className="space-y-3">
                    <h2 id="compare-reading" className="text-xl font-semibold">Further reading</h2>
                    <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                        {furtherReading.map((link, i) => <a key={i} href={link.url} target="_blank" rel="noreferrer" className="block min-w-0 rounded-xl border border-white/10 bg-card p-4 hover:border-primary/40 focus-visible:outline-primary">
                            <span className="flex items-start justify-between gap-2 break-words font-medium">{link.title}<ExternalLink className="size-4 shrink-0 text-violet-300" aria-hidden /></span>
                            {link.description && <p className="mt-1 text-sm text-muted-foreground">{link.description}</p>}
                        </a>)}
                    </div>
                </section>
            )}

            {!preview && (onStartDebate || onShowTimeline || onGenerateHybrid || onAudienceChange) && (
                <details className="rounded-xl border border-border px-4 py-2">
                    <summary className="cursor-pointer py-1 text-sm font-medium">Study and analysis tools</summary>
                    <div className="mt-2 flex flex-wrap items-center gap-2">
                        {onStartDebate && <Button type="button" size="sm" variant="ghost" className="gap-2" onClick={() => onStartDebate(topicA, topicB)}><CanvasActionIcon.CompareDebate className="size-4" aria-hidden="true" /> {CanvasActionLabel.CompareDebate}</Button>}

                        {onShowTimeline && <Button type="button" size="sm" variant="ghost" className="gap-2" onClick={onShowTimeline}><CanvasActionIcon.TimelineMap className="size-4" aria-hidden="true" /> {CanvasActionLabel.TimelineMap}</Button>}
                        {onGenerateHybrid && <Button type="button" size="sm" variant="ghost" className="gap-2" onClick={onGenerateHybrid}><Layers3 className="size-4" aria-hidden />Combine ideas</Button>}
                    </div>
                    {onAudienceChange && <div className="my-2 flex flex-wrap items-center gap-1" aria-label="Audience for the next generation">
                        <span className="mr-2 text-sm text-muted-foreground">Audience</span>
                        {(["general", "executive", "technical"] as const).map(value => (
                            <Button key={value} type="button" size="sm" variant={audience === value ? "secondary" : "ghost"} aria-pressed={audience === value}
                                onClick={() => { setAudience(value); onAudienceChange(value); }}>{value}</Button>
                        ))}
                    </div>}
                </details>
            )}

{/* Custom Dimensions Section */}
            {!preview && <section className="space-y-4 rounded-2xl border border-white/10 bg-card p-4 sm:p-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-3">
                        <div className="w-10 h-10 flex items-center justify-center rounded-2xl bg-emerald-500/10 border border-primary/25 text-emerald-400">
                            <Plus className="h-5 w-5" />
                        </div>
                        <div>
                            <h3 className="text-lg font-bold text-white tracking-tight">Custom criteria</h3>
                            <p className="text-xs text-zinc-500">Add a criterion you want to investigate.</p>
                        </div>
                    </div>
                    <Button
                        onClick={() => setShowAddForm(!showAddForm)}
                        variant="outline"
                        className="rounded-full border-primary/25 hover:bg-emerald-500/10 text-emerald-400 text-xs font-bold uppercase tracking-widest px-4 h-9 gap-2"
                    >
                        <Plus className="w-3.5 h-3.5" />
                        Add criterion
                    </Button>
                </div>

                {/* Add Form */}
                <AnimatePresence>
                    {showAddForm && (
                        <motion.div
                            initial={{ opacity: 0, height: 0 }}
                            animate={{ opacity: 1, height: 'auto' }}
                            exit={{ opacity: 0, height: 0 }}
                            className="overflow-hidden px-4"
                        >
                            <div className="rounded-2xl bg-white/[0.03] border border-primary/25 p-5 space-y-4">
                                <div className="space-y-3">
                                    <input
                                        type="text"
                                        placeholder="Dimension Name (e.g., 'Cost Efficiency')"
                                        value={newDimName}
                                        onChange={(e) => setNewDimName(e.target.value)}
                                        className="w-full px-4 py-2.5 rounded-xl bg-white/5 border border-white/10 text-white placeholder:text-zinc-500 focus:outline-none focus:border-primary/50 focus:ring-1 focus:ring-primary/20 text-sm"
                                    />
                                    <textarea
                                        placeholder="Description (optional - what this dimension measures)"
                                        value={newDimDescription}
                                        onChange={(e) => setNewDimDescription(e.target.value)}
                                        rows={2}
                                        className="w-full px-4 py-2.5 rounded-xl bg-white/5 border border-white/10 text-white placeholder:text-zinc-500 focus:outline-none focus:border-primary/50 focus:ring-1 focus:ring-primary/20 text-sm resize-none"
                                    />
                                </div>
                                <div className="flex items-center gap-2 justify-end">
                                    <Button
                                        onClick={() => setShowAddForm(false)}
                                        variant="ghost"
                                        className="h-8 px-4 text-xs font-bold text-zinc-500 hover:text-white hover:bg-white/5 rounded-full"
                                    >
                                        Cancel
                                    </Button>
                                    <Button
                                        onClick={handleAddCustomDimension}
                                        disabled={!newDimName.trim()}
                                        className="h-8 px-4 text-xs font-bold bg-emerald-500 hover:bg-emerald-600 text-white rounded-full disabled:opacity-50"
                                    >
                                        <Plus className="w-3 h-3 mr-1" />
                                        Add
                                    </Button>
                                </div>
                            </div>
                        </motion.div>
                    )}
                </AnimatePresence>

                {/* Custom Dimensions List */}
                {customDimensions.length > 0 && (
                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 px-4">
                        {customDimensions.map((dim, i) => (
                            <div
                                key={i}
                                className="relative rounded-xl border border-white/10 bg-white/[0.03] p-4"
                            >
                                {editingDimension === i ? (
                                    <div className="space-y-3">
                                        <input
                                            type="text"
                                            value={editName}
                                            onChange={(e) => setEditName(e.target.value)}
                                            className="w-full px-3 py-2 rounded-lg bg-white/5 border border-primary/25 text-white text-sm focus:outline-none focus:border-primary/50"
                                        />
                                        <textarea
                                            value={editDescription}
                                            onChange={(e) => setEditDescription(e.target.value)}
                                            rows={2}
                                            className="w-full px-3 py-2 rounded-lg bg-white/5 border border-primary/25 text-white text-sm resize-none focus:outline-none focus:border-primary/50"
                                        />
                                        <div className="flex items-center gap-2 justify-end">
                                            <Button
                                                aria-label="Cancel editing" onClick={() => setEditingDimension(null)}
                                                variant="ghost"
                                                size="icon"
                                                className="h-7 w-7 rounded-lg text-zinc-500 hover:text-white"
                                            >
                                                <X className="h-3.5 w-3.5" />
                                            </Button>
                                            <Button
                                                aria-label="Save criterion" disabled={!editName.trim()} onClick={handleSaveEdit}
                                                variant="ghost"
                                                size="icon"
                                                className="h-7 w-7 rounded-lg text-emerald-400 hover:bg-emerald-400/10"
                                            >
                                                <Save className="h-3.5 w-3.5" />
                                            </Button>
                                        </div>
                                    </div>
                                ) : (
                                    <>
                                        <div className="flex items-start justify-between gap-2 mb-3">
                                            <h4 className="text-sm font-bold text-white leading-snug">{dim.name}</h4>
                                            <div className="flex shrink-0 items-center gap-1">
                                                <Button
                                                    aria-label={"Edit " + dim.name}
                                                    onClick={() => handleEditDimension(i)}
                                                    variant="ghost"
                                                    size="icon"
                                                    className="h-6 w-6 rounded-lg text-zinc-500 hover:text-emerald-400 hover:bg-emerald-400/10"
                                                >
                                                    <Pencil className="h-3 w-3" />
                                                </Button>
                                                <Button
                                                    aria-label={"Remove " + dim.name}
                                                    onClick={() => handleDeleteDimension(i)}
                                                    variant="ghost"
                                                    size="icon"
                                                    className="h-6 w-6 rounded-lg text-zinc-500 hover:text-red-400 hover:bg-red-400/10"
                                                >
                                                    <Trash2 className="h-3 w-3" />
                                                </Button>
                                            </div>
                                        </div>
                                        <p className="text-xs text-zinc-400 leading-relaxed">{dim.neutralSynthesis}</p>
                                        <div className="mt-3 pt-3 border-t border-white/5">
                                            <span className="inline-block text-[10px] font-bold text-emerald-400/80 bg-emerald-500/10 border border-primary/25 rounded px-2 py-0.5 uppercase tracking-wider">Custom</span>
                                        </div>
                                    </>
                                )}
                            </div>
                        ))}
                    </div>
                )}
            </section>}

            {(horizon?.futureEvolution || horizon?.nearTerm || horizon?.midTerm || horizon?.longTerm || compareData.timeline?.length || compareData.whatIfScenarios?.length) ? (
                <details className="rounded-xl border border-white/10 bg-card p-4 text-sm text-muted-foreground">
                    <summary className="cursor-pointer font-medium text-foreground">Additional context</summary>
                    <div className="mt-3 space-y-3">
                        {[...new Set([horizon?.futureEvolution, horizon?.nearTerm, horizon?.midTerm, horizon?.longTerm].filter(Boolean))].map(note => <p key={note}>{note}</p>)}
                        {compareData.timeline?.map((entry, i) => <div key={i} className="border-t border-white/10 pt-2"><strong>{entry.year}</strong>
                            <p>{displayTopicA}: {swapped ? entry.topicBMilestone : entry.topicAMilestone}</p>
                            <p>{displayTopicB}: {swapped ? entry.topicAMilestone : entry.topicBMilestone}</p>
                            {entry.convergencePoint && <p>{entry.convergencePoint}</p>}
                        </div>)}
                        {compareData.whatIfScenarios?.map((scenario, i) => <div key={i} className="border-t border-white/10 pt-2"><strong>{scenario.question}</strong><p>{scenario.outcome}</p></div>)}
                    </div>
                </details>
            ) : null}

            {!preview && <ComparisonHistoryDialog
                isOpen={historyOpen}
                onClose={() => setHistoryOpen(false)}
                onLoadComparison={handleLoadComparison}
            />}
        </div>
    );
};


function ComparisonRow({
    dimension, topics, insights, id, mapTopic, showInsight, onToggleInsight, showSources, onToggleSources,
    onDrillDown, onGenerateImage, onStartQuiz, onPracticeClick, onExplainInChat, onSubCategoryClick, isGlobalBusy,
}: {
    dimension: ComparisonDimension; topics: string[]; insights: string[]; id: string; mapTopic: string;
    showInsight: boolean; onToggleInsight: () => void; showSources: boolean; onToggleSources: () => void;
} & Pick<CompareViewProps, 'onDrillDown' | 'onGenerateImage' | 'onStartQuiz' | 'onPracticeClick' | 'onExplainInChat' | 'onSubCategoryClick' | 'isGlobalBusy'>) {
    const [recalling, setRecalling] = React.useState(false);
    const { toast } = useToast();
    const sources = (dimension.sources ?? []).filter(source => webLink(source.url));
    const subject = dimension.name + ' when comparing ' + topics.join(' and ');
    const takeaway = dimension.neutralSynthesis?.trim();
    const copy = async () => {
        try {
            await navigator.clipboard.writeText([dimension.name, ...topics.map((topic, i) => topic + ': ' + insights[i]), takeaway].filter(Boolean).join('\n'));
            toast({ title: 'Comparison copied' });
        } catch {
            toast({ title: 'Could not copy', description: 'Select the text to copy it manually.', variant: 'destructive' });
        }
    };

    const actionStyle = 'gap-1.5 px-2 text-xs text-muted-foreground';

    return (
        <article id={id} aria-labelledby={id + '-title'} className="scroll-mt-44 rounded-2xl border border-white/10 bg-card">
            <header className="flex min-w-0 items-center gap-2.5 px-3 pt-3 sm:px-5 sm:pt-4">
                <span className="grid size-7 shrink-0 place-items-center rounded-lg bg-primary/10 text-violet-300"><Layers3 className="size-3.5" aria-hidden /></span>
                <h3 tabIndex={-1} id={id + '-title'} className="min-w-0 [overflow-wrap:anywhere] text-base font-semibold sm:text-lg">{dimension.name}</h3>
                {dimension.isCustom && <span className="text-xs text-muted-foreground">Custom</span>}
            </header>
            {recalling && <p role="status" className="mx-3 my-3 rounded-lg bg-primary/5 px-3 py-2.5 text-sm leading-relaxed sm:mx-5">
                How does <strong>{dimension.name}</strong> differ across {topics.join(' and ')}? Say it in your own words, then reveal the comparison.
            </p>}
            <div id={id + '-answers'} hidden={recalling} className="px-3 py-3 sm:px-5">
                <div className={cn('grid overflow-hidden rounded-xl bg-black/20 ring-1 ring-inset ring-white/[0.06]', topics.length === 2 ? 'sm:grid-cols-2 sm:divide-x sm:divide-y-0' : 'divide-y', 'divide-y divide-white/[0.08]')}>
                    {topics.map((topic, i) => (
                        <div key={topic + i} className="min-w-0 px-3 py-2.5 sm:px-4">
                            <h4 className={cn('mb-1 flex items-start gap-2 [overflow-wrap:anywhere] text-sm font-semibold', i % 2 === 0 ? 'text-violet-300' : 'text-sky-300')}>
                                <span aria-hidden className="mt-[0.43rem] size-1.5 shrink-0 rounded-full bg-current" />{topic}
                            </h4>
                            <p className="text-sm leading-relaxed text-zinc-200 [overflow-wrap:anywhere]">{insights[i]}</p>
                        </div>
                    ))}
                </div>
                {takeaway && <p className="mt-2.5 border-l-2 border-primary/50 pl-2.5 text-sm leading-relaxed text-muted-foreground [overflow-wrap:anywhere]">
                    <strong className="mr-2 font-semibold text-violet-200">{dimension.isCustom ? 'Your note' : 'Why it matters'}</strong>{takeaway}
                </p>}
            </div>
            <div role="group" aria-label={'Actions for ' + dimension.name} className="flex flex-wrap items-center gap-x-1 gap-y-0.5 border-t border-white/[0.07] px-2 py-1 sm:px-4">
                {!dimension.isCustom && <Button size="sm" variant="ghost" type="button" onClick={() => setRecalling(value => !value)} aria-expanded={!recalling} aria-controls={id + '-answers'} className={cn(actionStyle, recalling && 'bg-primary/10 text-violet-200')}>
                    <Eye className="size-4 shrink-0" aria-hidden />{recalling ? 'Reveal comparison' : 'Test yourself'}
                </Button>}
                {!recalling && sources.length > 0 && <Button size="sm" variant="ghost" type="button" aria-expanded={showSources} aria-controls={id + '-sources'} onClick={onToggleSources} className={actionStyle}>
                    <CanvasActionIcon.SourceContext className="size-4 shrink-0" aria-hidden />Sources ({sources.length})
                </Button>}
                <div id={id + '-actions'} hidden={!showInsight || recalling} className="min-w-0">
                    <div className="flex flex-wrap items-center gap-0.5">
                        {onExplainInChat && <Button size="sm" variant="ghost" type="button" className={actionStyle} onClick={() => onExplainInChat(buildExplainPrompt(subject))}><CanvasActionIcon.Explain className="size-4 shrink-0" aria-hidden />{CanvasActionLabel.ExplainInChat}</Button>}
                        {onPracticeClick && <Button size="sm" variant="ghost" type="button" className={actionStyle} onClick={() => onPracticeClick(buildPracticeScope('Category', {
                            name: dimension.name,
                            description: topics.map((topic, i) => topic + ': ' + insights[i]).join('; ') + (takeaway ? '. ' + takeaway : ''),
                        }, [mapTopic]))}><CanvasActionIcon.Practice className="size-4 shrink-0" aria-hidden />{CanvasActionLabel.Practice}</Button>}
                        {onStartQuiz && <Button size="sm" variant="ghost" type="button" className={actionStyle} onClick={() => onStartQuiz(subject)}><CanvasActionIcon.Quiz className="size-4 shrink-0" aria-hidden />{CanvasActionLabel.Quiz}</Button>}
                        {onDrillDown && <Button size="sm" variant="ghost" type="button" className={actionStyle} disabled={isGlobalBusy} onClick={() => onDrillDown(dimension.name)}><CanvasActionIcon.SubMap className="size-4 shrink-0" aria-hidden />{CanvasActionLabel.SubMap}</Button>}
                        {onSubCategoryClick && <TooltipProvider><ViewDetailsMenu showLabel className="mx-1 bg-transparent text-muted-foreground" onSelect={(mode, trigger) => onSubCategoryClick({ id, title: subject, description: takeaway, icon: dimension.icon }, mode, trigger)} /></TooltipProvider>}
                        {onGenerateImage && !dimension.isCustom && topics.some((_, i) => insights[i] !== MISSING_FINDING) && <DropdownMenu>
                            <DropdownMenuTrigger asChild>
                                <Button size="sm" variant="ghost" type="button" className={actionStyle}><CanvasActionIcon.GenerateImage className="size-4 shrink-0" aria-hidden />{CanvasActionLabel.GenerateImage}</Button>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent align="end" className="max-w-[min(20rem,calc(100vw-1rem))]">
                                <DropdownMenuLabel>Choose a topic</DropdownMenuLabel>
                                {topics.map((topic, i) => insights[i] !== MISSING_FINDING && <DropdownMenuItem key={topic + i} className="whitespace-normal [overflow-wrap:anywhere]" disabled={isGlobalBusy}
                                    onSelect={() => onGenerateImage({ name: topic + ': ' + dimension.name, description: insights[i] })}>{topic}</DropdownMenuItem>)}
                            </DropdownMenuContent>
                        </DropdownMenu>}
                        <Button size="icon" variant="ghost" type="button" className="size-9 text-muted-foreground" title={CanvasActionLabel.CopyInsights} aria-label={CanvasActionLabel.CopyInsights + ' for ' + dimension.name} onClick={copy}><CanvasActionIcon.CopyInsights className="size-4" aria-hidden /></Button>
                    </div>
                </div>
                {!recalling && <Button size="sm" variant="ghost" type="button" aria-expanded={showInsight} aria-controls={id + '-actions' + (dimension.arguments ? ' ' + id + '-arguments' : '')} onClick={onToggleInsight} className={cn(actionStyle, 'ml-auto')}>
                    Actions<ChevronDown className={cn('size-4 shrink-0 motion-safe:transition-transform', showInsight && 'rotate-180')} aria-hidden />
                </Button>}
            </div>
            {dimension.arguments && <div id={id + '-arguments'} hidden={!showInsight || recalling} className="px-3 pb-3 sm:px-5">
                <details className="rounded-xl border border-white/10 px-3 py-2 text-sm text-muted-foreground">
                    <summary className="cursor-pointer font-medium">Arguments and counterpoints</summary>
                    <div className="mt-2 grid gap-3 sm:grid-cols-2">
                        {([['For', dimension.arguments.pro], ['Against', dimension.arguments.con], ['Counterpoints', dimension.arguments.counters]] as const).map(([label, argumentsList]) => argumentsList?.length ? (
                            <div key={label}><p className="font-semibold text-foreground">{label}</p><ul className="ml-4 list-disc">{argumentsList.map(arg => <li key={arg.id}>{arg.claim}{arg.rebuttal ? ' · ' + arg.rebuttal : ''}</li>)}</ul></div>
                        ) : null)}
                    </div>
                </details>
            </div>}
            {sources.length > 0 && <div id={id + '-sources'} hidden={!showSources || recalling} className="px-3 pb-3 sm:px-5">
                <ul className="space-y-2 rounded-xl border border-white/10 bg-black/20 p-3 text-sm">
                    {sources.map((source, i) => <li key={i}><p className="break-words text-zinc-200">{source.claim}</p><a className="inline-flex items-center gap-1.5 break-all text-violet-300 underline underline-offset-2" href={source.url} target="_blank" rel="noreferrer">{new URL(source.url).hostname}<ExternalLink className="size-3 shrink-0" aria-hidden /></a></li>)}
                </ul>
            </div>}
        </article>
    );
}

const MISSING_FINDING = 'Not covered in this comparison.';

function webLink(value: string): boolean {
    try {
        const { protocol } = new URL(value);
        return protocol === 'https:' || protocol === 'http:';
    } catch { return false; }
}
