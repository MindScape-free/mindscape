import { VIDEO_UNREADABLE } from './video-link';
import { INSTAGRAM_REEL_UNREADABLE } from './instagram-reel';
import { COMPARISON_RETIRED_MESSAGE } from './retired-compare';

export const GUEST_DAILY_LIMIT = 'Daily guest map limit reached.';
export const GUEST_GENERATION_UNAVAILABLE = 'Guest map generation is temporarily unavailable.';

export function getCanvasLoadError(error: string, { signedIn, guest }: { signedIn: boolean; guest: boolean }) {
  const message = error.toLowerCase();
  const quota = /rate limit|429|quota/.test(message);
  const credentials = /api key|unauthorized|\b401\b|\b403\b|authentication required|sign in/.test(message);
  const unavailable = /no compatible ai provider|no connected ai provider|unreadable response/.test(message);
  const timeout = /timed out|timeout|fetch failed/.test(message);
  const base = { canRetry: true, signIn: false, aiLab: false, sample: guest };
  if (error.includes(VIDEO_UNREADABLE)) return {
    ...base, canRetry: false, title: 'Could not read this video',
    description: 'The site did not expose enough readable content. Try another public video link.',
  };
  if (error.includes(INSTAGRAM_REEL_UNREADABLE)) return {
    ...base, canRetry: false, title: 'Could not read this Instagram Reel',
    description: 'Paste the Reel caption, transcript, or your notes on Home to turn that text into a mind map.',
  };
  if (error === COMPARISON_RETIRED_MESSAGE) return {
    ...base, canRetry: false, title: 'Compare mode has been retired',
    description: 'Use Combine Sources on Home to create a map from one or more inputs. Saved comparisons still open from your Library.',
  };
  if (error === GUEST_DAILY_LIMIT || message.includes('daily limit for free map generation')) return {
    ...base, canRetry: false, signIn: !signedIn, sample: true, title: 'Daily guest map limit reached',
    description: 'Guests can generate up to 4 maps per IP every 24 hours. Try again after the limit resets, or explore the sample map now.',
  };
  if (message.includes('no recent guest map')) return {
    ...base, canRetry: false, sample: true, title: 'No recent guest map',
    description: 'Guest maps stay in the browser that created them for up to 24 hours. Try a new map or open the Canvas tour.',
  };
  if (guest && (error === GUEST_GENERATION_UNAVAILABLE || unavailable || credentials || quota || timeout)) return {
    ...base, signIn: true, title: 'Guest map generation is temporarily unavailable',
    description: 'Try again later, or open the interactive sample map now. The sample needs no account or AI key.',
  };
  if (quota) return { ...base, title: 'Too many requests right now', description: 'The AI provider is at its usage limit. Try again later.' };
  if (timeout) return { ...base, title: 'Connection timed out', description: 'The request took too long. Try again in a moment.' };
  if (/not found|don't have permission/.test(message)) return {
    ...base, signIn: !signedIn, canRetry: false, title: 'This map is not available',
    description: signedIn ? 'It may have been removed or the link may be out of date.' : 'If this is your map, sign in with the account that saved it.',
  };
  if (credentials || unavailable) return {
    ...base, signIn: !signedIn, aiLab: signedIn, title: signedIn ? 'Check your AI connection' : 'Sign in to continue',
    description: signedIn ? 'Open AI Lab to check your provider connection or choose another provider.' : 'Sign in to continue with your MindScape account.',
  };
  return {
    ...base, title: 'We could not load this mind map',
    description: message.includes('structuredoutputerror') ? 'The AI response did not match the map format. Please try again.' : 'Something went wrong while building your mind map. Please try again.',
  };
}
