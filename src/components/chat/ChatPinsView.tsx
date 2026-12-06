'use client';

import React from 'react';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Loader2, Pin } from 'lucide-react';
import { PinnedMessage } from '@/types/chat';
import { PinCard } from './pin-card';

export interface ChatPinsViewProps {
  mode: 'canvas' | 'all';
  pins: PinnedMessage[];
  isLoading?: boolean;
  unpinConfirmId?: string | null;
  setUnpinConfirmId?: (id: string | null) => void;
  onUnpin: (id: string) => void;
  onOpenPinChat?: (pin: PinnedMessage) => void;
  onCreateMindmap?: (userContent: string, aiContent: string) => void;
}

export function ChatPinsView({
  mode,
  pins,
  isLoading = false,
  unpinConfirmId,
  setUnpinConfirmId,
  onUnpin,
  onOpenPinChat,
  onCreateMindmap
}: ChatPinsViewProps) {
  if (isLoading) {
    return (
      <ScrollArea className="flex-grow p-4">
        <div className="flex items-center justify-center py-16">
          <Loader2 className="h-6 w-6 animate-spin text-zinc-400" />
        </div>
      </ScrollArea>
    );
  }

  if (pins.length === 0) {
    return (
      <ScrollArea className="flex-grow p-4">
        <div className="flex flex-col items-center justify-center py-16 gap-3">
          <div
            className={`w-14 h-14 rounded-2xl flex items-center justify-center ${
              mode === 'canvas'
                ? 'bg-amber-500/8 border border-amber-500/15'
                : 'bg-white/5 border border-white/8'
            }`}
          >
            <Pin
              className={`h-6 w-6 ${
                mode === 'canvas' ? 'text-amber-500/40' : 'text-zinc-600'
              }`}
            />
          </div>
          <p className="text-sm font-semibold text-zinc-400">
            {mode === 'canvas' ? 'No pins yet' : 'No Pinned Messages'}
          </p>
          <p className="text-xs text-zinc-600 text-center max-w-xs leading-relaxed">
            {mode === 'canvas'
              ? "Pin any AI response from this map's chat — it'll appear here for quick reference."
              : 'Pin messages from any mind map chat to see them here.'}
          </p>
        </div>
      </ScrollArea>
    );
  }

  return (
    <ScrollArea className="flex-grow p-4">
      <div className="flex flex-col gap-2.5">
        <p className="text-[10px] font-black uppercase tracking-widest text-zinc-600 px-1 mb-1">
          {pins.length} pinned {pins.length === 1 ? 'message' : 'messages'}
          {mode === 'all' ? ' across all maps' : ''}
        </p>
        {pins.map((pin) => (
          <PinCard
            key={pin.id}
            pin={pin}
            onUnpinFn={onUnpin}
            unpinConfirmId={unpinConfirmId}
            setUnpinConfirmId={setUnpinConfirmId}
            onOpenPinChat={onOpenPinChat}
            onCreateMindmap={onCreateMindmap}
          />
        ))}
      </div>
    </ScrollArea>
  );
}
