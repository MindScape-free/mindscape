export async function withRequestDeadline<T>(read: (signal: AbortSignal) => Promise<T>, parent: AbortSignal, timeoutMs: number): Promise<T> {
  parent.throwIfAborted();
  const request = new AbortController();
  const cancel = () => request.abort(parent.reason);
  parent.addEventListener('abort', cancel, { once: true });
  const timer = setTimeout(() => request.abort(new DOMException('Map batch timed out.', 'TimeoutError')), timeoutMs);
  try {
    // Settle even if the network adapter or session lookup ignores cancellation.
    const interrupted = new Promise<never>((_, reject) => {
      request.signal.addEventListener('abort', () => reject(request.signal.reason), { once: true });
    });
    return await Promise.race([interrupted, read(request.signal)]);
  } finally {
    clearTimeout(timer);
    parent.removeEventListener('abort', cancel);
  }
}

