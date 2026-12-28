import { VIDEO_UNREADABLE } from './video-link';
import { INSTAGRAM_REEL_UNREADABLE } from './instagram-reel';
import { COMPARISON_RETIRED_MESSAGE } from './retired-compare';

export function savedMapReadFailure(error: { code?: string; message?: string }) {
  if (/^(401|PGRST301|PGRST302)$/.test(error.code || '') || /jwt.*expir|authentication required/i.test(error.message || '')) {
    return 'Saved map sign in required.';
  }
  return 'Saved map connection failed.';
}

export function getCanvasLoadError(error: string, { signedIn, savedMap = false }: { signedIn: boolean; savedMap?: boolean }) {
  const message = error.toLowerCase();
  const quota = /rate limit|429|quota/.test(message);
  const credentials = /api key|unauthorized|\b401\b|\b403\b|authentication required|sign in/.test(message);
  const unavailable = /no compatible ai provider|no connected ai provider|unreadable response/.test(message);
  const timeout = /timed out|timeout|fetch failed/.test(message);
  const base = { canRetry: true, signIn: false, aiLab: false, sample: !signedIn };
  if (/session has expired|session expired/.test(message)) return {
    ...base, canRetry: false, title: 'Source session expired',
    description: 'Return Home and add the original source again.',
  };
  if (savedMap && (credentials || /not found|don't have permission/.test(message))) return {
    ...base, canRetry: false, signIn: !signedIn || /401|sign in|authentication/.test(message),
    title: 'This map is not available',
    description: signedIn ? 'Check the link or sign in with the account that owns this map.' : 'If this is your map, sign in with the account that saved it.',
  };
  if (savedMap) return {
    ...base, title: 'Could not open this map',
    description: 'The saved map could not be loaded. Check your connection and try again.',
  };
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
  if (/^you've used your \d+ free starter maps\./.test(message)) return {
    ...base, canRetry: false, signIn: !signedIn, aiLab: signedIn, title: 'Free starter maps used',
    description: 'Connect your own API key in Profile → AI Lab to create more mind maps. Your provider’s usage limits still apply.',
  };
  if (message.includes('starter map quota could not be verified')) return {
    ...base, title: 'Could not verify starter maps',
    description: 'The server could not verify your starter map allowance. Try again shortly. No AI provider change is needed.',
  };
  if (quota) return {
    ...base, aiLab: signedIn,
    title: /quest.*balance|quota.*unavailable|free.*rate limit/.test(message) ? 'Free AI temporarily unavailable' : 'Too many requests right now',
    description: /quest.*balance/.test(message)
      ? 'The Quest balance or its rate limit blocked this request. Retry later or connect your own key in AI Lab.'
      : 'This request reached a usage limit. Retry later or check your connection in AI Lab.',
  };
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
