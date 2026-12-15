'use client';

import dynamic from 'next/dynamic';
import { useState, type ComponentProps } from 'react';
import type { ChatPanel as ChatPanelComponent } from '@/components/chat-panel';

const ChatPanel = dynamic(() => import('@/components/chat-panel').then(module => module.ChatPanel), { ssr: false });

/** Don't ship the chat runtime before it's used. Keep it alive after opening so a
 * response can finish and an unsent draft survives closing the panel. */
export function DeferredChatPanel(props: ComponentProps<typeof ChatPanelComponent>) {
  const [hasOpened, setHasOpened] = useState(false);
  if (props.isOpen && !hasOpened) setHasOpened(true);
  return hasOpened || props.isOpen ? <ChatPanel {...props} /> : null;
}
