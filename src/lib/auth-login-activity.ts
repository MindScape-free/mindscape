const GOOGLE_ATTEMPT = 'mindscape:google-sign-in-activity';
const ATTEMPT_TTL = 10 * 60_000;
const TIMESTAMP_TOLERANCE = 5_000;

type SignInMethod = 'password' | 'signup' | 'google';

export function recordSignInActivity(userId: string, method: SignInMethod) {
  void import('@/lib/tracker')
    .then(({ logUserEvent }) => logUserEvent(userId, 'login', { method }, 'auth'))
    .catch(() => { /* Optional analytics. */ });
}

export function beginGoogleSignInActivity(previousSignIn?: string | null) {
  try {
    sessionStorage.setItem(GOOGLE_ATTEMPT, JSON.stringify({
      startedAt: Date.now(),
      previousSignIn: previousSignIn ?? null,
    }));
  } catch {
    // Optional analytics must not prevent authentication.
  }
}

export function clearGoogleSignInActivity() {
  try {
    sessionStorage.removeItem(GOOGLE_ATTEMPT);
  } catch {
    // Optional analytics must not prevent authentication.
  }
}

export function completeGoogleSignInActivity(user: { id: string; last_sign_in_at?: string }) {
  try {
    const stored = sessionStorage.getItem(GOOGLE_ATTEMPT);
    if (!stored) return;
    // Consume once so callback refreshes and repeated effects cannot log twice.
    sessionStorage.removeItem(GOOGLE_ATTEMPT);
    const attempt = JSON.parse(stored) as { startedAt?: unknown; previousSignIn?: unknown };
    const now = Date.now();
    const signIn = Date.parse(user.last_sign_in_at ?? '');
    const previousSignIn = typeof attempt?.previousSignIn === 'string' ? Date.parse(attempt.previousSignIn) : NaN;
    if (
      typeof attempt?.startedAt !== 'number' || !Number.isFinite(attempt.startedAt)
      || attempt.startedAt > now || now - attempt.startedAt > ATTEMPT_TTL
      || !Number.isFinite(signIn)
      || signIn < attempt.startedAt - TIMESTAMP_TOLERANCE || signIn > now + TIMESTAMP_TOLERANCE
      || (Number.isFinite(previousSignIn) && signIn <= previousSignIn)
    ) return;
    recordSignInActivity(user.id, 'google');
  } catch {
    // Ignore unavailable storage and malformed optional analytics state.
  }
}
