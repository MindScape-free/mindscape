'use client';

import { memo } from 'react';
import {
    Zap,
    Minimize2,
    Maximize2,
    Check,
    Share2,
    Save,
    Rocket,
    Library,
    Network,
    Image as ImageIcon,
    Loader2,
    RefreshCw,
    Copy,
    Table,
    Layers,
    BookOpen,
    BrainCircuit,
    Sparkles,
    FileText,
    Pin,
    Globe,
    EyeOff,
} from 'lucide-react';
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
} from '@/components/ui/select';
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
import { languages } from '@/lib/languages';
import { MindMapStatus } from '@/hooks/use-mind-map-stack';
import { cn } from '@/lib/utils';

interface MindMapToolbarProps {
    languageUI: string;
    onLanguageChange: (lang: string) => void;
    isTranslating: boolean;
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
    onViewSource?: () => void;
    pinnedMessagesCount?: number;
    onOpenPinnedMessages?: () => void;
    isSynthesisMode?: boolean;
    onToggleSynthesis?: () => void;
    dueReviewCount?: number;
    hasNoSchedules?: boolean;
    totalSchedulesCount?: number;
    onOpenReviewDrawer?: () => void;
}

export const MindMapToolbar = memo(({
    languageUI,
    onLanguageChange,
    isTranslating,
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
    onViewSource,
    pinnedMessagesCount = 0,
    onOpenPinnedMessages,
    isSynthesisMode = false,
    onToggleSynthesis,
    dueReviewCount = 0,
    hasNoSchedules = false,
    totalSchedulesCount: _totalSchedulesCount = 0,
    onOpenReviewDrawer,
}: MindMapToolbarProps) => {
    // Helper to determine if interaction should be disabled
    const isBusy = status !== 'idle' || isTranslating || isPublishing;
    const isSyncing = status === 'syncing';

    return (
        <div className="fixed top-[78px] left-0 right-0 z-50 transition-all duration-300 px-2 sm:px-4 flex justify-center pointer-events-none">
            <div
                role="toolbar"
                aria-label="Mind map toolbar"
                className="pointer-events-auto neural-glass p-1.5 rounded-2xl inline-flex max-w-[calc(100vw-1rem)] overflow-x-auto no-scrollbar items-center justify-start sm:justify-center gap-1 sm:gap-1.5 shadow-2xl border border-white/[0.12] ring-1 ring-black/45"
            >

                {/* 1. LEFT SECTION: View & Navigation */}
                <div className="flex items-center gap-1 pr-2 sm:pr-3 border-r border-white/10">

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
                                            "h-8 w-8 rounded-lg transition-all",
                                            viewMode === 'accordion' ? "bg-white/[0.12] text-white shadow-sm" : "text-zinc-400 hover:text-zinc-100"
                                        )}
                                    >
                                        <Table className="w-4 h-4" />
                                    </Button>
                                </TooltipTrigger>
                                <TooltipContent><p>Explore View</p></TooltipContent>
                            </Tooltip>

                            <div className="hidden md:inline-flex">
                                <Tooltip>
                                    <TooltipTrigger asChild>
                                        <Button
                                            variant="ghost"
                                            size="icon"
                                            aria-label="Map View"
                                            aria-pressed={viewMode === 'map'}
                                            onClick={() => onViewModeChange('map')}
                                            className={cn(
                                                "h-8 w-8 rounded-lg transition-all",
                                                viewMode === 'map' ? "bg-purple-500/20 text-purple-400 shadow-sm" : "text-zinc-400 hover:text-zinc-100"
                                            )}
                                        >
                                            <Layers className="w-4 h-4" />
                                        </Button>
                                    </TooltipTrigger>
                                    <TooltipContent><p>Map View</p></TooltipContent>
                                </Tooltip>
                            </div>

                        </div>
                    )}

                    {/* Language Selector - Hidden on mobile */}
                    <div className="hidden lg:block">
                        {(viewMode === 'accordion' || isCompare) && (
                            <Select value={languageUI} onValueChange={onLanguageChange} disabled={isTranslating || isBusy}>
                                <SelectTrigger className="h-9 w-[62px] px-2 bg-black/35 border border-white/[0.09] text-xs rounded-xl hover:bg-white/[0.08] transition-all font-semibold text-zinc-200 disabled:opacity-50 text-center">
                                    <span className="w-full text-center">{(languages.find(l => l.code === languageUI)?.code || 'EN').toUpperCase()}</span>
                                </SelectTrigger>
                                <SelectContent className="z-[200] rounded-xl overflow-hidden min-w-[120px]">
                                    {languages.map(l => (
                                        <SelectItem key={l.code} value={l.code} className="text-xs font-space-grotesk">{l.name}</SelectItem>
                                    ))}
                                </SelectContent>
                            </Select>
                        )}
                    </div>

                    {/* Expand/Collapse - Hidden on mobile */}
                    <div className="hidden sm:block">
                        {(viewMode === 'accordion' || viewMode === 'map' || isCompare) && (
                            <Tooltip>
                                <TooltipTrigger asChild>
                                    <Button
                                        variant="ghost"
                                        size="icon"
                                        aria-label={isAllExpanded ? 'Collapse All' : 'Expand All'}
                                        onClick={onToggleExpandAll}
                                        className="h-9 w-9 rounded-xl hover:bg-white/10 text-zinc-400 hover:text-white"
                                    >
                                        {isAllExpanded ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
                                    </Button>
                                </TooltipTrigger>
                                <TooltipContent><p>{isAllExpanded ? 'Collapse All' : 'Expand All'}</p></TooltipContent>
                            </Tooltip>
                        )}
                    </div>
                </div>

                {/* 2. CENTER SECTION: AI Creation Studio (Highlighted) */}
                <div className="flex items-center gap-1 sm:gap-2 px-1 sm:px-2">

                    {/* Spaced Review Drawer Trigger */}
                    {onOpenReviewDrawer && (
                        <Tooltip>
                            <TooltipTrigger asChild>
                                <Button
                                    variant="ghost"
                                    size="sm"
                                    onClick={onOpenReviewDrawer}
                                    className={cn(
                                        "h-9 gap-1.5 text-xs font-semibold px-3 rounded-xl transition-all active:scale-95",
                                        hasNoSchedules
                                            ? "bg-violet-500/12 text-violet-300 border border-violet-500/25 hover:bg-violet-500/20"
                                            : (dueReviewCount && dueReviewCount > 0)
                                                ? "bg-emerald-500/15 text-emerald-300 border border-emerald-500/35 hover:bg-emerald-500/25 shadow-[0_0_16px_-4px_rgba(16,185,129,0.4)]"
                                                : "bg-white/[0.04] text-zinc-300 border border-white/[0.08] hover:bg-white/[0.09] hover:text-white"
                                    )}
                                >
                                    {hasNoSchedules ? (
                                        <>
                                            <Sparkles className="h-3.5 w-3.5 text-violet-400" />
                                            <span>Start practicing</span>
                                        </>
                                    ) : (dueReviewCount && dueReviewCount > 0) ? (
                                        <>
                                            <Zap className="h-3.5 w-3.5 text-emerald-400 fill-emerald-400 animate-pulse" />
                                            <span>Review Due: {dueReviewCount}</span>
                                        </>
                                    ) : (
                                        <>
                                            <Check className="h-3.5 w-3.5 text-emerald-400" />
                                            <span>All caught up</span>
                                        </>
                                    )}
                                </Button>
                            </TooltipTrigger>
                            <TooltipContent>
                                <p>
                                    {hasNoSchedules
                                        ? 'Start practicing with spaced retrieval'
                                        : (dueReviewCount && dueReviewCount > 0)
                                            ? `${dueReviewCount} concept review${dueReviewCount > 1 ? 's' : ''} due on this map`
                                            : 'All scheduled concept reviews on this map are up to date'}
                                </p>
                            </TooltipContent>
                        </Tooltip>
                    )}

                    {/* Quiz - Hidden on small mobile */}
                    {(!isCompare && onStartGlobalQuiz) && (
                        <Button
                            variant="ghost"
                            size="sm"
                            onClick={onStartGlobalQuiz}
                            className="hidden sm:flex h-9 gap-1.5 text-xs font-semibold px-3 rounded-xl bg-sky-500/12 text-sky-300 border border-sky-500/25 hover:bg-sky-500/20 transition-all active:scale-95"
                        >
                            <BrainCircuit className="h-4 w-4" />
                            <span className="hidden sm:inline">Quiz</span>
                        </Button>
                    )}

                    {/* Summarize - Hidden on small mobile */}
                    {onOpenSummary && (
                        <Button
                            variant="ghost"
                            size="sm"
                            onClick={onOpenSummary}
                            disabled={isSummarizing || isBusy}
                            className="hidden sm:flex h-9 gap-1.5 text-xs font-semibold px-3 rounded-xl bg-emerald-500/12 text-emerald-300 border border-emerald-500/25 hover:bg-emerald-500/20 transition-all active:scale-95"
                        >
                            {isSummarizing ? <Loader2 className="h-4 w-4 animate-spin" /> : <BookOpen className="h-4 w-4" />}
                            <span className="hidden sm:inline">Summary</span>
                        </Button>
                    )}

                    {/* File Aware Toggle - HIGHLIGHTED GOLD/YELLOW - Hidden on small mobile */}
                    {hasSourceFile && onToggleFileAware && (
                        <div className="hidden sm:block">
                            <Tooltip>
                                <TooltipTrigger asChild>
                                    <Button
                                        variant="ghost"
                                        size="sm"
                                        onClick={onToggleFileAware}
                                        className={cn(
                                            "h-9 gap-1.5 text-xs font-semibold px-3 rounded-xl transition-all active:scale-95",
                                            useFileAware
                                                ? "bg-amber-500/15 text-amber-300 border border-amber-500/35 hover:bg-amber-500/25"
                                                : "bg-white/[0.04] text-zinc-400 border border-white/[0.08] hover:bg-white/[0.08] hover:text-zinc-200"
                                        )}
                                    >
                                        <Sparkles className={cn("h-4 w-4", useFileAware && "text-amber-400 animate-pulse")} />
                                        {useFileAware ? 'Aware On' : 'Aware Off'}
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
                        <div className="hidden md:block">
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

                    {/* Knowledge Alchemy - UI entry point disabled in Phase 1 */}
                    {false && onToggleSynthesis && (
                        <div className="hidden sm:block">
                            <Tooltip>
                                <TooltipTrigger asChild>
                                    <Button
                                        variant="ghost"
                                        size="sm"
                                        onClick={onToggleSynthesis}
                                        className={cn(
                                            "h-9 gap-2 text-[10px] font-black font-orbitron uppercase tracking-widest px-3 rounded-xl transition-all active:scale-95 shadow-[0_0_10px_-4px_rgba(245,158,11,0.3)]",
                                            isSynthesisMode
                                                ? "bg-amber-500/20 text-amber-400 border border-amber-500/40 hover:bg-amber-500/30 scale-105"
                                                : "bg-white/5 text-zinc-500 border border-white/10 hover:bg-white/10 hover:text-amber-400/70"
                                        )}
                                    >
                                        <Zap className={cn("h-4 w-4", isSynthesisMode && "text-amber-400 animate-pulse")} />
                                        {isSynthesisMode ? 'Alchemy ON' : 'Alchemy'}
                                    </Button>
                                </TooltipTrigger>
                                <TooltipContent>
                                    <p>{isSynthesisMode ? 'Exit Knowledge Alchemy mode' : 'Enter Knowledge Alchemy mode to fuse concepts'}</p>
                                </TooltipContent>
                            </Tooltip>
                        </div>
                    )}
                </div>

                {/* 3. RIGHT SECTION: Actions & Tools */}
                <div className="flex items-center gap-1 pl-2 sm:pl-3 border-l border-white/10">

                    {/* View Tools Group - Hidden on very small screens */}
                    <div className="hidden sm:flex items-center gap-1 mr-1 sm:mr-2">
                        {(viewMode === 'accordion' || isCompare) && (
                            <>
                                {viewMode === 'accordion' && (
                                    <Tooltip>
                                        <TooltipTrigger asChild>
                                            <Button variant="ghost" size="icon" aria-label="Data View" onClick={onOpenAiContent} className="h-9 w-9 rounded-xl hover:bg-white/10 text-zinc-400 hover:text-blue-400">
                                                <Library className="h-4 w-4" />
                                            </Button>
                                        </TooltipTrigger>
                                        <TooltipContent><p>Data View</p></TooltipContent>
                                    </Tooltip>
                                )}

                                <Tooltip>
                                    <TooltipTrigger asChild>
                                        <Button variant="ghost" size="icon" aria-label={`Nested Maps${nestedExpansionsCount > 0 ? ` (${nestedExpansionsCount})` : ''}`} onClick={onOpenNestedMaps} className="h-9 w-9 rounded-xl hover:bg-white/10 text-zinc-400 hover:text-purple-400 relative">
                                            <Network className="h-4 w-4" />
                                            {nestedExpansionsCount > 0 && (
                                                <span className="absolute -top-1 -right-1 flex h-4 w-4 items-center justify-center rounded-full bg-purple-600 text-[10px] font-bold text-white">
                                                    {nestedExpansionsCount}
                                                </span>
                                            )}
                                        </Button>
                                    </TooltipTrigger>
                                    <TooltipContent><p>Nested Maps</p></TooltipContent>
                                </Tooltip>

                                {viewMode === 'accordion' && (
                                    <Tooltip>
                                        <TooltipTrigger asChild>
                                            <Button variant="ghost" size="icon" aria-label={`Image Gallery${imagesCount > 0 ? ` (${imagesCount})` : ''}`} onClick={onOpenGallery} className="h-9 w-9 rounded-xl hover:bg-white/10 text-zinc-400 hover:text-pink-400 relative">
                                                <ImageIcon className="h-4 w-4" />
                                                {imagesCount > 0 && (
                                                    <span className="absolute -top-1 -right-1 flex h-4 w-4 items-center justify-center rounded-full bg-pink-600 text-[10px] font-bold text-white">
                                                        {imagesCount}
                                                    </span>
                                                )}
                                            </Button>
                                        </TooltipTrigger>
                                        <TooltipContent><p>Image Gallery</p></TooltipContent>
                                    </Tooltip>
                                )}
                            </>
                        )}
                    </div>

                    {/* Divider between tools and actions */}
                    <div className="hidden sm:block h-6 w-px bg-white/10 mr-1" />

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
                                    {isCopied ? <Check className="h-4 w-4" /> : (isSharing ? <Loader2 className="h-4 w-4 animate-spin" /> : <Share2 className="h-4 w-4" />)}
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
                                    aria-label={isPublic ? 'Fork Map' : 'Duplicate Map'}
                                    onClick={onDuplicate}
                                    disabled={isBusy || isDuplicating}
                                    className={cn(
                                        "h-9 w-9 rounded-xl transition-all hover:scale-105 active:scale-95 disabled:opacity-50",
                                        isPublic 
                                          ? "bg-amber-500/10 text-amber-400 border border-amber-500/20 hover:bg-amber-500/20" 
                                          : "hover:bg-white/10 text-zinc-400 hover:text-white"
                                    )}
                                >
                                    {isDuplicating ? <Loader2 className="h-4 w-4 animate-spin" /> : <Copy className="h-4 w-4" />}
                                </Button>
                            </TooltipTrigger>
                            <TooltipContent><p>{isPublic ? 'Fork Map' : 'Duplicate Map'}</p></TooltipContent>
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
                                            {isPublishing ? <Loader2 className="h-4 w-4 animate-spin" /> : <Rocket className="h-4 w-4 fill-current" />}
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
                                    {isPublishing ? <Loader2 className="h-4 w-4 animate-spin" /> : <Rocket className={cn("h-4 w-4", isPublic && "fill-current")} />}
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
                    <div className="hidden sm:flex items-center gap-1 ml-1 pl-2 border-l border-white/10">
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
                                        {isRegenerating ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />}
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
