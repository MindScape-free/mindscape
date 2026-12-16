'use client';

import { CanvasActionIcon, CanvasActionLabel } from '@/components/mind-map/canvas-action-icons';

import { memo } from 'react';
import {
    Minimize2,
    Maximize2,
    Check,
    Save,
    Loader2,
    FileText,
    Pin,
    Globe,
    EyeOff,
} from 'lucide-react';
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Button } from '@/components/ui/button';
import {
    Tooltip,
    TooltipContent,
    TooltipTrigger,
} from '@/components/ui/tooltip';
import { MindMapStatus } from '@/hooks/use-mind-map-stack';
import { cn } from '@/lib/utils';

interface MindMapToolbarProps {
    presentation?: 'canvas' | 'tour';
    isAllExpanded: boolean;
    onToggleExpandAll: () => void;
    isCopied: boolean;
    onCopyPath: () => void;
    isSaved: boolean;
    hasUnsavedChanges?: boolean;
    onSave: () => void;
    onOpenAiContent: () => void;
    onOpenNestedMaps: () => void;
    onOpenGallery: () => void;
    onDuplicate: () => void;
    isDuplicating: boolean;
    onRegenerate: () => void;
    isRegenerating: boolean;
    canRegenerate: boolean;
    nestedExpansionsCount: number;
    imagesCount: number;
    generatingImageCount?: number;
    viewMode: 'accordion' | 'map' | 'roadmap';
    onViewModeChange: (mode: 'accordion' | 'map' | 'roadmap') => void;
    onPublish: () => void;
    onUnpublish?: () => void;
    onViewInCommunity?: () => void;
    isPublishing: boolean;
    isPublic: boolean;
    isReadOnlyPublicView?: boolean;
    isCompare?: boolean;
    onStartGlobalQuiz?: () => void;
    onOpenSummary?: () => void;
    isSummarizing?: boolean;
    isSharing?: boolean;
    status?: MindMapStatus;
    useFileAware?: boolean;
    onToggleFileAware?: () => void;
    hasSourceFile?: boolean;
    hasFileContext?: boolean;
    onViewSource?: () => void;
    pinnedMessagesCount?: number;
    onOpenPinnedMessages?: () => void;
}

export const MindMapToolbar = memo(({
    presentation = 'canvas',
    isAllExpanded,
    onToggleExpandAll,
    isCopied,
    onCopyPath,
    isSaved,
    hasUnsavedChanges,
    onSave,
    onOpenAiContent,
    onOpenNestedMaps,
    onOpenGallery,
    onDuplicate,
    isDuplicating,
    onRegenerate,
    isRegenerating,
    canRegenerate,
    nestedExpansionsCount,
    imagesCount,
    generatingImageCount = 0,
    viewMode,
    onViewModeChange,
    onPublish,
    onUnpublish,
    onViewInCommunity,
    isPublishing,
    isPublic,
    isReadOnlyPublicView = false,
    isCompare = false,
    onStartGlobalQuiz,
    onOpenSummary,
    isSummarizing,
    isSharing = false,
    status = 'idle',
    useFileAware = false,
    onToggleFileAware,
    hasSourceFile = false,
    hasFileContext = hasSourceFile,
    onViewSource,
    pinnedMessagesCount = 0,
    onOpenPinnedMessages,
}: MindMapToolbarProps) => {
    // Helper to determine if interaction should be disabled
    const isBusy = status !== 'idle' || isPublishing;
    const isSyncing = status === 'syncing';
    const isTour = presentation === 'tour';

    return (
        <div className={isTour ? "w-full" : "fixed top-[var(--canvas-toolbar-top)] left-0 right-0 z-50 px-2 sm:px-4 flex justify-center pointer-events-none"}>
            <div
                role="toolbar"
                aria-label="Mind map toolbar"
                className={cn("pointer-events-auto neural-glass p-1.5 rounded-2xl inline-flex items-center justify-start shadow-2xl border border-white/[0.12] ring-1 ring-black/45", isTour ? "w-full flex-wrap gap-x-1 gap-y-2 overflow-visible p-2 sm:p-2.5" : "max-w-full gap-1 overflow-x-auto no-scrollbar sm:gap-1.5")}
            >

                {/* 1. LEFT SECTION: View & Navigation */}
                <div className={isTour ? "flex shrink-0 items-center gap-1 rounded-xl bg-white/[0.04] px-1" : "flex shrink-0 items-center gap-1 pr-2 sm:pr-3 border-r border-white/10"}>

                    {/* View Mode Toggle */}
                    {!isCompare && (
                        <div className="flex items-center bg-black/35 rounded-xl p-0.5 border border-white/[0.08] shadow-inner">
                            <Tooltip>
                                <TooltipTrigger asChild>
                                    <Button
                                        variant="ghost"
                                        size="icon"
                                        aria-label="Explore View"
                                        aria-pressed={viewMode === 'accordion'}
                                        onClick={() => onViewModeChange('accordion')}
                                        className={cn(
                                            "h-8 w-auto gap-1.5 px-2 rounded-lg text-xs font-semibold transition-all",
                                            viewMode === 'accordion' ? "bg-white/[0.12] text-white shadow-sm" : "text-zinc-400 hover:text-zinc-100"
                                        )}
                                    >
                                        <CanvasActionIcon.Explore className="hidden h-4 w-4 min-[400px]:block" aria-hidden="true" /> Explore View
                                    </Button>
                                </TooltipTrigger>
                                <TooltipContent><p>Explore View</p></TooltipContent>
                            </Tooltip>

                            <div className={isTour ? "inline-flex" : "inline-flex"}>
                                <Tooltip>
                                    <TooltipTrigger asChild>
                                        <Button
                                            variant="ghost"
                                            size="icon"
                                            aria-label="Branch View"
                                            aria-pressed={viewMode === 'map'}
                                            onClick={() => onViewModeChange('map')}
                                            className={cn(
                                                "h-8 w-auto gap-1.5 px-2 rounded-lg text-xs font-semibold transition-all",
                                                viewMode === 'map' ? "bg-purple-500/20 text-purple-400 shadow-sm" : "text-zinc-400 hover:text-zinc-100"
                                            )}
                                        >
                                            <CanvasActionIcon.Branch className="hidden h-4 w-4 min-[400px]:block" aria-hidden="true" /> Branch View
                                        </Button>
                                    </TooltipTrigger>
                                    <TooltipContent><p>Branch View</p></TooltipContent>
                                </Tooltip>
                            </div>

                        </div>
                    )}

                    {/* Keep bulk expansion visible beside the view switcher, including on phones. */}
                    <Tooltip>
                        <TooltipTrigger asChild>
                            <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                onClick={onToggleExpandAll}
                                className="h-9 min-w-[5.35rem] shrink-0 gap-1.5 rounded-xl px-2 text-xs font-semibold text-zinc-300 hover:bg-white/10 hover:text-white sm:min-w-[6.75rem] sm:px-2.5"
                            >
                                {isAllExpanded
                                    ? <Minimize2 className="hidden h-4 w-4 sm:block" aria-hidden="true" />
                                    : <Maximize2 className="hidden h-4 w-4 sm:block" aria-hidden="true" />}
                                {isAllExpanded ? 'Collapse All' : 'Expand All'}
                            </Button>
                        </TooltipTrigger>
                        <TooltipContent><p>{isAllExpanded ? 'Collapse All' : 'Expand All'}</p></TooltipContent>
                    </Tooltip>
                </div>

                {/* Keep tour controls in one wrapping flow rather than wrapping whole sections. */}
                {/* 2. CENTER SECTION: AI Creation Studio (Highlighted) */}
                <div className={isTour ? "contents" : "flex shrink-0 items-center gap-1 px-1 sm:gap-2 sm:px-2"}>

                    {(!isCompare && onStartGlobalQuiz) && (
                        <Button
                            variant="ghost"
                            size="sm"
                            aria-label={CanvasActionLabel.Quiz}
                            title={CanvasActionLabel.Quiz}
                            onClick={onStartGlobalQuiz}
                            className={cn(isTour ? "px-3" : "px-2 sm:px-3", "inline-flex h-9 gap-1.5 text-xs font-semibold rounded-xl bg-sky-500/12 text-sky-300 border border-sky-500/25 hover:bg-sky-500/20 transition-all active:scale-95")}
                        >
                            <CanvasActionIcon.Quiz className="h-4 w-4" />
                            <span className={isTour ? "inline" : "hidden sm:inline"}>{CanvasActionLabel.Quiz}</span>
                        </Button>
                    )}

                    {/* The compact button stays available on phones. */}
                    {onOpenSummary && (
                        <Button
                            variant="ghost"
                            size="sm"
                            aria-label={CanvasActionLabel.MapSummary}
                            title={CanvasActionLabel.MapSummary}
                            onClick={onOpenSummary}
                            disabled={isSummarizing || isBusy}
                            className={cn(isTour ? "px-3" : "px-2 sm:px-3", "inline-flex h-9 gap-1.5 text-xs font-semibold rounded-xl bg-emerald-500/12 text-emerald-300 border border-emerald-500/25 hover:bg-emerald-500/20 transition-all active:scale-95")}
                        >
                            {isSummarizing ? <Loader2 className="h-4 w-4 animate-spin" /> : <CanvasActionIcon.MapSummary className="h-4 w-4" />}
                            <span className={isTour ? "inline" : "hidden sm:inline"}>{CanvasActionLabel.MapSummary}</span>
                        </Button>
                    )}

                    {/* File Aware Toggle - HIGHLIGHTED GOLD/YELLOW - Hidden on small mobile */}
                    {hasFileContext && onToggleFileAware && (
                        <div className={isTour ? "block" : "hidden sm:block"}>
                            <Tooltip>
                                <TooltipTrigger asChild>
                                    <Button
                                        variant="ghost"
                                        size="sm"
                                        aria-pressed={useFileAware}
                                        title={useFileAware ? 'AI is using uploaded file as context' : 'AI is using general knowledge'}
                                        onClick={onToggleFileAware}
                                        className={cn(
                                            "h-9 gap-1.5 text-xs font-semibold px-3 rounded-xl transition-all active:scale-95",
                                            useFileAware
                                                ? "bg-amber-500/15 text-amber-300 border border-amber-500/35 hover:bg-amber-500/25"
                                                : "bg-white/[0.04] text-zinc-400 border border-white/[0.08] hover:bg-white/[0.08] hover:text-zinc-200"
                                        )}
                                    >
                                        <CanvasActionIcon.SourceContext className={cn("h-4 w-4", useFileAware && "text-amber-400 animate-pulse")} />
                                        {useFileAware ? 'Source-aware: on' : 'Source-aware: off'}
                                    </Button>
                                </TooltipTrigger>
                                <TooltipContent>
                                    <p>{useFileAware ? 'AI is using uploaded file as context' : 'AI is using general knowledge'}</p>
                                </TooltipContent>
                            </Tooltip>
                        </div>
                    )}

                    {/* View Source File - BLUE - Hidden on small mobile */}
                    {hasSourceFile && onViewSource && (
                        <div className={isTour ? "block" : "hidden md:block"}>
                            <Tooltip>
                                <TooltipTrigger asChild>
                                    <Button
                                        variant="ghost"
                                        size="sm"
                                        onClick={onViewSource}
                                        className="h-9 gap-1.5 text-xs font-semibold px-3 rounded-xl bg-blue-500/12 text-blue-300 border border-blue-500/25 hover:bg-blue-500/20 transition-all active:scale-95"
                                    >
                                        <FileText className="h-4 w-4" />
                                        Source
                                    </Button>
                                </TooltipTrigger>
                                <TooltipContent><p>View uploaded source file</p></TooltipContent>
                            </Tooltip>
                        </div>
                    )}
                </div>

                {/* 3. RIGHT SECTION: Actions & Tools */}
                <div className={isTour ? "contents" : "flex items-center gap-1 pl-2 sm:pl-3 border-l border-white/10"}>

                    {/* View Tools Group - Hidden on very small screens */}
                    <div className={isTour ? "contents" : "hidden sm:flex items-center gap-1 mr-1 sm:mr-2"}>
                        {(viewMode === 'accordion' || isCompare) && (
                            <>
                                {viewMode === 'accordion' && (
                                    <Tooltip>
                                        <TooltipTrigger asChild>
                                            <Button variant="ghost" size="icon" aria-label="Data View" onClick={onOpenAiContent} className="h-9 w-9 rounded-xl hover:bg-white/10 text-zinc-400 hover:text-blue-400">
                                                <CanvasActionIcon.DataView className="h-4 w-4" />
                                            </Button>
                                        </TooltipTrigger>
                                        <TooltipContent><p>Data View</p></TooltipContent>
                                    </Tooltip>
                                )}
                            </>
                        )}
                    </div>

                    <Tooltip>
                        <TooltipTrigger asChild>
                            <Button variant="ghost" size="icon" aria-label={`Nested Maps${nestedExpansionsCount > 0 ? ` (${nestedExpansionsCount})` : ''}`} onClick={onOpenNestedMaps} className="h-9 w-9 rounded-xl hover:bg-white/10 text-zinc-400 hover:text-purple-400 relative">
                                <CanvasActionIcon.NestedMaps className="h-4 w-4" />
                                {nestedExpansionsCount > 0 && (
                                    <span className="absolute -top-1 -right-1 flex h-4 w-4 items-center justify-center rounded-full bg-purple-600 text-[10px] font-bold text-white">
                                        {nestedExpansionsCount}
                                    </span>
                                )}
                            </Button>
                        </TooltipTrigger>
                        <TooltipContent><p>Nested Maps</p></TooltipContent>
                    </Tooltip>

                    <Tooltip>
                        <TooltipTrigger asChild>
                            <Button variant="ghost" size="icon" onClick={onOpenGallery}
                                aria-label={`Image Gallery${imagesCount > 0 ? ` (${imagesCount})` : ''}${generatingImageCount ? `, ${generatingImageCount} generating` : ''}`}
                                className="relative h-9 w-9 shrink-0 rounded-xl text-zinc-400 hover:bg-white/10 hover:text-pink-400">
                                <CanvasActionIcon.Gallery className="h-4 w-4" aria-hidden="true" />
                                {generatingImageCount > 0 ? (
                                    <span className="absolute -right-0.5 -top-0.5 rounded-full bg-violet-700 p-0.5 text-white">
                                        <Loader2 className="h-3 w-3 motion-safe:animate-spin" aria-hidden="true" />
                                    </span>
                                ) : imagesCount > 0 && (
                                    <span aria-hidden="true" className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-pink-600 px-0.5 text-[10px] font-bold text-white">{imagesCount}</span>
                                )}
                            </Button>
                        </TooltipTrigger>
                        <TooltipContent><p>{generatingImageCount ? 'Image Gallery: generating in background' : 'Image Gallery'}</p></TooltipContent>
                    </Tooltip>

                    {/* Divider between tools and actions */}
                    {!isTour && <div aria-hidden="true" className="hidden sm:block h-6 w-px bg-white/10 mr-1" />}

                    {/* Primary Actions - Always visible */}
                    {(viewMode === 'accordion' || isCompare) && (
                        <Tooltip>
                            <TooltipTrigger asChild>
                                <Button
                                    variant="ghost"
                                    size="icon"
                                    aria-label={isCopied ? 'Link copied' : 'Share Link'}
                                    onClick={onCopyPath}
                                    className="h-9 w-9 rounded-xl hover:bg-white/10 text-zinc-400 hover:text-emerald-400"
                                >
                                    {isCopied ? <Check className="h-4 w-4" /> : (isSharing ? <Loader2 className="h-4 w-4 animate-spin" /> : <CanvasActionIcon.ShareLink className="h-4 w-4" />)}
                                </Button>
                            </TooltipTrigger>
                            <TooltipContent><p>Share Link</p></TooltipContent>
                        </Tooltip>
                    )}

                    {(isSaved && hasUnsavedChanges && !isReadOnlyPublicView) && (
                        <Tooltip>
                            <TooltipTrigger asChild>
                                <Button
                                    variant="ghost"
                                    size="icon"
                                    aria-label={isSyncing ? 'Saving map' : 'Save Map'}
                                    onClick={onSave}
                                    disabled={isBusy}
                                    className="h-9 w-9 rounded-xl hover:bg-white/10 text-zinc-400 hover:text-white"
                                >
                                    {isSyncing ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
                                </Button>
                            </TooltipTrigger>
                            <TooltipContent><p>{isSyncing ? 'Saving...' : 'Save Map'}</p></TooltipContent>
                        </Tooltip>
                    )}

                    {(!isSaved && !isReadOnlyPublicView) && (
                        <Tooltip>
                            <TooltipTrigger asChild>
                                <Button
                                    variant="default"
                                    size="icon"
                                    aria-label={isSyncing ? 'Saving map' : 'Save Map'}
                                    onClick={onSave}
                                    disabled={isBusy}
                                    className="h-9 w-9 rounded-xl bg-primary hover:bg-primary/90 text-white shadow-lg shadow-primary/20"
                                >
                                    {isSyncing ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
                                </Button>
                            </TooltipTrigger>
                            <TooltipContent><p>Save Map</p></TooltipContent>
                        </Tooltip>
                    )}

                    {isSaved && (
                        <Tooltip>
                            <TooltipTrigger asChild>
                                <Button
                                    variant="ghost"
                                    size="icon"
                                    aria-label="Make a copy"
                                    onClick={onDuplicate}
                                    disabled={isBusy || isDuplicating}
                                    className={cn(
                                        "h-9 w-9 rounded-xl transition-all hover:scale-105 active:scale-95 disabled:opacity-50",
                                        isPublic 
                                          ? "bg-amber-500/10 text-amber-400 border border-amber-500/20 hover:bg-amber-500/20" 
                                          : "hover:bg-white/10 text-zinc-400 hover:text-white"
                                    )}
                                >
                                    {isDuplicating ? <Loader2 className="h-4 w-4 animate-spin" /> : <CanvasActionIcon.CopyMap className="h-4 w-4" />}
                                </Button>
                            </TooltipTrigger>
                            <TooltipContent><p>Make a copy</p></TooltipContent>
                        </Tooltip>
                    )}

                    {isPublic && onUnpublish && !isReadOnlyPublicView ? (
                        <DropdownMenu>
                            <Tooltip>
                                <TooltipTrigger asChild>
                                    <DropdownMenuTrigger asChild>
                                        <Button
                                            variant="ghost"
                                            size="icon"
                                            aria-label="Community publication options"
                                            disabled={isBusy || isPublishing}
                                            className="h-9 w-9 rounded-xl transition-all hover:scale-105 active:scale-95 disabled:opacity-50 bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 hover:bg-emerald-500/20"
                                        >
                                            {isPublishing ? <Loader2 className="h-4 w-4 animate-spin" /> : <Globe className="h-4 w-4" />}
                                        </Button>
                                    </DropdownMenuTrigger>
                                </TooltipTrigger>
                                <TooltipContent><p>Published in Community</p></TooltipContent>
                            </Tooltip>
                            <DropdownMenuContent align="end" className="w-48">
                                <DropdownMenuItem
                                    onClick={onViewInCommunity || onPublish}
                                    className="cursor-pointer text-xs font-semibold gap-2 text-emerald-400 focus:text-emerald-300"
                                >
                                    <Globe className="h-4 w-4" />
                                    <span>View in Community</span>
                                </DropdownMenuItem>
                                <DropdownMenuItem
                                    onClick={onUnpublish}
                                    className="cursor-pointer text-xs font-semibold gap-2 text-red-400 focus:text-red-300 focus:bg-red-500/10"
                                >
                                    <EyeOff className="h-4 w-4" />
                                    <span>Unpublish</span>
                                </DropdownMenuItem>
                            </DropdownMenuContent>
                        </DropdownMenu>
                    ) : (
                        <Tooltip>
                            <TooltipTrigger asChild>
                                <Button
                                    variant="ghost"
                                    size="icon"
                                    aria-label={isPublic ? 'View in Community' : 'Publish to Community'}
                                    onClick={isPublic ? (onViewInCommunity || onPublish) : onPublish}
                                    disabled={isBusy || isPublishing || !isSaved || (isReadOnlyPublicView && !isPublic)}
                                    className={cn(
                                        "h-9 w-9 rounded-xl transition-all hover:scale-105 active:scale-95 disabled:opacity-50",
                                        isPublic
                                            ? "bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 hover:bg-emerald-500/20"
                                            : "hover:bg-white/10 text-zinc-400 hover:text-emerald-400"
                                    )}
                                >
                                    {isPublishing ? <Loader2 className="h-4 w-4 animate-spin" /> : (isPublic ? <Globe className="h-4 w-4" /> : <CanvasActionIcon.Publish className="h-4 w-4" />)}
                                </Button>
                            </TooltipTrigger>
                            <TooltipContent><p>{isPublic ? 'View in Community' : 'Publish'}</p></TooltipContent>
                        </Tooltip>
                    )}

                    {/* Pin Button */}
                    <Tooltip>
                        <TooltipTrigger asChild>
                            <Button
                                variant="ghost"
                                size="icon"
                                aria-label={`Pinned Messages${pinnedMessagesCount > 0 ? ` (${pinnedMessagesCount})` : ''}`}
                                onClick={onOpenPinnedMessages}
                                className="h-9 w-9 rounded-xl hover:bg-white/10 text-zinc-400 hover:text-amber-400 relative"
                            >
                                <Pin className="h-4 w-4" />
                                {pinnedMessagesCount > 0 && (
                                    <span className="absolute -top-1 -right-1 flex h-4 w-4 items-center justify-center rounded-full bg-amber-600 text-[10px] font-bold text-white">
                                        {pinnedMessagesCount > 99 ? '99+' : pinnedMessagesCount}
                                    </span>
                                )}
                            </Button>
                        </TooltipTrigger>
                        <TooltipContent><p>Pinned Messages</p></TooltipContent>
                    </Tooltip>


                    {/* System Status - Hidden on mobile */}
                    <div className={isTour ? "contents" : "hidden sm:flex items-center gap-1 ml-1 pl-2 border-l border-white/10"}>
                        {canRegenerate && (
                            <Tooltip>
                                <TooltipTrigger asChild>
                                    <Button
                                        variant="ghost"
                                        size="icon"
                                        aria-label="Regenerate mind map"
                                        onClick={onRegenerate}
                                        disabled={isRegenerating || isBusy}
                                        className="h-8 w-8 rounded-lg hover:bg-white/10 text-zinc-400 hover:text-red-400 disabled:opacity-50"
                                    >
                                        {isRegenerating ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <CanvasActionIcon.RegenerateMap className="h-3.5 w-3.5" />}
                                    </Button>
                                </TooltipTrigger>
                                <TooltipContent><p>Regenerate</p></TooltipContent>
                            </Tooltip>
                        )}
                    </div>

                </div>
            </div>
        </div>
    );
});
MindMapToolbar.displayName = 'MindMapToolbar';
