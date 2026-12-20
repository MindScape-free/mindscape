'use client';

import React, { useState } from 'react';
import Image from 'next/image';
import { useAuth } from '@/lib/auth-context';
import { Eye, User, MoreVertical, Trash2, Sparkles } from 'lucide-react';
import { MindMapWithId } from '@/types/mind-map';
import { Avatar, AvatarImage, AvatarFallback } from '@/components/ui/avatar';
import { MapCollectionCardBody, mapCollectionCardClasses, mapCollectionCoverClasses, mapCollectionImageClasses, type MapCollectionView } from '@/components/mind-map/map-collection-view';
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

interface CommunityCardProps {
    map: MindMapWithId;
    onClick: (id: string) => void;
    onRemoved?: (id: string) => void;
    view: MapCollectionView;
}

export const CommunityCard = ({ map, onClick, onRemoved, view }: CommunityCardProps) => {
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

    const title = map.shortTitle || map.topic;
    const gallery = view === 'gallery';

    return (
        <>
            <article className={cn(mapCollectionCardClasses(view), 'focus-within:ring-2 focus-within:ring-violet-400/60')}>
                <div className={mapCollectionCoverClasses(view)}>
                    {thumbnailSrc ? (
                        <Image
                            src={thumbnailSrc}
                            alt=""
                            fill
                            unoptimized
                            sizes={gallery ? '(max-width: 639px) 100vw, (max-width: 1279px) 50vw, 33vw' : '28vw'}
                            className={cn(mapCollectionImageClasses(view), 'motion-safe:group-hover:scale-[1.03]')}
                            onError={() => setFailedThumbnailSrc(thumbnailSrc)}
                        />
                    ) : (
                        <div aria-hidden="true" className={cn('absolute inset-0 grid place-items-center bg-[radial-gradient(ellipse_at_center,rgba(124,58,237,0.25),transparent_70%)]', mapCollectionImageClasses(view))}>
                            <Sparkles className={cn('text-violet-300/70', gallery ? 'size-7' : 'size-4')} />
                        </div>
                    )}
                    {gallery && map.publicCategories?.[0] && (
                        <span className="pointer-events-none absolute top-2.5 left-2.5 z-10 max-w-[calc(100%-1.25rem)] truncate rounded-full bg-black/55 backdrop-blur-md border border-white/15 px-2.5 py-0.5 text-[10px] font-medium tracking-wider uppercase text-zinc-100">
                            {map.publicCategories[0]}
                        </span>
                    )}
                </div>

                <MapCollectionCardBody
                  view={view}
                  title={
                    <button
                        type="button"
                        onClick={() => onClick(map.id)}
                        className="block max-w-full min-w-0 text-left after:absolute after:inset-0 focus-visible:outline-none"
                        aria-label={'Open ' + title + ' mind map'}
                    >
                        <TextOverflowTooltip
                            as="h3"
                            text={title}
                            className={cn('line-clamp-2 text-sm font-semibold leading-snug tracking-tight text-card-foreground group-hover:text-accent', gallery && 'text-base')}
                        />
                    </button>
                  }
                  metadata={
                    <>
                      <span className="inline-flex min-w-0 max-w-36 items-center gap-1.5">
                          <Avatar className="size-5 shrink-0 border border-white/10">
                              <AvatarImage src={map.authorAvatar} />
                              <AvatarFallback className="bg-violet-950/70"><User className="size-3" aria-hidden="true" /></AvatarFallback>
                          </Avatar>
                          <span className="truncate">{map.authorName || 'MindScaper'}</span>
                      </span>
                      <DepthBadge depth={map.depth} className="px-1.5 text-zinc-300 shadow-none ring-0" />
                      {!gallery && map.publicCategories?.[0] && (
                          <span className="max-w-full truncate rounded-full border border-white/15 px-1.5 py-0.5 text-[10px]">{map.publicCategories[0]}</span>
                      )}
                    </>
                  }
                  indicator={
                    <span className="inline-flex items-center gap-1 whitespace-nowrap tabular-nums">
                        <Eye className="size-3" aria-hidden="true" />
                        <span className="sr-only">Views: </span>{map.views ?? 0}
                    </span>
                }
                  actions={canRemove && (
                    <div className="relative z-10 shrink-0">
                        <DropdownMenu>
                            <DropdownMenuTrigger asChild>
                                <button
                                    type="button"
                                    aria-label={'Options for ' + title}
                                    className="flex size-9 items-center justify-center rounded-lg text-zinc-400 transition-colors hover:bg-white/[0.08] hover:text-zinc-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                                >
                                    <MoreVertical className="h-4 w-4 text-zinc-100" />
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
                />
            </article>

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
