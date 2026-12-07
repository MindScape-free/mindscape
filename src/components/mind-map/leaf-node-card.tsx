'use client';

import React, { memo } from 'react';
import * as LucideIcons from 'lucide-react';
import {
    FileText,
    Loader2,
    Network,
    Image as ImageIcon,
    MessageCircle,
    ArrowRight,
    Copy,
    Check,
    BrainCircuit
} from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import {
    Tooltip,
    TooltipContent,
    TooltipTrigger,
} from '@/components/ui/tooltip';
import { cn, toPascalCase, cleanCitations } from '@/lib/utils';
import { SubCategory, MindMapData } from '@/types/mind-map';
import { useToast } from '@/hooks/use-toast';
import { useState } from 'react';

interface LeafNodeCardProps {
    node: SubCategory;
    onSubCategoryClick: (subCategory: SubCategory) => void;
    onGenerateImage: (subCategory: SubCategory) => void;
    onExplainInChat: (message: string) => void;
    onGenerateNewMap: (topic: string, nodeId: string, contextPath: string, mode?: 'foreground' | 'background') => void | Promise<void>;
    isGeneratingMap: boolean;
    mainTopic: string;
    nodeId: string;
    contextPath: string;
    existingExpansion?: any;
    onOpenMap?: (mapData: MindMapData, id: string) => void;
    onStartQuiz: (topic: string) => void;
    isGlobalBusy?: boolean;
    onPracticeClick: (topic: string) => void;
    videoId?: string;
    isSynthesisMode?: boolean;
    isSelected?: boolean;
    onToggleSelection?: (label: string) => void;
    masteryInfo?: {
        masteryScore: number;
        confidenceTier: string;
        isDueForReview: boolean;
        needsPractice: boolean;
        conceptId?: string;
        conceptName?: string;
    };
    onOpenConceptMastery?: (conceptId: string) => void;
}

export const LeafNodeCard = memo(function LeafNodeCard({
    node,
    onSubCategoryClick,
    onGenerateImage,
    onExplainInChat,
    onGenerateNewMap,
    isGeneratingMap,
    mainTopic,
    nodeId,
    contextPath,
    existingExpansion,
    onOpenMap,
    onStartQuiz,
    isGlobalBusy = false,
    onPracticeClick,
    videoId,
    isSynthesisMode = false,
    isSelected = false,
    onToggleSelection,
    masteryInfo,
    onOpenConceptMastery,
}: LeafNodeCardProps) {
    const Icon = (LucideIcons as any)[toPascalCase(node.icon || 'FileText')] || FileText;

    const { toast } = useToast();
    const [isCopied, setIsCopied] = useState(false);
    const [localIsGenerating, setLocalIsGenerating] = useState(false);

    const handleExpandClick = async (e: React.MouseEvent) => {
        e.stopPropagation();
        setLocalIsGenerating(true);
        try {
            await onGenerateNewMap(node.name, nodeId, contextPath, 'background');
        } finally {
            setLocalIsGenerating(false);
        }
    };

    const handleChatClick = (e: React.MouseEvent) => {
        e.stopPropagation();
        const topicName = node?.name || node?.description || 'this topic';
        onExplainInChat(`Explain "${topicName}" in the context of ${mainTopic}.`);
    };

    const handleImageClick = (e: React.MouseEvent) => {
        e.stopPropagation();
        onGenerateImage(node);
    };

    const handleQuizClick = (e: React.MouseEvent) => {
        e.stopPropagation();
        onStartQuiz(node.name);
    };

    const handleCopy = (e: React.MouseEvent) => {
        e.stopPropagation();
        const text = `${node.name}: ${node.description}`;
        navigator.clipboard.writeText(text);
        setIsCopied(true);
        toast({ title: "Copied", description: "Node content copied to clipboard." });
        setTimeout(() => setIsCopied(false), 2000);
    };

    return (
        <Card
            role="button"
            tabIndex={0}
            className={cn(
                "group/item relative h-full cursor-pointer rounded-2xl bg-[rgba(15,18,31,0.68)] backdrop-blur-md border hover:bg-[rgba(22,27,45,0.82)] hover:shadow-[0_14px_34px_-12px_rgba(0,0,0,0.7),0_0_28px_-8px_rgba(139,92,246,0.16)] transition-all duration-300 overflow-hidden flex flex-col focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                node.source === 'quiz'
                    ? "border-amber-500/35 border-l-2 border-l-amber-400/75 hover:border-amber-500/55"
                    : "border-white/[0.08] hover:border-primary/40",
                isSelected && "border-amber-500 ring-2 ring-amber-500/20 bg-amber-500/[0.06]"
            )}
            onClick={() => {
                if (isSynthesisMode && onToggleSelection) {
                    onToggleSelection(node.name);
                } else {
                    onSubCategoryClick(node);
                }
            }}
            onKeyDown={(e) => {
                if ((e.target as HTMLElement).closest('button, a')) return;
                if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    if (isSynthesisMode && onToggleSelection) {
                        onToggleSelection(node.name);
                    } else {
                        onSubCategoryClick(node);
                    }
                }
            }}
        >
            <div className="absolute inset-0 bg-gradient-to-br from-primary/5 to-transparent opacity-0 group-hover/item:opacity-100 transition-opacity duration-500" />

            <div className="relative z-10 p-5 flex flex-col h-full">
                <div className="flex items-start gap-4 mb-4">
                    {isSynthesisMode ? (
                        <div className={cn(
                            "flex-shrink-0 w-10 h-10 rounded-full border-2 flex items-center justify-center transition-all duration-500",
                            isSelected
                                ? "bg-amber-500 border-amber-500 text-black shadow-[0_0_20px_rgba(245,158,11,0.5)] scale-110"
                                : "bg-white/5 border-white/20 text-transparent"
                        )}>
                            <Check className="w-5 h-5 stroke-[4px]" />
                        </div>
                    ) : (
                        <div className={cn(
                            "flex-shrink-0 w-10 h-10 flex items-center justify-center rounded-xl border transition-all duration-500 group-hover/item:scale-110",
                            node.source === 'quiz'
                                ? "bg-amber-500/10 border-amber-500/30 text-amber-400 group-hover/item:bg-amber-500 group-hover/item:text-white"
                                : "bg-primary/10 border-primary/20 text-primary group-hover/item:bg-primary group-hover/item:text-white"
                        )}>
                            <Icon className="h-5 w-5" />
                        </div>
                    )}
                    <div className="flex-1 min-w-0">
                        <h4 className="text-base font-semibold text-zinc-100 leading-snug group-hover/item:text-white transition-colors">
                            {cleanCitations(node.name)}
                        </h4>
                        <div className="flex items-center mt-1 gap-2">
                            {existingExpansion && <Badge variant="outline" className="text-[10px] h-4 py-0 px-1.5 border-emerald-500/30 text-emerald-400 font-medium bg-emerald-500/5">Expanded</Badge>}
                            {node.timestamp !== undefined && videoId && (
                                <a
                                    href={`https://youtu.be/${videoId}?t=${Math.floor(Number(node.timestamp))}`}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    onClick={(e) => e.stopPropagation()}
                                    className="no-underline"
                                >
                                    <Badge variant="secondary" className="text-[10px] h-4 py-0 px-1.5 bg-red-500/10 hover:bg-red-500/20 text-red-400 border-red-500/30 flex items-center gap-1 cursor-pointer transition-colors">
                                        <LucideIcons.Play className="w-2 h-2 fill-current" />
                                        {Math.floor(Number(node.timestamp) / 60)}:{(Number(node.timestamp) % 60).toString().padStart(2, '0')}
                                    </Badge>
                                </a>
                            )}
                            {masteryInfo && (
                                <div className="flex items-center gap-1.5 flex-wrap">
                                    {masteryInfo.isDueForReview && (
                                        <Badge
                                            variant="outline"
                                            onClick={(e) => {
                                                e.stopPropagation();
                                                if (masteryInfo.conceptId && onOpenConceptMastery) {
                                                    onOpenConceptMastery(masteryInfo.conceptId);
                                                }
                                            }}
                                            className="text-[10px] h-4 py-0 px-1.5 border-amber-500/40 text-amber-300 font-medium bg-amber-500/10 cursor-pointer hover:bg-amber-500/20"
                                        >
                                            Review due
                                        </Badge>
                                    )}
                                    {masteryInfo.needsPractice && (
                                        <Badge
                                            variant="outline"
                                            onClick={(e) => {
                                                e.stopPropagation();
                                                if (masteryInfo.conceptId && onOpenConceptMastery) {
                                                    onOpenConceptMastery(masteryInfo.conceptId);
                                                }
                                            }}
                                            className="text-[10px] h-4 py-0 px-1.5 border-rose-500/40 text-rose-300 font-medium bg-rose-500/10 cursor-pointer hover:bg-rose-500/20"
                                        >
                                            Needs practice
                                        </Badge>
                                    )}
                                    {masteryInfo.masteryScore > 0 && (
                                        <Badge
                                            variant="outline"
                                            onClick={(e) => {
                                                e.stopPropagation();
                                                if (masteryInfo.conceptId && onOpenConceptMastery) {
                                                    onOpenConceptMastery(masteryInfo.conceptId);
                                                }
                                            }}
                                            className={cn(
                                                "text-[10px] h-4 py-0 px-1.5 font-medium cursor-pointer transition-colors",
                                                masteryInfo.masteryScore >= 0.85
                                                    ? "border-emerald-500/40 text-emerald-300 bg-emerald-500/10 hover:bg-emerald-500/20"
                                                    : "border-blue-500/40 text-blue-300 bg-blue-500/10 hover:bg-blue-500/20"
                                            )}
                                        >
                                            {Math.round(masteryInfo.masteryScore * 100)}%
                                        </Badge>
                                    )}
                                </div>
                            )}
                        </div>
                    </div>
                </div>

                <p className="text-sm text-zinc-400 leading-relaxed mb-6 flex-grow group-hover/item:text-zinc-300 transition-colors break-words whitespace-pre-wrap">
                    {cleanCitations(node.description)}
                </p>


                {!isSynthesisMode && (
                    <div className="flex items-center justify-between mt-auto pt-4 border-t border-white/5 w-full">
                        <div className="flex items-center gap-0.5 shrink-0">
                                <Tooltip>
                                    <TooltipTrigger asChild>
                                        <Button
                                            variant="ghost"
                                            size="icon"
                                            aria-label={existingExpansion ? `Open sub-map for ${cleanCitations(node.name)}` : `Generate sub-map for ${cleanCitations(node.name)}`}
                                            className={cn(
                                                "h-8 w-8 rounded-lg transition-all relative shrink-0",
                                                existingExpansion ? 'text-emerald-400 bg-emerald-500/10' : 'text-zinc-400 hover:text-violet-300 hover:bg-primary/10'
                                            )}
                                            onClick={(e) => {
                                                if (existingExpansion?.fullData && onOpenMap) {
                                                    onOpenMap(existingExpansion.fullData, existingExpansion.id);
                                                } else {
                                                    handleExpandClick(e);
                                                }
                                            }}
                                            disabled={isGeneratingMap || localIsGenerating || isGlobalBusy}
                                        >
                                            {isGeneratingMap || localIsGenerating ? <Loader2 className="h-4 w-4 animate-spin" /> : (
                                                <>
                                                    <Network className="h-4 w-4" />
                                                    {existingExpansion && (
                                                        <span className="absolute top-1.5 right-1.5 w-1.5 h-1.5 bg-emerald-500 rounded-full animate-pulse shadow-[0_0_5px_#10b981]" />
                                                    )}
                                                </>
                                            )}
                                        </Button>
                                    </TooltipTrigger>
                                    <TooltipContent><p>{existingExpansion ? 'Open Sub-Map' : 'Generate Sub-Map'}</p></TooltipContent>
                                </Tooltip>

                                {/* Visual Insight (Generate Image) UI entry point disabled in Phase 1 */}
                                {false && (
                                <Tooltip>
                                    <TooltipTrigger asChild>
                                        <Button variant="ghost" size="icon" aria-label={`Generate image for ${cleanCitations(node.name)}`} className="h-8 w-8 rounded-lg text-zinc-400 hover:text-pink-400 hover:bg-pink-400/10 transition-all shrink-0" onClick={handleImageClick}>
                                            <ImageIcon className="h-4 w-4" />
                                        </Button>
                                    </TooltipTrigger>
                                    <TooltipContent><p>Visual Insight</p></TooltipContent>
                                </Tooltip>
                                )}

                                <Tooltip>
                                    <TooltipTrigger asChild>
                                        <Button variant="ghost" size="icon" aria-label={`Start quiz for ${cleanCitations(node.name)}`} className="h-8 w-8 rounded-lg text-zinc-400 hover:text-emerald-400 hover:bg-emerald-400/10 transition-all shrink-0" onClick={handleQuizClick}>
                                            <BrainCircuit className="h-4 w-4" />
                                        </Button>
                                    </TooltipTrigger>
                                    <TooltipContent><p>Start Concept Quiz</p></TooltipContent>
                                </Tooltip>

                                <Tooltip>
                                    <TooltipTrigger asChild>
                                        <Button variant="ghost" size="icon" aria-label={`Practice questions for ${cleanCitations(node.name)}`} className="h-8 w-8 rounded-lg text-zinc-400 hover:text-orange-400 hover:bg-orange-400/10 transition-all shrink-0" onClick={(e) => {
                                            e.stopPropagation();
                                            onPracticeClick(node.name);
                                        }}>
                                            <LucideIcons.Swords className="h-4 w-4" />
                                        </Button>
                                    </TooltipTrigger>
                                    <TooltipContent><p>Practice Questions</p></TooltipContent>
                                </Tooltip>

                                <Tooltip>
                                    <TooltipTrigger asChild>
                                        <Button variant="ghost" size="icon" aria-label={`Ask AI about ${cleanCitations(node.name)}`} className="h-8 w-8 rounded-lg text-zinc-400 hover:text-blue-400 hover:bg-blue-400/10 transition-all shrink-0" onClick={handleChatClick}>
                                            <MessageCircle className="h-4 w-4" />
                                        </Button>
                                    </TooltipTrigger>
                                    <TooltipContent><p>Ask AI Assistant</p></TooltipContent>
                                </Tooltip>

                                <Tooltip>
                                    <TooltipTrigger asChild>
                                        <Button variant="ghost" size="icon" aria-label={isCopied ? 'Copied' : `Copy ${cleanCitations(node.name)}`} className="h-8 w-8 rounded-lg text-zinc-400 hover:text-amber-400 hover:bg-amber-400/10 transition-all shrink-0" onClick={handleCopy}>
                                            {isCopied ? <Check className="h-4 w-4 text-emerald-400" /> : <Copy className="h-4 w-4" />}
                                        </Button>
                                    </TooltipTrigger>
                                    <TooltipContent><p>{isCopied ? 'Copied!' : 'Copy Context'}</p></TooltipContent>
                                </Tooltip>
                        </div>

                        <Button
                            onClick={(e) => {
                                e.stopPropagation();
                                onSubCategoryClick(node);
                            }}
                            variant="ghost"
                            className="h-8 py-0 px-3 text-xs font-bold text-zinc-400 hover:text-white hover:bg-white/5 rounded-full group-hover/item:bg-primary/20 group-hover/item:text-violet-300 transition-all flex items-center gap-1 shrink-0"
                        >
                            More <ArrowRight className="w-3 h-3 group-hover/item:translate-x-1 transition-transform" />
                        </Button>
                    </div>
                )}
            </div>
        </Card >
    );
});
