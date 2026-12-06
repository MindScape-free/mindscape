'use client';

import { useState, useCallback } from 'react';
import { useUser } from '@/lib/auth-context';

export interface ShareOptions {
  mapId: string;
  topic: string;
  summary?: string;
  categories?: string[];
  content?: Record<string, any>;
  thumbnailUrl?: string;
  shortTitle?: string;
  depth?: string;
  mode?: string;
}

export interface ShareResult {
  success: boolean;
  error?: string;
}

export function useMapSharing() {
  const { user } = useUser();
  const [isSharing, setIsSharing] = useState(false);

  const publishMap = useCallback(async (options: ShareOptions): Promise<ShareResult> => {
    if (!user) return { success: false, error: 'User not authenticated' };
    setIsSharing(true);
    try {
      const { publishMindMapAction } = await import('@/app/actions/community');
      const result = await publishMindMapAction(options.mapId, {
        originalAuthorId: user.id,
        authorName: user.displayName || 'Anonymous',
        authorAvatar: user.photoURL || undefined,
        topic: options.topic,
        summary: options.summary,
        publicCategories: options.categories || [],
        content: options.content,
        thumbnailUrl: options.thumbnailUrl,
        shortTitle: options.shortTitle,
        depth: options.depth,
        mode: options.mode,
        isPublic: true,
      }, user.id);

      return { success: result.success, error: result.error ?? undefined };
    } catch (error) {
      return { success: false, error: error instanceof Error ? error.message : 'Failed to share map' };
    } finally {
      setIsSharing(false);
    }
  }, [user]);

  const unpublishMap = useCallback(async (mapId: string): Promise<ShareResult> => {
    if (!user) return { success: false, error: 'User not authenticated' };
    setIsSharing(true);
    try {
      const { removeFromCommunityAction } = await import('@/app/actions/community');
      const result = await removeFromCommunityAction(mapId, user.id);
      return { success: result.success, error: result.error ?? undefined };
    } catch (error) {
      return { success: false, error: error instanceof Error ? error.message : 'Failed to unshare map' };
    } finally {
      setIsSharing(false);
    }
  }, [user]);

  const copyShareLink = useCallback(async (mapId: string): Promise<boolean> => {
    const shareUrl = `${window.location.origin}/canvas?publicMapId=${mapId}`;
    try {
      await navigator.clipboard.writeText(shareUrl);
      return true;
    } catch {
      try {
        const textArea = document.createElement('textarea');
        textArea.value = shareUrl;
        document.body.appendChild(textArea);
        textArea.select();
        document.execCommand('copy');
        document.body.removeChild(textArea);
        return true;
      } catch { return false; }
    }
  }, []);

  return { isSharing, publishMap, unpublishMap, copyShareLink };
}
