'use client';

import { useState, useCallback } from 'react';
import type { ChatLaunchMessage } from '@/types/chat';

/**
 * Manages chat panel state for the canvas page.
 * Tracks open/close state, chat mode, initial messages,
 * and related handler callbacks.
 */
export function useCanvasChatState(mapKey?: string, hasFileContext = false) {
  const [isChatOpen, setIsChatOpen] = useState(false);
  const [chatInitialMessage, setChatInitialMessage] = useState<ChatLaunchMessage | undefined>(undefined);
  const [chatInitialView, setChatInitialView] = useState<
    'chat' | 'history' | 'pins' | 'canvas-pins' | undefined
  >(undefined);
  const [chatMode, setChatMode] = useState<'chat' | 'quiz'>('chat');
  const [chatTopic, setChatTopic] = useState<string | undefined>(undefined);
  const [fileContextPreference, setFileContextPreference] = useState<{ mapKey?: string; enabled: boolean }>();
  const useFileAwareContext = hasFileContext &&
    (fileContextPreference?.mapKey === mapKey ? fileContextPreference?.enabled ?? true : true);
  const setUseFileAwareContext = useCallback((enabled: boolean) => {
    setFileContextPreference({ mapKey, enabled });
  }, [mapKey]);

  const handleToggleFileAware = useCallback(() => {
    setUseFileAwareContext(!useFileAwareContext);
  }, [setUseFileAwareContext, useFileAwareContext]);

  const handleOpenPinnedMessages = useCallback(() => {
    setChatInitialView('canvas-pins');
    setIsChatOpen(true);
  }, []);

  const handleExplainInChat = useCallback(
    (message: string, hasFileContext?: boolean) => {
      if (hasFileContext) {
        setUseFileAwareContext(true);
      }
      setChatInitialMessage(message);
      setChatMode('chat');
      setChatInitialView(undefined);
      setIsChatOpen(true);
    },
    [setUseFileAwareContext]
  );

  const handleStartQuizForTopic = useCallback((topic?: string) => {
    setChatTopic(topic);
    setChatMode('quiz');
    setIsChatOpen(true);
  }, []);

  const closeChat = useCallback(() => {
    setIsChatOpen(false);
    setChatInitialMessage(undefined);
    setChatInitialView(undefined);
  }, []);

  return {
    // State
    isChatOpen,
    chatInitialMessage,
    chatInitialView,
    chatMode,
    chatTopic,
    useFileAwareContext,

    // Setters
    setIsChatOpen,
    setChatInitialMessage,
    setChatInitialView,
    setChatMode,
    setChatTopic,
    setUseFileAwareContext,

    // Handlers
    handleToggleFileAware,
    handleOpenPinnedMessages,
    handleExplainInChat,
    handleStartQuizForTopic,
    closeChat,
  };
}
