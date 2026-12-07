'use client';

import React from 'react';
import * as LucideIcons from 'lucide-react';
import {
    CheckCircle2,
    ExternalLink,
    Sparkles,
    ArrowRight,
    ArrowLeftRight,
    Copy,
    MessageCircle,
    Network,
    Loader2,
    CheckIcon,
    BrainCircuit,
    Sword,
    Swords,
    Zap,
    Scale,
    Activity,
    Compass,
    Image as ImageIcon,
    ThumbsUp,
    ThumbsDown,
    Radar,
    Calendar,
    Users,
    Plus,
    Pencil,
    Trash2,
    X,
    Save,
    Shield,
    ShieldAlert,
    ShieldCheck,
    History
} from 'lucide-react';
import { Card, CardTitle, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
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
import { toPascalCase, cn, truncateText } from '@/lib/utils';
import {
    getCompareDimensionKey,
    getComparePanelKeys,
    isCompareAllExpanded,
} from '@/lib/mind-map-expansion';
import { useToast } from '@/hooks/use-toast';
import { saveComparison } from '@/lib/comparison-history';
import { motion, AnimatePresence } from 'framer-motion';
import { TopicHeader } from './topic-header';
import { ComparisonHistoryDialog } from './comparison-history-dialog';

interface CompareViewProps {
    data: CompareMindMapData;
    onExplainNode?: (node: CompareNode) => void;
    onGenerateNewMap?: (topic: string, nodeId: string, contextPath: string, mode?: 'foreground' | 'background') => void;
    onExplainInChat?: (message: string) => void;
    onSubCategoryClick?: (node: CompareNode) => void;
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
    onAudienceChange?: (audience: CompareAudience) => void;
    expandActionsRef?: React.MutableRefObject<{ expandAll: () => void; collapseAll: () => void } | null>;
    onAllExpandedChange?: (isAllExpanded: boolean) => void;
}

export const CompareView = ({
    data,
    onExplainNode,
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
    onAudienceChange,
    expandActionsRef,
    onAllExpandedChange,
}: CompareViewProps) => {
    const { compareData } = data;
    const { toast } = useToast();

    // ── State must be declared before any early returns (Rules of Hooks) ──
    const [copiedNodeId, setCopiedNodeId] = React.useState<string | null>(null);
    const [swapped, setSwapped] = React.useState(false);
    const [audience, setAudience] = React.useState<CompareAudience>(
        compareData?.root?.audience || 'general'
    );
    const [customDimensions, setCustomDimensions] = React.useState<ComparisonDimension[]>(() => {
        if (typeof window === 'undefined') return [];
        try {
            // Use topicA-topicB as key to match CanvasClient.tsx localStorage key
            const topicA = data.compareData?.root?.topicA || '';
            const topicB = data.compareData?.root?.topicB || '';
            const mapKey = topicA && topicB ? `${topicA}-${topicB}` : data.topic;
            const stored = localStorage.getItem(`compare-custom-dims-${mapKey}`);
            return stored ? JSON.parse(stored) : [];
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

    const handleLoadComparison = (_loadedData: CompareMindMapData, topicA: string, topicB: string) => {
        // For now, just close the dialog. The parent would need to handle loading a different comparison.
        // This is a placeholder for future integration where the parent manages state.
        setHistoryOpen(false);
        toast({ title: 'Loaded', description: `Loaded comparison: ${topicA} vs ${topicB}` });
    };

    // Persist custom dimensions to localStorage for AI integration
    React.useEffect(() => {
        if (typeof window === 'undefined') return;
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
    }, [customDimensions, data.compareData?.root?.topicA, data.compareData?.root?.topicB, data.topic]);

    // Safety fallback: If compareData is missing, it's likely a legacy format or a generation error.
    if (!compareData || (!compareData.unityNexus && !compareData.dimensions)) {
        return (
            <div className="flex flex-col items-center justify-center p-20 text-center space-y-6 animate-in fade-in duration-700">
                <div className="w-20 h-20 rounded-3xl bg-zinc-900 border border-white/5 flex items-center justify-center shadow-2xl">
                    <Compass className="w-10 h-10 text-zinc-700 animate-spin-slow" />
                </div>
                <div className="space-y-2">
                    <h3 className="text-2xl font-bold text-white tracking-tight">Intelligence Sync Required</h3>
                    <p className="text-sm text-zinc-500 max-w-sm mx-auto leading-relaxed">
                        This comparison uses an older intelligence architecture. Please regenerate to unlock the new Dimensional Architect dashboard.
                    </p>
                </div>
                <Button
                    onClick={() => window.location.reload()}
                    variant="outline"
                    className="rounded-full border-white/10 hover:bg-white/5 text-[10px] font-black uppercase tracking-widest px-8"
                >
                    Update Intelligence Stream
                        </Button>
                    </div>
        );
    }

    // Extract names for Topic A and B
    const topicA = compareData?.root?.topicA || truncateText(data.topic.split(/\s+vs\s+/i)[0] || 'Topic A', 25);
    const topicB = compareData?.root?.topicB || truncateText(data.topic.split(/\s+vs\s+/i)[1] || 'Topic B', 25);
    const displayTopicA = swapped ? topicB : topicA;
    const displayTopicB = swapped ? topicA : topicB;

    // Older or partially generated comparisons may lack synthesized fields.
    // Fall back to whatever real analysis exists so this section never renders
    // blank quote panels.
    const horizon = compareData.synthesisHorizon;
    const expertVerdict = horizon?.expertVerdict?.trim();
    const rootSynthesis = compareData.root?.description?.trim();
    const futureEvolution = (
        horizon?.futureEvolution ||
        horizon?.longTerm ||
        horizon?.midTerm ||
        horizon?.triggerEvent ||
        ''
    ).trim();

    // Custom dimension handlers
    const handleAddCustomDimension = () => {
        if (!newDimName.trim()) return;
        const newDim: ComparisonDimension = {
            name: newDimName.trim(),
            icon: 'layers',
            topicAInsight: 'Awaiting AI analysis...',
            topicBInsight: 'Awaiting AI analysis...',
            neutralSynthesis: 'This custom dimension will be populated with AI analysis when you regenerate the comparison.',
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
        const updated = [...customDimensions];
        updated[editingDimension] = {
            ...updated[editingDimension],
            name: editName,
            neutralSynthesis: editDescription
        };
        setCustomDimensions(updated);
        setEditingDimension(null);
    };

    const handleDeleteDimension = (index: number) => {
        setCustomDimensions(customDimensions.filter((_, i) => i !== index));
    };

    return (
        <div className="relative min-h-screen py-10 px-4 sm:px-6 lg:px-8 space-y-16 max-w-[1600px] mx-auto overflow-hidden">
            {/* Background Orbs */}
            <div className="absolute top-0 -left-4 w-72 h-72 bg-primary/20 rounded-full mix-blend-multiply filter blur-[128px] animate-pulse opacity-30 pointer-events-none" />
            <div className="absolute top-0 -right-4 w-72 h-72 bg-blue-500/20 rounded-full mix-blend-multiply filter blur-[128px] animate-pulse opacity-30 pointer-events-none delay-700" />
            <div className="absolute bottom-0 left-1/2 -translate-x-1/2 w-96 h-96 bg-purple-500/10 rounded-full mix-blend-multiply filter blur-[128px] animate-pulse opacity-20 pointer-events-none" />

            {/* Header Section - Minimalist & Strategic */}
            <div className="relative space-y-8">
                <TopicHeader
                    mindMap={data}
                    mindMapStack={[]}
                    activeStackIndex={0}
                    showBadge={true}
                    badgeText="Comparison Intelligence"
                    persona={data.aiPersona}
                    depth={data.depth}
                    centered={true}
                />

                {/* Strategy Command Deck - Sleek & High-Tech */}
                <div className="flex flex-col items-center gap-8 animate-in fade-in slide-in-from-top-4 duration-1000 delay-200">
                    <div className="inline-flex items-center p-2 rounded-full bg-white/[0.02] border border-white/5 backdrop-blur-3xl shadow-2xl ring-1 ring-white/10 hover:bg-white/[0.04] transition-all duration-500">
                        <Button
                            onClick={() => onStartDebate?.(topicA, topicB)}
                            variant="ghost"
                            className="rounded-full h-12 px-10 gap-3 group hover:bg-primary/20 transition-all duration-500"
                        >
                            <Swords className="w-4 h-4 text-primary group-hover:rotate-12 transition-transform" />
                            <div className="flex flex-col items-start leading-none">
                                <span className="text-[11px] font-black uppercase tracking-[0.2em] text-white">Practice Arena</span>
                                <span className="text-[10px] text-zinc-500 font-bold uppercase tracking-tight group-hover:text-primary/70">Strategic Debate</span>
                            </div>
                        </Button>

                        <div className="w-px h-8 bg-white/10 mx-2" />

                        <Button
                            onClick={() => onStartContrastQuiz?.()}
                            variant="ghost"
                            className="rounded-full h-12 px-10 gap-3 group hover:bg-amber-500/20 transition-all duration-500"
                        >
                            <BrainCircuit className="w-4 h-4 text-amber-500 group-hover:scale-110 transition-transform" />
                            <div className="flex flex-col items-start leading-none">
                                <span className="text-[11px] font-black uppercase tracking-[0.2em] text-white">Start Topic Quiz</span>
                                <span className="text-[10px] text-zinc-500 font-bold uppercase tracking-tight group-hover:text-amber-500/70">Core Alignment</span>
                            </div>
                        </Button>



                        <div className="w-px h-8 bg-white/10 mx-2" />

                        <Button
                            onClick={onShowTimeline}
                            variant="ghost"
                            className="rounded-full h-12 px-10 gap-3 group hover:bg-emerald-500/20 transition-all duration-500"
                        >
                            <MessageCircle className="w-4 h-4 text-emerald-500 group-hover:animate-pulse" />
                            <div className="flex flex-col items-start leading-none">
                                <span className="text-[11px] font-black uppercase tracking-[0.2em] text-white">Ask AI Assistant</span>
                                <span className="text-[10px] text-zinc-500 font-bold uppercase tracking-tight group-hover:text-emerald-500/70">Historical Path</span>
                            </div>
                        </Button>

                        <div className="w-px h-8 bg-white/10 mx-2" />

                        <Button
                            onClick={() => setSwapped(!swapped)}
                            variant="ghost"
                            className="rounded-full h-12 px-10 gap-3 group hover:bg-cyan-500/20 transition-all duration-500"
                        >
                            <ArrowLeftRight className="w-4 h-4 text-cyan-500 group-hover:rotate-180 transition-transform duration-500" />
                            <div className="flex flex-col items-start leading-none">
                                <span className="text-[11px] font-black uppercase tracking-[0.2em] text-white">Swap Topics</span>
                                <span className="text-[10px] text-zinc-500 font-bold uppercase tracking-tight group-hover:text-cyan-500/70">{swapped ? 'Original View' : 'Reversed View'}</span>
                            </div>
                        </Button>

                        <div className="w-px h-8 bg-white/10 mx-2" />

                        {/* Audience Toggle */}
                        <div className="flex items-center gap-1 p-1 rounded-full bg-white/[0.02] border border-white/5">
                            {(['general', 'executive', 'technical'] as const).map((a) => (
                                <button
                                    key={a}
                                    onClick={() => {
                                        setAudience(a);
                                        onAudienceChange?.(a);
                                    }}
                                    className={cn(
                                        "rounded-full px-4 py-2 text-[10px] font-black uppercase tracking-[0.15em] transition-all duration-300",
                                        audience === a
                                            ? "bg-primary/20 text-primary border border-primary/40 shadow-[0_0_15px_rgba(139,92,246,0.2)]"
                                            : "text-zinc-500 hover:text-zinc-300 border border-transparent"
                                    )}
                                >
                                    <Users className="w-3 h-3 inline mr-1.5" />
                                    {a}
                                </button>
                            ))}
                        </div>

                        <div className="w-px h-8 bg-white/10 mx-2" />

                        <Button
                            onClick={() => onGenerateNewMap?.(displayTopicA, 'escape-hatch', `${data.topic} > Escape Hatch > ${displayTopicA}`)}
                            variant="ghost"
                            className="rounded-full h-12 px-10 gap-3 group hover:bg-rose-500/20 transition-all duration-500"
                        >
                            <Compass className="w-4 h-4 text-rose-500 group-hover:translate-x-1 transition-transform duration-500" />
                            <div className="flex flex-col items-start leading-none">
                                <span className="text-[11px] font-black uppercase tracking-[0.2em] text-white">Explore {displayTopicA}</span>
                                <span className="text-[10px] text-zinc-500 font-bold uppercase tracking-tight group-hover:text-rose-500/70">Escape Hatch</span>
                            </div>
                        </Button>

                        <div className="w-px h-8 bg-white/10 mx-2" />

                        <Button
                            onClick={handleSaveComparison}
                            variant="ghost"
                            className="rounded-full h-12 px-10 gap-3 group hover:bg-emerald-500/20 transition-all duration-500"
                            disabled={isSaving}
                        >
                            {isSaving ? <Loader2 className="w-4 h-4 text-emerald-500 animate-spin" /> : <Save className="w-4 h-4 text-emerald-500 group-hover:scale-110 transition-transform" />}
                            <div className="flex flex-col items-start leading-none">
                                <span className="text-[11px] font-black uppercase tracking-[0.2em] text-white">Save</span>
                                <span className="text-[10px] text-zinc-500 font-bold uppercase tracking-tight group-hover:text-emerald-500/70">Comparison</span>
                            </div>
                        </Button>

                        <div className="w-px h-8 bg-white/10 mx-2" />

                        <Button
                            onClick={() => setHistoryOpen(true)}
                            variant="ghost"
                            className="rounded-full h-12 px-10 gap-3 group hover:bg-amber-500/20 transition-all duration-500"
                        >
                            <History className="w-4 h-4 text-amber-500 group-hover:rotate-12 transition-transform" />
                            <div className="flex flex-col items-start leading-none">
                                <span className="text-[11px] font-black uppercase tracking-[0.2em] text-white">History</span>
                                <span className="text-[10px] text-zinc-500 font-bold uppercase tracking-tight group-hover:text-amber-500/70">Past Comparisons</span>
                            </div>
                        </Button>
                    </div>

                </div>
            </div>

            {/* Custom Dimensions Section */}
            <section className="relative space-y-6 animate-in fade-in slide-in-from-bottom-6 duration-700">
                <div className="flex items-center justify-between px-4">
                    <div className="flex items-center gap-3">
                        <div className="w-10 h-10 flex items-center justify-center rounded-2xl bg-emerald-500/10 border border-emerald-500/20 text-emerald-400">
                            <Plus className="h-5 w-5" />
                        </div>
                        <div>
                            <h3 className="text-lg font-bold text-white tracking-tight">Custom Dimensions</h3>
                            <p className="text-xs text-zinc-500">Add your own comparison dimensions</p>
                        </div>
                    </div>
                    <Button
                        onClick={() => setShowAddForm(!showAddForm)}
                        variant="outline"
                        className="rounded-full border-emerald-500/30 hover:bg-emerald-500/10 text-emerald-400 text-xs font-bold uppercase tracking-widest px-4 h-9 gap-2"
                    >
                        <Plus className="w-3.5 h-3.5" />
                        Add Dimension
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
                            <div className="rounded-2xl bg-white/[0.03] border border-emerald-500/20 p-5 space-y-4">
                                <div className="space-y-3">
                                    <input
                                        type="text"
                                        placeholder="Dimension Name (e.g., 'Cost Efficiency')"
                                        value={newDimName}
                                        onChange={(e) => setNewDimName(e.target.value)}
                                        className="w-full px-4 py-2.5 rounded-xl bg-white/5 border border-white/10 text-white placeholder:text-zinc-500 focus:outline-none focus:border-emerald-500/50 focus:ring-1 focus:ring-emerald-500/20 text-sm"
                                    />
                                    <textarea
                                        placeholder="Description (optional - what this dimension measures)"
                                        value={newDimDescription}
                                        onChange={(e) => setNewDimDescription(e.target.value)}
                                        rows={2}
                                        className="w-full px-4 py-2.5 rounded-xl bg-white/5 border border-white/10 text-white placeholder:text-zinc-500 focus:outline-none focus:border-emerald-500/50 focus:ring-1 focus:ring-emerald-500/20 text-sm resize-none"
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
                                className="group relative rounded-2xl bg-white/[0.03] border border-emerald-500/20 p-4 hover:border-emerald-500/40 hover:bg-white/[0.05] transition-all duration-300"
                            >
                                {editingDimension === i ? (
                                    <div className="space-y-3">
                                        <input
                                            type="text"
                                            value={editName}
                                            onChange={(e) => setEditName(e.target.value)}
                                            className="w-full px-3 py-2 rounded-lg bg-white/5 border border-emerald-500/30 text-white text-sm focus:outline-none focus:border-emerald-500"
                                        />
                                        <textarea
                                            value={editDescription}
                                            onChange={(e) => setEditDescription(e.target.value)}
                                            rows={2}
                                            className="w-full px-3 py-2 rounded-lg bg-white/5 border border-emerald-500/30 text-white text-sm resize-none focus:outline-none focus:border-emerald-500"
                                        />
                                        <div className="flex items-center gap-2 justify-end">
                                            <Button
                                                onClick={() => setEditingDimension(null)}
                                                variant="ghost"
                                                size="icon"
                                                className="h-7 w-7 rounded-lg text-zinc-500 hover:text-white"
                                            >
                                                <X className="h-3.5 w-3.5" />
                                            </Button>
                                            <Button
                                                onClick={handleSaveEdit}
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
                                            <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                                                <Button
                                                    onClick={() => handleEditDimension(i)}
                                                    variant="ghost"
                                                    size="icon"
                                                    className="h-6 w-6 rounded-lg text-zinc-500 hover:text-emerald-400 hover:bg-emerald-400/10"
                                                >
                                                    <Pencil className="h-3 w-3" />
                                                </Button>
                                                <Button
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
                                            <span className="inline-block text-[10px] font-bold text-emerald-400/80 bg-emerald-500/10 border border-emerald-500/20 rounded px-2 py-0.5 uppercase tracking-wider">Custom</span>
                                        </div>
                                    </>
                                )}
                            </div>
                        ))}
                    </div>
                )}
            </section>

            {/* Similarities - Leaf Node Card Grid (Single Mode style) */}
            {compareData.unityNexus && compareData.unityNexus.length > 0 && (
            <section className="relative space-y-10 animate-in fade-in slide-in-from-bottom-8 duration-1000">
                {/* Section heading */}
                <div className="flex flex-col items-center text-center space-y-2">
                    <div className="w-12 h-12 flex items-center justify-center rounded-2xl bg-emerald-500 text-white shadow-[0_0_30px_rgba(16,185,129,0.3)] ring-1 ring-white/20 mb-1">
                        <CheckCircle2 className="h-6 w-6" />
                    </div>
                    <h2 className="text-2xl md:text-3xl font-bold text-white tracking-tight">Similarities</h2>
                    <p className="text-zinc-500 text-sm font-medium tracking-tight px-4">
                        The core ideas and features that both <span className="text-white font-bold">{displayTopicA}</span> and <span className="text-white font-bold">{displayTopicB}</span> have in common.
                    </p>
                </div>

                {/* Leaf node card grid — mirrors single mode exactly */}
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 px-4">
                    {compareData.unityNexus?.map((node, i) => {
                        const Icon = (LucideIcons as any)[toPascalCase(node.icon || 'FileText')] || CheckCircle2;
                        const nodeId = `nexus-${i}`;
                        const isCopied = copiedNodeId === nodeId;
                        const existingExpansion = nestedExpansions?.find(e => e.topic === node.title);
                        const isGeneratingMap = generatingNode === nodeId;

                        const handleCopy = (e: React.MouseEvent) => {
                            e.stopPropagation();
                            navigator.clipboard.writeText(`${node.title}: ${node.description}`);
                            setCopiedNodeId(nodeId);
                            setTimeout(() => setCopiedNodeId(null), 2000);
                        };

                        return (
                            <div
                                key={i}
                                className="group/item relative h-full cursor-pointer rounded-2xl bg-white/[0.03] border border-white/5 hover:border-emerald-500/40 hover:bg-white/[0.06] hover:shadow-[0_0_40px_rgba(16,185,129,0.1)] transition-all duration-500 overflow-hidden flex flex-col"
                                onClick={() => onSubCategoryClick?.(node)}
                            >
                                <div className="absolute inset-0 bg-gradient-to-br from-emerald-500/5 to-transparent opacity-0 group-hover/item:opacity-100 transition-opacity duration-500" />

                                <div className="relative z-10 p-5 flex flex-col h-full">
                                    {/* Header */}
                                    <div className="flex items-start gap-4 mb-4">
                                        <div className="flex-shrink-0 w-10 h-10 flex items-center justify-center rounded-xl border bg-emerald-500/10 border-emerald-500/20 text-emerald-400 group-hover/item:bg-emerald-500 group-hover/item:text-white transition-all duration-500 group-hover/item:scale-110">
                                            <Icon className="h-5 w-5" />
                                        </div>
                                        <div className="flex-1 min-w-0">
                                            <h4 className="text-base font-semibold text-zinc-100 leading-snug group-hover/item:text-white transition-colors">
                                                {node.title}
                                            </h4>
                                            {existingExpansion && (
                                                <span className="inline-block mt-1 text-[10px] font-medium text-emerald-400 border border-emerald-500/30 bg-emerald-500/5 rounded px-1.5 py-0.5 uppercase tracking-wider">Expanded</span>
                                            )}
                                        </div>
                                    </div>

                                    {/* Description */}
                                    <p className="text-sm text-zinc-400 leading-relaxed mb-6 flex-grow group-hover/item:text-zinc-300 transition-colors">
                                        {node.description}
                                    </p>

                                    {/* Action strip */}
                                    <div className="flex items-center justify-between gap-2 mt-auto pt-4 border-t border-white/5">
                                        <div className="flex items-center gap-0.5">
                                            <TooltipProvider>
                                                <Tooltip>
                                                    <TooltipTrigger asChild>
                                                        <Button
                                                            variant="ghost" size="icon"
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
                                                            {isGeneratingMap ? <Loader2 className="h-4 w-4 animate-spin" /> : <Network className="h-4 w-4" />}
                                                        </Button>
                                                    </TooltipTrigger>
                                                    <TooltipContent><p>{existingExpansion ? 'Open Sub-Map' : 'Generate Sub-Map'}</p></TooltipContent>
                                                </Tooltip>
                                                {/* Node image generation UI disabled in Phase 1 */}
                                                {false && (
                                                <Tooltip>
                                                    <TooltipTrigger asChild>
                                                        <Button variant="ghost" size="icon" className="h-8 w-8 rounded-lg text-zinc-500 hover:text-pink-400 hover:bg-pink-400/10 transition-all" onClick={(e) => { e.stopPropagation(); onGenerateImage?.(node as any); }}>
                                                            <ImageIcon className="h-4 w-4" />
                                                        </Button>
                                                    </TooltipTrigger>
                                                    <TooltipContent><p>Generate Image</p></TooltipContent>
                                                </Tooltip>
                                                )}
                                                <Tooltip>
                                                    <TooltipTrigger asChild>
                                                        <Button variant="ghost" size="icon" className="h-8 w-8 rounded-lg text-zinc-500 hover:text-emerald-400 hover:bg-emerald-400/10 transition-all" onClick={(e) => { e.stopPropagation(); onStartQuiz?.(node.title); }}>
                                                            <BrainCircuit className="h-4 w-4" />
                                                        </Button>
                                                    </TooltipTrigger>
                                                    <TooltipContent><p>Start Topic Quiz</p></TooltipContent>
                                                </Tooltip>
                                                <Tooltip>
                                                    <TooltipTrigger asChild>
                                                        <Button variant="ghost" size="icon" className="h-8 w-8 rounded-lg text-zinc-500 hover:text-blue-400 hover:bg-blue-400/10 transition-all" onClick={(e) => { e.stopPropagation(); onExplainInChat?.(`Explain "${node.title}" in the context of ${data.topic}.`); }}>
                                                            <MessageCircle className="h-4 w-4" />
                                                        </Button>
                                                    </TooltipTrigger>
                                                    <TooltipContent><p>Ask AI Assistant</p></TooltipContent>
                                                </Tooltip>
                                                <Tooltip>
                                                    <TooltipTrigger asChild>
                                                        <Button variant="ghost" size="icon" className="h-8 w-8 rounded-lg text-zinc-500 hover:text-amber-400 hover:bg-amber-400/10 transition-all" onClick={handleCopy}>
                                                            {isCopied ? <CheckIcon className="h-4 w-4 text-emerald-400" /> : <Copy className="h-4 w-4" />}
                                                        </Button>
                                                    </TooltipTrigger>
                                                    <TooltipContent><p>{isCopied ? 'Copied!' : 'Copy Context'}</p></TooltipContent>
                                                </Tooltip>
                                            </TooltipProvider>
                                        </div>
                                        <Button
                                            onClick={(e) => { e.stopPropagation(); onSubCategoryClick?.(node); }}
                                            variant="ghost"
                                            className="h-8 py-0 px-3 text-xs font-bold text-zinc-400 hover:text-white hover:bg-white/5 rounded-full group-hover/item:bg-emerald-500/20 group-hover/item:text-emerald-400 transition-all flex items-center gap-1"
                                        >
                                            More <ArrowRight className="w-3 h-3 group-hover/item:translate-x-1 transition-transform" />
                                        </Button>
                                    </div>
                                </div>
                            </div>
                        );
                    })}
                </div>
            </section>
            )}

            {/* Radar Scores Table */}
            {compareData.radarScores && compareData.radarScores.length > 0 && (
                <section className="relative space-y-8 animate-in fade-in slide-in-from-bottom-10 duration-1000 delay-200">
                    <div className="flex flex-col items-center text-center space-y-2">
                        <div className="w-12 h-12 flex items-center justify-center rounded-2xl bg-cyan-500 text-white shadow-[0_0_30px_rgba(6,182,212,0.3)] ring-1 ring-white/20 mb-1">
                            <Radar className="h-6 w-6" />
                        </div>
                        <h2 className="text-2xl md:text-3xl font-bold text-white tracking-tight">Radar Scores</h2>
                        <p className="text-zinc-500 text-sm font-medium tracking-tight px-4">
                            Head-to-head ratings across each dimension of comparison.
                        </p>
                    </div>

                    <div className="max-w-4xl mx-auto px-4">
                        <div className="rounded-2xl border border-white/10 bg-zinc-900/30 backdrop-blur-3xl overflow-hidden ring-1 ring-white/5">
                            <table className="w-full text-sm">
                                <thead>
                                    <tr className="border-b border-white/10 bg-white/[0.02]">
                                        <th className="text-left px-6 py-4 text-[10px] font-black text-zinc-500 uppercase tracking-[0.2em]">Dimension</th>
                                        <th className="text-center px-4 py-4 text-[10px] font-black text-red-400/80 uppercase tracking-[0.2em]">{displayTopicA}</th>
                                        <th className="text-center px-4 py-4 text-[10px] font-black text-blue-400/80 uppercase tracking-[0.2em]">{displayTopicB}</th>
                                        <th className="text-left px-6 py-4 text-[10px] font-black text-zinc-500 uppercase tracking-[0.2em]">Rationale</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {compareData.radarScores.map((score, i) => (
                                        <tr key={i} className="border-b border-white/5 last:border-0 hover:bg-white/[0.02] transition-colors">
                                            <td className="px-6 py-4 font-medium text-zinc-200">{score.name}</td>
                                            <td className="px-4 py-4 text-center">
                                                <span className={cn(
                                                    "inline-flex items-center justify-center w-8 h-8 rounded-lg text-xs font-black",
                                                    score.topicAScore >= 7 ? "bg-emerald-500/20 text-emerald-400" :
                                                    score.topicAScore >= 4 ? "bg-amber-500/20 text-amber-400" :
                                                    "bg-red-500/20 text-red-400"
                                                )}>{score.topicAScore}</span>
                                            </td>
                                            <td className="px-4 py-4 text-center">
                                                <span className={cn(
                                                    "inline-flex items-center justify-center w-8 h-8 rounded-lg text-xs font-black",
                                                    score.topicBScore >= 7 ? "bg-emerald-500/20 text-emerald-400" :
                                                    score.topicBScore >= 4 ? "bg-amber-500/20 text-amber-400" :
                                                    "bg-red-500/20 text-red-400"
                                                )}>{score.topicBScore}</span>
                                            </td>
                                            <td className="px-6 py-4 text-zinc-400 text-xs leading-relaxed">{score.rationale}</td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    </div>
                </section>
            )}

            {/* Dimensional Battleground - The 2-Column Grid */}
            {compareData.dimensions && compareData.dimensions.length > 0 && (
            <section className="relative space-y-12 animate-in fade-in slide-in-from-bottom-12 duration-1000 delay-300">
                <div className="flex flex-col items-center text-center space-y-4">
                    <div className="w-16 h-16 flex items-center justify-center rounded-2xl bg-primary text-white shadow-[0_0_30px_rgba(139,92,246,0.3)] ring-1 ring-white/20 mb-2">
                        <Sword className="h-8 w-8" />
                    </div>
                    <div>
                        <h2 className="text-2xl md:text-3xl font-bold text-white tracking-tight">Differences</h2>
                    </div>
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-2 gap-8 px-4">
                    {compareData.dimensions?.map((dimension, i) => {
                        const isLast = i === compareData.dimensions.length - 1;
                        const isOdd = compareData.dimensions.length % 2 !== 0;
                        const shouldBeFullWidth = isLast && isOdd;
                        const dimKey = getCompareDimensionKey(i, false);

                        return (
                            <DimensionBentoCard
                                key={i}
                                dimension={dimension}
                                topicA={displayTopicA}
                                topicB={displayTopicB}
                                swapped={swapped}
                                mapId={data.id || 'unknown'}
                                onDrillDown={onDrillDown}
                                onExplainNode={onExplainNode}
                                onGenerateImage={onGenerateImage}
                                onStartQuiz={onStartQuiz}
                                onExplainInChat={onExplainInChat}
                                onSubCategoryClick={onSubCategoryClick}
                                isGlobalBusy={isGlobalBusy}
                                isFullWidth={shouldBeFullWidth}
                                showInsight={expandedPanels.has(`insight:${dimKey}`)}
                                onToggleInsight={() => togglePanel(`insight:${dimKey}`)}
                                showSources={expandedPanels.has(`sources:${dimKey}`)}
                                onToggleSources={() => togglePanel(`sources:${dimKey}`)}
                            />
                        );
                    })}
                    {customDimensions.map((dimension, i) => {
                        const totalDims = (compareData.dimensions?.length || 0) + i;
                        const isLast = totalDims === (compareData.dimensions?.length || 0) + customDimensions.length - 1;
                        const isOdd = totalDims % 2 !== 0;
                        const shouldBeFullWidth = isLast && isOdd;
                        const dimKey = getCompareDimensionKey(i, true);

                        return (
                            <DimensionBentoCard
                                key={`custom-${i}`}
                                dimension={dimension}
                                topicA={displayTopicA}
                                topicB={displayTopicB}
                                swapped={swapped}
                                mapId={data.id || 'unknown'}
                                onDrillDown={onDrillDown}
                                onExplainNode={onExplainNode}
                                onGenerateImage={onGenerateImage}
                                onStartQuiz={onStartQuiz}
                                onExplainInChat={onExplainInChat}
                                onSubCategoryClick={onSubCategoryClick}
                                isGlobalBusy={isGlobalBusy}
                                isFullWidth={shouldBeFullWidth}
                                onEditCustomDimension={() => handleEditDimension(i)}
                                onDeleteCustomDimension={() => handleDeleteDimension(i)}
                                showInsight={expandedPanels.has(`insight:${dimKey}`)}
                                onToggleInsight={() => togglePanel(`insight:${dimKey}`)}
                                showSources={expandedPanels.has(`sources:${dimKey}`)}
                                onToggleSources={() => togglePanel(`sources:${dimKey}`)}
                            />
                        );
                    })}
                </div>
            </section>
            )}

            {/* Synthesis Horizon - Final Conclusion */}
            <section className="relative animate-in fade-in slide-in-from-bottom-16 duration-1000 delay-500">
                <div className="max-w-4xl mx-auto rounded-3xl overflow-hidden border border-white/10 bg-zinc-900/30 backdrop-blur-3xl shadow-2xl ring-1 ring-white/5 relative group">

                    {/* Ambient glow */}
                    <div className="absolute inset-0 bg-gradient-to-br from-primary/8 via-transparent to-blue-500/5 opacity-60 group-hover:opacity-100 transition-opacity duration-700 pointer-events-none" />

                    {/* ── Header Band ── */}
                    <div className="relative z-10 flex items-center justify-between gap-4 px-8 py-6 border-b border-white/5 bg-white/[0.02]">
                        <div className="flex items-center gap-4">
                            <div className="w-11 h-11 flex-shrink-0 flex items-center justify-center rounded-2xl bg-primary/20 border border-primary/30 text-primary shadow-[0_0_20px_rgba(139,92,246,0.2)]">
                                <Zap className="w-5 h-5" />
                            </div>
                            <div>
                                <p className="text-[10px] font-semibold text-primary/70 uppercase tracking-[0.2em] mb-0.5">Final Analysis</p>
                                <h2 className="text-lg font-bold text-white tracking-tight leading-none">Synthesis Horizon</h2>
                            </div>
                        </div>
                        <Button
                            onClick={() => onGenerateHybrid?.()}
                            className="rounded-xl bg-primary/10 border border-primary/30 hover:bg-primary/25 text-primary text-[10px] font-black uppercase tracking-widest px-5 h-9 gap-2 transition-all hover:shadow-[0_0_20px_rgba(139,92,246,0.2)]"
                            variant="ghost"
                        >
                            <Sparkles className="w-3.5 h-3.5" />
                            Synthetic Hybrid
                        </Button>
                    </div>

                    {/* ── Two Insight Panels ── */}
                    <div className="relative z-10 grid grid-cols-1 md:grid-cols-2 divide-y md:divide-y-0 md:divide-x divide-white/5">

                        {/* Expert Verdict */}
                        <div className="p-7 space-y-4 group/panel hover:bg-white/[0.02] transition-colors duration-300">
                            <div className="flex items-center justify-between">
                                <div className="flex items-center gap-2.5">
                                    <div className="w-7 h-7 rounded-lg bg-primary/15 border border-primary/25 flex items-center justify-center">
                                        <Scale className="w-3.5 h-3.5 text-primary" />
                                    </div>
                                    <span className="text-[10px] font-black text-zinc-500 uppercase tracking-[0.2em]">Expert Verdict</span>
                                </div>
                                <Button
                                    variant="ghost"
                                    size="icon"
                                    className="h-7 w-7 rounded-lg text-zinc-600 hover:text-white hover:bg-white/5 opacity-0 group-hover/panel:opacity-100 transition-all"
                                    onClick={() => {
                                        const text = `Expert Verdict on ${data.topic}: ${expertVerdict || rootSynthesis || 'Not generated'}`;
                                        navigator.clipboard.writeText(text);
                                    }}
                                >
                                    <Copy className="h-3 w-3" />
                                </Button>
                            </div>
                            <div className="pl-1 border-l-2 border-primary/30">
                                {expertVerdict ? (
                                    <p className="text-zinc-200 text-base font-medium leading-relaxed italic">
                                        &ldquo;{expertVerdict}&rdquo;
                                    </p>
                                ) : rootSynthesis ? (
                                    <p className="text-zinc-200 text-base font-medium leading-relaxed italic">
                                        {rootSynthesis}
                                    </p>
                                ) : (
                                    <p className="text-zinc-500 text-sm leading-relaxed">
                                        No expert verdict was generated for this comparison. Regenerate it to add the final analysis.
                                    </p>
                                )}
                            </div>
                        </div>

                        {/* Future Evolution */}
                        <div className="p-7 space-y-4 group/panel hover:bg-white/[0.02] transition-colors duration-300">
                            <div className="flex items-center justify-between">
                                <div className="flex items-center gap-2.5">
                                    <div className="w-7 h-7 rounded-lg bg-blue-500/15 border border-blue-500/25 flex items-center justify-center">
                                        <Activity className="w-3.5 h-3.5 text-blue-400" />
                                    </div>
                                    <span className="text-[10px] font-black text-zinc-500 uppercase tracking-[0.2em]">Future Evolution</span>
                                </div>
                                <Button
                                    variant="ghost"
                                    size="icon"
                                    className="h-7 w-7 rounded-lg text-zinc-600 hover:text-white hover:bg-white/5 opacity-0 group-hover/panel:opacity-100 transition-all"
                                    onClick={() => {
                                        const text = `Future Evolution of ${data.topic}: ${futureEvolution || 'Not generated'}`;
                                        navigator.clipboard.writeText(text);
                                    }}
                                >
                                    <Copy className="h-3 w-3" />
                                </Button>
                            </div>
                            <div className="pl-1 border-l-2 border-blue-500/30">
                                {futureEvolution ? (
                                    <p className="text-zinc-300 text-base font-medium leading-relaxed">
                                        {futureEvolution}
                                    </p>
                                ) : (
                                    <p className="text-zinc-500 text-sm leading-relaxed">
                                        No future outlook was generated for this comparison. Regenerate it to add one.
                                    </p>
                                )}
                            </div>
                        </div>
                    </div>

                    {/* Fusion Forecast — additional synthesis fields */}
                    {(compareData.synthesisHorizon?.nearTerm || compareData.synthesisHorizon?.midTerm || compareData.synthesisHorizon?.longTerm) && (
                        <div className="relative z-10 px-8 py-6 border-t border-white/5 space-y-5">
                            <div className="flex items-center gap-2.5">
                                <div className="w-7 h-7 rounded-lg bg-emerald-500/15 border border-emerald-500/25 flex items-center justify-center">
                                    <Activity className="w-3.5 h-3.5 text-emerald-400" />
                                </div>
                                <span className="text-[10px] font-black text-zinc-500 uppercase tracking-[0.2em]">Fusion Forecast</span>
                            </div>
                            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                                {compareData.synthesisHorizon.nearTerm && (
                                    <div className="rounded-xl bg-white/[0.02] border border-white/5 p-4 space-y-2">
                                        <span className="text-[10px] font-black text-emerald-400/80 uppercase tracking-[0.2em]">Near-Term (1-2yr)</span>
                                        <p className="text-sm text-zinc-300 leading-relaxed">{compareData.synthesisHorizon.nearTerm}</p>
                                    </div>
                                )}
                                {compareData.synthesisHorizon.midTerm && (
                                    <div className="rounded-xl bg-white/[0.02] border border-white/5 p-4 space-y-2">
                                        <span className="text-[10px] font-black text-blue-400/80 uppercase tracking-[0.2em]">Mid-Term (3-5yr)</span>
                                        <p className="text-sm text-zinc-300 leading-relaxed">{compareData.synthesisHorizon.midTerm}</p>
                                    </div>
                                )}
                                {compareData.synthesisHorizon.longTerm && (
                                    <div className="rounded-xl bg-white/[0.02] border border-white/5 p-4 space-y-2">
                                        <span className="text-[10px] font-black text-purple-400/80 uppercase tracking-[0.2em]">Long-Term (5-10yr)</span>
                                        <p className="text-sm text-zinc-300 leading-relaxed">{compareData.synthesisHorizon.longTerm}</p>
                                    </div>
                                )}
                            </div>
                            {(compareData.synthesisHorizon.convergenceProbability != null || compareData.synthesisHorizon.triggerEvent) && (
                                <div className="flex flex-wrap gap-4 pt-2">
                                    {compareData.synthesisHorizon.convergenceProbability != null && (
                                        <div className="flex items-center gap-3 rounded-xl bg-white/[0.02] border border-white/5 px-4 py-3">
                                            <span className="text-[10px] font-black text-zinc-500 uppercase tracking-[0.2em]">Convergence</span>
                                            <div className="relative w-24 h-2 rounded-full bg-zinc-800 overflow-hidden">
                                                <div
                                                    className="absolute inset-y-0 left-0 rounded-full bg-gradient-to-r from-primary to-blue-500"
                                                    style={{ width: `${Math.round(compareData.synthesisHorizon.convergenceProbability * 100)}%` }}
                                                />
                                            </div>
                                            <span className="text-xs font-bold text-zinc-300">{Math.round(compareData.synthesisHorizon.convergenceProbability * 100)}%</span>
                                        </div>
                                    )}
                                    {compareData.synthesisHorizon.triggerEvent && (
                                        <div className="flex items-center gap-3 rounded-xl bg-amber-500/5 border border-amber-500/20 px-4 py-3">
                                            <Zap className="w-3.5 h-3.5 text-amber-400 flex-shrink-0" />
                                            <span className="text-xs text-zinc-300">{compareData.synthesisHorizon.triggerEvent}</span>
                                        </div>
                                    )}
                                </div>
                            )}
                        </div>
                    )}
                </div>
            </section>
            {/* Historical Timeline */}
            {compareData.timeline && compareData.timeline.length > 0 && (
                <section className="relative space-y-8 animate-in fade-in slide-in-from-bottom-16 duration-1000 delay-600">
                    <div className="flex flex-col items-center text-center space-y-2">
                        <div className="w-12 h-12 flex items-center justify-center rounded-2xl bg-amber-500 text-white shadow-[0_0_30px_rgba(245,158,11,0.3)] ring-1 ring-white/20 mb-1">
                            <Calendar className="h-6 w-6" />
                        </div>
                        <h2 className="text-2xl md:text-3xl font-bold text-white tracking-tight">Historical Timeline</h2>
                        <p className="text-zinc-500 text-sm font-medium tracking-tight px-4">
                            Key milestones in the evolution of both topics.
                        </p>
                    </div>

                    <div className="max-w-4xl mx-auto px-4 space-y-3">
                        {compareData.timeline.map((entry, i) => (
                            <div key={i} className="flex items-start gap-4 rounded-2xl bg-white/[0.02] border border-white/5 p-5 hover:bg-white/[0.04] transition-colors">
                                <div className="flex-shrink-0 w-16 text-center">
                                    <span className="text-xs font-bold text-primary/80 tracking-wide">{entry.year}</span>
                                </div>
                                <div className="flex-1 grid grid-cols-1 md:grid-cols-2 gap-3">
                                    <div className="space-y-1">
                                        <span className="text-[10px] font-black text-red-400/80 uppercase tracking-[0.2em]">{displayTopicA}</span>
                                        <p className="text-sm text-zinc-300 leading-relaxed">{entry.topicAMilestone}</p>
                                    </div>
                                    <div className="space-y-1">
                                        <span className="text-[10px] font-black text-blue-400/80 uppercase tracking-[0.2em]">{displayTopicB}</span>
                                        <p className="text-sm text-zinc-300 leading-relaxed">{entry.topicBMilestone}</p>
                                    </div>
                                </div>
                                {entry.convergencePoint && (
                                    <div className="flex-shrink-0 ml-2 mt-1">
                                        <span className="inline-block text-[10px] font-black text-emerald-400/80 bg-emerald-500/10 border border-emerald-500/20 rounded px-2 py-1 uppercase tracking-wider">{entry.convergencePoint}</span>
                                    </div>
                                )}
                            </div>
                        ))}
                    </div>
                </section>
            )}

            {/* What-If Scenarios */}
            {compareData.whatIfScenarios && compareData.whatIfScenarios.length > 0 && (
                <section className="relative space-y-8 animate-in fade-in slide-in-from-bottom-16 duration-1000 delay-700">
                    <div className="flex flex-col items-center text-center space-y-2">
                        <div className="w-12 h-12 flex items-center justify-center rounded-2xl bg-purple-500 text-white shadow-[0_0_30px_rgba(168,85,247,0.3)] ring-1 ring-white/20 mb-1">
                            <Zap className="h-6 w-6" />
                        </div>
                        <h2 className="text-2xl md:text-3xl font-bold text-white tracking-tight">What-If Scenarios</h2>
                        <p className="text-zinc-500 text-sm font-medium tracking-tight px-4">
                            Exploring alternative futures and their potential impact on key dimensions.
                        </p>
                    </div>

                    <div className="max-w-4xl mx-auto px-4 grid grid-cols-1 md:grid-cols-2 gap-4">
                        {compareData.whatIfScenarios.map((scenario, i) => (
                            <div key={i} className="rounded-2xl bg-white/[0.02] border border-white/5 p-5 space-y-3 hover:bg-white/[0.04] hover:border-purple-500/20 transition-all duration-500">
                                <div className="flex items-start justify-between gap-3">
                                    <p className="text-sm font-bold text-zinc-200 leading-snug">{scenario.question}</p>
                                    <span className="flex-shrink-0 text-[10px] font-black text-purple-400 bg-purple-500/10 border border-purple-500/20 rounded-full px-2 py-0.5 uppercase tracking-wider">
                                        {Math.round(scenario.probability * 100)}%
                                    </span>
                                </div>
                                <p className="text-sm text-zinc-400 leading-relaxed">{scenario.outcome}</p>
                                <div className="flex items-center gap-2 pt-2 border-t border-white/5">
                                    <span className="text-[10px] font-black text-zinc-600 uppercase tracking-[0.15em]">Impact:</span>
                                    <span className="text-[10px] font-bold text-purple-400/80">{scenario.impactDimension}</span>
                                </div>
                            </div>
                        ))}
                    </div>
                </section>
            )}

            {/* Authoritative Resources */}
            {
                compareData.relevantLinks && compareData.relevantLinks.length > 0 && (
                    <section className="space-y-8 animate-in fade-in slide-in-from-bottom-20 duration-1000 delay-700">
                        <div className="flex items-center gap-4 px-2">
                            <div className="p-3 rounded-2xl bg-amber-500/10 border border-amber-500/20 shadow-xl shadow-amber-500/10">
                                <ExternalLink className="h-6 w-6 text-amber-500" />
                            </div>
                            <h2 className="text-xl md:text-2xl font-bold text-white tracking-tight">Intelligence Resources</h2>
                        </div>

                        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                            {compareData.relevantLinks.map((link, i) => (
                                <a
                                    key={i}
                                    href={link.url}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="group relative overflow-hidden rounded-2xl bg-zinc-900/40 border border-white/10 hover:border-amber-500/40 hover:bg-white/[0.04] transition-all duration-700 p-6 flex flex-col h-full shadow-2xl ring-1 ring-white/5"
                                >
                                    <h4 className="text-base font-bold text-zinc-100 mb-2 group-hover:text-amber-400 transition-colors tracking-tight leading-tight">{link.title}</h4>
                                    <p className="text-sm text-zinc-500 group-hover:text-zinc-300 transition-colors line-clamp-2 leading-relaxed">{link.description}</p>
                                    <div className="mt-auto pt-6 flex items-center justify-between">
                                        <span className="text-[10px] font-black text-zinc-600 uppercase tracking-[0.2em] group-hover:text-amber-500 transition-colors">Access Intelligence</span>
                                        <ArrowRight className="w-4 h-4 text-zinc-700 group-hover:text-amber-500 group-hover:translate-x-1 transition-all" />
                                    </div>
                                </a>
                            ))}
                        </div>
                    </section>
                )
            }

            <ComparisonHistoryDialog
                isOpen={historyOpen}
                onClose={() => setHistoryOpen(false)}
                onLoadComparison={handleLoadComparison}
            />
        </div>
    );
};

/* --- Sub-Components --- */


const DimensionBentoCard = ({
    dimension,
    topicA,
    topicB,
    swapped = false,
    mapId = 'unknown',
    onDrillDown,
    onGenerateImage,
    onStartQuiz,
    onExplainInChat,
    onSubCategoryClick,
    isGlobalBusy = false,
    isFullWidth = false,
    onEditCustomDimension,
    onDeleteCustomDimension,
    showInsight: propShowInsight,
    onToggleInsight,
    showSources: propShowSources,
    onToggleSources,
}: {
    dimension: ComparisonDimension,
    topicA: string,
    topicB: string,
    swapped?: boolean,
    mapId?: string,
    onDrillDown?: (dimensionName: string) => void,
    onExplainNode?: (node: any) => void,
    onGenerateImage?: (node: any) => void,
    onStartQuiz?: (topic: string) => void,
    onExplainInChat?: (message: string) => void,
    onSubCategoryClick?: (node: any) => void,
    isGlobalBusy?: boolean,
    isFullWidth?: boolean,
    onEditCustomDimension?: () => void,
    onDeleteCustomDimension?: () => void,
    showInsight?: boolean,
    onToggleInsight?: () => void,
    showSources?: boolean,
    onToggleSources?: () => void,
}) => {
    const Icon = (LucideIcons as any)[toPascalCase(dimension.icon || 'layers')] || Activity;
    const [isCopied, setIsCopied] = React.useState(false);
    const [internalShowInsight, setInternalShowInsight] = React.useState(false);
    const [internalShowSources, setInternalShowSources] = React.useState(false);
    const showInsight = propShowInsight ?? internalShowInsight;
    const showSources = propShowSources ?? internalShowSources;
    const { toast } = useToast();

    const voteKey = `compare-vote-${mapId}-${dimension.name}`;
    const [vote, setVote] = React.useState<'up' | 'down' | null>(() => {
        if (typeof window === 'undefined') return null;
        try { return (localStorage.getItem(voteKey) as 'up' | 'down' | null) || null; } catch { return null; }
    });

    const handleVote = (direction: 'up' | 'down', e: React.MouseEvent) => {
        e.stopPropagation();
        const newVote = vote === direction ? null : direction;
        setVote(newVote);
        try {
            if (newVote) localStorage.setItem(voteKey, newVote);
            else localStorage.removeItem(voteKey);
        } catch {}
    };

    const toggleInsight = (e: React.MouseEvent) => {
        e.stopPropagation();
        if (onToggleInsight) onToggleInsight();
        else setInternalShowInsight(prev => !prev);
    };

    const toggleSources = (e: React.MouseEvent) => {
        e.stopPropagation();
        if (onToggleSources) onToggleSources();
        else setInternalShowSources(prev => !prev);
    };

    const handleCopy = (e: React.MouseEvent) => {
        e.stopPropagation();
        const text = `${dimension.name}\n${topicA}: ${dimension.topicAInsight}\n${topicB}: ${dimension.topicBInsight}\nSynthesis: ${dimension.neutralSynthesis}`;
        navigator.clipboard.writeText(text);
        setIsCopied(true);
        toast({ title: "Copied", description: "Dimension insights copied to clipboard." });
        setTimeout(() => setIsCopied(false), 2000);
    };

    return (
        <Card className={cn(
            "group relative overflow-hidden rounded-2xl bg-zinc-900/20 backdrop-blur-3xl border-none shadow-3xl ring-1 ring-white/5 hover:ring-primary/40 transition-all duration-700 flex flex-col h-full animate-in fade-in slide-in-from-bottom-8",
            isFullWidth && "lg:col-span-2"
        )}>
            <div className="absolute inset-0 bg-gradient-to-br from-primary/5 to-transparent opacity-0 group-hover:opacity-100 transition-opacity duration-700" />

            {/* ── Heading Card ── clean top band with icon + title */}
            <div className="relative z-10 flex items-center gap-4 px-6 py-5 border-b border-white/5 bg-white/[0.02]">
                <div className="flex-shrink-0 w-12 h-12 flex items-center justify-center rounded-2xl bg-primary text-white shadow-[0_0_30px_rgba(139,92,246,0.3)] ring-1 ring-white/20 group-hover:scale-105 transition-all duration-500">
                    <Icon className="w-6 h-6" />
                </div>
                <div className="flex-1 min-w-0">
                    <CardTitle className="text-xl font-bold text-white tracking-tight leading-tight truncate">
                        {dimension.name}
                    </CardTitle>
                </div>
            </div>

            {/* ── Insights Toggle Strip ── its own row */}
            <div className="relative z-10 flex items-center gap-2 px-6 py-3 border-b border-white/5 bg-black/10">
                <button
                    onClick={toggleInsight}
                    className={cn(
                        "h-7 px-3 rounded-full border transition-all duration-300 flex items-center gap-2 group/insight",
                        showInsight
                            ? "bg-primary/20 border-primary/50 text-primary shadow-[0_0_15px_rgba(139,92,246,0.2)] scale-105"
                            : "bg-white/5 border-white/10 text-zinc-500 hover:border-primary/30 hover:text-zinc-300"
                    )}
                >
                    <Sparkles className={cn("w-3 h-3 transition-transform duration-500", showInsight ? "rotate-180 fill-primary" : "group-hover/insight:rotate-12")} />
                    <span className="text-[10px] font-black uppercase tracking-[0.2em]">Insights</span>
                    <div className={cn(
                        "w-1 h-1 rounded-full transition-all duration-500",
                        showInsight ? "bg-primary animate-pulse w-2.5" : "bg-zinc-700"
                    )} />
                </button>
                {dimension.sources && dimension.sources.length > 0 && (
                    <button
                        onClick={toggleSources}
                        className={cn(
                            "h-7 px-3 rounded-full border transition-all duration-300 flex items-center gap-2",
                            showSources
                                ? "bg-amber-500/20 border-amber-500/50 text-amber-400 shadow-[0_0_15px_rgba(245,158,11,0.2)] scale-105"
                                : "bg-white/5 border-white/10 text-zinc-500 hover:border-amber-500/30 hover:text-zinc-300"
                        )}
                    >
                        <ExternalLink className="w-3 h-3" />
                        <span className="text-[10px] font-black uppercase tracking-[0.2em]">Sources</span>
                        <div className={cn(
                            "w-1 h-1 rounded-full transition-all duration-500",
                            showSources ? "bg-amber-400 animate-pulse w-2.5" : "bg-zinc-700"
                        )} />
                    </button>
                )}
            </div>

            <CardContent className="relative z-10 p-5 pt-3 space-y-4 flex-grow flex flex-col">
                {/* Insights Section - neutralSynthesis reveal */}
                <AnimatePresence>
                    {showInsight && (
                        <motion.div
                            initial={{ opacity: 0, height: 0, marginBottom: 0 }}
                            animate={{ opacity: 1, height: 'auto', marginBottom: 16 }}
                            exit={{ opacity: 0, height: 0, marginBottom: 0 }}
                            className="overflow-hidden px-1"
                        >
                            <div className="relative overflow-hidden rounded-2xl bg-[#0c0c0e]/40 border border-white/5 p-5 backdrop-blur-2xl shadow-lg group/insight-card hover:border-primary/30 transition-all duration-500">
                                <div className="relative z-10">
                                    <p className="text-base md:text-lg text-zinc-200 leading-relaxed italic text-balance">
                                        &ldquo;{dimension.neutralSynthesis}&rdquo;
                                    </p>
                                </div>
                                <div className="absolute inset-0 opacity-[0.03] pointer-events-none bg-[radial-gradient(circle_at_50%_0%,#8b5cf6_0,transparent_50%)]" />
                            </div>
                        </motion.div>
                    )}
                </AnimatePresence>

                {/* Sources Section — expandable */}
                {dimension.sources && dimension.sources.length > 0 && (
                    <AnimatePresence>
                        {showSources && (
                            <motion.div
                                initial={{ opacity: 0, height: 0, marginBottom: 0 }}
                                animate={{ opacity: 1, height: 'auto', marginBottom: 12 }}
                                exit={{ opacity: 0, height: 0, marginBottom: 0 }}
                                className="overflow-hidden px-1"
                            >
                                <div className="rounded-xl bg-amber-500/5 border border-amber-500/20 p-4 space-y-3">
                                    <span className="text-[10px] font-black text-amber-400/80 uppercase tracking-[0.2em]">Source-Backed Claims</span>
                                    {dimension.sources.map((source, si) => (
                                        <div key={si} className="flex items-start gap-3 text-sm">
                                            <span className={cn(
                                                "flex-shrink-0 mt-0.5 w-2 h-2 rounded-full",
                                                source.confidence === 'high' ? "bg-emerald-400" :
                                                source.confidence === 'medium' ? "bg-amber-400" :
                                                "bg-red-400"
                                            )} />
                                            <div className="flex-1 min-w-0">
                                                <p className="text-zinc-300 leading-relaxed">{source.claim}</p>
                                                <a href={source.url} target="_blank" rel="noopener noreferrer" className="text-[10px] text-zinc-500 hover:text-amber-400 transition-colors truncate block">{source.url}</a>
                                            </div>
                                        </div>
                                    ))}
                                </div>
                            </motion.div>
                        )}
                    </AnimatePresence>
                )}

                {/* Argument Map Section — expandable */}
                {dimension.arguments && (
                    <div className="px-1 space-y-3">
                        <div className="flex items-center gap-2">
                            <Shield className="w-3.5 h-3.5 text-primary" />
                            <span className="text-[10px] font-black text-zinc-500 uppercase tracking-[0.2em]">Argument Map</span>
                        </div>
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                            {/* Pro Arguments */}
                            <div className="rounded-xl bg-emerald-500/5 border border-emerald-500/20 p-3 space-y-2">
                                <div className="flex items-center gap-1.5">
                                    <ShieldCheck className="w-3 h-3 text-emerald-400" />
                                    <span className="text-[10px] font-black text-emerald-400/80 uppercase tracking-[0.15em]">Pro</span>
                                </div>
                                {dimension.arguments.pro.map((arg) => (
                                    <div key={arg.id} className="text-xs space-y-1">
                                        <p className="text-zinc-300 leading-relaxed">{arg.claim}</p>
                                        <div className="flex items-center gap-2">
                                            <span className={cn(
                                                "text-[10px] font-bold uppercase px-1.5 py-0.5 rounded",
                                                arg.strength === 'strong' ? "bg-emerald-500/20 text-emerald-400" :
                                                arg.strength === 'moderate' ? "bg-amber-500/20 text-amber-400" :
                                                "bg-zinc-500/20 text-zinc-400"
                                            )}>{arg.strength}</span>
                                        </div>
                                    </div>
                                ))}
                            </div>
                            {/* Con Arguments */}
                            <div className="rounded-xl bg-red-500/5 border border-red-500/20 p-3 space-y-2">
                                <div className="flex items-center gap-1.5">
                                    <ShieldAlert className="w-3 h-3 text-red-400" />
                                    <span className="text-[10px] font-black text-red-400/80 uppercase tracking-[0.15em]">Con</span>
                                </div>
                                {dimension.arguments.con.map((arg) => (
                                    <div key={arg.id} className="text-xs space-y-1">
                                        <p className="text-zinc-300 leading-relaxed">{arg.claim}</p>
                                        <div className="flex items-center gap-2">
                                            <span className={cn(
                                                "text-[10px] font-bold uppercase px-1.5 py-0.5 rounded",
                                                arg.strength === 'strong' ? "bg-emerald-500/20 text-emerald-400" :
                                                arg.strength === 'moderate' ? "bg-amber-500/20 text-amber-400" :
                                                "bg-zinc-500/20 text-zinc-400"
                                            )}>{arg.strength}</span>
                                        </div>
                                    </div>
                                ))}
                            </div>
                        </div>
                        {/* Counter Arguments */}
                        {dimension.arguments.counters && dimension.arguments.counters.length > 0 && (
                            <div className="rounded-xl bg-purple-500/5 border border-purple-500/20 p-3 space-y-2">
                                <div className="flex items-center gap-1.5">
                                    <Shield className="w-3 h-3 text-purple-400" />
                                    <span className="text-[10px] font-black text-purple-400/80 uppercase tracking-[0.15em]">Counter-Arguments</span>
                                </div>
                                {dimension.arguments.counters.map((arg) => (
                                    <div key={arg.id} className="text-xs space-y-1">
                                        <p className="text-zinc-300 leading-relaxed">{arg.claim}</p>
                                        {arg.rebuttal && (
                                            <p className="text-zinc-500 text-[11px] italic">Rebuttal: {arg.rebuttal}</p>
                                        )}
                                        <div className="flex items-center gap-2">
                                            <span className={cn(
                                                "text-[10px] font-bold uppercase px-1.5 py-0.5 rounded",
                                                arg.strength === 'strong' ? "bg-emerald-500/20 text-emerald-400" :
                                                arg.strength === 'moderate' ? "bg-amber-500/20 text-amber-400" :
                                                "bg-zinc-500/20 text-zinc-400"
                                            )}>{arg.strength}</span>
                                        </div>
                                    </div>
                                ))}
                            </div>
                        )}
                    </div>
                )}

                {/* ── Two leaf-node cards, each with their own action strip ── */}
                <div className={cn("grid grid-cols-1 md:grid-cols-2 gap-4 flex-grow")}>

                    {/* ── Topic A Leaf Card ── */}
                    <div className={cn(
                        "relative flex flex-col rounded-xl bg-white/[0.02] border border-white/5 transition-all duration-500 overflow-hidden",
                        swapped ? "hover:border-blue-500/20 hover:bg-blue-500/[0.02]" : "hover:border-red-500/20 hover:bg-red-500/[0.02]",
                        isFullWidth ? "p-0" : "p-0"
                    )}>
                        {/* Top accent bar */}
                        <div className={cn(
                            "h-px w-full bg-gradient-to-r via-400/30 to-transparent",
                            swapped ? "from-blue-500/60" : "from-red-500/60"
                        )} />

                        {/* Insight text */}
                        <div className={cn("flex-grow space-y-2", isFullWidth ? "p-5 pb-3" : "p-3 pb-2")}>
                            <div className="flex items-center gap-2">
                                <div className={cn(
                                    "w-1.5 h-1.5 rounded-full",
                                    swapped ? "bg-blue-500" : "bg-red-500"
                                )} />
                                <span className={cn(
                                    "text-[10px] font-black uppercase tracking-[0.2em]",
                                    swapped ? "text-blue-500/80" : "text-red-500/80"
                                )}>{topicA}</span>
                            </div>
                            <p className={cn(
                                "font-normal text-zinc-300 leading-relaxed tracking-tight",
                                isFullWidth ? "text-base" : "text-sm"
                            )}>
                                {dimension.topicAInsight}
                            </p>
                        </div>

                        {/* Topic A action strip */}
                        <div className="flex items-center gap-0.5 px-2 py-2 border-t border-white/5 bg-black/10">
                            <TooltipProvider>
                                <Tooltip>
                                    <TooltipTrigger asChild>
                                        <Button
                                            variant="ghost" size="icon"
                                            className={cn(
                                                "h-7 w-7 rounded-lg text-zinc-600 transition-all",
                                                swapped ? "hover:text-blue-400 hover:bg-blue-400/10" : "hover:text-red-400 hover:bg-red-400/10"
                                            )}
                                            onClick={(e) => { e.stopPropagation(); onExplainInChat?.(`Explain ${topicA}'s perspective on "${dimension.name}": ${dimension.topicAInsight}`); }}
                                            disabled={isGlobalBusy}
                                        >
                                            <MessageCircle className="h-3.5 w-3.5" />
                                        </Button>
                                    </TooltipTrigger>
                                    <TooltipContent><p>Ask AI Assistant</p></TooltipContent>
                                </Tooltip>
                                {/* Node image generation UI disabled in Phase 1 */}
                                {false && (
                                <Tooltip>
                                    <TooltipTrigger asChild>
                                        <Button
                                            variant="ghost" size="icon"
                                            className="h-7 w-7 rounded-lg text-zinc-600 hover:text-pink-400 hover:bg-pink-400/10 transition-all"
                                            onClick={(e) => { e.stopPropagation(); onGenerateImage?.({ name: `${topicA} — ${dimension.name}`, description: dimension.topicAInsight } as any); }}
                                            disabled={isGlobalBusy}
                                        >
                                            <ImageIcon className="h-3.5 w-3.5" />
                                        </Button>
                                    </TooltipTrigger>
                                    <TooltipContent><p>Generate Image</p></TooltipContent>
                                </Tooltip>
                                )}
                                <Tooltip>
                                    <TooltipTrigger asChild>
                                        <Button
                                            variant="ghost" size="icon"
                                            className="h-7 w-7 rounded-lg text-zinc-600 hover:text-emerald-400 hover:bg-emerald-400/10 transition-all"
                                            onClick={(e) => { e.stopPropagation(); onStartQuiz?.(`${topicA} — ${dimension.name}`); }}
                                            disabled={isGlobalBusy}
                                        >
                                            <BrainCircuit className="h-3.5 w-3.5" />
                                        </Button>
                                    </TooltipTrigger>
                                    <TooltipContent><p>Start Topic Quiz</p></TooltipContent>
                                </Tooltip>
                            </TooltipProvider>
                        </div>
                    </div>

                    {/* ── Topic B Leaf Card ── */}
                    <div className={cn(
                        "relative flex flex-col rounded-xl bg-white/[0.02] border border-white/5 transition-all duration-500 overflow-hidden",
                        swapped ? "hover:border-red-500/20 hover:bg-red-500/[0.02]" : "hover:border-blue-500/20 hover:bg-blue-500/[0.02]",
                        isFullWidth ? "p-0" : "p-0"
                    )}>
                        {/* Top accent bar */}
                        <div className={cn(
                            "h-px w-full bg-gradient-to-r via-400/30 to-transparent",
                            swapped ? "from-red-500/60" : "from-blue-500/60"
                        )} />

                        {/* Insight text */}
                        <div className={cn("flex-grow space-y-2", isFullWidth ? "p-5 pb-3" : "p-3 pb-2")}>
                            <div className="flex items-center gap-2">
                                <div className={cn(
                                    "w-1.5 h-1.5 rounded-full",
                                    swapped ? "bg-red-500" : "bg-blue-500"
                                )} />
                                <span className={cn(
                                    "text-[10px] font-black uppercase tracking-[0.2em]",
                                    swapped ? "text-red-500/80" : "text-blue-500/80"
                                )}>{topicB}</span>
                            </div>
                            <p className={cn(
                                "font-normal text-zinc-300 leading-relaxed tracking-tight",
                                isFullWidth ? "text-base" : "text-sm"
                            )}>
                                {dimension.topicBInsight}
                            </p>
                        </div>

                        {/* Topic B action strip */}
                        <div className="flex items-center gap-0.5 px-2 py-2 border-t border-white/5 bg-black/10">
                            <TooltipProvider>
                                <Tooltip>
                                    <TooltipTrigger asChild>
                                        <Button
                                            variant="ghost" size="icon"
                                            className={cn(
                                                "h-7 w-7 rounded-lg text-zinc-600 transition-all",
                                                swapped ? "hover:text-red-400 hover:bg-red-400/10" : "hover:text-blue-400 hover:bg-blue-400/10"
                                            )}
                                            onClick={(e) => { e.stopPropagation(); onExplainInChat?.(`Explain ${topicB}'s perspective on "${dimension.name}": ${dimension.topicBInsight}`); }}
                                            disabled={isGlobalBusy}
                                        >
                                            <MessageCircle className="h-3.5 w-3.5" />
                                        </Button>
                                    </TooltipTrigger>
                                    <TooltipContent><p>Ask AI Assistant</p></TooltipContent>
                                </Tooltip>
                                {/* Node image generation UI disabled in Phase 1 */}
                                {false && (
                                <Tooltip>
                                    <TooltipTrigger asChild>
                                        <Button
                                            variant="ghost" size="icon"
                                            className="h-7 w-7 rounded-lg text-zinc-600 hover:text-pink-400 hover:bg-pink-400/10 transition-all"
                                            onClick={(e) => { e.stopPropagation(); onGenerateImage?.({ name: `${topicB} — ${dimension.name}`, description: dimension.topicBInsight } as any); }}
                                            disabled={isGlobalBusy}
                                        >
                                            <ImageIcon className="h-3.5 w-3.5" />
                                        </Button>
                                    </TooltipTrigger>
                                    <TooltipContent><p>Generate Image</p></TooltipContent>
                                </Tooltip>
                                )}
                                <Tooltip>
                                    <TooltipTrigger asChild>
                                        <Button
                                            variant="ghost" size="icon"
                                            className="h-7 w-7 rounded-lg text-zinc-600 hover:text-emerald-400 hover:bg-emerald-400/10 transition-all"
                                            onClick={(e) => { e.stopPropagation(); onStartQuiz?.(`${topicB} — ${dimension.name}`); }}
                                            disabled={isGlobalBusy}
                                        >
                                            <BrainCircuit className="h-3.5 w-3.5" />
                                        </Button>
                                    </TooltipTrigger>
                                    <TooltipContent><p>Start Topic Quiz</p></TooltipContent>
                                </Tooltip>
                            </TooltipProvider>
                        </div>
                    </div>
                </div>

                {/* ── Shared cross-topic footer ── */}
                <div className="mt-auto flex items-center justify-between gap-2 pt-3 border-t border-white/5">
                    <div className="flex items-center gap-1">
                        <TooltipProvider>
                            <Tooltip>
                                <TooltipTrigger asChild>
                                    <Button
                                        variant="ghost" size="icon"
                                        className="h-8 w-8 rounded-xl text-zinc-500 hover:text-blue-400 hover:bg-blue-400/10 transition-all"
                                        onClick={(e) => { e.stopPropagation(); onDrillDown?.(dimension.name); }}
                                        disabled={isGlobalBusy}
                                    >
                                        <Network className="h-4 w-4" />
                                    </Button>
                                </TooltipTrigger>
                                <TooltipContent><p>Generate Sub-Map</p></TooltipContent>
                            </Tooltip>
                            <Tooltip>
                                <TooltipTrigger asChild>
                                    <Button
                                        variant="ghost" size="icon"
                                        className="h-8 w-8 rounded-xl text-zinc-500 hover:text-amber-400 hover:bg-amber-400/10 transition-all"
                                        onClick={handleCopy}
                                    >
                                        {isCopied ? <LucideIcons.Check className="h-4 w-4 text-emerald-400" /> : <Copy className="h-4 w-4" />}
                                    </Button>
                                </TooltipTrigger>
                                <TooltipContent><p>{isCopied ? 'Copied!' : 'Copy All Insights'}</p></TooltipContent>
                            </Tooltip>
                            {dimension.isCustom && onEditCustomDimension && onDeleteCustomDimension && (
                                <>
                                    <div className="w-px h-5 bg-emerald-500/30 mx-1" />
                                    <Tooltip>
                                        <TooltipTrigger asChild>
                                            <Button
                                                variant="ghost" size="icon"
                                                className="h-8 w-8 rounded-xl text-zinc-500 hover:text-emerald-400 hover:bg-emerald-400/10 transition-all"
                                                onClick={(e) => { e.stopPropagation(); onEditCustomDimension(); }}
                                                disabled={isGlobalBusy}
                                            >
                                                <Pencil className="h-4 w-4" />
                                            </Button>
                                        </TooltipTrigger>
                                        <TooltipContent><p>Edit Custom Dimension</p></TooltipContent>
                                    </Tooltip>
                                    <Tooltip>
                                        <TooltipTrigger asChild>
                                            <Button
                                                variant="ghost" size="icon"
                                                className="h-8 w-8 rounded-xl text-zinc-500 hover:text-red-400 hover:bg-red-400/10 transition-all"
                                                onClick={(e) => { e.stopPropagation(); onDeleteCustomDimension(); }}
                                                disabled={isGlobalBusy}
                                            >
                                                <Trash2 className="h-4 w-4" />
                                            </Button>
                                        </TooltipTrigger>
                                        <TooltipContent><p>Delete Custom Dimension</p></TooltipContent>
                                    </Tooltip>
                                </>
                            )}
                        </TooltipProvider>
                        <div className="w-px h-5 bg-white/10 mx-1" />
                        <TooltipProvider>
                            <Tooltip>
                                <TooltipTrigger asChild>
                                    <Button
                                        variant="ghost" size="icon"
                                        className={cn("h-8 w-8 rounded-xl transition-all", vote === 'up' ? "text-emerald-400 bg-emerald-400/10" : "text-zinc-500 hover:text-emerald-400 hover:bg-emerald-400/10")}
                                        onClick={(e) => handleVote('up', e)}
                                    >
                                        <ThumbsUp className="h-4 w-4" />
                                    </Button>
                                </TooltipTrigger>
                                <TooltipContent><p>Upvote Dimension</p></TooltipContent>
                            </Tooltip>
                            <Tooltip>
                                <TooltipTrigger asChild>
                                    <Button
                                        variant="ghost" size="icon"
                                        className={cn("h-8 w-8 rounded-xl transition-all", vote === 'down' ? "text-red-400 bg-red-400/10" : "text-zinc-500 hover:text-red-400 hover:bg-red-400/10")}
                                        onClick={(e) => handleVote('down', e)}
                                    >
                                        <ThumbsDown className="h-4 w-4" />
                                    </Button>
                                </TooltipTrigger>
                                <TooltipContent><p>Downvote Dimension</p></TooltipContent>
                            </Tooltip>
                        </TooltipProvider>
                    </div>

                    <Button
                        onClick={(e) => {
                            e.stopPropagation();
                            onSubCategoryClick?.({ title: dimension.name, description: dimension.neutralSynthesis } as any);
                        }}
                        variant="ghost"
                        className="h-8 py-0 px-4 text-xs font-bold text-zinc-500 hover:text-white hover:bg-white/5 rounded-full group-hover:bg-primary/20 group-hover:text-primary transition-all flex items-center gap-2"
                    >
                        Deep Dive Analysis <ArrowRight className="w-3.5 h-3.5 group-hover:translate-x-1 transition-transform" />
                    </Button>
                </div>
            </CardContent>
            </Card>
        );
    };
