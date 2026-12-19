/** A cancelled request is obsolete; a deadline is a recoverable page state. */
export function getLibraryLoadFailure(error: unknown, request: AbortSignal, deadline: AbortSignal): string | null {
  if (request.aborted) return null;
  if (deadline.aborted) return 'Your Library took too long to load. Please try again.';
  console.error('Failed to fetch library mindmaps:', error);
  return 'Some or all of your Library could not be loaded.';
}
