import { GUEST_DAILY_LIMIT, getCanvasLoadError } from '@/lib/canvas-load-error';

const guest = { signedIn: false, guest: true };

it('shows a quota explanation instead of asking a guest for API credentials', () => {
  for (const message of [GUEST_DAILY_LIMIT, "You've reached the daily limit for free map generation. Sign in to continue."]) {
    expect(getCanvasLoadError(message, guest)).toMatchObject({
      title: 'Daily guest map limit reached', aiLab: false, canRetry: false, sample: true,
    });
  }
});

it.each([
  '401 Unauthorized: API key missing',
  'The available free providers reached their rate limit. Try again later or connect another provider in Profile > AI Lab.',
  'No connected AI provider completed this request. Check your API key and connection in Profile > AI Lab.',
  'fetch failed',
])('offers a useful sample rather than account settings when the guest provider fails: %s', message => {
  const result = getCanvasLoadError(message, guest);
  expect(result).toMatchObject({ title: 'Guest map generation is temporarily unavailable', aiLab: false, sample: true, canRetry: true });
  expect(result.description).not.toContain('Profile');
});

it('does not confuse provider quota, sign-in, or missing links', () => {
  expect(getCanvasLoadError('Provider rate limit. Check API key.', { signedIn: true, guest: false })).toMatchObject({ title: 'Too many requests right now', aiLab: false });
  expect(getCanvasLoadError('401 API key missing', { signedIn: true, guest: false })).toMatchObject({ aiLab: true });
  expect(getCanvasLoadError("Mind map not found or you don't have permission to view it.", { signedIn: false, guest: false })).toMatchObject({ canRetry: false, signIn: true });
});
