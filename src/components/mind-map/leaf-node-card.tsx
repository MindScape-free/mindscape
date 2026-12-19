'use client';

import { CanvasActionIcon, CanvasActionLabel } from '@/components/mind-map/canvas-action-icons';
import { ViewDetailsMenu } from './view-details-menu';
import actionStyles from './node-action-appearance.module.css';
import { NodeEditMenu, type OpenNodeEdit } from './node-edit-controls';

import React, { memo } from 'react';
import { resolveMapIcon } from './map-icons';
import {
    FileText,
    Play,
    Loader2,
    Copy,
    Check,
} from 'lucide-react';
import { Card } from '@/components/ui/card';
import { buildPracticeScope, type PracticeScope } from '@/lib/practice-scope';
import { AskInChatMenu } from './ask-in-chat-menu';
import styles from './leaf-node-card.module.css';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import {
    Tooltip,
    TooltipContent,
    TooltipTrigger,
} from '@/components/ui/tooltip';
import { cn, cleanCitations } from '@/lib/utils';
import { SubCategory, MindMapData, type ExplanationMode } from '@/types/mind-map';
import { useToast } from '@/hooks/use-toast';
import { useState } from 'react';

interface LeafNodeCardProps {
    isStreamingPreview?: boolean;
    onEditNode?: OpenNodeEdit;
    node: SubCategory;
    onSubCategoryClick: (subCategory: SubCategory, mode?: ExplanationMode, trigger?: HTMLElement | null) => void;
    onGenerateImage: (subCategory: SubCategory) => void;
    onExplainInChat: (message: string) => void;
    onGenerateNewMap: (topic: string, nodeId: string, contextPath: string, mode?: 'foreground' | 'background') => void | Promise<void>;
    isGeneratingMap: boolean;
    chatAncestors: readonly string[];
    nodeId: string;
    contextPath: string;
    existingExpansion?: any;
    onOpenMap?: (mapData: MindMapData, id: string) => void;
    onStartQuiz: (topic: string) => void;
    isGlobalBusy?: boolean;
    onPracticeClick: (scope: PracticeScope) => void;
    videoId?: string;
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
    isStreamingPreview = false,
    onEditNode,
    onSubCategoryClick,
    onGenerateImage,
    onExplainInChat,
    onGenerateNewMap,
    isGeneratingMap,
    chatAncestors,
    nodeId,
    contextPath,
    existingExpansion,
    onOpenMap,
    onStartQuiz,
    isGlobalBusy = false,
    onPracticeClick,
    videoId,
    masteryInfo,
    onOpenConceptMastery,
}: LeafNodeCardProps) {
    const Icon = resolveMapIcon(node.icon, FileText);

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
            data-live-node={isStreamingPreview ? nodeId : undefined}
            role={isStreamingPreview ? undefined : "button"}
            tabIndex={isStreamingPreview ? undefined : 0}
            className={cn(
                "group/item relative h-full rounded-2xl bg-[rgba(15,18,31,0.68)] backdrop-blur-md border hover:bg-[rgba(22,27,45,0.82)] hover:shadow-[0_14px_34px_-12px_rgba(0,0,0,0.7),0_0_28px_-8px_rgba(139,92,246,0.16)] transition-all duration-300 overflow-hidden flex flex-col focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                !isStreamingPreview && 'cursor-pointer',
                node.source === 'quiz'
                    ? "border-amber-500/35 border-l-2 border-l-amber-400/75 hover:border-amber-500/55"
                    : "border-white/[0.08] hover:border-primary/40"
            )}
            onClick={isStreamingPreview ? undefined : () => onSubCategoryClick(node)}
            onKeyDown={isStreamingPreview ? undefined : (e) => {
                if ((e.target as HTMLElement).closest('button, a')) return;
                if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    onSubCategoryClick(node);
                }
            }}
        >
            <div className="absolute inset-0 bg-gradient-to-br from-primary/5 to-transparent opacity-0 group-hover/item:opacity-100 transition-opacity duration-500" />

            <div className="relative z-10 min-w-0 p-3.5 sm:p-5 flex flex-col h-full">
                <div className="flex items-start gap-2.5 mb-2.5 sm:gap-4 sm:mb-4">
                    <div className={cn(
                        "flex-shrink-0 size-8 sm:size-10 flex items-center justify-center rounded-xl border transition-all duration-500 group-hover/item:scale-110",
                        node.source === 'quiz'
                            ? "bg-amber-500/10 border-amber-500/30 text-amber-400 group-hover/item:bg-amber-500 group-hover/item:text-white"
                            : "bg-primary/10 border-primary/20 text-primary group-hover/item:bg-primary group-hover/item:text-white"
                    )}>
                        <Icon className="h-5 w-5" />
                    </div>
                    <div className="flex-1 min-w-0">
                        <h4 className="text-base font-semibold text-zinc-100 leading-snug [overflow-wrap:anywhere] group-hover/item:text-white transition-colors">
                            {cleanCitations(node.name)}
                        </h4>
                        <div className="flex flex-wrap items-center mt-1 gap-2">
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
                                        <Play className="w-2 h-2 fill-current" />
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

                <p className="text-sm text-zinc-300 sm:text-zinc-400 leading-relaxed mb-3 sm:mb-6 flex-grow group-hover/item:text-zinc-300 transition-colors break-words whitespace-pre-wrap">
                    {cleanCitations(node.description)}
                </p>


                {!isStreamingPreview && <div className={"mt-auto w-full border-t border-white/5 pt-2.5 sm:pt-4"}>
                    <div role="group" aria-label="Concept actions" className={cn(styles.actions, actionStyles.group)}>
                            <ViewDetailsMenu showMobileLabel className={styles.detailsAction} onSelect={(mode, trigger) => onSubCategoryClick(node, mode, trigger)} />
                            <Tooltip>
                                <TooltipTrigger asChild>
                                    <Button
                                        variant="ghost"
                                        size="icon"
                                        data-node-action-state={existingExpansion?.fullData ? "linked" : undefined}
                                        aria-label={existingExpansion?.fullData && onOpenMap ? `Open sub-map for ${cleanCitations(node.name)}` : `Generate sub-map for ${cleanCitations(node.name)}`}
                                        className={cn(
                                            "h-8 w-8 rounded-xl transition-colors duration-300 relative shrink-0",
                                            existingExpansion ? 'text-emerald-400 bg-emerald-500/10' : 'bg-white/5 text-zinc-400 hover:text-violet-300 hover:bg-primary/10'
                                        )}
                                        onClick={(e) => {
                                            e.stopPropagation();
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
                                                {existingExpansion?.fullData && onOpenMap ? <CanvasActionIcon.OpenSubMap className="h-4 w-4" /> : <CanvasActionIcon.SubMap className="h-4 w-4" />}
                                                {existingExpansion && (
                                                    <span className="absolute top-1.5 right-1.5 w-1.5 h-1.5 bg-emerald-500 rounded-full" aria-hidden="true" />
                                                )}
                                            </>
                                        )}
                                    </Button>
                                </TooltipTrigger>
                                <TooltipContent><p>{existingExpansion?.fullData && onOpenMap ? CanvasActionLabel.OpenSubMap : CanvasActionLabel.SubMap}</p></TooltipContent>
                            </Tooltip>

                            <Tooltip>
                                <TooltipTrigger asChild>
                                    <Button variant="ghost" size="icon" aria-label={`Generate image for ${cleanCitations(node.name)}`} className="h-8 w-8 rounded-xl bg-white/5 text-zinc-400 hover:text-pink-400 hover:bg-pink-400/10 transition-colors duration-300 shrink-0" onClick={handleImageClick}>
                                        <CanvasActionIcon.GenerateImage className="h-4 w-4" />
                                    </Button>
                                </TooltipTrigger>
                                <TooltipContent><p>{CanvasActionLabel.GenerateImage}</p></TooltipContent>
                            </Tooltip>

                            <Tooltip>
                                <TooltipTrigger asChild>
                                    <Button variant="ghost" size="icon" aria-label={`Q&A for ${cleanCitations(node.name)}`} className="h-8 w-8 rounded-xl bg-white/5 text-zinc-400 hover:text-orange-400 hover:bg-orange-400/10 transition-colors duration-300 shrink-0" onClick={(e) => {
                                        e.stopPropagation();
                                        onPracticeClick(buildPracticeScope('Concept', node, chatAncestors));
                                    }}>
                                        <CanvasActionIcon.Practice className="h-4 w-4" />
                                    </Button>
                                </TooltipTrigger>
                                <TooltipContent><p>{CanvasActionLabel.Practice}</p></TooltipContent>
                            </Tooltip>

                            <Tooltip>
                                <TooltipTrigger asChild>
                                    <Button variant="ghost" size="icon" aria-label={`Start quiz for ${cleanCitations(node.name)}`} className="h-8 w-8 rounded-xl bg-white/5 text-zinc-400 hover:text-emerald-400 hover:bg-emerald-400/10 transition-colors duration-300 shrink-0" onClick={handleQuizClick}>
                                        <CanvasActionIcon.Quiz className="h-4 w-4" />
                                    </Button>
                                </TooltipTrigger>
                                <TooltipContent><p>{CanvasActionLabel.Quiz}</p></TooltipContent>
                            </Tooltip>

                            <AskInChatMenu topic={node.name} ancestors={chatAncestors} onAsk={onExplainInChat} />

                            <Tooltip>
                                <TooltipTrigger asChild>
                                    <Button variant="ghost" size="icon" aria-label={isCopied ? 'Copied' : `Copy ${cleanCitations(node.name)}`} className="h-8 w-8 rounded-xl bg-white/5 text-zinc-400 hover:text-amber-400 hover:bg-amber-400/10 transition-colors duration-300 shrink-0" onClick={handleCopy}>
                                        {isCopied ? <Check className="h-4 w-4 text-emerald-400" /> : <Copy className="h-4 w-4" />}
                                    </Button>
                                </TooltipTrigger>
                                <TooltipContent><p>{isCopied ? 'Copied!' : 'Copy Context'}</p></TooltipContent>
                            </Tooltip>

                            <NodeEditMenu nodeId={node.id} onEdit={onEditNode} className={styles.editAction} />
                    </div>
                </div>}
            </div>
        </Card >
    );
});
