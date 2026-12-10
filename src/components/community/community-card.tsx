'use client';

import React, { useState } from 'react';
import Image from 'next/image';
import { useAuth } from '@/lib/auth-context';
import { Eye, User, MoreVertical, Trash2, Sparkles } from 'lucide-react';
import { MindMapWithId } from '@/types/mind-map';
import { Avatar, AvatarImage, AvatarFallback } from '@/components/ui/avatar';
import { Card } from '@/components/ui/card';
import { useToast } from '@/hooks/use-toast';
import { cn } from '@/lib/utils';
import { DepthBadge } from '@/components/mind-map/depth-badge';
import { TextOverflowTooltip } from '@/components/ui/text-overflow-tooltip';
import { removeFromCommunityAction } from '@/app/actions/community';
import { DEFAULT_MAP_COVER, getMapCover } from '@/lib/image-studio-client';

import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
    AlertDialog,
    AlertDialogAction,
    AlertDialogCancel,
    AlertDialogContent,
    AlertDialogDescription,
    AlertDialogFooter,
    AlertDialogHeader,
    AlertDialogTitle,
} from '@/components/ui/alert-dialog';

const CATEGORY_COLORS: Record<string, string> = {
  'Science': 'from-emerald-500/20 to-teal-500/10 border-emerald-500/20 text-emerald-400',
  'Technology': 'from-blue-500/20 to-cyan-500/10 border-blue-500/20 text-blue-400',
  'History': 'from-amber-500/20 to-orange-500/10 border-amber-500/20 text-amber-400',
  'Philosophy': 'from-violet-500/20 to-purple-500/10 border-violet-500/20 text-violet-400',
  'Business': 'from-rose-500/20 to-pink-500/10 border-rose-500/20 text-rose-400',
  'Art': 'from-fuchsia-500/20 to-pink-500/10 border-fuchsia-500/20 text-fuchsia-400',
  'Health': 'from-green-500/20 to-emerald-500/10 border-green-500/20 text-green-400',
};

function getCategoryColor(cat: string): string {
  for (const [key, val] of Object.entries(CATEGORY_COLORS)) {
    if (cat.toLowerCase().includes(key.toLowerCase())) return val;
  }
  return 'from-purple-500/20 to-indigo-500/10 border-purple-500/20 text-purple-400';
}

interface CommunityCardProps {
    map: MindMapWithId;
    onClick: (id: string) => void;
    onRemoved?: (id: string) => void;
    variant?: 'default' | 'background';
}

export const CommunityCard = ({ map, onClick, onRemoved, variant = 'default' }: CommunityCardProps) => {
    const { isAdmin: isUserAdmin, user } = useAuth();
    const { toast } = useToast();

    const [isRemoveDialogOpen, setIsRemoveDialogOpen] = useState(false);
    const [isRemoving, setIsRemoving] = useState(false);
    const [failedThumbnailSrc, setFailedThumbnailSrc] = useState<string | null>(null);

    const safeThumbnail = getMapCover(map.thumbnailUrl);
    const thumbnailSrc = safeThumbnail !== DEFAULT_MAP_COVER && failedThumbnailSrc !== safeThumbnail ? safeThumbnail : null;


    // Check if current user can remove this map (original author or admin)
    const canRemove = user && (user.id === map.originalAuthorId || isUserAdmin);

    const handleRemoveFromCommunity = async (e: React.MouseEvent) => {
        e.preventDefault();
        e.stopPropagation();

        if (!user) {
            toast({
                variant: 'destructive',
                title: 'Authentication Required',
                description: 'You must be logged in to remove maps.',
            });
            return;
        }

        if (!map.id || isRemoving) return;

        setIsRemoving(true);

        try {
            const { success, error } = await removeFromCommunityAction(map.id, user.id);

            if (!success) {
                throw new Error(error || 'Failed to remove map from community.');
            }

            toast({
                title: 'Removed from Community',
                description: 'The mind map has been removed from the community.',
            });
            setIsRemoveDialogOpen(false);
            onRemoved?.(map.id);
        } catch (error) {
            console.error('Error removing from community:', error);
            toast({
                variant: 'destructive',
                title: 'Could Not Remove Map',
                description: 'Something went wrong removing this map. Please try again.',
            });
        } finally {
            setIsRemoving(false);
        }
    };

    const isBgVariant = variant === 'background';

    return (
        <>
            <Card
                role="button"
                tabIndex={0}
                onClick={() => onClick(map.id!)}
                onKeyDown={(e) => {
                    if (e.target !== e.currentTarget) return;
                    if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        onClick(map.id!);
                    }
                }}
                className={cn(
                    "group relative cursor-pointer rounded-2xl clay-card flex flex-col h-full overflow-hidden transition-all duration-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                    isBgVariant 
                        ? "p-6 min-h-[220px] hover:border-purple-500/40"
                        : "p-4 hover:border-purple-600/50"
                )}
            >
                {/* Dropdown Menu for Removal - Only visible to authorized users */}
                {canRemove && (
                    <div className="absolute top-2 right-2 z-20" onClick={(e) => e.stopPropagation()}>
                        <DropdownMenu>
                            <DropdownMenuTrigger asChild>
                                <button
                                    type="button"
                                    aria-label="Map options"
                                    className="clay-btn size-11 sm:size-8 flex items-center justify-center rounded-lg text-white transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                                >
                                    <MoreVertical className="h-4 w-4 text-white" />
                                </button>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent align="end">
                                <DropdownMenuItem
                                    onClick={(e) => {
                                        e.stopPropagation();
                                        setIsRemoveDialogOpen(true);
                                    }}
                                    className="text-red-400 focus:text-red-300 focus:bg-red-500/10 cursor-pointer"
                                >
                                    <Trash2 className="h-4 w-4 mr-2" />
                                    Remove from Community
                                </DropdownMenuItem>
                            </DropdownMenuContent>
                        </DropdownMenu>
                    </div>
                )}

                {isBgVariant ? (
                    /* Background Image Variant */
                    <>
                        {/* Background Image with Low Opacity */}
                        <div className="absolute inset-0 z-0 transition-transform duration-700 group-hover:scale-105 pointer-events-none">
                            {thumbnailSrc ? (
                                <Image
                                    src={thumbnailSrc}
                                    alt=""
                                    fill
                                    unoptimized
                                    className="object-cover opacity-[0.08] filter brightness-50 contrast-125 saturate-50"
                                    loading="lazy"
                                    onError={() => setFailedThumbnailSrc(thumbnailSrc)}
                                />
                            ) : (
                                <div className="w-full h-full bg-[radial-gradient(circle_at_top_right,rgba(124,58,237,0.18),transparent_58%),radial-gradient(circle_at_bottom_left,rgba(56,189,248,0.12),transparent_55%)]" />
                            )}
                            <div className="absolute inset-0 bg-gradient-to-b from-transparent via-zinc-950/70 to-zinc-950" />
                        </div>

                        {/* Content Container (z-10 to stay above background image) */}
                        <div className="relative z-10 flex flex-col h-full w-full">
                            <div className="flex items-start justify-between gap-3 mb-2">
                                <TextOverflowTooltip
                                    as="h3"
                                    text={map.shortTitle || map.topic}
                                    className="min-w-0 [overflow-wrap:anywhere] font-bold text-lg text-white group-hover:text-purple-400 transition-colors font-orbitron tracking-tight pb-1 leading-snug line-clamp-2"
                                />
                                <div className="shrink-0 mt-1">
                                    <DepthBadge depth={map.depth} className="backdrop-blur-md bg-black/40 border-white/10 text-[9px]" />
                                </div>
                            </div>

                            {map.summary && (
                                <TextOverflowTooltip
                                    as="p"
                                    text={map.summary}
                                    className="text-xs text-zinc-400 line-clamp-3 mb-6 leading-relaxed"
                                />
                            )}

                            <div className="mt-auto pt-4 border-t border-white/5 flex items-center justify-between">
                                <div className="flex items-center gap-2">
                                    <Avatar className="h-6 w-6 border border-white/10">
                                        <AvatarImage src={map.authorAvatar} />
                                        <AvatarFallback className="bg-purple-900/50 text-[10px]"><User className="h-3 w-3" /></AvatarFallback>
                                    </Avatar>
                                    <span className="text-xs font-medium text-gray-300 truncate max-w-[80px]">
                                        {map.authorName || 'MindScaper'}
                                    </span>
                                </div>

                                <div className="flex items-center gap-3">
                                    {map.publicCategories && map.publicCategories.length > 0 && (
                                        <span
                                            className={cn(
                                                "text-[9px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full border",
                                                getCategoryColor(map.publicCategories[0])
                                            )}
                                        >
                                            {map.publicCategories[0]}
                                        </span>
                                    )}
                                    <div className="flex items-center gap-1.5 text-[11px] text-zinc-400">
                                        <Eye className="h-3.5 w-3.5" />
                                        {map.views || 0}
                                    </div>
                                </div>
                            </div>
                        </div>
                    </>
                ) : (
                    /* Default Variant */
                    <>
                        <div className="w-full aspect-video relative mb-3 overflow-hidden rounded-xl bg-background group/image">
                            {thumbnailSrc ? (
                                <Image
                                    src={thumbnailSrc}
                                    alt={`Thumbnail for ${map.topic}`}
                                    fill
                                    unoptimized
                                    className="object-cover transition-transform duration-500 group-hover:scale-105"
                                    loading="lazy"
                                    onError={() => setFailedThumbnailSrc(thumbnailSrc)}
                                />
                            ) : (
                                <div
                                    aria-label={`Preview for ${map.topic}`}
                                    className="w-full h-full flex flex-col items-center justify-center p-4 text-center bg-background bg-[radial-gradient(circle_at_25%_20%,rgba(124,58,237,0.28),transparent_55%),radial-gradient(circle_at_80%_85%,rgba(56,189,248,0.16),transparent_50%)]"
                                >
                                    <div className="h-9 w-9 rounded-xl bg-white/[0.06] border border-white/10 flex items-center justify-center mb-2">
                                        <Sparkles className="h-4 w-4 text-purple-300" />
                                    </div>
                                    <span className="text-[11px] font-medium text-zinc-300 line-clamp-2 max-w-[85%]">
                                        {map.shortTitle || map.topic}
                                    </span>
                                </div>
                            )}
                            <div className="absolute top-2 left-2 z-10 flex items-center justify-between">
                                <div className="flex items-center gap-1.5">
                                    <DepthBadge depth={map.depth} className="backdrop-blur-md bg-black/40 border-white/10" />
                                </div>
                            </div>
                            <div className="absolute inset-0 flex items-center justify-center bg-black/20 opacity-0 pointer-coarse:opacity-100 group-hover/image:opacity-100 group-focus-visible:opacity-100 group-hover/image:bg-black/40 transition-all duration-300">
                                <div className="clay-btn rounded-full text-white text-[10px] h-9 px-6 font-black uppercase tracking-widest transition-all duration-300 hover:scale-105 active:scale-95 flex items-center gap-2">
                                    <svg className="h-3.5 w-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10 6H6a2 2 0 00-2 2v10a2 2 0 002 2h10a2 2 0 002-2v-4M14 4h6m0 0v6m0-6L10 14" />
                                    </svg>
                                    Open Full Map
                                </div>
                            </div>
                        </div>

                        <TextOverflowTooltip
                            as="h3"
                            text={map.shortTitle || map.topic}
                            className="min-w-0 [overflow-wrap:anywhere] font-bold text-lg text-white mb-2 line-clamp-2 group-hover:text-purple-400 transition-colors font-orbitron tracking-tight pb-1 leading-snug"
                        />

                        <div className="mt-auto pt-4 border-t border-white/5 flex items-center justify-between">
                            <div className="flex items-center gap-2">
                                <Avatar className="h-6 w-6 border border-white/10">
                                    <AvatarImage src={map.authorAvatar} />
                                    <AvatarFallback className="bg-purple-900/50 text-[10px]"><User className="h-3 w-3" /></AvatarFallback>
                                </Avatar>
                                <span className="text-xs font-medium text-gray-300 truncate max-w-[80px]">
                                    {map.authorName || 'MindScaper'}
                                </span>
                            </div>

                            <div className="flex items-center gap-3">
                                <div className="flex items-center gap-1.5 text-[11px] text-gray-500">
                                    <Eye className="h-3.5 w-3.5" />
                                    {map.views || 0}
                                </div>
                            </div>
                        </div>
                    </>
                )}
            </Card>

            {/* Confirmation Dialog */}
            <AlertDialog open={isRemoveDialogOpen} onOpenChange={setIsRemoveDialogOpen}>
                <AlertDialogContent>
                    <AlertDialogHeader>
                        <AlertDialogTitle className="text-white">Remove from Community?</AlertDialogTitle>
                        <AlertDialogDescription className="text-zinc-400">
                            This will remove &ldquo;{map.shortTitle || map.topic}&rdquo; from the community.
                            The map will remain in your library but will no longer be visible to other users.
                        </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                        <AlertDialogCancel
                            disabled={isRemoving}
                            className="text-white"
                        >
                            Cancel
                        </AlertDialogCancel>
                        <AlertDialogAction
                            onClick={handleRemoveFromCommunity}
                            disabled={isRemoving}
                            className="bg-gradient-to-br from-red-500 to-red-800 text-white border border-red-400/30 shadow-[inset_2px_2px_4px_rgba(255,255,255,0.35),inset_-3px_-3px_8px_rgba(0,0,0,0.5),0_10px_24px_-6px_rgba(239,68,68,0.5)] hover:from-red-400 hover:to-red-700"
                        >
                            {isRemoving ? 'Removing...' : 'Remove'}
                        </AlertDialogAction>
                    </AlertDialogFooter>
                </AlertDialogContent>
            </AlertDialog>
        </>
    );
};
