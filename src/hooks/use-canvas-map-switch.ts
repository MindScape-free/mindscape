import { useCallback, useEffect, useRef, useState } from 'react';

export interface CanvasMapDestination {
  id: string;
  topic?: string;
  kind: 'Main map' | 'Sub-map';
  depth?: number;
}

interface SwitchNotice extends CanvasMapDestination {
  ticket: number;
  phase: 'opening' | 'opened' | 'failed';
}

export function useCanvasMapSwitch(activeId?: string, activeTitle?: string) {
  const [notice, setNotice] = useState<SwitchNotice | null>(null);
  const sequence = useRef(0);
  const begin = useCallback((destination: CanvasMapDestination) => {
    const ticket = ++sequence.current;
    setNotice({ ...destination, ticket, phase: 'opening' });
    return ticket;
  }, []);
  const isCurrent = useCallback((ticket: number) => sequence.current === ticket, []);
  const cancel = useCallback((ticket: number) => {
    if (sequence.current !== ticket) return;
    sequence.current++;
    setNotice(prev => prev?.ticket === ticket ? null : prev);
  }, []);

  // Synchronize the notice before rendering the destination, not after paint.
  if (notice?.phase === 'opening' && notice.id === activeId) {
    setNotice({ ...notice, topic: activeTitle || notice.topic, phase: 'opened' });
  }

  useEffect(() => {
    if (!notice) return;
    if (notice.phase === 'opening') {
      const timer = setTimeout(() => {
        if (sequence.current !== notice.ticket) return;
        sequence.current++;
        setNotice(prev => prev?.ticket === notice.ticket ? { ...prev, phase: 'failed' } : prev);
      }, 16000);
      return () => clearTimeout(timer);
    }
    {
      const timer = setTimeout(() => setNotice(prev => prev?.ticket === notice.ticket ? null : prev), notice.phase === 'failed' ? 4500 : 2800);
      return () => clearTimeout(timer);
    }
  }, [notice]);

  // A route change from outside Nested Maps must not announce an old destination as current.
  const visible = notice?.phase === 'opened' && notice.id !== activeId ? null : notice;
  return { notice: visible, begin, isCurrent, cancel };
}
