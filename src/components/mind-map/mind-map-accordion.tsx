"use client";

import { CanvasActionIcon, CanvasActionLabel } from '@/components/mind-map/canvas-action-icons';

import React, { useState, memo } from 'react';
import * as LucideIcons from 'lucide-react';
import { 
    ChevronDown, 
    Layers, 
    FolderOpen,
    Info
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
import { InsightCard } from './insight-card';
import { toPascalCase } from '@/lib/utils';
import { buildPracticeScope, type PracticeScope } from '@/lib/practice-scope';
import { getAccordionCategoryId, getAccordionSubTopicId } from '@/lib/mind-map-expansion';

interface MindMapAccordionProps {
    mindMap: any;
    mainTopic?: string;
    onGenerateNewMap: (topic: string, parentId: string, contextPath: string, mode?: 'foreground' | 'background') => void | Promise<void>;
    onExplainInChat: (text: string) => void;
    onStartQuiz: (topic: string) => void;
    onOpenNestedMap?: (data: any, id: string) => void;
    generatingNode: string | null;
    nestedExpansions: any[];
    isGlobalBusy?: boolean;
    onPracticeClick: (scope: PracticeScope) => void;
    onExplainWithExample?: (node: any) => void;
    deepeningTags?: any;
    status?: any;
    onGenerateImage: (node: any) => void;
    onSubCategoryClick: (node: any, mode?: import('@/types/mind-map').ExplanationMode, trigger?: HTMLElement | null) => void;
    openSubTopics: string[];
    setOpenSubTopics: (topics: string[] | ((prev: string[]) => string[])) => void;
    openCategories: string[];
    setOpenCategories: (categories: string[] | ((prev: string[]) => string[])) => void;
}

const cleanCitations = (text: string) => {
    return text.replace(/\[\d+\]/g, '').trim();
};

const MindMapAccordionComponent = ({
    mindMap,
    onGenerateNewMap,
    onExplainInChat,
    onStartQuiz,
    onOpenNestedMap,
    generatingNode,
    nestedExpansions,
    isGlobalBusy,
    onGenerateImage,
    onSubCategoryClick,
    onPracticeClick,
    openSubTopics,
    setOpenSubTopics,
    openCategories,
    setOpenCategories
}: MindMapAccordionProps) => {
    const [showInsight, setShowInsight] = useState<string | null>(null);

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
            className="w-full space-y-4 px-4 pb-20"
        >
            {mindMap.subTopics.map((subTopic: any, index: number) => {
                const SubTopicIcon = (LucideIcons as any)[toPascalCase(subTopic.icon)] || Layers;
                const subTopicId = getAccordionSubTopicId(subTopic, index);
                const deepeningTags = (mindMap as any).deepeningTags || [];

                return (
                    <AccordionItem 
                        key={subTopicId} 
                        value={subTopicId}
                        className="border-none rounded-3xl bg-zinc-900/40 backdrop-blur-xl border border-white/5 overflow-hidden shadow-2xl transition-all duration-500 hover:bg-zinc-900/60"
                    >
                        <div 
                            role="button"
                            tabIndex={0}
                            aria-expanded={openSubTopics.includes(subTopicId)}
                            className="group/subtopic px-4 sm:px-8 py-5 sm:py-7 flex items-center justify-between gap-3 cursor-pointer relative focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset rounded-3xl"
                            onClick={() => {
                                setOpenSubTopics(prev => prev.includes(subTopicId) ? prev.filter(x => x !== subTopicId) : [...prev, subTopicId]);
                            }}
                            onKeyDown={(e) => {
                                if ((e.target as HTMLElement).closest('button, a')) return;
                                if (e.key === 'Enter' || e.key === ' ') {
                                    e.preventDefault();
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

                            <div className="flex min-w-0 flex-1 items-center gap-3 sm:gap-6">
                                <div className="w-14 h-14 flex items-center justify-center rounded-2xl bg-primary text-white shadow-[0_0_30px_rgba(139,92,246,0.3)] ring-1 ring-white/20 group-hover/subtopic:scale-110 transition-all duration-500 shrink-0">
                                    <SubTopicIcon className="h-6 w-6" />
                                </div>
                                <div className="min-w-0">
                                    <h3 className="text-2xl font-semibold text-zinc-100 tracking-tight group-hover/subtopic:translate-x-1 transition-transform duration-300 truncate">
                                        {cleanCitations(subTopic.name)}
                                    </h3>
                                    <div className="flex gap-4 mt-1">
                                        <span className="text-xs font-medium text-zinc-400 uppercase tracking-widest flex items-center gap-1.5">
                                            <span className="w-1.5 h-1.5 rounded-full bg-primary/40" />
                                            {subTopic.categories?.length || 0} Concept Categories
                                        </span>
                                    </div>
                                </div>
                            </div>

                            <div className="flex items-center gap-2 sm:gap-3 shrink-0">
                                {subTopic.insight && (
                                    <Tooltip>
                                        <TooltipTrigger asChild>
                                            <button 
                                                type="button"
                                                aria-label={`Toggle insights for ${cleanCitations(subTopic.name)}`}
                                                aria-pressed={showInsight === subTopicId}
                                                onClick={(e) => toggleInsight(subTopicId, e)}
                                                className={cn(
                                                    "w-8 h-8 flex items-center justify-center rounded-xl transition-all duration-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                                                    showInsight === subTopicId 
                                                        ? "bg-primary text-white shadow-[0_0_15px_rgba(139,92,246,0.3)]" 
                                                        : "bg-white/5 text-zinc-400 hover:bg-white/10 hover:text-violet-300"
                                                )}
                                            >
                                                <Info className="h-4 w-4" />
                                            </button>
                                        </TooltipTrigger>
                                        <TooltipContent><p>Branch Insights</p></TooltipContent>
                                    </Tooltip>
                                )}

                                <div className="hidden sm:flex items-center gap-1.5">
                                        <Tooltip>
                                            <TooltipTrigger asChild>
                                                <button
                                                    type="button"
                                                    aria-label={nestedExpansions.some(exp => exp.topic === subTopic.name && exp.fullData) && onOpenNestedMap ? `Open sub-map for ${cleanCitations(subTopic.name)}` : `Generate sub-map for ${cleanCitations(subTopic.name)}`}
                                                    onClick={(e) => {
                                                        e.stopPropagation();
                                                        const existing = nestedExpansions.find(exp => exp.topic === subTopic.name);
                                                        if (existing?.fullData && onOpenNestedMap) {
                                                            onOpenNestedMap(existing.fullData, existing.id);
                                                        } else {
                                                            onGenerateNewMap(subTopic.name, subTopicId, `${mainTopic} > ${subTopic.name}`);
                                                        }
                                                    }}
                                                    className={cn(
                                                        "w-8 h-8 flex items-center justify-center rounded-xl transition-all duration-300 relative focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                                                        nestedExpansions.some(exp => exp.topic === subTopic.name)
                                                            ? 'bg-emerald-500/10 text-emerald-400 hover:bg-emerald-500/20 hover:text-emerald-300'
                                                            : 'bg-white/5 text-zinc-400 hover:bg-primary hover:text-white'
                                                    )}
                                                >
                                                    {nestedExpansions.some(exp => exp.topic === subTopic.name && exp.fullData) && onOpenNestedMap ? <CanvasActionIcon.OpenSubMap className="w-4 h-4" /> : <CanvasActionIcon.SubMap className="w-4 h-4" />}
                                                    {nestedExpansions.some(exp => exp.topic === subTopic.name) && (
                                                        <span className="absolute top-1 right-1 w-1.5 h-1.5 bg-emerald-500 rounded-full animate-pulse shadow-[0_0_5px_#10b981]" />
                                                    )}
                                                </button>
                                            </TooltipTrigger>
                                            <TooltipContent><p>{nestedExpansions.some(exp => exp.topic === subTopic.name && exp.fullData) && onOpenNestedMap ? CanvasActionLabel.OpenSubMap : CanvasActionLabel.SubMap}</p></TooltipContent>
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
                                                    className="w-8 h-8 flex items-center justify-center rounded-xl bg-white/5 text-zinc-400 hover:bg-primary hover:text-white transition-all duration-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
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
                                            className="h-8 w-8 shrink-0 rounded-xl bg-white/5 text-zinc-400 transition-colors hover:bg-emerald-400/10 hover:text-emerald-400"
                                            onClick={event => { event.stopPropagation(); onStartQuiz(subTopic.name); }}>
                                            <CanvasActionIcon.Quiz className="h-4 w-4" aria-hidden />
                                        </Button>
                                    </TooltipTrigger>
                                    <TooltipContent><p>{CanvasActionLabel.Quiz}</p></TooltipContent>
                                </Tooltip>

                                <AskInChatMenu topic={subTopic.name} ancestors={[mainTopic]} onAsk={onExplainInChat} />

                                <div className={cn(
                                    "w-8 h-8 flex items-center justify-center rounded-xl bg-white/5 text-zinc-400 transition-transform duration-500",
                                    openSubTopics.includes(subTopicId) && "rotate-180 bg-primary/15 text-violet-300"
                                )}>
                                    <ChevronDown className="w-5 h-5" />
                                </div>
                            </div>
                        </div>

                        {showInsight === subTopicId && subTopic.insight && (
                            <div className="px-8 pb-4">
                                <InsightCard text={subTopic.insight} title={subTopic.name} mode="topic" />
                            </div>
                        )}

                        <AccordionContent className="px-8 pb-8 pt-2">
                            <div className="space-y-3">
                                {subTopic.categories?.map((category: any, catIndex: number) => {
                                    const CategoryIcon = (LucideIcons as any)[toPascalCase(category.icon)] || FolderOpen;
                                    const catId = getAccordionCategoryId(category, index, catIndex);

                                    return (
                                        <div key={catId} className="rounded-2xl bg-white/[0.02] border border-white/5 overflow-hidden shadow-inner">
                                            <div
                                                role="button"
                                                tabIndex={0}
                                                aria-expanded={openCategories.includes(catId)}
                                                className="group/cat px-4 sm:px-6 py-4 sm:py-5 flex items-center justify-between gap-2 hover:bg-white/[0.04] transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset rounded-2xl"
                                                onClick={() => {
                                                    setOpenCategories(prev => prev.includes(catId) ? prev.filter(x => x !== catId) : [...prev, catId]);
                                                }}
                                                onKeyDown={(e) => {
                                                    if ((e.target as HTMLElement).closest('button, a')) return;
                                                    if (e.key === 'Enter' || e.key === ' ') {
                                                        e.preventDefault();
                                                        setOpenCategories(prev => prev.includes(catId) ? prev.filter(x => x !== catId) : [...prev, catId]);
                                                    }
                                                }}
                                            >
                                                <div className="flex min-w-0 flex-1 items-center gap-2 sm:gap-5">
                                                    <div className="w-10 h-10 flex items-center justify-center rounded-2xl bg-zinc-800 text-zinc-300 border border-white/10 group-hover/cat:bg-primary group-hover/cat:text-white transition-all duration-500 shrink-0">
                                                        <CategoryIcon className="h-5 w-5" />
                                                    </div>
                                                    <h4 className="text-lg font-semibold text-zinc-200 group-hover/cat:translate-x-1 transition-transform duration-300 truncate">{cleanCitations(category.name)}</h4>
                                                </div>

                                                <div className="flex shrink-0 items-center gap-1.5 sm:gap-3">
                                                    {category.insight && (
                                                            <Tooltip>
                                                                <TooltipTrigger asChild>
                                                                    <button 
                                                                        type="button"
                                                                        aria-label={`Toggle insights for ${cleanCitations(category.name)}`}
                                                                        aria-pressed={showInsight === catId}
                                                                        onClick={(e) => toggleInsight(catId, e)}
                                                                        className={cn(
                                                                            "w-8 h-8 flex items-center justify-center rounded-xl transition-all duration-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                                                                            showInsight === catId 
                                                                                ? "bg-primary text-white shadow-[0_0_15px_rgba(139,92,246,0.3)]" 
                                                                                : "bg-white/5 text-zinc-400 hover:bg-white/10 hover:text-violet-300"
                                                                        )}
                                                                    >
                                                                        <Info className="h-4 w-4" />
                                                                    </button>
                                                                </TooltipTrigger>
                                                                <TooltipContent><p>Conceptual Insights</p></TooltipContent>
                                                            </Tooltip>
                                                    )}

                                                    <div className="hidden sm:flex items-center gap-1" onClick={e => e.stopPropagation()}>
                                                            <Tooltip>
                                                                <TooltipTrigger asChild>
                                                                    <Button variant="ghost" size="icon" aria-label={nestedExpansions.some(exp => exp.topic === category.name && exp.fullData) && onOpenNestedMap ? `Open sub-map for ${cleanCitations(category.name)}` : `Generate sub-map for ${cleanCitations(category.name)}`} className={cn(
                                                                        "h-8 w-8 transition-colors duration-300 rounded-xl relative",
                                                                        nestedExpansions.some(exp => exp.topic === category.name)
                                                                            ? 'text-emerald-400 bg-emerald-500/10 hover:bg-emerald-500/20 hover:text-emerald-300'
                                                                            : 'bg-white/5 text-zinc-400 hover:text-violet-300 hover:bg-primary/10'
                                                                    )} onClick={() => {
                                                                        const existing = nestedExpansions.find(exp => exp.topic === category.name);
                                                                        if (existing?.fullData && onOpenNestedMap) {
                                                                            onOpenNestedMap(existing.fullData, existing.id);
                                                                        } else {
                                                                            onGenerateNewMap(category.name, catId, `${mainTopic} > ${subTopic.name}`, 'background');
                                                                        }
                                                                    }} disabled={isGlobalBusy}>
                                                                        {nestedExpansions.some(exp => exp.topic === category.name && exp.fullData) && onOpenNestedMap ? <CanvasActionIcon.OpenSubMap className="h-4 w-4" /> : <CanvasActionIcon.SubMap className="h-4 w-4" />}
                                                                        {nestedExpansions.some(exp => exp.topic === category.name) && (
                                                                            <span className="absolute top-1 right-1 w-1.5 h-1.5 bg-emerald-500 rounded-full animate-pulse shadow-[0_0_5px_#10b981]" />
                                                                        )}
                                                                    </Button>
                                                                </TooltipTrigger>
                                                                <TooltipContent><p>{nestedExpansions.some(exp => exp.topic === category.name && exp.fullData) && onOpenNestedMap ? CanvasActionLabel.OpenSubMap : CanvasActionLabel.SubMap}</p></TooltipContent>
                                                            </Tooltip>
                                                            <Tooltip>
                                                                <TooltipTrigger asChild>
                                                                    <Button variant="ghost" size="icon" aria-label={`Start quiz for ${cleanCitations(category.name)}`} className="h-8 w-8 rounded-xl bg-white/5 text-zinc-400 hover:text-emerald-400 hover:bg-emerald-400/10 transition-colors duration-300" onClick={() => onStartQuiz(category.name)}>
                                                                        <CanvasActionIcon.Quiz className="h-4 w-4" />
                                                                    </Button>
                                                                </TooltipTrigger>
                                                                <TooltipContent><p>{CanvasActionLabel.Quiz}</p></TooltipContent>
                                                            </Tooltip>
                                                            <Tooltip>
                                                                <TooltipTrigger asChild>
                                                                    <Button variant="ghost" size="icon" aria-label={`Q&A for ${cleanCitations(category.name)}`} className="h-8 w-8 rounded-xl bg-white/5 text-zinc-400 hover:text-orange-400 hover:bg-orange-400/10 transition-colors duration-300" onClick={(e) => { e.stopPropagation(); onPracticeClick(buildPracticeScope('Category', category, [mainTopic, subTopic.name])); }}>
                                                                        <CanvasActionIcon.Practice className="h-4 w-4" />
                                                                    </Button>
                                                                </TooltipTrigger>
                                                                <TooltipContent><p>{CanvasActionLabel.Practice}</p></TooltipContent>
                                                            </Tooltip>
                                                    </div>

                                                    <AskInChatMenu topic={category.name} ancestors={[mainTopic, subTopic.name]} onAsk={onExplainInChat} />

                                                    <div className={cn(
                                                        "w-8 h-8 flex items-center justify-center rounded-xl bg-white/5 text-zinc-400 transition-transform duration-300",
                                                        openCategories.includes(catId) && "rotate-180 bg-primary/15 text-violet-300"
                                                    )}>
                                                        <ChevronDown className="w-4 h-4" />
                                                    </div>
                                                </div>
                                            </div>

                                            {showInsight === catId && category.insight && (
                                                <div className="px-6 pb-2">
                                                    <InsightCard text={category.insight} title={category.name} mode="category" />
                                                </div>
                                            )}

                                            {openCategories.includes(catId) && (
                                                <div className="px-6 pb-6 pt-2 animate-in slide-in-from-top-4 duration-500">
                                                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                                                        {category.subCategories?.map((sub: any, subIndex: number) => (
                                                            <LeafNodeCard
                                                                key={sub.id || subIndex}
                                                                node={sub}
                                                                onSubCategoryClick={onSubCategoryClick}
                                                                onGenerateImage={onGenerateImage}
                                                                onExplainInChat={onExplainInChat}
                                                                onGenerateNewMap={onGenerateNewMap}
                                                                onStartQuiz={onStartQuiz}
                                                                isGeneratingMap={generatingNode === (sub.id || `node-${index}-${catIndex}-${subIndex}`)}
                                                                chatAncestors={[mainTopic, subTopic.name, category.name]}
                                                                nodeId={sub.id || `node-${index}-${catIndex}-${subIndex}`}
                                                                contextPath={`${mainTopic} > ${subTopic.name} > ${category.name} > ${sub.name}`}
                                                                existingExpansion={nestedExpansions.find(e => e.topic === sub.name)}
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
                        </AccordionContent>
                    </AccordionItem>
                );
            })}
        </Accordion>
    );
};

MindMapAccordionComponent.displayName = 'MindMapAccordion';
export const MindMapAccordion = memo(MindMapAccordionComponent);
