'use client';

import { CanvasActionIcon } from './canvas-action-icons';
import { useState, useEffect, useCallback } from 'react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogClose,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { ScrollArea } from '@/components/ui/scroll-area';
import {
  X,
  Trash2,
  Calendar,
  ArrowRight,
  Loader2,
  AlertCircle,
} from 'lucide-react';
import { useToast } from '@/hooks/use-toast';
import { loadComparisonHistory, deleteComparison } from '@/lib/comparison-history';
import type { SavedComparison } from '@/types/mind-map';
import { formatDistanceToNow } from 'date-fns';

interface ComparisonHistoryDialogProps {
  isOpen: boolean;
  onClose: () => void;
  onLoadComparison: (entryId: string) => void;
}

export function ComparisonHistoryDialog({
  isOpen,
  onClose,
  onLoadComparison,
}: ComparisonHistoryDialogProps) {
  const { toast } = useToast();
  const [history, setHistory] = useState<SavedComparison[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const loadHistory = useCallback(() => {
    setIsLoading(true);
    try {
      const entries = loadComparisonHistory();
      setHistory(entries);
    } catch (error) {
      console.error('Failed to load comparison history:', error);
      toast({
        title: 'Error',
        description: 'Failed to load comparison history',
        variant: 'destructive',
      });
    } finally {
      setIsLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    if (!isOpen) return;
    const timer = setTimeout(() => {
      loadHistory();
    }, 0);
    return () => clearTimeout(timer);
  }, [isOpen, loadHistory]);

  const handleDelete = async (id: string) => {
    setDeletingId(id);
    try {
      const success = deleteComparison(id);
      if (success) {
        setHistory(prev => prev.filter(entry => entry.id !== id));
        toast({
          title: 'Deleted',
          description: 'Comparison removed from history',
        });
      } else {
        toast({
          title: 'Error',
          description: 'Failed to delete comparison',
          variant: 'destructive',
        });
      }
    } catch (error) {
      console.error('Failed to delete comparison:', error);
      toast({
        title: 'Error',
        description: 'Failed to delete comparison',
        variant: 'destructive',
      });
    } finally {
      setDeletingId(null);
    }
  };

  const handleLoad = (entry: SavedComparison) => {
    onLoadComparison(entry.id);
    onClose();
  };

  const formatDate = (timestamp: number) => {
    try {
      return formatDistanceToNow(new Date(timestamp), { addSuffix: true });
    } catch {
      return 'Unknown date';
    }
  };

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-2xl max-h-[80vh] flex flex-col bg-zinc-900 border border-white/10">
        <div className="flex items-center justify-between px-6 py-4 border-b border-white/5">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 flex items-center justify-center rounded-2xl bg-primary/20 border border-primary/30 text-primary">
              <CanvasActionIcon.ComparisonHistory className="h-5 w-5" />
            </div>
            <div>
              <DialogTitle className="text-lg font-bold text-white">Comparison History</DialogTitle>
              <DialogDescription className="text-xs text-zinc-500">
                {history.length} saved comparison{history.length !== 1 ? 's' : ''}
              </DialogDescription>
            </div>
          </div>
          <DialogClose asChild>
            <Button variant="ghost" size="icon" aria-label="Close dialog" className="h-8 w-8 rounded-full text-zinc-500 hover:text-white">
              <X className="h-4 w-4" />
            </Button>
          </DialogClose>
        </div>

        <ScrollArea className="flex-1 px-6 py-4">
          {isLoading ? (
            <div className="flex items-center justify-center py-12">
              <Loader2 className="h-6 w-6 text-primary animate-spin" />
            </div>
          ) : history.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-12 text-center space-y-4">
              <div className="w-16 h-16 flex items-center justify-center rounded-2xl bg-zinc-800 border border-white/5">
                <AlertCircle className="h-8 w-8 text-zinc-600" />
              </div>
              <div className="space-y-2">
                <h3 className="text-lg font-bold text-white">No History Yet</h3>
                <p className="text-sm text-zinc-500 max-w-sm">
                  Save a comparison to see it here. You can save up to 20 comparisons.
                </p>
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              {history.map((entry) => (
                <div
                  key={entry.id}
                  className="group relative rounded-xl bg-white/[0.03] border border-white/5 p-4 hover:border-primary/30 hover:bg-white/[0.05] transition-all duration-300"
                >
                  <div className="flex items-start justify-between gap-4">
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 mb-2">
                        <span className="text-sm font-bold text-white truncate">
                          {entry.topicA}
                        </span>
                        <ArrowRight className="h-3 w-3 text-zinc-500 flex-shrink-0" />
                        <span className="text-sm font-bold text-white truncate">
                          {entry.topicB}
                        </span>
                      </div>
                      <div className="flex items-center gap-4 text-xs text-zinc-500">
                        <div className="flex items-center gap-1">
                          <Calendar className="h-3 w-3" />
                          <span>{formatDate(entry.savedAt)}</span>
                        </div>
                        {entry.depth && (
                          <span className="px-2 py-0.5 rounded-full bg-white/5 border border-white/10 text-[10px] font-medium uppercase tracking-wider">
                            {entry.depth}
                          </span>
                        )}
                        {entry.audience && (
                          <span className="px-2 py-0.5 rounded-full bg-white/5 border border-white/10 text-[10px] font-medium uppercase tracking-wider">
                            {entry.audience}
                          </span>
                        )}
                      </div>
                    </div>
                    <div className="flex items-center gap-2 opacity-0 group-hover:opacity-100 transition-opacity">
                      <Button
                        variant="ghost"
                        size="sm"
                        className="h-8 px-3 text-xs font-bold text-primary hover:bg-primary/10 rounded-full"
                        onClick={() => handleLoad(entry)}
                      >
                        Load
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon"
                        aria-label={`Delete ${entry.topicA} vs ${entry.topicB}`}
                        className="h-8 w-8 rounded-full text-zinc-500 hover:text-red-400 hover:bg-red-400/10"
                        onClick={() => handleDelete(entry.id)}
                        disabled={deletingId === entry.id}
                      >
                        {deletingId === entry.id ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Trash2 className="h-3.5 w-3.5" />
                        )}
                      </Button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </ScrollArea>

        <div className="px-6 py-4 border-t border-white/5 bg-zinc-900/50">
          <p className="text-xs text-zinc-600 text-center">
            Comparisons are saved locally in your browser. Maximum 20 entries.
          </p>
        </div>
      </DialogContent>
    </Dialog>
  );
}