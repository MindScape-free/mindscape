"use client";

import { CanvasActionIcon, CanvasActionLabel } from '@/components/mind-map/canvas-action-icons';

import React, { useState, memo } from 'react';
import { resolveMapIcon } from './map-icons';
import { 
    ChevronDown, 
    Layers, 
    FolderOpen,
    Info,
    Ellipsis
} from 'lucide-react';
import { cn } from '@/lib/utils';
import {
    Accordion,
    AccordionContent,
    AccordionItem,
} from "@/components/ui/accordion";
import { Button } from "@/components/ui/button";
import { AskInChatMenu } from './ask-in-chat-menu';
import {
    Tooltip,
    TooltipContent,
    TooltipTrigger,
} from "@/components/ui/tooltip";
import { LeafNodeCard } from './leaf-node-card';
import actionStyles from './node-action-appearance.module.css';
import { NodeRegenerationCards, type NodeRegeneration } from './node-regeneration';
import { NodeEditMenu, type OpenNodeEdit } from './node-edit-controls';
import type { NestedExpansionItem } from '@/types/mind-map';
import { InsightCard } from './insight-card';
import { nodeInsight } from '@/lib/node-insight';
import { buildPracticeScope, type PracticeScope } from '@/lib/practice-scope';
import { getAccordionCategoryId, getAccordionSubTopicId } from '@/lib/mind-map-expansion';

interface MindMapAccordionProps {
    isStreamingPreview?: boolean;
    onEditNode?: OpenNodeEdit;
    nodeRegeneration?: NodeRegeneration;
    mindMap: any;
    mainTopic?: string;
    onGenerateNewMap: (topic: string, parentId: string, contextPath: string, mode?: 'foreground' | 'background') => void | Promise<void>;
    onExplainInChat: (text: string) => void;
    onStartQuiz: (topic: string) => void;
    onOpenNestedMap?: (data: any, id: string) => void;
    generatingNode: string | null;
    nestedExpansions: NestedExpansionItem[];
    isGlobalBusy?: boolean;
    onPracticeClick: (scope: PracticeScope) => void;
    onExplainWithExample?: (node: any) => void;
    deepeningTags?: any;
    status?: any;
    onGenerateImage: (node: any) => void;
    onSubCategoryClick: (node: any, mode?: import('@/types/mind-map').ExplanationMode, trigger?: HTMLElement | null) => void;
    onExploreContent?: () => void;
    openSubTopics: string[];
    setOpenSubTopics: (topics: string[] | ((prev: string[]) => string[])) => void;
    openCategories: string[];
    setOpenCategories: (categories: string[] | ((prev: string[]) => string[])) => void;
}

const cleanCitations = (text: string) => {
    return text.replace(/\[\d+\]/g, '').trim();
};

const matchesExpansion = (item: NestedExpansionItem, node: { id?: string; name: string }) =>
    item.fullData?.sourceNodeId ? item.fullData.sourceNodeId === node.id : item.topic === node.name;

const actionMenuClass = (isOpen: boolean) => cn(
    actionStyles.group,
    'flex shrink-0 items-center gap-1.5 sm:flex-wrap sm:gap-3',
    isOpen
        ? 'max-sm:mt-2 max-sm:gap-0.5 max-sm:rounded-xl max-sm:border max-sm:border-white/[0.07] max-sm:bg-white/[0.025] max-sm:p-1 max-sm:[&_button]:h-11 max-sm:[&_button]:min-w-0 max-sm:[&_button]:flex-1 max-sm:[&_button]:rounded-lg max-sm:[&_button>svg]:size-3.5 max-sm:[&_button[aria-pressed=true]]:shadow-none'
        : 'max-sm:h-0 max-sm:[&_button]:hidden'
);

const MobileActionsButton = ({ title, menuId, open, onToggle }: {
    title: string;
    menuId: string;
    open: boolean;
    onToggle: () => void;
}) => (
    <button
        type="button"
        className="absolute right-[3.625rem] top-2.5 flex size-11 items-center justify-center group/actions rounded-xl text-zinc-400 hover:text-violet-200 aria-expanded:text-violet-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:hidden"
        aria-label={`Actions for ${title}`}
        aria-expanded={open}
        aria-controls={menuId}
        onClick={event => { event.stopPropagation(); onToggle(); }}
    >
        <span className="grid size-7 place-items-center rounded-lg group-hover/actions:bg-white/5 group-aria-expanded/actions:bg-violet-500/15" aria-hidden="true"><Ellipsis className="size-4" /></span>
    </button>
);

const MindMapAccordionComponent = ({
    mindMap,
    onGenerateNewMap,
    onExplainInChat,
    onStartQuiz,
    onEditNode,
    nodeRegeneration,
    onOpenNestedMap,
    generatingNode,
    nestedExpansions,
    isGlobalBusy,
    isStreamingPreview = false,
    onGenerateImage,
    onSubCategoryClick,
    onPracticeClick,
    onExploreContent,
    openSubTopics,
    setOpenSubTopics,
    openCategories,
    setOpenCategories
}: MindMapAccordionProps) => {
    const actionIdPrefix = React.useId();
    const [openActionMenu, setOpenActionMenu] = useState<string | null>(null);
    const [showInsight, setShowInsight] = useState<string | null>(null);

    const toggleActions = (menuId: string, nodeId: string, hasInsight: boolean) => {
        const isOpening = openActionMenu !== menuId;
        setOpenActionMenu(isOpening ? menuId : null);
        setShowInsight(isOpening && hasInsight ? nodeId : null);
    };

    const toggleInsight = (id: string, e: React.MouseEvent) => {
        e.stopPropagation();
        setShowInsight(showInsight === id ? null : id);
    };

    if (!mindMap || !mindMap.subTopics) return null;

    const mainTopic = mindMap.topic;

    return (
        <Accordion 
            type="multiple" 
            value={openSubTopics} 
            onValueChange={setOpenSubTopics} 
            className="w-full space-y-3 pb-20 sm:space-y-4 sm:px-4"
        >
            {mindMap.subTopics.map((subTopic: any, index: number) => {
                const SubTopicIcon = resolveMapIcon(subTopic.icon, Layers);
                const subTopicId = getAccordionSubTopicId(subTopic, index);
                const topicNote = nodeInsight(subTopic, subTopic.categories);
                const deepeningTags = (mindMap as any).deepeningTags || [];

                return (
                    <AccordionItem 
                        key={subTopicId} 
                        value={subTopicId}
                        className={cn("border-none rounded-3xl bg-zinc-900/40 backdrop-blur-xl border border-white/5 overflow-hidden shadow-2xl transition-colors duration-300 hover:bg-zinc-900/60",
                          isStreamingPreview && "motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-bottom-1 motion-safe:duration-200 motion-safe:ease-out")}
                    >
                        <div 
                            role="button"
                            tabIndex={0}
                            aria-expanded={openSubTopics.includes(subTopicId)}
                            data-live-node={isStreamingPreview ? subTopicId : undefined}
                            className="group/subtopic relative flex flex-col items-stretch px-3 py-3 cursor-pointer sm:flex-row sm:items-center sm:justify-between sm:gap-3 sm:px-8 sm:py-7 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset rounded-3xl"
                            onClick={() => {
                                if (!openSubTopics.includes(subTopicId)) onExploreContent?.();
                                setOpenSubTopics(prev => prev.includes(subTopicId) ? prev.filter(x => x !== subTopicId) : [...prev, subTopicId]);
                            }}
                            onKeyDown={(e) => {
                                if ((e.target as HTMLElement).closest('button, a')) return;
                                if (e.key === 'Enter' || e.key === ' ') {
                                    e.preventDefault();
                                    if (!openSubTopics.includes(subTopicId)) onExploreContent?.();
                                    setOpenSubTopics(prev => prev.includes(subTopicId) ? prev.filter(x => x !== subTopicId) : [...prev, subTopicId]);
                                }
                            }}
                        >
                            {/* #10 — Shimmer overlay while quiz-deepening this branch */}
                            {deepeningTags.some((t: string) => subTopic.name.toLowerCase().includes(t.toLowerCase()) || t.toLowerCase().includes(subTopic.name.toLowerCase())) && (
                                <div className="absolute inset-0 pointer-events-none overflow-hidden">
                                    <div className="absolute inset-0 bg-amber-500/5" />
                                    <div className="absolute top-0 bottom-0 w-1/3 bg-gradient-to-r from-transparent via-amber-400/10 to-transparent animate-shimmer" />
                                    <div className="absolute bottom-0 left-0 right-0 h-[1px] bg-gradient-to-r from-transparent via-amber-500/50 to-transparent" />
                                </div>
                            )}

                            <div className={cn("flex min-w-0 flex-1 items-center gap-2.5 pr-12 max-sm:min-h-11 sm:gap-6 sm:pr-0", !isStreamingPreview && openSubTopics.includes(subTopicId) && "max-sm:pr-24")}>
                                <div className="h-10 w-10 sm:h-14 sm:w-14 flex items-center justify-center rounded-2xl bg-primary text-white shadow-[0_0_30px_rgba(139,92,246,0.3)] ring-1 ring-white/20 group-hover/subtopic:scale-110 transition-all duration-500 shrink-0">
                                    <SubTopicIcon className="size-5 sm:size-6" />
                                </div>
                                <div className="min-w-0">
                                    <h3 className="text-base font-semibold leading-tight text-zinc-100 tracking-tight [overflow-wrap:anywhere] sm:truncate sm:text-2xl sm:group-hover/subtopic:translate-x-1 transition-transform duration-300">
                                        {cleanCitations(subTopic.name)}
                                    </h3>
                                    <div className="mt-1 hidden gap-4 sm:flex">
                                        <span className="text-[11px] font-medium text-zinc-400 sm:text-xs sm:uppercase sm:tracking-widest flex items-center gap-1.5">
                                            <span className="w-1.5 h-1.5 rounded-full bg-primary/40" />
                                            {subTopic.categories?.length || 0} <span className="hidden sm:inline">Concept</span> {subTopic.categories?.length === 1 ? 'Category' : 'Categories'}
                                        </span>
                                    </div>
                                </div>
                            </div>

                            {!isStreamingPreview && openSubTopics.includes(subTopicId) && (
                                <MobileActionsButton
                                    title={cleanCitations(subTopic.name)}
                                    menuId={`${actionIdPrefix}-topic-${subTopicId}`}
                                    open={openActionMenu === `${actionIdPrefix}-topic-${subTopicId}`}
                                    onToggle={() => toggleActions(`${actionIdPrefix}-topic-${subTopicId}`, subTopicId, Boolean(topicNote))}
                                />
                            )}
                            <div id={`${actionIdPrefix}-topic-${subTopicId}`} role="group" aria-label="Sub-topic actions" className={actionMenuClass(openSubTopics.includes(subTopicId) && openActionMenu === `${actionIdPrefix}-topic-${subTopicId}`)}>
                                {!isStreamingPreview && <>
                                {topicNote && (
                                    <Tooltip>
                                        <TooltipTrigger asChild>
                                            <button 
                                                type="button"
                                                aria-label={`Toggle insights for ${cleanCitations(subTopic.name)}`}
                                                aria-pressed={showInsight === subTopicId}
                                                onClick={(e) => toggleInsight(subTopicId, e)}
                                                className={cn(
                                                    "group/insight w-8 h-8 flex items-center justify-center rounded-xl transition-all duration-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                                                    showInsight === subTopicId 
                                                        ? "bg-primary text-white shadow-[0_0_15px_rgba(139,92,246,0.3)]" 
                                                        : "sm:bg-white/5 text-zinc-400 hover:bg-white/10 hover:text-violet-300"
                                                )}
                                            >
                                                <span className="grid place-items-center max-sm:size-7 max-sm:rounded-lg max-sm:group-aria-pressed/insight:bg-violet-500/25"><Info className="size-3.5 sm:size-4" /></span>
                                            </button>
                                        </TooltipTrigger>
                                        <TooltipContent><p>Branch Insights</p></TooltipContent>
                                    </Tooltip>
                                )}

                                <div className="flex items-center gap-1.5 max-sm:contents">
                                        <Tooltip>
                                            <TooltipTrigger asChild>
                                                <button
                                                    type="button"
                                                    data-node-action-state={nestedExpansions.some(exp => matchesExpansion(exp, subTopic) && exp.fullData) ? "linked" : undefined}
                                                    aria-label={nestedExpansions.some(exp => matchesExpansion(exp, subTopic) && exp.fullData) && onOpenNestedMap ? `Open sub-map for ${cleanCitations(subTopic.name)}` : `Generate sub-map for ${cleanCitations(subTopic.name)}`}
                                                    onClick={(e) => {
                                                        e.stopPropagation();
                                                        const existing = nestedExpansions.find(exp => matchesExpansion(exp, subTopic));
                                                        if (existing?.fullData && onOpenNestedMap) {
                                                            onOpenNestedMap(existing.fullData, existing.id);
                                                        } else {
                                                            onGenerateNewMap(subTopic.name, subTopicId, `${mainTopic} > ${subTopic.name}`);
                                                        }
                                                    }}
                                                    className={cn(
                                                        "w-8 h-8 flex items-center justify-center rounded-xl transition-all duration-300 relative focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                                                        nestedExpansions.some(exp => matchesExpansion(exp, subTopic))
                                                            ? 'bg-emerald-500/10 text-emerald-400 hover:bg-emerald-500/20 hover:text-emerald-300'
                                                            : 'sm:bg-white/5 text-zinc-400 hover:bg-primary hover:text-white'
                                                    )}
                                                >
                                                    {nestedExpansions.some(exp => matchesExpansion(exp, subTopic) && exp.fullData) && onOpenNestedMap ? <CanvasActionIcon.OpenSubMap className="w-4 h-4" /> : <CanvasActionIcon.SubMap className="w-4 h-4" />}
                                                    {nestedExpansions.some(exp => matchesExpansion(exp, subTopic)) && (
                                                        <span className="absolute top-1 right-1 w-1.5 h-1.5 bg-emerald-500 rounded-full animate-pulse shadow-[0_0_5px_#10b981]" />
                                                    )}
                                                </button>
                                            </TooltipTrigger>
                                            <TooltipContent><p>{nestedExpansions.some(exp => matchesExpansion(exp, subTopic) && exp.fullData) && onOpenNestedMap ? CanvasActionLabel.OpenSubMap : CanvasActionLabel.SubMap}</p></TooltipContent>
                                        </Tooltip>

                                        <Tooltip>
                                            <TooltipTrigger asChild>
                                                <button
                                                    type="button"
                                                    aria-label={`Q&A for ${cleanCitations(subTopic.name)}`}
                                                    onClick={(e) => {
                                                        e.stopPropagation();
                                                        onPracticeClick(buildPracticeScope('Sub-topic', subTopic, [mainTopic]));
                                                    }}
                                                    className="w-8 h-8 flex items-center justify-center rounded-xl sm:bg-white/5 text-zinc-400 hover:bg-primary hover:text-white transition-all duration-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                                                >
                                                    <CanvasActionIcon.Practice className="w-4 h-4" />
                                                </button>
                                            </TooltipTrigger>
                                            <TooltipContent><p>{CanvasActionLabel.Practice}</p></TooltipContent>
                                        </Tooltip>

                                </div>

                                <Tooltip>
                                    <TooltipTrigger asChild>
                                        <Button type="button" variant="ghost" size="icon"
                                            aria-label={CanvasActionLabel.Quiz + " for " + cleanCitations(subTopic.name)}
                                            className="h-8 w-8 shrink-0 rounded-xl sm:bg-white/5 text-zinc-400 transition-colors hover:bg-emerald-400/10 hover:text-emerald-400"
                                            onClick={event => { event.stopPropagation(); onStartQuiz(subTopic.name); }}>
                                            <CanvasActionIcon.Quiz className="h-4 w-4" aria-hidden />
                                        </Button>
                                    </TooltipTrigger>
                                    <TooltipContent><p>{CanvasActionLabel.Quiz}</p></TooltipContent>
                                </Tooltip>

                                <AskInChatMenu topic={subTopic.name} ancestors={[mainTopic]} onAsk={onExplainInChat} />
                                <NodeEditMenu nodeId={subTopic.id} onEdit={onEditNode} extend />
                                </>}
                                <div className={cn(
                                    "max-sm:absolute max-sm:right-2.5 max-sm:top-2.5 max-sm:size-11 w-8 h-8 flex items-center justify-center rounded-xl bg-white/5 text-zinc-400 transition-transform duration-500",
                                    openSubTopics.includes(subTopicId) && "rotate-180 bg-primary/15 text-violet-300"
                                )}>
                                    <ChevronDown className="size-4 sm:size-5" aria-hidden="true" />
                                </div>
                            </div>
                        </div>

                        {showInsight === subTopicId && topicNote && (!nodeRegeneration || nodeRegeneration.nodeId !== subTopic.id) && (
                            <div className="px-3 pb-3 sm:px-8 sm:pb-4">
                                <InsightCard text={topicNote.text} title={subTopic.name} mode="topic" label={topicNote.isInsight ? undefined : "Branch overview"} />
                            </div>
                        )}

                        {nodeRegeneration && nodeRegeneration.nodeId === subTopic.id ? (
                            <div className="px-2 pb-3 sm:px-6"><NodeRegenerationCards name={nodeRegeneration.name} count={subTopic.categories?.length ?? 0} /></div>
                        ) : <AccordionContent className="px-2 pb-3 pt-1 sm:px-4 sm:pb-6 sm:pt-2 lg:px-8 lg:pb-8">
                            <div className="space-y-3">
                                {subTopic.categories?.map((category: any, catIndex: number) => {
                                    const CategoryIcon = resolveMapIcon(category.icon, FolderOpen);
                                    const catId = getAccordionCategoryId(category, index, catIndex);
                                    const categoryNote = nodeInsight(category, category.subCategories);

                                    return (
                                        <div key={catId} className="rounded-2xl bg-white/[0.02] border border-white/5 overflow-hidden shadow-inner">
                                            <div
                                                role="button"
                                                tabIndex={0}
                                                aria-expanded={openCategories.includes(catId)}
                                                data-live-node={isStreamingPreview ? catId : undefined}
                                                className="group/cat relative flex flex-col items-stretch px-2.5 py-2.5 sm:gap-2 sm:flex-row sm:items-center sm:justify-between sm:px-6 sm:py-5 hover:bg-white/[0.04] transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset rounded-2xl"
                                                onClick={() => {
                                                    if (!openCategories.includes(catId)) onExploreContent?.();
                                                    setOpenCategories(prev => prev.includes(catId) ? prev.filter(x => x !== catId) : [...prev, catId]);
                                                }}
                                                onKeyDown={(e) => {
                                                    if ((e.target as HTMLElement).closest('button, a')) return;
                                                    if (e.key === 'Enter' || e.key === ' ') {
                                                        e.preventDefault();
                                                        if (!openCategories.includes(catId)) onExploreContent?.();
                                                        setOpenCategories(prev => prev.includes(catId) ? prev.filter(x => x !== catId) : [...prev, catId]);
                                                    }
                                                }}
                                            >
                                                <div className={cn("flex min-w-0 flex-1 items-center gap-2 pr-12 max-sm:min-h-11 sm:gap-5 sm:pr-0", !isStreamingPreview && openCategories.includes(catId) && "max-sm:pr-24")}>
                                                    <div className="size-9 sm:size-10 flex items-center justify-center rounded-xl sm:rounded-2xl bg-zinc-800 text-zinc-300 border border-white/10 group-hover/cat:bg-primary group-hover/cat:text-white transition-all duration-500 shrink-0">
                                                        <CategoryIcon className="h-5 w-5" />
                                                    </div>
                                                    <h4 className="text-sm font-semibold leading-snug text-zinc-200 [overflow-wrap:anywhere] sm:truncate sm:text-lg sm:group-hover/cat:translate-x-1 transition-transform duration-300">{cleanCitations(category.name)}</h4>
                                                </div>

                                                {!isStreamingPreview && openCategories.includes(catId) && (
                                                    <MobileActionsButton
                                                        title={cleanCitations(category.name)}
                                                        menuId={`${actionIdPrefix}-category-${catId}`}
                                                        open={openActionMenu === `${actionIdPrefix}-category-${catId}`}
                                                        onToggle={() => toggleActions(`${actionIdPrefix}-category-${catId}`, catId, Boolean(categoryNote))}
                                                    />
                                                )}
                                                <div id={`${actionIdPrefix}-category-${catId}`} role="group" aria-label="Category actions" className={actionMenuClass(openCategories.includes(catId) && openActionMenu === `${actionIdPrefix}-category-${catId}`)}>
                                                    {!isStreamingPreview && <>
                                                    {categoryNote && (
                                                            <Tooltip>
                                                                <TooltipTrigger asChild>
                                                                    <button 
                                                                        type="button"
                                                                        aria-label={`Toggle insights for ${cleanCitations(category.name)}`}
                                                                        aria-pressed={showInsight === catId}
                                                                        onClick={(e) => toggleInsight(catId, e)}
                                                                        className={cn(
                                                                            "group/insight w-8 h-8 flex items-center justify-center rounded-xl transition-all duration-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                                                                            showInsight === catId 
                                                                                ? "bg-primary text-white shadow-[0_0_15px_rgba(139,92,246,0.3)]" 
                                                                                : "sm:bg-white/5 text-zinc-400 hover:bg-white/10 hover:text-violet-300"
                                                                        )}
                                                                    >
                                                                        <span className="grid place-items-center max-sm:size-7 max-sm:rounded-lg max-sm:group-aria-pressed/insight:bg-violet-500/25"><Info className="size-3.5 sm:size-4" /></span>
                                                                    </button>
                                                                </TooltipTrigger>
                                                                <TooltipContent><p>Conceptual Insights</p></TooltipContent>
                                                            </Tooltip>
                                                    )}

                                                    <div className="flex items-center gap-1 max-sm:contents" onClick={e => e.stopPropagation()}>
                                                            <Tooltip>
                                                                <TooltipTrigger asChild>
                                                                    <Button variant="ghost" size="icon" data-node-action-state={nestedExpansions.some(exp => matchesExpansion(exp, category) && exp.fullData) ? "linked" : undefined} aria-label={nestedExpansions.some(exp => matchesExpansion(exp, category) && exp.fullData) && onOpenNestedMap ? `Open sub-map for ${cleanCitations(category.name)}` : `Generate sub-map for ${cleanCitations(category.name)}`} className={cn(
                                                                        "h-8 w-8 transition-colors duration-300 rounded-xl relative",
                                                                        nestedExpansions.some(exp => matchesExpansion(exp, category))
                                                                            ? 'text-emerald-400 bg-emerald-500/10 hover:bg-emerald-500/20 hover:text-emerald-300'
                                                                            : 'sm:bg-white/5 text-zinc-400 hover:text-violet-300 hover:bg-primary/10'
                                                                    )} onClick={() => {
                                                                        const existing = nestedExpansions.find(exp => matchesExpansion(exp, category));
                                                                        if (existing?.fullData && onOpenNestedMap) {
                                                                            onOpenNestedMap(existing.fullData, existing.id);
                                                                        } else {
                                                                            onGenerateNewMap(category.name, catId, `${mainTopic} > ${subTopic.name}`, 'background');
                                                                        }
                                                                    }} disabled={isGlobalBusy}>
                                                                        {nestedExpansions.some(exp => matchesExpansion(exp, category) && exp.fullData) && onOpenNestedMap ? <CanvasActionIcon.OpenSubMap className="h-4 w-4" /> : <CanvasActionIcon.SubMap className="h-4 w-4" />}
                                                                        {nestedExpansions.some(exp => matchesExpansion(exp, category)) && (
                                                                            <span className="absolute top-1 right-1 w-1.5 h-1.5 bg-emerald-500 rounded-full animate-pulse shadow-[0_0_5px_#10b981]" />
                                                                        )}
                                                                    </Button>
                                                                </TooltipTrigger>
                                                                <TooltipContent><p>{nestedExpansions.some(exp => matchesExpansion(exp, category) && exp.fullData) && onOpenNestedMap ? CanvasActionLabel.OpenSubMap : CanvasActionLabel.SubMap}</p></TooltipContent>
                                                            </Tooltip>
                                                            <Tooltip>
                                                                <TooltipTrigger asChild>
                                                                    <Button variant="ghost" size="icon" aria-label={`Q&A for ${cleanCitations(category.name)}`} className="h-8 w-8 rounded-xl sm:bg-white/5 text-zinc-400 hover:text-orange-400 hover:bg-orange-400/10 transition-colors duration-300" onClick={(e) => { e.stopPropagation(); onPracticeClick(buildPracticeScope('Category', category, [mainTopic, subTopic.name])); }}>
                                                                        <CanvasActionIcon.Practice className="h-4 w-4" />
                                                                    </Button>
                                                                </TooltipTrigger>
                                                                <TooltipContent><p>{CanvasActionLabel.Practice}</p></TooltipContent>
                                                            </Tooltip>
                                                            <Tooltip>
                                                                <TooltipTrigger asChild>
                                                                    <Button variant="ghost" size="icon" aria-label={`Start quiz for ${cleanCitations(category.name)}`} className="h-8 w-8 rounded-xl sm:bg-white/5 text-zinc-400 hover:text-emerald-400 hover:bg-emerald-400/10 transition-colors duration-300" onClick={() => onStartQuiz(category.name)}>
                                                                        <CanvasActionIcon.Quiz className="h-4 w-4" />
                                                                    </Button>
                                                                </TooltipTrigger>
                                                                <TooltipContent><p>{CanvasActionLabel.Quiz}</p></TooltipContent>
                                                            </Tooltip>
                                                    </div>

                                                    <AskInChatMenu topic={category.name} ancestors={[mainTopic, subTopic.name]} onAsk={onExplainInChat} />
                                                    <NodeEditMenu nodeId={category.id} onEdit={onEditNode} extend />
                                                    </>}
                                                    <div className={cn(
                                                        "max-sm:absolute max-sm:right-2.5 max-sm:top-2.5 max-sm:size-11 w-8 h-8 flex items-center justify-center rounded-xl bg-white/5 text-zinc-400 transition-transform duration-300",
                                                        openCategories.includes(catId) && "rotate-180 bg-primary/15 text-violet-300"
                                                    )}>
                                                        <ChevronDown className="w-4 h-4" aria-hidden="true" />
                                                    </div>
                                                </div>
                                            </div>

                                            {showInsight === catId && categoryNote && (!nodeRegeneration || nodeRegeneration.nodeId !== category.id) && (
                                                <div className="px-2 pb-2 sm:px-6">
                                                    <InsightCard text={categoryNote.text} title={category.name} mode="category" label={categoryNote.isInsight ? undefined : "Category overview"} />
                                                </div>
                                            )}

                                            {nodeRegeneration && nodeRegeneration.nodeId === category.id ? (
                                                <div className="px-2 pb-3 sm:px-6"><NodeRegenerationCards name={nodeRegeneration.name} count={category.subCategories?.length ?? 0} /></div>
                                            ) : openCategories.includes(catId) && (
                                                <div className="px-2 pb-2 pt-1 sm:px-3 sm:pb-3 sm:pt-2 lg:px-6 lg:pb-6 animate-in slide-in-from-top-4 duration-500">
                                                    <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-[repeat(auto-fit,minmax(min(100%,17.5rem),1fr))] sm:gap-4 xl:gap-6">
                                                        {category.subCategories?.map((sub: any, subIndex: number) => nodeRegeneration && nodeRegeneration.nodeId === sub.id ? (
                                                            <NodeRegenerationCards key={sub.id} name={nodeRegeneration.name} count={1} compact />
                                                        ) : (
                                                            <LeafNodeCard
                                                                key={sub.id || subIndex}
                                                                node={sub}
                                                                isStreamingPreview={isStreamingPreview}
                                                                onEditNode={onEditNode}
                                                                onSubCategoryClick={onSubCategoryClick}
                                                                onGenerateImage={onGenerateImage}
                                                                onExplainInChat={onExplainInChat}
                                                                onGenerateNewMap={onGenerateNewMap}
                                                                onStartQuiz={onStartQuiz}
                                                                isGeneratingMap={generatingNode === (sub.id || `node-${index}-${catIndex}-${subIndex}`)}
                                                                chatAncestors={[mainTopic, subTopic.name, category.name]}
                                                                nodeId={sub.id || `node-${index}-${catIndex}-${subIndex}`}
                                                                contextPath={`${mainTopic} > ${subTopic.name} > ${category.name} > ${sub.name}`}
                                                                existingExpansion={nestedExpansions.find(e => matchesExpansion(e, sub))}
                                                                onOpenMap={onOpenNestedMap}
                                                                isGlobalBusy={isGlobalBusy}
                                                                onPracticeClick={onPracticeClick}
                                                                videoId={mindMap.videoId}
                                                            />
                                                        ))}
                                                    </div>
                                                </div>
                                            )}
                                        </div>
                                    );
                                })}
                            </div>
                        </AccordionContent>}
                    </AccordionItem>
                );
            })}
        </Accordion>
    );
};

MindMapAccordionComponent.displayName = 'MindMapAccordion';
export const MindMapAccordion = memo(MindMapAccordionComponent);
